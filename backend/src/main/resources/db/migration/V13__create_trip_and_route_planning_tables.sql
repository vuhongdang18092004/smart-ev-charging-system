CREATE TABLE trips (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    vehicle_id UUID NOT NULL REFERENCES vehicles_infor(id),

    -- Origin
    origin_lat DECIMAL(9,6) NOT NULL,
    origin_lng DECIMAL(9,6) NOT NULL,
    origin_address TEXT,

    -- Destination
    dest_lat DECIMAL(9,6) NOT NULL,
    dest_lng DECIMAL(9,6) NOT NULL,
    dest_address TEXT,

    -- Battery status
    soc_start DECIMAL(5,4) NOT NULL
        CHECK (soc_start BETWEEN 0 AND 1),

    q_max DECIMAL(5,4) NOT NULL DEFAULT 0.85
        CHECK (q_max BETWEEN 0 AND 1),

    -- Search parameters
    weights JSONB NOT NULL
        DEFAULT '{"d": 0.4, "t": 0.3, "c": 0.3}'::jsonb,

    corridor_width_km DECIMAL(5,2) DEFAULT 10.0,

    status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN (
            'pending', 'computed', 'saved', 'failed'
        )),

    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),
    deleted_at TIMESTAMPTZ
);

CREATE INDEX idx_trips_user
    ON trips(user_id, created_at DESC);

CREATE INDEX idx_trips_status
    ON trips(status)
    WHERE deleted_at IS NULL;

CREATE TABLE route_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trip_id UUID NOT NULL
        REFERENCES trips(id) ON DELETE CASCADE,

    -- Route source
    source VARCHAR(20) NOT NULL
        CHECK (source IN ('manual', 'suggested')),

    status VARCHAR(20) NOT NULL DEFAULT 'saved'
        CHECK (status IN ('saved', 'draft', 'archived')),

    -- Top-K ranking
    rank INT CHECK (rank IS NULL OR rank > 0),

    -- Number of charging stops
    num_stops INT NOT NULL CHECK (num_stops >= 0),

    -- Aggregated metrics
    total_distance_km DECIMAL(8,2) NOT NULL,
    detour_ratio DECIMAL(6,4),
    total_drive_time_min DECIMAL(8,2) NOT NULL,
    total_charge_time_min DECIMAL(8,2) NOT NULL DEFAULT 0,
    total_wait_time_min DECIMAL(8,2) NOT NULL DEFAULT 0,
    total_time_min DECIMAL(8,2) NOT NULL,
    total_energy_kwh DECIMAL(8,2) NOT NULL DEFAULT 0,
    total_cost_vnd DECIMAL(12,2) NOT NULL DEFAULT 0,

    -- Weighted Sum Model score
    wsm_score DECIMAL(6,4),

    -- Feasibility
    is_feasible BOOLEAN NOT NULL DEFAULT true,
    failure_reason TEXT,

    -- Calculation snapshots
    traffic_snapshot JSONB,
    price_snapshot JSONB,

    computed_at TIMESTAMPTZ DEFAULT now(),
    saved_at TIMESTAMPTZ DEFAULT now(),

    CONSTRAINT chk_source_rank CHECK (
        (
            source = 'manual'
            AND rank IS NULL
            AND wsm_score IS NULL
        )
        OR
        (
            source = 'suggested'
            AND rank IS NOT NULL
        )
    )
);

CREATE INDEX idx_rp_trip
    ON route_plans(trip_id, source, rank);

CREATE INDEX idx_rp_saved
    ON route_plans(trip_id, saved_at DESC);

CREATE TABLE route_stops (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    route_plan_id UUID NOT NULL
        REFERENCES route_plans(id) ON DELETE CASCADE,

    sequence INT NOT NULL CHECK (sequence > 0),

    -- Charging station and connector
    station_id UUID NOT NULL REFERENCES stations(id),
    connector_id UUID NOT NULL REFERENCES connectors(id),

    -- Distance and travel time from previous point
    distance_from_prev_km DECIMAL(8,2) NOT NULL
        CHECK (distance_from_prev_km >= 0),

    time_from_prev_min DECIMAL(8,2) NOT NULL
        CHECK (time_from_prev_min >= 0),

    -- Battery status
    soc_on_arrival DECIMAL(5,4) NOT NULL
        CHECK (soc_on_arrival BETWEEN 0 AND 1),

    soc_on_departure DECIMAL(5,4) NOT NULL
        CHECK (soc_on_departure BETWEEN 0 AND 1),

    -- Charging information
    energy_charged_kwh DECIMAL(8,2) NOT NULL
        CHECK (energy_charged_kwh >= 0),

    charge_power_kw DECIMAL(6,2) NOT NULL
        CHECK (charge_power_kw > 0),

    charge_time_min DECIMAL(8,2) NOT NULL
        CHECK (charge_time_min >= 0),

    wait_time_min DECIMAL(8,2) NOT NULL DEFAULT 0,

    -- Price snapshot
    price_per_kwh_snapshot DECIMAL(10,2) NOT NULL,

    cost_vnd DECIMAL(12,2) NOT NULL
        CHECK (cost_vnd >= 0),

    UNIQUE (route_plan_id, sequence)
);

CREATE INDEX idx_rs_station
    ON route_stops(station_id);
