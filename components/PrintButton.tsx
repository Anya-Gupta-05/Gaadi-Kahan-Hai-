"use client";

import { Icon } from "./ui/Icon";

/** Opens the browser's print dialog (print / save as PDF). Hidden on paper. */
export function PrintButton({ label, pdfHref, pdfLabel }: { label: string; pdfHref: string; pdfLabel: string }) {
  return (
    <div className="flex flex-wrap gap-2 print:hidden">
      <button type="button" onClick={() => window.print()} className="flex min-h-11 items-center gap-2 rounded-xl bg-road px-4 font-bold text-white hover:bg-road-dark">
        <Icon name="doc" className="h-5 w-5" />
        {label}
      </button>
      <a href={pdfHref} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-2 rounded-xl border-2 border-line bg-card px-4 font-semibold hover:border-ink">
        {pdfLabel}
      </a>
    </div>
  );
}
