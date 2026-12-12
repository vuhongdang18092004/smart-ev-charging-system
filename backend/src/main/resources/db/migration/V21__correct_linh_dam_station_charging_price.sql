-- This station's legacy price was entered in thousands of VND per kWh.
UPDATE stations
SET price_per_kwh = 9900.00
WHERE deleted_at IS NULL
  AND lower(btrim(name)) = lower('Trụ sở Mường Thanh Linh Đàm Hà Nội')
  AND price_per_kwh = 9.90;
