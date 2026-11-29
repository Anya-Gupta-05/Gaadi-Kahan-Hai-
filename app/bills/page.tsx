import { BillsBoard } from "@/components/BillsBoard";

export const metadata = { title: "Bills · Gaadi Kahan Hai?" };

export default function BillsPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">बिल · Bills</h1>
      <BillsBoard />
    </div>
  );
}
