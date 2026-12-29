import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { demoPassword } from "../scripts/seed-data";

const TOO_MANY = "Too many attempts. Wait a few seconds and try again.";

// Sign-in attempts are limited per address. Locally every test gets an address
// of its own; a hosted app sees the real one, so there the helper waits.
let testNumber = 0;
test.beforeEach(async ({ context }, info) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": `198.51.${info.workerIndex}.${++testNumber}` });
});

// Against a hosted app every test comes from one address, so a test that counts
// attempts first lets the ten seconds of the tests before it pass.
const freshWindow = (page: Page) => (process.env.E2E_BASE_URL ? page.waitForTimeout(10_500) : Promise.resolve());

async function signIn(page: Page, email: string, password = demoPassword) {
  for (let attempt = 0; attempt < 4; attempt++) {
    await page.goto("/sign-in");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByText(TOO_MANY).or(page.getByText("not correct")).or(page.getByRole("heading", { name: "Components", exact: true }))).toBeVisible();
    if (!(await page.getByText(TOO_MANY).isVisible())) return;
    await page.waitForTimeout(10_500);
  }
}
async function as(page: Page, who: "viewer" | "editor") {
  await signIn(page, `${who}@example.com`);
  await expect(page.getByRole("heading", { name: "Components", exact: true })).toBeVisible();
}
async function fillNew(page: Page, partNumber: string) {
  await page.goto("/components/new");
  await page.getByLabel("Part number").fill(partNumber);
  await page.getByLabel("Name").fill("Humidity sensor H1");
  await page.getByLabel("Supply voltage (V)").fill("3.3");
  await page.getByLabel("Maximum current (mA)").fill("4");
}
const rows = (page: Page) => page.locator("tbody tr");

test("a signed-out visitor is sent to the sign-in page", async ({ page }) => {
  for (const path of ["/", "/compare", "/components/new"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/sign-in$/);
  }
});

test("a wrong password is refused", async ({ page }) => {
  await signIn(page, "viewer@example.com", "wrong-password");
  await expect(page.getByText("The email address or password is not correct.")).toBeVisible();
});

test("a viewer sees no drafts, also when asking for them in the address", async ({ page }) => {
  await as(page, "viewer");
  await expect(rows(page)).toHaveCount(5);
  await expect(page.getByRole("link", { name: "Add component" })).toHaveCount(0);
  await page.goto("/?status=draft");
  await expect(page.getByText("No components match.")).toBeVisible();
});

test("a viewer cannot open a draft by its address", async ({ page, browser }) => {
  const other = await browser.newPage();
  await as(other, "editor");
  const href = await other.getByRole("link", { name: "Light sensor L3" }).getAttribute("href");
  await other.close();
  await as(page, "viewer");
  expect((await page.goto(href!))?.status()).toBe(404);
});

test("the database refuses a viewer who submits the form for a new component", async ({ page }) => {
  await as(page, "viewer");
  await fillNew(page, "SEN-9001");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Your account is not allowed to do this.")).toBeVisible();
});

test("the sign-in form refuses a fourth attempt within ten seconds", async ({ page }) => {
  await freshWindow(page);
  await page.goto("/sign-in");
  for (let attempt = 0; attempt < 4; attempt++) {
    await page.getByLabel("Email").fill("viewer@example.com");
    await page.getByLabel("Password").fill(`a-wrong-password-${attempt}`);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByText(attempt < 3 ? "The email address or password is not correct." : TOO_MANY)).toBeVisible();
    if (attempt < 3) await page.reload();
  }
  // The right password is refused too, until the ten seconds have passed.
  await page.getByLabel("Email").fill("viewer@example.com");
  await page.getByLabel("Password").fill(demoPassword);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText(TOO_MANY)).toBeVisible();
});

test("the demo buttons sign in as each role without typing a password", async ({ page }) => {
  await freshWindow(page);
  await page.goto("/sign-in");
  await page.getByRole("button", { name: "Enter as a viewer" }).click();
  await expect(page.getByText("Viktor Viewer (viewer)")).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("button", { name: "Enter as an editor" }).click();
  await expect(page.getByText("Erika Editor (editor)")).toBeVisible();
  await expect(page.getByText("Demo with invented data")).toBeVisible();
});

// The demo's password is public. A signed-in visitor must not be able to rename
// the shared account, change its password or sign the other visitors out.
test("a signed-in visitor cannot change the shared account", async ({ page, baseURL }) => {
  await as(page, "viewer");
  const headers = { origin: baseURL! };
  const attempts: [string, object][] = [
    ["update-user", { name: "Renamed" }],
    ["change-password", { currentPassword: demoPassword, newPassword: "another-long-password" }],
    ["change-email", { newEmail: "other@example.com" }],
    ["delete-user", { password: demoPassword }],
    ["revoke-other-sessions", {}],
    ["revoke-sessions", {}],
  ];
  for (const [path, data] of attempts) {
    expect([path, (await page.request.post(`/api/auth/${path}`, { headers, data })).status()]).toEqual([path, 404]);
  }
  expect((await page.request.get("/api/auth/list-sessions")).status()).toBe(404);
  await page.goto("/");
  await expect(page.getByText("Viktor Viewer (viewer)")).toBeVisible();
});

test("nobody can sign up or make themselves an editor through the auth API", async ({ page, baseURL }) => {
  await as(page, "viewer");
  const headers = { origin: baseURL! };
  const update = await page.request.post("/api/auth/update-user", { headers, data: { role: "editor" } });
  expect(update.status()).toBe(404);
  const signUp = await page.request.post("/api/auth/sign-up/email", { headers, data: { name: "X", email: "x@example.com", password: "long-password", role: "editor" } });
  expect(signUp.status()).toBe(400);
  await page.goto("/");
  await expect(page.getByText("Viktor Viewer (viewer)")).toBeVisible();
});

test("an editor adds a draft, publishes it, and a viewer then sees it", async ({ page, browser }) => {
  const viewer = await browser.newPage();
  await as(viewer, "viewer");
  await as(page, "editor");

  await fillNew(page, "SEN-1001");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("This part number is already in the catalogue.")).toBeVisible();
  await expect(page.getByLabel("Name")).toHaveValue("Humidity sensor H1");

  await page.getByLabel("Part number").fill("SEN-1004");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(rows(page).filter({ hasText: "SEN-1004" })).toContainText("draft");
  await viewer.reload();
  await expect(rows(viewer).filter({ hasText: "SEN-1004" })).toHaveCount(0);

  await page.getByRole("link", { name: "Humidity sensor H1" }).click();
  // The catalogue has a "Status" filter too, so wait for the edit page.
  await expect(page.getByRole("heading", { name: "Humidity sensor H1" })).toBeVisible();
  await page.getByLabel("Status").selectOption("published");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(rows(page).filter({ hasText: "SEN-1004" })).toContainText("published");
  await viewer.reload();
  await expect(rows(viewer).filter({ hasText: "SEN-1004" })).toHaveCount(1);
  await viewer.close();
});

test("an editor deletes a draft", async ({ page }) => {
  await as(page, "editor");
  await page.getByRole("link", { name: "Step-up converter 5-24" }).click();
  await page.getByRole("button", { name: "Delete this draft" }).click();
  await expect(page.getByRole("heading", { name: "Components", exact: true })).toBeVisible();
  await expect(page.getByText("CNV-2002")).toHaveCount(0);
});

test("search, filter and comparison work together", async ({ page }) => {
  await as(page, "viewer");
  await page.getByLabel("Search").fill("%");
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page.getByText("No components match.")).toBeVisible();
  await page.getByLabel("Search").fill("OUTPUT");
  await page.getByLabel("Category").selectOption("sensor");
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(rows(page)).toHaveCount(2);
  await page.getByLabel("Compare Temperature sensor T10").check();
  await page.getByLabel("Compare Pressure sensor P25").check();
  await page.getByRole("button", { name: "Compare selected" }).click();
  await expect(page.getByRole("row", { name: "Maximum current 5 mA 12 mA" })).toBeVisible();
});

test("the pages have no automatically detectable WCAG 2.2 AA faults", async ({ page }) => {
  const check = async () => {
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map((v) => `${page.url()} ${v.id}`)).toEqual([]);
  };
  await page.goto("/sign-in");
  await check();
  await as(page, "editor");
  await check();
  await page.goto("/components/new");
  await check();
  await page.goto("/");
  await page.getByRole("checkbox").nth(0).check();
  await page.getByRole("checkbox").nth(1).check();
  await page.getByRole("button", { name: "Compare selected" }).click();
  await expect(page.getByRole("heading", { name: "Compare components" })).toBeVisible();
  await check();
});
