import { Simulator } from "@/components/Simulator";

export const metadata = { title: "Simulator · Gaadi Kahan Hai?" };

export default function SimulatorPage() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <h1 className="text-2xl font-bold">WhatsApp सिम्युलेटर · Simulator</h1>
      <p className="text-stone-600">Every contact&apos;s chat. Reply as the driver, receiver, weighbridge operator or customer — type or dictate.</p>
      <Simulator />
    </div>
  );
}
