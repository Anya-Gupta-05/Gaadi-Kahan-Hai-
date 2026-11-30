"use client";

import { useLang } from "@/lib/i18n";
import { LogoMark } from "./ui/LogoMark";

/** Logo mark (amber pin holding a truck) and the name, on the slate header bar. */
export function Brand() {
  const { t } = useLang();
  return (
    <span className="flex items-center gap-2">
      <LogoMark className="h-10 w-10 shrink-0 drop-shadow-sm" />
      <span className="hidden font-display text-xl leading-none font-bold text-white min-[400px]:inline">{t("app.name")}</span>
    </span>
  );
}
