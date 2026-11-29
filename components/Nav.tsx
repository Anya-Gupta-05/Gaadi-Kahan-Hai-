"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", en: "Console", hi: "कंसोल" },
  { href: "/track", en: "Track", hi: "ट्रैक" },
  { href: "/bills", en: "Bills", hi: "बिल" },
  { href: "/simulator", en: "Simulator", hi: "चैट" },
  { href: "/customers", en: "Customers", hi: "ग्राहक" },
];

export function Nav() {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="flex gap-1 overflow-x-auto">
      {LINKS.map((l) => {
        const active = l.href === "/" ? path === "/" : path.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-11 shrink-0 flex-col items-center justify-center rounded-lg px-3 py-1 leading-tight ${
              active ? "bg-emerald-700 text-white" : "text-stone-700 hover:bg-stone-200"
            }`}
          >
            <span className="font-semibold">{l.en}</span>
            <span className="text-sm opacity-80">{l.hi}</span>
          </Link>
        );
      })}
    </nav>
  );
}
