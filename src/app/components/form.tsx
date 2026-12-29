"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { Component } from "@/db/schema";
import { deleteDraft, saveComponent } from "../actions";

const categories = ["sensor", "converter", "connector", "microcontroller"] satisfies Component["category"][];

export function ComponentForm({ component }: { component?: Component }) {
  const [state, action, pending] = useActionState(saveComponent.bind(null, component?.id ?? null), {});
  const input = (name: keyof Component, label: string, more: React.InputHTMLAttributes<HTMLInputElement> = {}) => {
    const problem = state.fields?.[name]?.[0];
    return (
      <div className="space-y-1">
        <label htmlFor={name}>{label}</label>
        <input className="field" id={name} name={name} required defaultValue={component ? String(component[name]) : ""} aria-invalid={!!problem} aria-describedby={problem ? `${name}-problem` : undefined} {...more} />
        {problem && <p id={`${name}-problem`} className="text-red-800">{problem}</p>}
      </div>
    );
  };
  return (
    // onReset: React clears a form after its action; keep what was typed when something is wrong.
    <form action={action} onReset={(e) => e.preventDefault()} className="max-w-xl space-y-4">
      {input("partNumber", "Part number")}
      {input("name", "Name")}
      <label className="block space-y-1"><span>Category</span>
        <select className="field" name="category" defaultValue={component?.category}>{categories.map((c) => <option key={c}>{c}</option>)}</select>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        {input("supplyVoltage", "Supply voltage (V)", { inputMode: "decimal" })}
        {input("maxCurrentMa", "Maximum current (mA)", { inputMode: "numeric" })}
      </div>
      <label className="block space-y-1"><span>Description</span><textarea className="field" name="description" rows={3} defaultValue={component?.description} /></label>
      <label className="block space-y-1"><span>Status</span>
        <select className="field" name="status" defaultValue={component?.status ?? "draft"}><option>draft</option><option>published</option></select>
      </label>
      <p role="alert" className="text-red-800">{state.message}</p>
      <div className="flex gap-3"><button className="button-main" disabled={pending}>Save</button><Link className="button" href="/">Cancel</Link></div>
    </form>
  );
}

export function DeleteDraft({ id }: { id: string }) {
  const [state, action, pending] = useActionState(deleteDraft.bind(null, id), {});
  return (
    <form action={action} className="mt-10 border-t border-line pt-6">
      <button className="button" disabled={pending}>Delete this draft</button>
      <p role="alert" className="mt-2 text-red-800">{state.message}</p>
    </form>
  );
}
