import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/toast";
import { LangProvider } from "@/components/lang-provider";

const interSans = Inter({
  variable: "--font-inter-sans",
  subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

export const metadata = {
  title: {
    default: "Steel Oxide Premium 3D Assets",
    template: "%s · Steel Oxide",
  },
  description:
    "A curated personal store for production-ready 3D assets: game-ready models, props and environment kits with live 3D previews.",
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      className={`${interSans.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col text-primary">
        {/* Fixed vertical-gradient backdrop for the main content area.
            Hero (.steel-surface), navbar (bg-background/85) and the admin
            shells (bg-background) paint their own backgrounds on top, so
            only the main canvas shows this gradient — and it never moves
            while scrolling. */}
        <div className="main-bg" aria-hidden="true" />
        <LangProvider>{children}</LangProvider>
        <Toaster />
      </body>
    </html>
  );
}
