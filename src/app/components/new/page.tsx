import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { ComponentForm } from "../form";

export const metadata: Metadata = { title: "Add component" };

export default async function NewComponentPage() {
  await requireUser();
  return (<><h1 className="mb-6 text-2xl font-semibold">Add component</h1><ComponentForm /></>);
}
