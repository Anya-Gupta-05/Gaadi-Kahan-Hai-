import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Noto_Sans_Devanagari } from "next/font/google";
import { Nav } from "@/components/Nav";
import { StatusBar } from "@/components/StatusBar";
import { StateProvider } from "@/lib/client/StateProvider";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const devanagari = Noto_Sans_Devanagari({ variable: "--font-devanagari", subsets: ["devanagari"], weight: ["400", "600", "700"] });

export const metadata: Metadata = {
  title: "Gaadi Kahan Hai? · गाड़ी कहाँ है?",
  description: "Voice-first dispatch for construction-material businesses — speak with Wispr Flow",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${devanagari.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <StateProvider>
          <header className="z-10 border-b border-stone-300 bg-stone-100/95 backdrop-blur md:sticky md:top-0">
            <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-1 px-3 pt-2 sm:px-6">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <p className="text-xl font-extrabold text-emerald-800">
                  Gaadi Kahan Hai? <span className="font-semibold text-stone-600">· गाड़ी कहाँ है?</span>
                </p>
                <Nav />
              </div>
              <StatusBar />
            </div>
          </header>
          <main className="mx-auto w-full max-w-[1600px] flex-1 px-3 py-4 sm:px-6">{children}</main>
        </StateProvider>
      </body>
    </html>
  );
}
