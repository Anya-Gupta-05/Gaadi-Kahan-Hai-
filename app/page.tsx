// Placeholder Owner Console (Phase 0). Proves the server, database and seed data work with no
// keys. Phase 3 replaces it with the real console (command box, cards, alerts).
import { getCapabilities } from "@/lib/config";
import { getDb, getTableCounts } from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function loadStatus(): { counts: Record<string, number> } | { error: string } {
  try {
    return { counts: getTableCounts(getDb()) };
  } catch (err) {
    console.error("Owner Console: database not ready", err);
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

const COUNT_LABELS: [key: string, en: string, hi: string][] = [
  ["customers", "Customers", "ग्राहक"],
  ["sites", "Sites", "साइट"],
  ["drivers", "Drivers", "ड्राइवर"],
  ["trucks", "Trucks", "गाड़ियाँ"],
  ["materials", "Materials", "माल"],
  ["trips", "Trips", "ट्रिप"],
];

export default function OwnerConsole() {
  const caps = getCapabilities();
  const status = loadStatus();

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 p-4 sm:p-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-bold sm:text-4xl">Gaadi Kahan Hai?</h1>
        <p className="text-lg text-zinc-600 dark:text-zinc-400">गाड़ी कहाँ है? — Owner Console</p>
      </header>

      <section aria-label="Status" className="flex flex-wrap gap-2 text-sm">
        <span className="rounded-full bg-zinc-100 px-3 py-1 dark:bg-zinc-800">Voice: Wispr Flow app / browser</span>
        <span className="rounded-full bg-zinc-100 px-3 py-1 dark:bg-zinc-800">
          Parser: {caps.parser === "RULES" ? "offline rules" : "AI + rules"}
        </span>
        <span className="rounded-full bg-zinc-100 px-3 py-1 dark:bg-zinc-800">Voice output: browser</span>
      </section>

      <section className="rounded-2xl border border-zinc-200 p-5 dark:border-zinc-800">
        <h2 className="mb-1 text-xl font-semibold">Foundation ready — Phase 0</h2>
        <p className="mb-4 text-zinc-600 dark:text-zinc-400">
          बोलिए या लिखिए — the command box arrives in a later phase. Sample data is loaded:
        </p>
        {"error" in status ? (
          <p role="alert" className="text-red-600">
            Database not ready: {status.error}
          </p>
        ) : (
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {COUNT_LABELS.map(([key, en, hi]) => (
              <div key={key} className="rounded-xl bg-zinc-50 p-3 dark:bg-zinc-900">
                <dt className="text-sm text-zinc-500">
                  {hi} · {en}
                </dt>
                <dd className="text-2xl font-semibold">{status.counts[key] ?? 0}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>
    </main>
  );
}
