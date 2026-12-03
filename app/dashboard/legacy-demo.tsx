"use client";
import { useState } from "react";
import dynamic from "next/dynamic";

const BillsDemo = dynamic(() => import("./bills-demo"), {
  ssr: false,
  loading: () => <p role="status" className="py-4 text-sm text-slate-600">Memuatkan demo…</p>,
});

export default function LegacyDemo() {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  return <section className="zaimu-card mt-6 p-5">
    <button type="button" className="min-h-11 font-semibold" aria-expanded={open} aria-controls="legacy-demo-content" onClick={() => { setLoaded(true); setOpen(!open); }}>
      {open ? "Tutup" : "Buka"} legacy bills demo (internal testing)
    </button>
    <div id="legacy-demo-content" hidden={!open}>{loaded && <BillsDemo />}</div>
  </section>;
}
