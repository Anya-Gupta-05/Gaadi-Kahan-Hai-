import { CustomersManager } from "@/components/CustomersManager";
import { PageTitle } from "@/components/ui/PageTitle";
import { getCatalog, getDb, listCustomersWithSites } from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const metadata = { title: "Customers · Gaadi Kahan Hai?" };

export default function CustomersPage() {
  const db = getDb();
  const catalog = getCatalog(db);
  return (
    <div className="flex flex-col gap-4">
      <PageTitle k="cust.title" />
      <CustomersManager initial={listCustomersWithSites(db)} weighbridges={catalog.weighbridges} routes={catalog.routes} />
    </div>
  );
}
