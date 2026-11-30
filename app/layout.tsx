import type { Metadata, Viewport } from "next";
import { Baloo_2, Mukta } from "next/font/google";
import { cookies } from "next/headers";
import Link from "next/link";
import { BottomNav, Nav } from "@/components/Nav";
import { LangSwitch, OfflineBanner, SettingsMenu } from "@/components/StatusBar";
import { Brand } from "@/components/Brand";
import { StateProvider } from "@/lib/client/StateProvider";
import { LangProvider } from "@/lib/i18n";
import { htmlLang, LANG_COOKIE, parseLang } from "@/lib/i18n/shared";
import "./globals.css";

// Mukta (Ek Type) covers Latin and Devanagari in one family, so Hinglish, हिंदी and English share
// one voice. Baloo 2 is the rounded display face for headings — friendly, legible, signage-like.
const mukta = Mukta({ variable: "--font-mukta", subsets: ["latin", "devanagari"], weight: ["400", "500", "600", "700", "800"] });
const baloo = Baloo_2({ variable: "--font-baloo", subsets: ["latin", "devanagari"], weight: ["600", "700", "800"] });

export const metadata: Metadata = {
  title: "Gaadi Kahan Hai? · गाड़ी कहाँ है?",
  description: "Voice-first dispatch for construction-material businesses — speak with Wispr Flow",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#1e3a5f" };

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  return (
    <html lang={htmlLang(lang)} className={`${mukta.variable} ${baloo.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <LangProvider initial={lang}>
          <StateProvider>
            <header className="sticky top-0 z-20 bg-slate text-white shadow-md print:hidden">
              <div className="mx-auto flex h-16 w-full max-w-[1500px] items-center gap-3 px-4 sm:px-6">
                <Link href="/" className="shrink-0">
                  <Brand />
                </Link>
                <Nav />
                <div className="ml-auto flex items-center gap-1 sm:gap-2">
                  <LangSwitch />
                  <SettingsMenu />
                </div>
              </div>
              <OfflineBanner />
            </header>
            <main className="mx-auto w-full max-w-[1500px] flex-1 px-4 pt-5 pb-24 sm:px-6 md:pb-10 print:p-0">{children}</main>
            <div className="print:hidden">
              <BottomNav />
            </div>
          </StateProvider>
        </LangProvider>
      </body>
    </html>
  );
}
