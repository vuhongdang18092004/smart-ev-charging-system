ALTER TABLE vehicles_infor
ADD COLUMN consumption_kwh_per_km DECIMAL(5,3)
    CHECK (consumption_kwh_per_km > 0),
ADD COLUMN ac_max_power_kw DECIMAL(5,2)
    CHECK (ac_max_power_kw > 0),
ADD COLUMN dc_max_power_kw DECIMAL(6,2)
    CHECK (dc_max_power_kw > 0);

CREATE TABLE vehicle_connector_types (
    vehicle_id UUID NOT NULL
        REFERENCES vehicles_infor(id) ON DELETE CASCADE,

    connector_type_id UUID NOT NULL
        REFERENCES connector_types(id) ON DELETE CASCADE,

    PRIMARY KEY (vehicle_id, connector_type_id)
);

CREATE INDEX idx_vct_connector_type
    ON vehicle_connector_types(connector_type_id);
