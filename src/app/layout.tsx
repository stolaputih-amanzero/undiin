import type { Metadata } from "next";
import { Providers } from "./providers";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Undiin — Sistem Kupon Undian Berhadiah",
    template: "%s · Undiin",
  },
  description:
    "Sistem kupon undian berhadiah yang transparan, fleksibel, dan dapat diaudit.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
