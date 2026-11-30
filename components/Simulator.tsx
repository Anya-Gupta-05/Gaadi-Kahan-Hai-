"use client";

import { useEffect, useState } from "react";
import { activeChats, buildChats, markSeen, useSeen } from "@/lib/client/chats";
import { usePollingState } from "@/lib/client/StateProvider";
import { useLang } from "@/lib/i18n";
import { CHAT_ROLES } from "@/lib/types";
import { ChatRows } from "./chat/ChatList";
import { ChatView } from "./chat/ChatView";
import { TripControls } from "./TripControls";
import { Icon } from "./ui/Icon";

/**
 * WhatsApp-style simulator of every contact (CLAUDE.md section 14.4), in two panes: the chat list
 * on the left (chats with messages on top, everyone else folded by role) and the open chat on the
 * right. On phones it is one pane at a time.
 */
export function Simulator() {
  const { data, refresh } = usePollingState();
  const { t } = useLang();
  const seen = useSeen();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const items = buildChats(data, seen);
  const recent = activeChats(items);
  const idle = items.filter((c) => !c.last);
  const open = items.find((c) => c.key === openKey) ?? null;
  const openLast = open?.last?.createdAt;

  useEffect(() => {
    if (openKey) markSeen(openKey, openLast);
  }, [openKey, openLast]);

  if (!data) return <p className="text-muted">{t("common.loading")}</p>;

  return (
    <div className="flex flex-col gap-3">
      <TripControls trips={data.trips} onChanged={() => void refresh()} onOpenChat={setOpenKey} />
      <div className="grid overflow-hidden rounded-2xl border border-line bg-card md:h-[calc(100vh-12rem)] md:min-h-[32rem] md:grid-cols-[minmax(280px,22rem)_1fr]">
        <div className={`min-h-0 overflow-y-auto border-line md:border-r ${open ? "hidden md:block" : ""}`}>
          {recent.length > 0 && (
            <>
              <p className="bg-surface px-3 py-1.5 text-sm font-semibold text-muted">{t("chats.recent")}</p>
              <ChatRows items={recent} selected={openKey} onSelect={setOpenKey} />
            </>
          )}
          <p className="bg-surface px-3 py-1.5 text-sm font-semibold text-muted">{t("chats.others")}</p>
          {CHAT_ROLES.map((role) => {
            const group = idle.filter((c) => c.contact.role === role);
            if (!group.length) return null;
            return (
              <details key={role} className="group border-t border-line first-of-type:border-t-0" open={recent.length === 0 && role === "DRIVER"}>
                <summary className="flex min-h-12 cursor-pointer items-center gap-2 px-3 font-semibold">
                  <Icon name="chevron" className="h-4 w-4 text-muted transition-transform group-open:rotate-90" />
                  {t(`roles.${role}`)}
                  <span className="ml-auto rounded-full bg-surface px-2 text-sm text-muted">{group.length}</span>
                </summary>
                <ChatRows items={group} selected={openKey} onSelect={setOpenKey} />
              </details>
            );
          })}
        </div>

        <div className={`min-h-0 ${open ? "" : "hidden md:flex"}`}>
          {open ? (
            <div className="flex h-full min-h-[70vh] w-full flex-col md:min-h-0">
              <ChatView contact={open.contact} messages={open.messages} onBack={() => setOpenKey(null)} onSent={() => refresh()} tall />
            </div>
          ) : (
            <div className="flex w-full flex-col items-center justify-center gap-2 bg-chat-bg p-8 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-card text-road">
                <Icon name="chat" className="h-7 w-7" />
              </span>
              <p className="font-display text-xl font-bold">{t("chats.pick")}</p>
              <p className="max-w-sm text-muted">{t("chats.pickHint")}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
