"use client";

import { useState } from "react";

interface Mem { ok: boolean; text: string; lines: string[]; error?: string }

/** "What do you remember?" for one customer. Calls context() through /api/memory. */
export function MemoryPanel({ customerId, customerName }: { customerId: string; customerName: string }) {
  const [open, setOpen] = useState(false);
  const [mem, setMem] = useState<Mem | null>(null);
  const [loading, setLoading] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch(`/api/memory?customerId=${encodeURIComponent(customerId)}`, { cache: "no-store" });
      setMem((await res.json()) as Mem);
    } catch {
      setMem({ ok: false, text: "", lines: [], error: "Could not reach the server." });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="rounded border border-stamp/40 bg-white">
      <button
        className="flex w-full items-center justify-between px-3 py-2 text-left font-medium text-stamp"
        aria-expanded={open}
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void load();
        }}
      >
        What do you remember about {customerName}?
        <span aria-hidden>{open ? "−" : "+"}</span>
      </button>
      {open && (
        <div className="border-t border-stamp/20 px-3 py-3 text-sm">
          {loading && <p className="text-ink/60">Asking Geniffy…</p>}
          {!loading && mem?.error && <p className="text-due">{mem.error}</p>}
          {!loading && mem && !mem.error && (
            mem.lines.length ? (
              <ul className="space-y-2">
                {mem.lines.map((l, i) => (
                  <li key={i} className="border-l-2 border-stamp pl-2 leading-snug">{l}</li>
                ))}
              </ul>
            ) : (
              <p>Nothing is known about this customer yet.</p>
            )
          )}
          {!loading && (
            <button onClick={() => void load()} className="mt-3 rounded border border-rule px-2 py-1 text-xs hover:bg-paper">
              Refresh
            </button>
          )}
          <p className="mt-2 text-xs text-ink/60">New notes can take up to a minute to appear while Geniffy learns them.</p>
        </div>
      )}
    </div>
  );
}
