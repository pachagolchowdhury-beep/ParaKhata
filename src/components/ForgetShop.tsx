"use client";

import { useState } from "react";

export function ForgetShop({ phrase }: { phrase: string }) {
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    const res = await fetch("/api/forget", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirmation: text }) });
    const j = (await res.json()) as { error?: string };
    setMsg(res.ok ? { ok: true, text: "Everything Geniffy remembered about this shop is erased. The ledger is untouched." } : { ok: false, text: j.error ?? "Could not erase." });
    if (res.ok) setText("");
    setBusy(false);
  }

  return (
    <section className="rounded border border-due/50 bg-white p-4">
      <h2 className="font-serif text-lg font-semibold text-due">Erase shop memory</h2>
      <p className="mt-1 text-sm">This deletes every note Geniffy holds for this shop. The ledger in SQLite stays. It cannot be undone.</p>
      <label className="mt-3 block text-sm">
        Type <code className="rounded bg-paper px-1">{phrase}</code> to confirm
        <input value={text} onChange={(e) => setText(e.target.value)} className="mt-1 block w-full max-w-sm rounded border border-rule px-2 py-1" />
      </label>
      <button disabled={text.trim() !== phrase || busy} onClick={() => void run()} className="mt-3 rounded bg-due px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40">
        {busy ? "Erasing…" : "Erase memory"}
      </button>
      {msg && <p role="status" className={`mt-2 text-sm ${msg.ok ? "text-paid" : "text-due"}`}>{msg.text}</p>}
    </section>
  );
}
