import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getComponents } from "@/lib/catalogue";
import { ComponentForm, DeleteDraft } from "../form";

export const metadata: Metadata = { title: "Edit component" };

export default async function EditComponentPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const [component] = await getComponents(user.id, [(await params).id]);
  if (!component) notFound(); // also when it exists but this user may not see it
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold">{component.name}</h1>
      <ComponentForm component={component} />
      {component.status === "draft" && <DeleteDraft id={component.id} />}
    </>
  );
}
