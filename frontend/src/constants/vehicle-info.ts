export const VEHICLE_INFO_ROUTE = "/vehicles-infor";
export const VEHICLE_CONSUMPTION_FIELD = {
  name: "consumption_kwh_per_km",
  label: "Mức tiêu thụ điện (kWh/km)",
  step: "0.001",
  max: 99.999,
} as const;
export const VEHICLE_CONSUMPTION_MODE = { automatic: "automatic", manual: "manual" } as const;
export const VEHICLE_CONSUMPTION_MODE_FIELD = "consumption_mode";
export const VEHICLE_POWER_FIELDS = [
  {
    name: "ac_max_power_kw",
    label: "Công suất sạc AC tối đa (kW)",
    step: "0.01",
    max: 999.99,
  },
  {
    name: "dc_max_power_kw",
    label: "Công suất sạc DC tối đa (kW)",
    step: "0.01",
    max: 9999.99,
  },
] as const;
export const VEHICLE_CONNECTOR_GROUPS = ["AC", "DC"] as const;
export const VEHICLE_INFO_COPY = {
  consumptionMode: "Cách xác định mức tiêu thụ điện",
  consumptionAutomatic: "Ước tính tự động",
  consumptionManual: "Nhập thông số riêng",
  consumptionEstimate: (value: string) => `Ước tính ${value} kWh/km`,
  consumptionUnavailable: "Nhập dung lượng pin và tầm hoạt động NEDC lớn hơn 0 để xem ước tính.",
  consumptionRequired: "Nhập mức tiêu thụ điện ở chế độ thủ công.",
  consumptionAutomaticHelp: "Chế độ tự động để trống mức tiêu thụ trong cơ sở dữ liệu và tính lại từ pin và NEDC khi cần.",
  consumptionSaveEstimate: "Dùng ước tính làm giá trị nhập",
  consumptionManualHelp: "Giá trị nhập sẽ được lưu riêng và được dùng để tính tầm chạy.",
  connectors: "Chuẩn cổng sạc hỗ trợ",
  unknown: "Chưa cập nhật",
  inactive: "Ngừng hoạt động",
  invalidSpec: "Nhập số dương đúng số chữ số thập phân.",
  title: "Mẫu xe",
  description: "Danh mục mẫu xe điện",
  create: "Thêm mẫu xe",
  edit: "Sửa mẫu xe",
  detail: "Chi tiết mẫu xe",
  model: "Tên mẫu xe",
  battery: "Dung lượng pin (kWh)",
  range: "Tầm hoạt động NEDC (km)",
  allBrands: "Tất cả hãng",
  search: "Tìm theo tên mẫu xe",
};
