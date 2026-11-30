"use client";

import type { ChatItem } from "@/lib/client/chats";
import { fmtTime } from "@/lib/client/format";
import { useLang } from "@/lib/i18n";
import type { ChatRole, Contact } from "@/lib/types";
import { Icon, type IconName } from "../ui/Icon";

const AVATAR: Record<ChatRole, { icon: IconName; tone: string }> = {
  DRIVER: { icon: "truck", tone: "bg-road-tint text-road-dark" },
  RECEIVER_REP: { icon: "building", tone: "bg-truck-tint text-truck-ink" },
  WEIGHBRIDGE: { icon: "scale", tone: "bg-[#e3ebf7] text-plate-blue" },
  CUSTOMER_MAIN: { icon: "receipt", tone: "bg-surface text-muted" },
};

export function Avatar({ role, size = "md" }: { role: ChatRole; size?: "md" | "lg" }) {
  const a = AVATAR[role];
  return (
    <span className={`flex shrink-0 items-center justify-center rounded-full ${a.tone} ${size === "lg" ? "h-12 w-12" : "h-10 w-10"}`}>
      <Icon name={a.icon} className={size === "lg" ? "h-6 w-6" : "h-5 w-5"} />
    </span>
  );
}

/** Second line under a contact's name: drivers and customers show their role; others show their place. */
export function useContactLine() {
  const { t } = useLang();
  return (c: Contact) => (c.role === "DRIVER" || c.role === "CUSTOMER_MAIN" ? t(`role.${c.role}`) : c.subtitle);
}

/** One row per chat: avatar, name, last message (or role), time and unread count. */
export function ChatRows({ items, selected, onSelect }: { items: ChatItem[]; selected?: string | null; onSelect: (key: string) => void }) {
  const { t } = useLang();
  const line = useContactLine();
  return (
    <ul className="divide-y divide-line">
      {items.map((c) => {
        const on = c.key === selected;
        return (
          <li key={c.key}>
            <button
              type="button"
              onClick={() => onSelect(c.key)}
              aria-current={on ? "true" : undefined}
              className={`flex min-h-16 w-full items-center gap-3 px-3 py-2 text-left ${on ? "bg-road-tint" : "hover:bg-surface"}`}
            >
              <Avatar role={c.contact.role} />
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 items-baseline gap-2">
                  <span className="min-w-0 truncate font-semibold">{c.contact.name}</span>
                  {c.last && <span className="ml-auto shrink-0 text-xs text-faint">{fmtTime(c.last.createdAt)}</span>}
                </span>
                <span className="flex min-w-0 items-center gap-2">
                  <span className={`min-w-0 truncate text-sm ${c.unread ? "font-semibold text-ink" : "text-muted"}`}>
                    {c.last ? (
                      <>
                        {c.last.kind === "VOICE_NOTE" && <Icon name="speaker" className="mr-1 inline h-4 w-4 align-[-2px]" />}
                        {c.last.direction === "IN" && <Icon name="check" className="mr-1 inline h-4 w-4 align-[-2px] text-road" />}
                        {c.last.text}
                      </>
                    ) : (
                      line(c.contact)
                    )}
                  </span>
                  {c.unread > 0 && (
                    <span className="ml-auto min-w-6 shrink-0 rounded-full bg-road px-1.5 text-center text-xs leading-6 font-bold text-white" aria-label={t("chats.unread", { n: c.unread })}>
                      {c.unread}
                    </span>
                  )}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
