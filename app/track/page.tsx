import { TrackBoard } from "@/components/TrackBoard";
import { PageTitle } from "@/components/ui/PageTitle";

export const metadata = { title: "Trucks · Gaadi Kahan Hai?" };

export default function TrackPage() {
  return (
    <div className="flex flex-col gap-4">
      <PageTitle k="track.title" />
      <TrackBoard />
    </div>
  );
}
