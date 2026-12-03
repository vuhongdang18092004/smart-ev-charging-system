import { VipPricePanel } from "@/components/features/vip/vip-price-panel";
import { requireWebSession } from "@/lib/server/require-web-session";

export default async function Page() {
  await requireWebSession(true);
  return <VipPricePanel />;
}
