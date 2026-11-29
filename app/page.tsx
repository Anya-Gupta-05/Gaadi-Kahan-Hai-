import { OwnerConsole } from "@/components/OwnerConsole";
import { Simulator } from "@/components/Simulator";

/** Owner Console — the first screen judges see. On wide screens the Simulator sits on the right (for the demo video). */
export default function Home() {
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-bold">
          सेठ जी का कंसोल · Owner Console
        </h1>
        <OwnerConsole />
      </div>
      <aside className="hidden xl:block" aria-label="WhatsApp simulator">
        <div className="sticky top-40 max-h-[calc(100vh-11rem)] overflow-y-auto rounded-2xl border border-stone-300 bg-stone-50 p-4">
          <Simulator compact />
        </div>
      </aside>
    </div>
  );
}
