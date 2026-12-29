import type { Metadata } from "next";
import Link from "next/link";
import type { Component } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getComponents } from "@/lib/catalogue";

export const metadata: Metadata = { title: "Compare" };

const properties: [string, (c: Component) => string][] = [
  ["Part number", (c) => c.partNumber],
  ["Category", (c) => c.category],
  ["Supply voltage", (c) => `${c.supplyVoltage} V`],
  ["Maximum current", (c) => `${c.maxCurrentMa} mA`],
  ["Description", (c) => c.description],
];

export default async function ComparePage({ searchParams }: { searchParams: Promise<{ id?: string | string[] }> }) {
  const user = await requireUser();
  const rows = await getComponents(user.id, [(await searchParams).id ?? []].flat());
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold">Compare components</h1>
      {rows.length < 2 ? <p>Select at least two components in the catalogue.</p> : (
        <div className="overflow-x-auto rounded border border-line bg-white" tabIndex={0} role="region" aria-label="Comparison table">
          <table className="w-full text-left align-top">
            <thead className="border-b border-line"><tr><th className="p-3 text-sm text-quiet">Property</th>{rows.map((c) => <th className="p-3" key={c.id}>{c.name}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">
              {properties.map(([label, value]) => (
                <tr key={label}><th className="p-3 text-sm font-medium text-quiet">{label}</th>{rows.map((c) => <td className="p-3" key={c.id}>{value(c)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-6"><Link className="text-accent underline" href="/">Back to the catalogue</Link></p>
    </>
  );
}
