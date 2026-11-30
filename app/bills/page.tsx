import { BillsBoard } from "@/components/BillsBoard";
import { PageTitle } from "@/components/ui/PageTitle";

export const metadata = { title: "Bills · Gaadi Kahan Hai?" };

export default function BillsPage() {
  return (
    <div className="flex flex-col gap-4">
      <PageTitle k="bills.title" />
      <BillsBoard />
    </div>
  );
}
