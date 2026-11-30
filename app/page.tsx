import { LiveChats } from "@/components/LiveChats";
import { AlertsPanel, OwnerConsole } from "@/components/OwnerConsole";
import { PageTitle } from "@/components/ui/PageTitle";

/**
 * Owner Console — the first screen judges see. Left: the four steps, the command box, the
 * confirm card and the active trucks. Right (below on phones): alerts and the live WhatsApp chats.
 */
export default function Home() {
  return (
    <div className="flex flex-col gap-5">
      <PageTitle k="console.title" />
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(320px,26rem)]">
        <OwnerConsole />
        <aside className="flex flex-col gap-4 lg:sticky lg:top-20 lg:h-[calc(100vh-6rem)]">
          <AlertsPanel />
          <LiveChats />
        </aside>
      </div>
    </div>
  );
}
