import { redirect } from "next/navigation";

// The live board is now the home tab (Flow). Old links land there.
export default function LivePage() {
  redirect("/dashboard");
}
