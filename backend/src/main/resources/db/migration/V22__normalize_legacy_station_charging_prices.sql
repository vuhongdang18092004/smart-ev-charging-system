-- Convert known legacy station tariffs entered in thousands of VND per kWh.
UPDATE stations
SET price_per_kwh = price_per_kwh * 1000
WHERE deleted_at IS NULL
  AND price_per_kwh IN (3.86, 6.00, 6.50, 7.00, 8.00, 8.64);
