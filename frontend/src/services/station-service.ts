import { API_ENDPOINTS } from "@/constants/api-endpoints";
import { STATION_MAP_PAGE_SIZE } from "@/constants/station-map";
import axiosClient from "@/lib/axios-client";
import type { ApiSuccess } from "@/types/api";
import type {
  Connector,
  ConnectorRequest,
  CreateConnectorsRequest,
  CreateStationRequest,
  PaginatedResponse,
  Station,
  StationDetail,
  StationFilters,
  StationImage,
  StationImageRequest,
  StationRequest,
} from "@/types/management";

export async function getStations(
  filters: StationFilters,
  signal?: AbortSignal,
) {
  const {
    keyword,
    operatorId,
    status,
    locationType,
    parkingFeeType,
    page,
    size,
  } = filters;
  return (
    await axiosClient.get<ApiSuccess<PaginatedResponse<Station>>>(
      API_ENDPOINTS.stations,
      {
        signal,
        params: {
          keyword: keyword.trim() || undefined,
          operatorId: operatorId || undefined,
          status: status || undefined,
          locationType: locationType || undefined,
          parkingFeeType: parkingFeeType || undefined,
          page,
          size,
        },
      },
    )
  ).data.data;
}
export async function getStation(id: string, signal?: AbortSignal) {
  return (
    await axiosClient.get<ApiSuccess<StationDetail>>(
      API_ENDPOINTS.station(id),
      { signal },
    )
  ).data.data;
}

export async function getStationsForMap(
  filters: StationFilters,
  signal: AbortSignal,
) {
  const first = await getStations(
    { ...filters, page: 0, size: STATION_MAP_PAGE_SIZE },
    signal,
  );
  const stations = new Map(
    first.content.map((station) => [station.id, station]),
  );
  for (let page = 1; page < first.total_pages; page += 1) {
    const next = await getStations(
      { ...filters, page, size: STATION_MAP_PAGE_SIZE },
      signal,
    );
    for (const station of next.content) stations.set(station.id, station);
  }
  return { ...first, content: [...stations.values()] };
}
export async function createStation(body: CreateStationRequest) {
  return (
    await axiosClient.post<ApiSuccess<StationDetail>>(
      API_ENDPOINTS.stations,
      body,
    )
  ).data.data;
}
export async function updateStation(id: string, body: StationRequest) {
  return (
    await axiosClient.put<ApiSuccess<Station>>(API_ENDPOINTS.station(id), body)
  ).data.data;
}
export async function deleteStation(id: string) {
  await axiosClient.delete(API_ENDPOINTS.station(id));
}
export async function addStationImage(
  stationId: string,
  body: StationImageRequest,
) {
  return (
    await axiosClient.post<ApiSuccess<StationImage>>(
      API_ENDPOINTS.stationImages(stationId),
      body,
    )
  ).data.data;
}
export async function deleteStationImage(stationId: string, imageId: string) {
  await axiosClient.delete(API_ENDPOINTS.stationImage(stationId, imageId));
}
export async function addConnectors(
  stationId: string,
  body: CreateConnectorsRequest,
) {
  return (
    await axiosClient.post<ApiSuccess<Connector[]>>(
      API_ENDPOINTS.stationConnectors(stationId),
      body,
    )
  ).data.data;
}
export async function updateConnector(id: string, body: ConnectorRequest) {
  return (
    await axiosClient.put<ApiSuccess<Connector>>(
      API_ENDPOINTS.connector(id),
      body,
    )
  ).data.data;
}
export async function deleteConnector(id: string) {
  await axiosClient.delete(API_ENDPOINTS.connector(id));
}
