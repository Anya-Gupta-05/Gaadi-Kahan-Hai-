import { Simulator } from "@/components/Simulator";
import { PageTitle } from "@/components/ui/PageTitle";

export const metadata = { title: "Chats · Gaadi Kahan Hai?" };

export default function SimulatorPage() {
  return (
    <div className="flex flex-col gap-4">
      <PageTitle k="chats.title" intro="chats.intro" />
      <Simulator />
    </div>
  );
}
