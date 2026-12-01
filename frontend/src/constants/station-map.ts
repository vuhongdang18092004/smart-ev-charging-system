export const STATION_MAP_COPY = {
  view: "Kiểu hiển thị trạm",
  list: "Danh sách",
  map: "Bản đồ",
  results: "Trạm theo bộ lọc",
  choose: "Chọn ghim trên bản đồ hoặc chọn trạm trong danh sách.",
  noCoordinates: "Chưa có tọa độ để đặt ghim.",
  empty: "Không có trạm phù hợp với bộ lọc.",
  tilesUnavailable: "Một số ô bản đồ chưa tải được. Bạn vẫn có thể chọn trạm.",
  located: (count: number, total: number) => `${count}/${total} trạm có tọa độ`,
};

export const STATION_MAP_PAGE_SIZE = 100;
export const STATION_MAP_TILES =
  "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const STATION_MAP_ATTRIBUTION =
  '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
export const STATION_MAP_VIEW = {
  latitude: 16,
  longitude: 106,
  zoom: 5,
  stationZoom: 15,
  maxFitZoom: 15,
  padding: 32,
  iconSize: 30,
} as const;
