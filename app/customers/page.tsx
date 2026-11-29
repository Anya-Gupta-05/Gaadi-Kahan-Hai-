import { CustomersManager } from "@/components/CustomersManager";
import { getCatalog, getDb, listCustomersWithSites } from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const metadata = { title: "Customers · Gaadi Kahan Hai?" };

export default function CustomersPage() {
  const db = getDb();
  const catalog = getCatalog(db);
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">ग्राहक · Customers</h1>
      <CustomersManager initial={listCustomersWithSites(db)} weighbridges={catalog.weighbridges} routes={catalog.routes} />
    </div>
  );
}
