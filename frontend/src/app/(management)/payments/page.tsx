import { PaymentTable } from "@/components/features/vip/payment-table";
import { requireWebSession } from "@/lib/server/require-web-session";

export default async function Page() {
  await requireWebSession(true);
  return <PaymentTable />;
}
