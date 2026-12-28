import axiosClient from "@/lib/axios-client";
import { DASHBOARD_API } from "@/constants/dashboard";
import type {
  AdminDashboardData,
  DashboardGrowthRange,
  OperatorDashboardData,
} from "@/types/dashboard";

export const dashboardService = {
  async getAdmin(range: DashboardGrowthRange, signal?: AbortSignal) {
    const response = await axiosClient.get<{ data: AdminDashboardData }>(
      DASHBOARD_API.admin,
      { params: { range }, signal },
    );
    return response.data.data;
  },

  async getOperator(signal?: AbortSignal) {
    const response = await axiosClient.get<{ data: OperatorDashboardData }>(
      DASHBOARD_API.operator,
      { signal },
    );
    return response.data.data;
  },
};
