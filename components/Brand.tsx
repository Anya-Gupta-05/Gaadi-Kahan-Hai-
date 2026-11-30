"use client";

import { useLang } from "@/lib/i18n";
import { Icon } from "./ui/Icon";

/** Logo mark (highway-green sign with a truck) and the name, on the slate header bar. */
export function Brand() {
  const { t } = useLang();
  return (
    <span className="flex items-center gap-2">
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-road text-white ring-2 ring-white/25">
        <Icon name="truck" className="h-5 w-5" />
      </span>
      <span className="hidden font-display text-xl leading-none font-bold text-white min-[400px]:inline">{t("app.name")}</span>
    </span>
  );
}
