import { AdminDashboard } from "@/components/features/dashboard/admin-dashboard";
import { OperatorDashboard } from "@/components/features/dashboard/operator-dashboard";
import { WEB_ROLE } from "@/constants/web-auth";
import { requireWebSession } from "@/lib/server/require-web-session";

export default async function DashboardPage() {
  const user = await requireWebSession();
  return user.role === WEB_ROLE.admin ? (
    <AdminDashboard />
  ) : (
    <OperatorDashboard />
  );
}
