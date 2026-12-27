import { API_ENDPOINTS } from "@/constants/api-endpoints";
import axiosClient from "@/lib/axios-client";
import type { ApiSuccess } from "@/types/api";
import type {
  Operator,
  OperatorRequest,
  UpdateOperatorRequest,
  AllowedBrand,
  AllowedBrandsRequest,
} from "@/types/management";

export async function getOperators(signal?: AbortSignal) {
  return (
    await axiosClient.get<ApiSuccess<Operator[]>>(API_ENDPOINTS.operators, {
      signal,
    })
  ).data.data;
}

export async function inviteOperator(
  body: Pick<OperatorRequest, "name" | "email">,
) {
  await axiosClient.post(API_ENDPOINTS.inviteOperator, body);
}

export async function updateOperator(id: string, body: UpdateOperatorRequest) {
  return (
    await axiosClient.put<ApiSuccess<Operator>>(
      API_ENDPOINTS.operator(id),
      body,
    )
  ).data.data;
}

export async function getAllowedBrands(
  operatorId: string,
  signal?: AbortSignal,
) {
  return (
    await axiosClient.get<ApiSuccess<AllowedBrand[]>>(
      API_ENDPOINTS.operatorAllowedBrands(operatorId),
      { signal },
    )
  ).data.data;
}

export async function updateAllowedBrands(
  operatorId: string,
  body: AllowedBrandsRequest,
) {
  return (
    await axiosClient.put<ApiSuccess<AllowedBrand[]>>(
      API_ENDPOINTS.operatorAllowedBrands(operatorId),
      body,
    )
  ).data.data;
}

export async function getMyOperator() {
  return (await axiosClient.get<ApiSuccess<Operator>>("/operators/me")).data.data;
}

export async function uploadOperatorLogo(id: string, file: File) {
  const form = new FormData();
  form.append("file", file);
  return (await axiosClient.put<ApiSuccess<Operator>>("/operators/" + encodeURIComponent(id) + "/logo", form)).data.data;
}

export async function deleteOperatorLogo(id: string) {
  return (await axiosClient.delete<ApiSuccess<Operator>>("/operators/" + encodeURIComponent(id) + "/logo")).data.data;
}

export async function setOperatorLogoUrl(id: string, url: string) {
  return (await axiosClient.put<ApiSuccess<Operator>>("/operators/" + encodeURIComponent(id) + "/logo", { url })).data.data;
}
