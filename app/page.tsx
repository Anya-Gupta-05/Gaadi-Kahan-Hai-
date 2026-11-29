// Placeholder home page from project setup. Phase 0 replaces it with the Owner Console.
// Rendered per request so the Node version shown is the one actually serving the app.
export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <h1 className="text-4xl font-bold">Gaadi Kahan Hai?</h1>
      <p className="text-xl">Setup OK — Phase 0 next</p>
      <p className="text-sm text-zinc-500">Node {process.version}</p>
    </main>
  );
}
