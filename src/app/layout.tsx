import type { Metadata } from "next";
import {
  JetBrains_Mono,
  Outfit,
  Plus_Jakarta_Sans,
} from "next/font/google";
import { auth } from "@/auth";
import { Providers } from "./providers";
import "./globals.css";

const fontSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-sans-loaded",
  display: "swap",
});

const fontDisplay = Outfit({
  subsets: ["latin"],
  weight: ["600", "700", "800", "900"],
  variable: "--font-display-loaded",
  display: "swap",
});

const fontMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-mono-loaded",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Undiin — Platform Undian Berhadiah Teraudit",
    template: "%s · Undiin",
  },
  description:
    "Platform manajemen acara dan pengundian berhadiah langsung yang transparan, terverifikasi server, dan siap diaudit.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Undiin",
  },
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const session = await auth();

  return (
    <html
      className={`${fontSans.variable} ${fontDisplay.variable} ${fontMono.variable}`}
      lang="id"
    >
      <body>
        <Providers session={session}>{children}</Providers>
      </body>
    </html>
  );
}
