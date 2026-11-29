import { TrackBoard } from "@/components/TrackBoard";

export const metadata = { title: "Track · Gaadi Kahan Hai?" };

export default function TrackPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">गाड़ियाँ कहाँ हैं · Track</h1>
      <TrackBoard />
    </div>
  );
}
