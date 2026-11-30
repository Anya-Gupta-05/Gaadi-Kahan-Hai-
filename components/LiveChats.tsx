"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { activeChats, buildChats, markSeen, useSeen } from "@/lib/client/chats";
import { usePollingState } from "@/lib/client/StateProvider";
import { useLang } from "@/lib/i18n";
import { ChatRows } from "./chat/ChatList";
import { ChatView } from "./chat/ChatView";

/**
 * Console side panel: only the chats that received messages, newest first, so the owner sees
 * each WhatsApp go out right after confirming. A chat opens in place; "All contacts" goes to the
 * full Chats screen.
 */
export function LiveChats() {
  const { data, refresh } = usePollingState();
  const { t } = useLang();
  const seen = useSeen();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const items = buildChats(data, seen);
  const active = activeChats(items);
  const open = items.find((c) => c.key === openKey) ?? null;
  const openLast = open?.last?.createdAt;

  // The open chat is read up to its newest message.
  useEffect(() => {
    if (openKey) markSeen(openKey, openLast);
  }, [openKey, openLast]);

  return (
    <section aria-labelledby="live-h" className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-sm lg:flex-1">
      {open ? (
        <ChatView contact={open.contact} messages={open.messages} onBack={() => setOpenKey(null)} onSent={() => refresh()} />
      ) : (
        <>
          <div className="border-b border-line bg-road-tint px-4 py-3">
            <h2 id="live-h" className="flex items-center gap-2 font-display text-xl font-bold">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-road opacity-50" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-road" />
              </span>
              {t("live.title")}
            </h2>
            <p className="text-sm text-muted">{t("live.subtitle")}</p>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {!data ? (
              <p className="px-4 py-3 text-muted">{t("common.loading")}</p>
            ) : active.length === 0 ? (
              <p className="px-4 py-6 text-muted">{t("live.empty")}</p>
            ) : (
              <ChatRows items={active} onSelect={setOpenKey} />
            )}
          </div>
          <Link href="/simulator" className="border-t border-line px-4 py-3 text-center font-semibold text-road hover:bg-surface">
            {t("live.all")}
          </Link>
        </>
      )}
    </section>
  );
}
