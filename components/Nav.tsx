"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLang } from "@/lib/i18n";
import type { StringKey } from "@/lib/i18n/strings";
import { Icon, type IconName } from "./ui/Icon";

const LINKS: { href: string; key: StringKey; icon: IconName }[] = [
  { href: "/", key: "nav.console", icon: "console" },
  { href: "/track", key: "nav.track", icon: "truck" },
  { href: "/bills", key: "nav.bills", icon: "receipt" },
  { href: "/simulator", key: "nav.chats", icon: "chat" },
  { href: "/customers", key: "nav.customers", icon: "users" },
];

const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));

/** Top tabs on wide screens. */
export function Nav() {
  const path = usePathname();
  const { t } = useLang();
  return (
    <nav aria-label={t("nav.label")} className="hidden items-center gap-1 md:flex">
      {LINKS.map((l) => {
        const active = isActive(path, l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={`relative flex min-h-11 items-center rounded-lg px-3 font-semibold ${active ? "bg-white/15 text-white after:absolute after:inset-x-3 after:-bottom-[0.6rem] after:h-1 after:rounded-full after:bg-truck" : "text-white/75 hover:bg-white/10 hover:text-white"}`}
          >
            {t(l.key)}
          </Link>
        );
      })}
    </nav>
  );
}

/** Bottom tab bar on phones — thumb reach, like the apps owners already use. */
export function BottomNav() {
  const path = usePathname();
  const { t } = useLang();
  return (
    <nav aria-label={t("nav.label")} className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
      <ul className="grid grid-cols-5">
        {LINKS.map((l) => {
          const active = isActive(path, l.href);
          return (
            <li key={l.href}>
              <Link
                href={l.href}
                aria-current={active ? "page" : undefined}
                className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-semibold ${active ? "text-slate before:absolute before:inset-x-4 before:top-0 before:h-1 before:rounded-b-full before:bg-truck" : "text-muted"}`}
              >
                <Icon name={l.icon} className="h-6 w-6" />
                {t(l.key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
