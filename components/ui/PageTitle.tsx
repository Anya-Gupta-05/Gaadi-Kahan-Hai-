"use client";

import type { ReactNode } from "react";
import { useLang } from "@/lib/i18n";
import type { StringKey } from "@/lib/i18n/strings";

/** Page heading in the current UI language, with an optional one-line intro. */
export function PageTitle({ k, intro, children }: { k: StringKey; intro?: StringKey; children?: ReactNode }) {
  const { t } = useLang();
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="border-l-4 border-truck pl-3 font-display text-3xl leading-tight font-bold">{t(k)}</h1>
        {intro && <p className="mt-1 max-w-2xl pl-4 text-muted">{t(intro)}</p>}
      </div>
      {children}
    </div>
  );
}

/** An empty screen is an invitation to act: say what to do and give the one button to do it. */
export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-2xl border-2 border-dashed border-line bg-card p-6">
      <p className="font-display text-xl font-bold">{title}</p>
      <p className="max-w-xl text-muted">{body}</p>
      {action}
    </div>
  );
}
