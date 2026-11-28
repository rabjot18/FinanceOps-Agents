import { redirect } from "next/navigation";

// "Needs you" is now part of My decisions (calls to return). Old links land there.
export default function CallsPage() {
  redirect("/dashboard/decisions?tab=calls");
}
