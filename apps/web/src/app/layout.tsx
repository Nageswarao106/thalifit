import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import "./globals.css";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: { default: "ThaliFit — Indian meal plans & workouts", template: "%s · ThaliFit" },
  description:
    "Personalised Indian meal plans from 370+ regional dishes, built for vegetarian, Jain, eggetarian and non-veg diets, vrat days and health conditions — plus gym, home and yoga workouts. In English and Hindi.",
  applicationName: "ThaliFit",
  robots: { index: true, follow: true },
  openGraph: { title: "ThaliFit", description: "Your Indian thali, planned for your goals.", type: "website", locale: "en_IN" },
};

export const viewport: Viewport = { themeColor: "#0f172a", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const lang = (await cookies()).get("tf_lang")?.value === "hi" ? "hi" : "en";
  return (
    <html lang={lang === "hi" ? "hi" : "en-IN"}>
      <body>
        <Providers locale={lang}>{children}</Providers>
      </body>
    </html>
  );
}
