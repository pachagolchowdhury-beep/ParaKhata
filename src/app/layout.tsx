import type { Metadata } from "next";
import Link from "next/link";
import { memoryEnabled } from "@/lib/memory";
import "./globals.css";

export const metadata: Metadata = {
  title: "ParaKhata 24/7",
  description: "Memory-backed khata and late-night order desk for a neighbourhood store.",
};
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const on = memoryEnabled();
  return (
    <html lang="en">
      <body className="min-h-screen">
        {!on && (
          <div role="alert" className="bg-turmeric/15 border-b border-turmeric px-4 py-2 text-sm">
            <strong>Memory is switched off.</strong> Add <code className="rounded bg-white/70 px-1">GENIFFY_API_KEY</code> to{" "}
            <code className="rounded bg-white/70 px-1">.env.local</code> and restart. Orders and dues still work, but nothing is
            recalled or saved to Geniffy.
          </div>
        )}
        <header className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-rule bg-white px-4 py-3">
          <Link href="/" className="font-serif text-xl font-semibold tracking-tight">
            ParaKhata <span className="text-stamp">24/7</span>
          </Link>
          <nav className="flex gap-4 text-sm" aria-label="Main">
            <Link href="/" className="hover:underline">Order desk</Link>
            <Link href="/khata" className="hover:underline">Customer khata</Link>
            <Link href="/store" className="hover:underline">Storefront</Link>
          </nav>
          <span className="ml-auto text-sm text-ink/70">ParaKhata Demo Store · open 7 AM to 2 AM</span>
        </header>
        {children}
      </body>
    </html>
  );
}
