import { requireUser } from "@/lib/auth";
import LiveFlow from "@/components/LiveFlow";

export const metadata = { title: "Live flow · FinanceOps" };

// The live flow: the front desk and the money agents on one board, updating as calls and payments happen.
export default async function LivePage() {
  await requireUser();
  return <LiveFlow />;
}
