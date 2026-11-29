export const VEHICLE_INFO_ROUTE = "/vehicles-infor";
export const VEHICLE_SPEC_FIELDS = [
  {
    name: "consumption_kwh_per_km",
    label: "Mức tiêu thụ điện (kWh/km)",
    step: "0.001",
    max: 99.999,
  },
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
