import Link from "next/link";
import { componentCategory, componentStatus } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { listComponents } from "@/lib/catalogue";
import { filterSchema } from "@/lib/find-page";
import { signOut } from "./actions";

export default async function CataloguePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const filters = filterSchema.parse(await searchParams);
  const { rows, next } = await listComponents(user.id, filters);
  const { after, ...kept } = filters;
  const link = (more: Record<string, string>) => `/?${new URLSearchParams(Object.entries({ ...kept, ...more }).filter((e): e is [string, string] => !!e[1]))}`;
  // Decides which controls to show. What the user may do is decided in the database.
  const isEditor = user.role === "editor";

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Components</h1>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-quiet">{user.name} ({user.role})</span>
          {isEditor && <Link className="button-main" href="/components/new">Add component</Link>}
          <form action={signOut}><button className="button">Sign out</button></form>
        </div>
      </div>

      <form className="mb-6 flex flex-wrap items-end gap-3" role="search">
        <label className="min-w-56 flex-1 space-y-1"><span>Search</span><input className="field" name="q" type="search" defaultValue={filters.q} /></label>
        <label className="space-y-1"><span>Category</span>
          <select className="field" name="category" defaultValue={filters.category ?? ""}>
            <option value="">All</option>
            {componentCategory.enumValues.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        {isEditor && (
          <label className="space-y-1"><span>Status</span>
            <select className="field" name="status" defaultValue={filters.status ?? ""}>
              <option value="">All</option>
              {componentStatus.enumValues.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
        )}
        <button className="button">Filter</button>
      </form>

      {rows.length === 0 ? (
        <p>No components match. <Link className="text-accent underline" href="/">Show all</Link></p>
      ) : (
        <form action="/compare">
          <div className="overflow-x-auto rounded border border-line bg-white" tabIndex={0} role="region" aria-label="Component table">
            <table className="w-full text-left">
              <thead className="border-b border-line text-sm text-quiet">
                <tr>
                  <th className="p-3">Compare</th><th className="p-3">Part number</th><th className="p-3">Name</th><th className="p-3">Category</th>
                  <th className="p-3 text-right">Supply</th><th className="p-3 text-right">Max. current</th>{isEditor && <th className="p-3">Status</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((c) => (
                  <tr key={c.id}>
                    <td className="p-3"><input className="size-5" type="checkbox" name="id" value={c.id} aria-label={`Compare ${c.name}`} /></td>
                    <td className="p-3 font-mono text-sm whitespace-nowrap">{c.partNumber}</td>
                    <td className="p-3">{isEditor ? <Link className="text-accent underline" href={`/components/${c.id}`}>{c.name}</Link> : c.name}<div className="text-sm text-quiet">{c.description}</div></td>
                    <td className="p-3">{c.category}</td>
                    <td className="p-3 text-right tabular-nums whitespace-nowrap">{c.supplyVoltage} V</td>
                    <td className="p-3 text-right tabular-nums whitespace-nowrap">{c.maxCurrentMa} mA</td>
                    {isEditor && <td className="p-3">{c.status}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button className="button mt-4">Compare selected</button>
        </form>
      )}
      {(after || next) && (
        <nav aria-label="Pages" className="mt-6 flex gap-3">
          {after && <Link className="button" href={link({})}>First page</Link>}
          {next && <Link className="button" href={link({ after: next })}>Next page</Link>}
        </nav>
      )}
    </>
  );
}
