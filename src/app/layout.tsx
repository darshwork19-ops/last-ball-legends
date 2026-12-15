import type { Metadata, Viewport } from "next";
import { Bungee, Bricolage_Grotesque } from "next/font/google";
import { GAME_NAME, GAME_TAGLINE } from "@/lib/game/config";
import "./globals.css";

const display = Bungee({ variable: "--font-display", weight: "400", subsets: ["latin"] });
const body = Bricolage_Grotesque({ variable: "--font-body", subsets: ["latin"] });

export const metadata: Metadata = {
  title: GAME_NAME,
  description: GAME_TAGLINE,
  authors: [{ name: "Darsh Shah" }, { name: "Vion Dsouza" }],
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#140d26",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>{children}</body>
    </html>
  );
}
