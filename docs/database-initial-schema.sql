-- Smart EV Charging System | Initial PostgreSQL schema
-- Consolidated final schema from Flyway V1 through V13.
-- Run against an empty database with the default public schema.
-- This standalone snapshot does not create Flyway history or seed records.
-- Projects using Flyway should initialize through the versioned migrations.

--
-- PostgreSQL database dump
--


-- Dumped by pg_dump version 18.4

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA IF NOT EXISTS public;


--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: blog_posts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.blog_posts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    author_id uuid NOT NULL,
    title character varying(255) NOT NULL,
    slug character varying(280) NOT NULL,
    summary character varying(500),
    content text NOT NULL,
    thumbnail_url character varying(500),
    status character varying(20) DEFAULT 'DRAFT'::character varying NOT NULL,
    rejection_reason text,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    published_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT blog_posts_status_check CHECK (((status)::text = ANY ((ARRAY['DRAFT'::character varying, 'PENDING_REVIEW'::character varying, 'REJECTED'::character varying, 'PUBLISHED'::character varying, 'ARCHIVED'::character varying])::text[])))
);


--
-- Name: brands; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.brands (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(100) NOT NULL,
    logo_url character varying(500),
    website character varying(500),
    type character varying(20) DEFAULT 'both'::character varying,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    created_by_user_id uuid,
    CONSTRAINT brands_type_check CHECK (((type)::text = ANY ((ARRAY['vehicle'::character varying, 'station'::character varying, 'both'::character varying])::text[])))
);


--
-- Name: connector_types; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.connector_types (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(20) NOT NULL,
    name character varying(100) NOT NULL,
    current_type character varying(5) NOT NULL,
    is_active boolean DEFAULT true,
    sort_order integer DEFAULT 0,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    CONSTRAINT connector_types_current_type_check CHECK (((current_type)::text = ANY ((ARRAY['AC'::character varying, 'DC'::character varying])::text[])))
);


--
-- Name: connectors; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.connectors (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    station_id uuid NOT NULL,
    connector_type_id uuid NOT NULL,
    power_kw numeric(6,2),
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    code character varying(50),
    status character varying(20) DEFAULT 'available'::character varying NOT NULL,
    CONSTRAINT connectors_status_check CHECK (((status)::text = ANY ((ARRAY['available'::character varying, 'occupied'::character varying, 'maintenance'::character varying, 'out_of_service'::character varying])::text[])))
);


--
-- Name: favorites; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.favorites (
    driver_id uuid NOT NULL,
    station_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: operator_allowed_brands; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.operator_allowed_brands (
    operator_id uuid NOT NULL,
    brand_id uuid NOT NULL
);


--
-- Name: operator_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.operator_profiles (
    user_id uuid NOT NULL,
    api_endpoint character varying(500),
    api_key_hash character varying(255),
    api_key_prefix character varying(16),
    api_key_last_used_at timestamp with time zone,
    access_type character varying(20) DEFAULT 'unknown'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    CONSTRAINT operator_profiles_access_type_check CHECK (((access_type)::text = ANY ((ARRAY['open_to_all'::character varying, 'closed'::character varying, 'open_to_specific'::character varying, 'unknown'::character varying])::text[])))
);


--
-- Name: otp_verifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.otp_verifications (
    user_id uuid NOT NULL,
    purpose character varying(24) NOT NULL,
    otp_hash character varying(64) NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone NOT NULL,
    attempt_count integer DEFAULT 0 NOT NULL,
    consumed_at timestamp with time zone,
    CONSTRAINT otp_verifications_purpose_check CHECK (((purpose)::text = ANY ((ARRAY['verify_email'::character varying, 'reset_password'::character varying])::text[])))
);


--
-- Name: refresh_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.refresh_tokens (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    family_id uuid NOT NULL,
    token_hash character varying(64) NOT NULL,
    client character varying(8) NOT NULL,
    role character varying(20) NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    rotated boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT refresh_tokens_client_check CHECK (((client)::text = ANY ((ARRAY['web'::character varying, 'mobile'::character varying])::text[]))),
    CONSTRAINT refresh_tokens_role_check CHECK (((role)::text = ANY ((ARRAY['admin'::character varying, 'operator'::character varying, 'driver'::character varying])::text[])))
);


--
-- Name: review_media; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.review_media (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    review_id uuid NOT NULL,
    media_type character varying(10) NOT NULL,
    url character varying(500) NOT NULL,
    thumbnail_url character varying(500),
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    CONSTRAINT review_media_media_type_check CHECK (((media_type)::text = ANY ((ARRAY['image'::character varying, 'video'::character varying])::text[])))
);


--
-- Name: reviews; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reviews (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    driver_id uuid NOT NULL,
    station_id uuid NOT NULL,
    rating smallint NOT NULL,
    comment text,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    edit_count smallint DEFAULT 0,
    CONSTRAINT reviews_rating_check CHECK (((rating >= 1) AND (rating <= 5)))
);


--
-- Name: route_plans; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.route_plans (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    trip_id uuid NOT NULL,
    source character varying(20) NOT NULL,
    status character varying(20) DEFAULT 'saved'::character varying NOT NULL,
    rank integer,
    num_stops integer NOT NULL,
    total_distance_km numeric(8,2) NOT NULL,
    detour_ratio numeric(6,4),
    total_drive_time_min numeric(8,2) NOT NULL,
    total_charge_time_min numeric(8,2) DEFAULT 0 NOT NULL,
    total_wait_time_min numeric(8,2) DEFAULT 0 NOT NULL,
    total_time_min numeric(8,2) NOT NULL,
    total_energy_kwh numeric(8,2) DEFAULT 0 NOT NULL,
    total_cost_vnd numeric(12,2) DEFAULT 0 NOT NULL,
    wsm_score numeric(6,4),
    is_feasible boolean DEFAULT true NOT NULL,
    failure_reason text,
    traffic_snapshot jsonb,
    price_snapshot jsonb,
    computed_at timestamp with time zone DEFAULT now(),
    saved_at timestamp with time zone DEFAULT now(),
    CONSTRAINT chk_source_rank CHECK (((((source)::text = 'manual'::text) AND (rank IS NULL) AND (wsm_score IS NULL)) OR (((source)::text = 'suggested'::text) AND (rank IS NOT NULL)))),
    CONSTRAINT route_plans_num_stops_check CHECK ((num_stops >= 0)),
    CONSTRAINT route_plans_rank_check CHECK (((rank IS NULL) OR (rank > 0))),
    CONSTRAINT route_plans_source_check CHECK (((source)::text = ANY ((ARRAY['manual'::character varying, 'suggested'::character varying])::text[]))),
    CONSTRAINT route_plans_status_check CHECK (((status)::text = ANY ((ARRAY['saved'::character varying, 'draft'::character varying, 'archived'::character varying])::text[])))
);


--
-- Name: route_stops; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.route_stops (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    route_plan_id uuid NOT NULL,
    sequence integer NOT NULL,
    station_id uuid NOT NULL,
    connector_id uuid NOT NULL,
    distance_from_prev_km numeric(8,2) NOT NULL,
    time_from_prev_min numeric(8,2) NOT NULL,
    soc_on_arrival numeric(5,4) NOT NULL,
    soc_on_departure numeric(5,4) NOT NULL,
    energy_charged_kwh numeric(8,2) NOT NULL,
    charge_power_kw numeric(6,2) NOT NULL,
    charge_time_min numeric(8,2) NOT NULL,
    wait_time_min numeric(8,2) DEFAULT 0 NOT NULL,
    price_per_kwh_snapshot numeric(10,2) NOT NULL,
    cost_vnd numeric(12,2) NOT NULL,
    CONSTRAINT route_stops_charge_power_kw_check CHECK ((charge_power_kw > (0)::numeric)),
    CONSTRAINT route_stops_charge_time_min_check CHECK ((charge_time_min >= (0)::numeric)),
    CONSTRAINT route_stops_cost_vnd_check CHECK ((cost_vnd >= (0)::numeric)),
    CONSTRAINT route_stops_distance_from_prev_km_check CHECK ((distance_from_prev_km >= (0)::numeric)),
    CONSTRAINT route_stops_energy_charged_kwh_check CHECK ((energy_charged_kwh >= (0)::numeric)),
    CONSTRAINT route_stops_sequence_check CHECK ((sequence > 0)),
    CONSTRAINT route_stops_soc_on_arrival_check CHECK (((soc_on_arrival >= (0)::numeric) AND (soc_on_arrival <= (1)::numeric))),
    CONSTRAINT route_stops_soc_on_departure_check CHECK (((soc_on_departure >= (0)::numeric) AND (soc_on_departure <= (1)::numeric))),
    CONSTRAINT route_stops_time_from_prev_min_check CHECK ((time_from_prev_min >= (0)::numeric))
);


--
-- Name: station_images; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.station_images (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    station_id uuid NOT NULL,
    url character varying(500) NOT NULL,
    caption character varying(255),
    is_primary boolean DEFAULT false NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: station_report_media; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.station_report_media (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    report_id uuid NOT NULL,
    media_type character varying(10) NOT NULL,
    url character varying(500) NOT NULL,
    thumbnail_url character varying(500),
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    CONSTRAINT station_report_media_media_type_check CHECK (((media_type)::text = ANY ((ARRAY['image'::character varying, 'video'::character varying])::text[])))
);


--
-- Name: station_reports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.station_reports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    driver_id uuid NOT NULL,
    station_id uuid NOT NULL,
    connector_type_id uuid,
    issue_type character varying(30) NOT NULL,
    note text,
    status character varying(20) DEFAULT 'pending'::character varying,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    CONSTRAINT station_reports_issue_type_check CHECK (((issue_type)::text = ANY ((ARRAY['broken'::character varying, 'occupied_wrong'::character varying, 'closed'::character varying, 'wrong_info'::character varying, 'other'::character varying])::text[]))),
    CONSTRAINT station_reports_status_check CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'verified'::character varying, 'rejected'::character varying])::text[])))
);


--
-- Name: stations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    operator_id uuid NOT NULL,
    brand_id uuid NOT NULL,
    name character varying(200) NOT NULL,
    address character varying(500) NOT NULL,
    lat double precision NOT NULL,
    lng double precision NOT NULL,
    status character varying(20) DEFAULT 'open'::character varying,
    is_24_7 boolean DEFAULT false,
    opening_time time without time zone,
    closing_time time without time zone,
    access_type character varying(20) DEFAULT 'inherit'::character varying NOT NULL,
    source_url character varying(500),
    last_synced_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    deleted_at timestamp with time zone,
    location_type character varying(20) DEFAULT 'public'::character varying NOT NULL,
    parking_fee_type character varying(20) DEFAULT 'unknown'::character varying NOT NULL,
    avg_rating numeric(3,2) DEFAULT 0.00 NOT NULL,
    rating_count integer DEFAULT 0 NOT NULL,
    price_per_kwh numeric(10,2),
    phone character varying(20),
    CONSTRAINT stations_access_type_check CHECK (((access_type)::text = ANY ((ARRAY['open_to_all'::character varying, 'closed'::character varying, 'open_to_specific'::character varying, 'unknown'::character varying, 'inherit'::character varying])::text[]))),
    CONSTRAINT stations_location_type_check CHECK (((location_type)::text = ANY ((ARRAY['public'::character varying, 'private'::character varying])::text[]))),
    CONSTRAINT stations_parking_fee_type_check CHECK (((parking_fee_type)::text = ANY ((ARRAY['free'::character varying, 'paid'::character varying, 'unknown'::character varying])::text[]))),
    CONSTRAINT stations_price_per_kwh_check CHECK ((price_per_kwh >= (0)::numeric)),
    CONSTRAINT stations_status_check CHECK (((status)::text = ANY ((ARRAY['open'::character varying, 'closed'::character varying, 'temporarily_closed'::character varying, 'maintenance'::character varying])::text[])))
);


--
-- Name: trips; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.trips (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    vehicle_id uuid NOT NULL,
    origin_lat numeric(9,6) NOT NULL,
    origin_lng numeric(9,6) NOT NULL,
    origin_address text,
    dest_lat numeric(9,6) NOT NULL,
    dest_lng numeric(9,6) NOT NULL,
    dest_address text,
    soc_start numeric(5,4) NOT NULL,
    q_max numeric(5,4) DEFAULT 0.85 NOT NULL,
    weights jsonb DEFAULT '{"c": 0.3, "d": 0.4, "t": 0.3}'::jsonb NOT NULL,
    search_radius_km numeric(5,2) DEFAULT 10.0,
    status character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    deleted_at timestamp with time zone,
    CONSTRAINT trips_q_max_check CHECK (((q_max >= (0)::numeric) AND (q_max <= (1)::numeric))),
    CONSTRAINT trips_soc_start_check CHECK (((soc_start >= (0)::numeric) AND (soc_start <= (1)::numeric))),
    CONSTRAINT trips_status_check CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'computed'::character varying, 'saved'::character varying, 'failed'::character varying])::text[])))
);


--
-- Name: user_vehicles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_vehicles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    vehicle_info_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    deleted_at timestamp with time zone,
    name character varying(100) NOT NULL
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(100) NOT NULL,
    email character varying(255) NOT NULL,
    password_hash character varying(255) NOT NULL,
    avatar_url character varying(500),
    role character varying(20) NOT NULL,
    status character varying(20) DEFAULT 'active'::character varying,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    deleted_at timestamp with time zone,
    email_verified boolean DEFAULT false NOT NULL,
    email_verified_at timestamp with time zone,
    CONSTRAINT users_role_check CHECK (((role)::text = ANY ((ARRAY['admin'::character varying, 'operator'::character varying, 'driver'::character varying])::text[]))),
    CONSTRAINT users_status_check CHECK (((status)::text = ANY ((ARRAY['active'::character varying, 'banned'::character varying, 'pending'::character varying])::text[])))
);


--
-- Name: vehicle_connector_types; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.vehicle_connector_types (
    vehicle_id uuid NOT NULL,
    connector_type_id uuid NOT NULL
);


--
-- Name: vehicles_infor; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.vehicles_infor (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    brand_id uuid NOT NULL,
    model character varying(100) NOT NULL,
    battery_kwh numeric(8,2) NOT NULL,
    range_nedc_km integer NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    deleted_at timestamp with time zone,
    created_by_user_id uuid,
    consumption_kwh_per_km numeric(5,3),
    ac_max_power_kw numeric(5,2),
    dc_max_power_kw numeric(6,2),
    CONSTRAINT vehicles_infor_ac_max_power_kw_check CHECK ((ac_max_power_kw > (0)::numeric)),
    CONSTRAINT vehicles_infor_battery_kwh_check CHECK ((battery_kwh > (0)::numeric)),
    CONSTRAINT vehicles_infor_consumption_kwh_per_km_check CHECK ((consumption_kwh_per_km > (0)::numeric)),
    CONSTRAINT vehicles_infor_dc_max_power_kw_check CHECK ((dc_max_power_kw > (0)::numeric)),
    CONSTRAINT vehicles_infor_range_nedc_km_check CHECK ((range_nedc_km >= 0))
);


--
-- Name: blog_posts blog_posts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blog_posts
    ADD CONSTRAINT blog_posts_pkey PRIMARY KEY (id);


--
-- Name: blog_posts blog_posts_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blog_posts
    ADD CONSTRAINT blog_posts_slug_key UNIQUE (slug);


--
-- Name: brands brands_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.brands
    ADD CONSTRAINT brands_name_key UNIQUE (name);


--
-- Name: brands brands_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.brands
    ADD CONSTRAINT brands_pkey PRIMARY KEY (id);


--
-- Name: connector_types connector_types_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.connector_types
    ADD CONSTRAINT connector_types_code_key UNIQUE (code);


--
-- Name: connector_types connector_types_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.connector_types
    ADD CONSTRAINT connector_types_pkey PRIMARY KEY (id);


--
-- Name: connectors connectors_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.connectors
    ADD CONSTRAINT connectors_pkey PRIMARY KEY (id);


--
-- Name: favorites favorites_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.favorites
    ADD CONSTRAINT favorites_pkey PRIMARY KEY (driver_id, station_id);


--
-- Name: operator_allowed_brands operator_allowed_brands_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.operator_allowed_brands
    ADD CONSTRAINT operator_allowed_brands_pkey PRIMARY KEY (operator_id, brand_id);


--
-- Name: operator_profiles operator_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.operator_profiles
    ADD CONSTRAINT operator_profiles_pkey PRIMARY KEY (user_id);


--
-- Name: otp_verifications otp_verifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.otp_verifications
    ADD CONSTRAINT otp_verifications_pkey PRIMARY KEY (user_id, purpose);


--
-- Name: refresh_tokens refresh_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refresh_tokens
    ADD CONSTRAINT refresh_tokens_pkey PRIMARY KEY (id);


--
-- Name: refresh_tokens refresh_tokens_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refresh_tokens
    ADD CONSTRAINT refresh_tokens_token_hash_key UNIQUE (token_hash);


--
-- Name: review_media review_media_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_media
    ADD CONSTRAINT review_media_pkey PRIMARY KEY (id);


--
-- Name: reviews reviews_driver_id_station_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_driver_id_station_id_key UNIQUE (driver_id, station_id);


--
-- Name: reviews reviews_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_pkey PRIMARY KEY (id);


--
-- Name: route_plans route_plans_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.route_plans
    ADD CONSTRAINT route_plans_pkey PRIMARY KEY (id);


--
-- Name: route_stops route_stops_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.route_stops
    ADD CONSTRAINT route_stops_pkey PRIMARY KEY (id);


--
-- Name: route_stops route_stops_route_plan_id_sequence_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.route_stops
    ADD CONSTRAINT route_stops_route_plan_id_sequence_key UNIQUE (route_plan_id, sequence);


--
-- Name: station_images station_images_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.station_images
    ADD CONSTRAINT station_images_pkey PRIMARY KEY (id);


--
-- Name: station_report_media station_report_media_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.station_report_media
    ADD CONSTRAINT station_report_media_pkey PRIMARY KEY (id);


--
-- Name: station_reports station_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.station_reports
    ADD CONSTRAINT station_reports_pkey PRIMARY KEY (id);


--
-- Name: stations stations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stations
    ADD CONSTRAINT stations_pkey PRIMARY KEY (id);


--
-- Name: trips trips_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trips
    ADD CONSTRAINT trips_pkey PRIMARY KEY (id);


--
-- Name: connectors uq_connectors_station_code; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.connectors
    ADD CONSTRAINT uq_connectors_station_code UNIQUE (station_id, code);


--
-- Name: user_vehicles user_vehicles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_vehicles
    ADD CONSTRAINT user_vehicles_pkey PRIMARY KEY (id);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: vehicle_connector_types vehicle_connector_types_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vehicle_connector_types
    ADD CONSTRAINT vehicle_connector_types_pkey PRIMARY KEY (vehicle_id, connector_type_id);


--
-- Name: vehicles_infor vehicles_infor_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vehicles_infor
    ADD CONSTRAINT vehicles_infor_pkey PRIMARY KEY (id);


--
-- Name: idx_blog_posts_author; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_blog_posts_author ON public.blog_posts USING btree (author_id) WHERE (deleted_at IS NULL);


--
-- Name: idx_blog_posts_published_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_blog_posts_published_at ON public.blog_posts USING btree (published_at DESC) WHERE (((status)::text = 'PUBLISHED'::text) AND (deleted_at IS NULL));


--
-- Name: idx_blog_posts_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_blog_posts_status ON public.blog_posts USING btree (status) WHERE (deleted_at IS NULL);


--
-- Name: idx_brands_creator; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_brands_creator ON public.brands USING btree (created_by_user_id);


--
-- Name: idx_brands_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_brands_type ON public.brands USING btree (type);


--
-- Name: idx_connector_types_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_connector_types_active ON public.connector_types USING btree (is_active, sort_order);


--
-- Name: idx_connectors_power; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_connectors_power ON public.connectors USING btree (power_kw) WHERE (power_kw IS NOT NULL);


--
-- Name: idx_connectors_station; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_connectors_station ON public.connectors USING btree (station_id);


--
-- Name: idx_connectors_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_connectors_type ON public.connectors USING btree (connector_type_id);


--
-- Name: idx_favorites_station; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_favorites_station ON public.favorites USING btree (station_id);


--
-- Name: idx_refresh_tokens_expiry; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_refresh_tokens_expiry ON public.refresh_tokens USING btree (expires_at);


--
-- Name: idx_refresh_tokens_family; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_refresh_tokens_family ON public.refresh_tokens USING btree (family_id);


--
-- Name: idx_refresh_tokens_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_refresh_tokens_user ON public.refresh_tokens USING btree (user_id);


--
-- Name: idx_reports_driver; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reports_driver ON public.station_reports USING btree (driver_id);


--
-- Name: idx_reports_station; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reports_station ON public.station_reports USING btree (station_id);


--
-- Name: idx_reports_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reports_status ON public.station_reports USING btree (status);


--
-- Name: idx_review_media_review; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_review_media_review ON public.review_media USING btree (review_id);


--
-- Name: idx_reviews_station; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reviews_station ON public.reviews USING btree (station_id);


--
-- Name: idx_rp_saved; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_rp_saved ON public.route_plans USING btree (trip_id, saved_at DESC);


--
-- Name: idx_rp_trip; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_rp_trip ON public.route_plans USING btree (trip_id, source, rank);


--
-- Name: idx_rs_station; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_rs_station ON public.route_stops USING btree (station_id);


--
-- Name: idx_station_images_station; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_station_images_station ON public.station_images USING btree (station_id);


--
-- Name: idx_station_report_media_report; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_station_report_media_report ON public.station_report_media USING btree (report_id);


--
-- Name: idx_stations_brand; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_stations_brand ON public.stations USING btree (brand_id) WHERE (deleted_at IS NULL);


--
-- Name: idx_stations_lat_lng; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_stations_lat_lng ON public.stations USING btree (lat, lng) WHERE (deleted_at IS NULL);


--
-- Name: idx_stations_operator; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_stations_operator ON public.stations USING btree (operator_id) WHERE (deleted_at IS NULL);


--
-- Name: idx_stations_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_stations_status ON public.stations USING btree (status) WHERE (deleted_at IS NULL);


--
-- Name: idx_trips_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_trips_status ON public.trips USING btree (status) WHERE (deleted_at IS NULL);


--
-- Name: idx_trips_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_trips_user ON public.trips USING btree (user_id, created_at DESC);


--
-- Name: idx_user_vehicles_info; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_vehicles_info ON public.user_vehicles USING btree (vehicle_info_id);


--
-- Name: idx_users_role; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_users_role ON public.users USING btree (role) WHERE (deleted_at IS NULL);


--
-- Name: idx_vct_connector_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_vct_connector_type ON public.vehicle_connector_types USING btree (connector_type_id);


--
-- Name: idx_vehicle_info_creator; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_vehicle_info_creator ON public.vehicles_infor USING btree (created_by_user_id);


--
-- Name: idx_vehicles_infor_brand; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_vehicles_infor_brand ON public.vehicles_infor USING btree (brand_id);


--
-- Name: idx_vehicles_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_vehicles_user ON public.user_vehicles USING btree (user_id);


--
-- Name: uq_users_email; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_users_email ON public.users USING btree (lower((email)::text));


--
-- Name: uq_users_single_admin; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_users_single_admin ON public.users USING btree (role) WHERE ((role)::text = 'admin'::text);


--
-- Name: uq_vehicle_info_active_model; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_vehicle_info_active_model ON public.vehicles_infor USING btree (brand_id, lower(btrim((model)::text))) WHERE (deleted_at IS NULL);


--
-- Name: blog_posts blog_posts_author_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blog_posts
    ADD CONSTRAINT blog_posts_author_id_fkey FOREIGN KEY (author_id) REFERENCES public.users(id);


--
-- Name: blog_posts blog_posts_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blog_posts
    ADD CONSTRAINT blog_posts_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.users(id);


--
-- Name: brands brands_created_by_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.brands
    ADD CONSTRAINT brands_created_by_user_id_fkey FOREIGN KEY (created_by_user_id) REFERENCES public.users(id);


--
-- Name: connectors connectors_connector_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.connectors
    ADD CONSTRAINT connectors_connector_type_id_fkey FOREIGN KEY (connector_type_id) REFERENCES public.connector_types(id);


--
-- Name: connectors connectors_station_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.connectors
    ADD CONSTRAINT connectors_station_id_fkey FOREIGN KEY (station_id) REFERENCES public.stations(id) ON DELETE CASCADE;


--
-- Name: favorites favorites_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.favorites
    ADD CONSTRAINT favorites_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: favorites favorites_station_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.favorites
    ADD CONSTRAINT favorites_station_id_fkey FOREIGN KEY (station_id) REFERENCES public.stations(id) ON DELETE CASCADE;


--
-- Name: operator_allowed_brands operator_allowed_brands_brand_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.operator_allowed_brands
    ADD CONSTRAINT operator_allowed_brands_brand_id_fkey FOREIGN KEY (brand_id) REFERENCES public.brands(id);


--
-- Name: operator_allowed_brands operator_allowed_brands_operator_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.operator_allowed_brands
    ADD CONSTRAINT operator_allowed_brands_operator_id_fkey FOREIGN KEY (operator_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: operator_profiles operator_profiles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.operator_profiles
    ADD CONSTRAINT operator_profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: otp_verifications otp_verifications_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.otp_verifications
    ADD CONSTRAINT otp_verifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: refresh_tokens refresh_tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refresh_tokens
    ADD CONSTRAINT refresh_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: review_media review_media_review_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_media
    ADD CONSTRAINT review_media_review_id_fkey FOREIGN KEY (review_id) REFERENCES public.reviews(id) ON DELETE CASCADE;


--
-- Name: reviews reviews_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: reviews reviews_station_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_station_id_fkey FOREIGN KEY (station_id) REFERENCES public.stations(id) ON DELETE CASCADE;


--
-- Name: route_plans route_plans_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.route_plans
    ADD CONSTRAINT route_plans_trip_id_fkey FOREIGN KEY (trip_id) REFERENCES public.trips(id) ON DELETE CASCADE;


--
-- Name: route_stops route_stops_connector_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.route_stops
    ADD CONSTRAINT route_stops_connector_id_fkey FOREIGN KEY (connector_id) REFERENCES public.connectors(id);


--
-- Name: route_stops route_stops_route_plan_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.route_stops
    ADD CONSTRAINT route_stops_route_plan_id_fkey FOREIGN KEY (route_plan_id) REFERENCES public.route_plans(id) ON DELETE CASCADE;


--
-- Name: route_stops route_stops_station_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.route_stops
    ADD CONSTRAINT route_stops_station_id_fkey FOREIGN KEY (station_id) REFERENCES public.stations(id);


--
-- Name: station_images station_images_station_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.station_images
    ADD CONSTRAINT station_images_station_id_fkey FOREIGN KEY (station_id) REFERENCES public.stations(id) ON DELETE CASCADE;


--
-- Name: station_report_media station_report_media_report_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.station_report_media
    ADD CONSTRAINT station_report_media_report_id_fkey FOREIGN KEY (report_id) REFERENCES public.station_reports(id) ON DELETE CASCADE;


--
-- Name: station_reports station_reports_connector_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.station_reports
    ADD CONSTRAINT station_reports_connector_type_id_fkey FOREIGN KEY (connector_type_id) REFERENCES public.connector_types(id);


--
-- Name: station_reports station_reports_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.station_reports
    ADD CONSTRAINT station_reports_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: station_reports station_reports_station_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.station_reports
    ADD CONSTRAINT station_reports_station_id_fkey FOREIGN KEY (station_id) REFERENCES public.stations(id) ON DELETE CASCADE;


--
-- Name: stations stations_brand_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stations
    ADD CONSTRAINT stations_brand_id_fkey FOREIGN KEY (brand_id) REFERENCES public.brands(id);


--
-- Name: stations stations_operator_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stations
    ADD CONSTRAINT stations_operator_id_fkey FOREIGN KEY (operator_id) REFERENCES public.users(id);


--
-- Name: trips trips_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trips
    ADD CONSTRAINT trips_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: trips trips_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trips
    ADD CONSTRAINT trips_vehicle_id_fkey FOREIGN KEY (vehicle_id) REFERENCES public.vehicles_infor(id);


--
-- Name: user_vehicles user_vehicles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_vehicles
    ADD CONSTRAINT user_vehicles_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: user_vehicles user_vehicles_vehicle_info_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_vehicles
    ADD CONSTRAINT user_vehicles_vehicle_info_id_fkey FOREIGN KEY (vehicle_info_id) REFERENCES public.vehicles_infor(id);


--
-- Name: vehicle_connector_types vehicle_connector_types_connector_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vehicle_connector_types
    ADD CONSTRAINT vehicle_connector_types_connector_type_id_fkey FOREIGN KEY (connector_type_id) REFERENCES public.connector_types(id) ON DELETE CASCADE;


--
-- Name: vehicle_connector_types vehicle_connector_types_vehicle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vehicle_connector_types
    ADD CONSTRAINT vehicle_connector_types_vehicle_id_fkey FOREIGN KEY (vehicle_id) REFERENCES public.vehicles_infor(id) ON DELETE CASCADE;


--
-- Name: vehicles_infor vehicles_infor_brand_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vehicles_infor
    ADD CONSTRAINT vehicles_infor_brand_id_fkey FOREIGN KEY (brand_id) REFERENCES public.brands(id);


--
-- Name: vehicles_infor vehicles_infor_created_by_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vehicles_infor
    ADD CONSTRAINT vehicles_infor_created_by_user_id_fkey FOREIGN KEY (created_by_user_id) REFERENCES public.users(id);


--
-- PostgreSQL database dump complete
--
