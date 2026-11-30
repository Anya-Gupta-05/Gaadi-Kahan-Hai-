"use client";

import { useLang } from "@/lib/i18n";

const SIZES = {
  sm: { box: "text-sm", strip: "w-3 text-[0.4rem]", pad: "px-1.5 py-0.5" },
  md: { box: "text-base", strip: "w-3.5 text-[0.45rem]", pad: "px-2 py-0.5" },
  lg: { box: "text-xl", strip: "w-4 text-[0.5rem]", pad: "px-2.5 py-1" },
} as const;

/**
 * A truck number drawn like an Indian high-security number plate: white plate, black border,
 * blue IND strip. It is how an owner recognises a truck at a glance.
 */
export function Plate({ display, size = "md" }: { display: string | null | undefined; size?: keyof typeof SIZES }) {
  const { t } = useLang();
  const s = SIZES[size];
  if (!display) {
    return (
      <span className={`inline-flex items-center rounded-md border-2 border-dashed border-line font-semibold text-faint ${s.box} ${s.pad}`}>
        {t("trips.noTruck")}
      </span>
    );
  }
  return (
    <span className={`inline-flex shrink-0 items-stretch overflow-hidden rounded-md border-2 border-ink bg-white font-bold leading-tight ${s.box}`}>
      <span aria-hidden className={`flex flex-col items-center justify-end bg-plate-blue pb-0.5 font-semibold text-white ${s.strip}`}>
        IND
      </span>
      <span className={`whitespace-nowrap tracking-[0.06em] tabular-nums ${s.pad}`}>{display}</span>
    </span>
  );
}
