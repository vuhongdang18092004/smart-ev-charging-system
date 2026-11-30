ALTER TABLE trips
    ADD COLUMN reserve_soc DECIMAL(5,4) NOT NULL DEFAULT 0.10
        CHECK (reserve_soc >= 0 AND reserve_soc < 1);

ALTER TABLE trips
    ADD COLUMN user_vehicle_id UUID REFERENCES user_vehicles(id) ON DELETE SET NULL;

CREATE INDEX idx_trips_user_vehicle ON trips(user_vehicle_id) WHERE user_vehicle_id IS NOT NULL;

ALTER TABLE route_plans ADD COLUMN geometry JSONB;
ALTER TABLE route_plans ALTER COLUMN total_wait_time_min DROP NOT NULL;
ALTER TABLE route_stops ALTER COLUMN wait_time_min DROP NOT NULL;
