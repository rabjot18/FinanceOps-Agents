import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import { cookies } from "next/headers";
import "./globals.css";
import { MotionProvider } from "@/components/motion";

// One workhorse family; its width axis gives the narrow "printed diary" cut for dates and hours.
const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin"], axes: ["wdth"] });

export const metadata: Metadata = {
  title: "FinanceOps · AI receptionist and invoice follow-up",
  description: "FinanceOps answers every call, takes bookings and messages, then raises each invoice and follows it until it's paid.",
};
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0a0d14" },
    { media: "(prefers-color-scheme: light)", color: "#f4f5f8" },
  ],
};

// Theme: dark unless the owner picked light or "system" in the sidebar (cookie pulse_theme). Set on <html> by the
// server so the page never flashes the wrong theme before scripts run.
export default async function RootLayout({ children }: LayoutProps<"/">) {
  const t = (await cookies()).get("pulse_theme")?.value;
  const theme = t === "light" || t === "system" ? t : "dark";
  return (
    <html lang="en" className={archivo.variable} data-theme={theme}>
      <body>
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  );
}
