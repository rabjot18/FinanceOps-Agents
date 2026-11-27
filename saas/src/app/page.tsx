import type { Metadata } from "next";
import { Newsreader } from "next/font/google";
import { redirect } from "next/navigation";
import { businessFor, currentUser } from "@/lib/auth";
import { LandingPage } from "./LandingPage";

// The landing's headline face: a book serif, used at regular weight for headings only.
const serif = Newsreader({ variable: "--font-serif", subsets: ["latin"], axes: ["opsz"] });

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "FinanceOps · Your phone answered, your invoices followed up",
  description: "FinanceOps answers your business phone, books and takes messages, then raises the invoice and follows it until it's paid. For salons, clinics, trades and small service businesses.",
};

// Landing page → Get Started (sign-up) → onboarding. Signed-in owners go straight to their dashboard or setup.
export default async function Home() {
  const u = await currentUser();
  if (u) redirect(businessFor(u.id).onboarding_step === "done" ? "/dashboard" : "/onboarding");
  return (
    <div className={serif.variable}>
      <LandingPage />
    </div>
  );
}
