import type { Metadata } from "next";
import Link from "next/link";
import { DEMO } from "@/lib/demo";
import "./globals.css";

export const metadata: Metadata = { title: { default: "Component catalogue", template: "%s · Component catalogue" } };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-paper text-ink">
        <header className="border-b border-line bg-white">
          <div className="mx-auto max-w-5xl px-4 py-4">
            <Link href="/" className="text-lg font-semibold">Component catalogue</Link>
          </div>
        </header>
        {DEMO && (
          <p className="border-b border-line bg-[#fff8e1] px-4 py-2 text-center text-sm">
            Demo with invented data. The catalogue returns to its starting state every 30 minutes, so enter nothing private.{" "}
            <a className="underline" href="https://github.com/bok1c4/component-catalogue">How it works</a>
          </p>
        )}
        <main className="mx-auto max-w-5xl px-4 py-8">{children}</main>
      </body>
    </html>
  );
}
