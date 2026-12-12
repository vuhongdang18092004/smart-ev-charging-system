"use client";

import { formatVnd } from "@/lib/format-vnd";
import { useCallback, useState, type FormEvent } from "react";
import { BaseButton } from "@/components/base/base-button";
import { BaseInput } from "@/components/base/base-input";
import { BaseModal } from "@/components/base/base-modal";
import { BasePagination } from "@/components/base/base-pagination";
import { BaseSelect } from "@/components/base/base-select";
import { BaseTable } from "@/components/base/base-table";
import {
  COPY,
  STATION_PAGE_SIZE,
  STATION_STATUSES,
  VALUE_LABELS,
} from "@/constants/management";
import {
  LOCATION_TYPES,
  PARKING_FEE_TYPES,
  STATION_MEDIA_COPY,
} from "@/constants/station-media";
import { useResource } from "@/hooks/use-resource";
import { STATION_MAP_COPY } from "@/constants/station-map";
import { WEB_ROLE } from "@/constants/web-auth";
import type { WebUser } from "@/types/web-auth";
import { getConnectorTypes } from "@/services/connector-type-service";
import { getOperators } from "@/services/operator-service";
import { getStations, getStationsForMap } from "@/services/station-service";
import type { Station, StationFilters } from "@/types/management";
import type { StationManagementAction } from "@/types/management-ui";
import { namedOptions, valueOptions } from "@/utils/management-options";
import { formatStationRating } from "@/utils/station-media";
import { ResourceFeedback } from "../management/resource-feedback";
import { SectionHeading } from "../management/section-heading";
import { StationDetails } from "./station-details";
import { StationForm } from "./station-form";
import { StationMapResults } from "./station-map-results";

const initialFilters: StationFilters = {
  keyword: "",
  operatorId: "",
  status: "",
  locationType: "",
  parkingFeeType: "",
  page: 0,
  size: STATION_PAGE_SIZE,
};
const allOption = { value: "", label: COPY.all };

export function StationsPage({ user }: { user: WebUser }) {
  const [filters, setFilters] = useState(initialFilters);
  const [selected, setSelected] = useState<{
    id: string;
    action?: StationManagementAction;
  }>();
  const [mapSelectedId, setMapSelectedId] = useState<string>();
  const [mapMode, setMapMode] = useState(false);
  const [creating, setCreating] = useState(false);
  const operators = useResource(getOperators);
  const types = useResource(getConnectorTypes);
  const loadStations = useCallback(
    (signal: AbortSignal) =>
      mapMode
        ? getStationsForMap(filters, signal)
        : getStations(filters, signal),
    [filters, mapMode],
  );
  const stations = useResource(loadStations, mapMode);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMapSelectedId(undefined);
    const form = new FormData(event.currentTarget);
    setFilters({
      ...initialFilters,
      keyword: String(form.get("keyword") ?? ""),
      operatorId: String(form.get("operatorId") ?? ""),
      status: String(form.get("status") ?? ""),
      locationType: String(form.get("locationType") ?? ""),
      parkingFeeType: String(form.get("parkingFeeType") ?? ""),
    });
  }

  const admin = user.role === WEB_ROLE.admin;
  const operatorItems = admin
    ? (operators.data ?? [])
    : (operators.data ?? []).filter((operator) => operator.id === user.id);
  const connectorTypes = types.data ?? [];
  const ready = (!admin || operatorItems.length > 0) && Boolean(types.data);

  return (
    <div className="grid gap-6">
      <SectionHeading
        title={COPY.stations}
        description={COPY.stationDescription}
        action={COPY.addStation}
        disabled={!ready}
        onAction={() => setCreating(true)}
      />
      <div className="grid gap-2">
        {operators.error !== undefined && <ResourceFeedback {...operators} />}
        {types.error !== undefined && <ResourceFeedback {...types} />}
        {admin && operators.data && !operatorItems.length && (
          <p className="rounded-xl border border-line bg-surface p-3 text-sm text-muted">
            {COPY.noReference}
          </p>
        )}
      </div>
      <section className="grid gap-5 rounded-2xl border border-line bg-surface p-5 shadow-xs">
        <div
          role="group"
          aria-label={STATION_MAP_COPY.view}
          className="inline-flex w-fit flex-wrap gap-1 rounded-xl border border-line bg-surface-muted p-1"
        >
          <BaseButton
            size="sm"
            variant={!mapMode ? "primary" : "ghost"}
            aria-pressed={!mapMode}
            onClick={() => setMapMode(false)}
          >
            {STATION_MAP_COPY.list}
          </BaseButton>
          <BaseButton
            size="sm"
            variant={mapMode ? "primary" : "ghost"}
            aria-pressed={mapMode}
            onClick={() => setMapMode(true)}
          >
            {STATION_MAP_COPY.map}
          </BaseButton>
        </div>
        <form
          onSubmit={applyFilters}
          onReset={() => {
            setMapSelectedId(undefined);
            setFilters(initialFilters);
          }}
          className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
        >
          <BaseInput
            label={COPY.search}
            name="keyword"
            type="search"
            maxLength={200}
          />
          <BaseSelect
            label={COPY.operator}
            name="operatorId"
            options={[allOption, ...namedOptions(operatorItems)]}
          />
          <BaseSelect
            label={COPY.status}
            name="status"
            options={[allOption, ...valueOptions(STATION_STATUSES)]}
          />
          <BaseSelect
            label={STATION_MEDIA_COPY.locationType}
            name="locationType"
            options={[
              allOption,
              ...LOCATION_TYPES.map((value) => ({
                value,
                label: STATION_MEDIA_COPY.location[value],
              })),
            ]}
          />
          <BaseSelect
            label={STATION_MEDIA_COPY.parkingFeeType}
            name="parkingFeeType"
            options={[
              allOption,
              ...PARKING_FEE_TYPES.map((value) => ({
                value,
                label: STATION_MEDIA_COPY.parking[value],
              })),
            ]}
          />
          <div className="flex gap-2">
            <BaseButton type="submit" variant="primary">
              {COPY.apply}
            </BaseButton>
            <BaseButton type="reset" variant="secondary">
              {COPY.reset}
            </BaseButton>
          </div>
        </form>
        <ResourceFeedback {...stations} />
        {mapMode && stations.data && (
          <StationMapResults
            stations={stations.data.content}
            selectedId={mapSelectedId}
            onSelect={setMapSelectedId}
            user={user}
            operators={operatorItems}
            onOpen={(id, action) => setSelected({ id, action })}
          />
        )}
        {!mapMode && stations.data && (
          <div className="grid gap-4">
            <p className="text-sm font-medium text-muted">
              {COPY.total(stations.data.total_elements)}
            </p>
            <BaseTable<Station>
              caption={COPY.stations}
              rows={stations.data.content}
              getRowKey={(row) => row.id}
              columns={[
                {
                  id: "station",
                  header: COPY.station,
                  render: (row) => (
                    <div className="min-w-36">
                      <p className="font-semibold text-ink">{row.name}</p>
                      <p className="text-xs text-muted">{row.address}</p>
                    </div>
                  ),
                },
                {
                  id: "price",
                  header: COPY.price,
                  render: (row) => row.price_per_kwh == null ? COPY.empty : `${formatVnd(row.price_per_kwh)}/kWh`,
                },
                {
                  id: "operator",
                  header: COPY.operator,
                  render: (row) =>
                    operatorItems.find(
                      (operator) => operator.id === row.operator_id,
                    )?.name ?? COPY.empty,
                },
                {
                  id: "status",
                  header: COPY.status,
                  render: (row) => (
                    <span
                      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                        row.status === "open"
                          ? "bg-brand-soft text-brand-ink"
                          : "bg-surface-muted text-muted"
                      }`}
                    >
                      {row.status ? VALUE_LABELS[row.status] : COPY.empty}
                    </span>
                  ),
                },
                {
                  id: "location-type",
                  header: STATION_MEDIA_COPY.locationType,
                  render: (row) => (
                    <span className="inline-flex rounded-full bg-surface-muted px-2.5 py-1 text-xs font-medium text-ink">
                      {STATION_MEDIA_COPY.location[row.location_type] ??
                        COPY.empty}
                    </span>
                  ),
                },
                {
                  id: "parking-fee",
                  header: STATION_MEDIA_COPY.parkingFeeType,
                  render: (row) =>
                    STATION_MEDIA_COPY.parking[row.parking_fee_type] ??
                    COPY.empty,
                },
                {
                  id: "rating",
                  header: STATION_MEDIA_COPY.rating,
                  render: (row) =>
                    formatStationRating(row.avg_rating, row.rating_count),
                },
                {
                  id: "actions",
                  header: COPY.actions,
                  render: (row) => (
                    <BaseButton
                      size="sm"
                      variant="secondary"
                      onClick={() => setSelected({ id: row.id })}
                    >
                      {COPY.view}
                    </BaseButton>
                  ),
                },
              ]}
            />
            <BasePagination
              page={stations.data.page + 1}
              pageCount={stations.data.total_pages}
              onPageChange={(page) =>
                setFilters((current) => ({ ...current, page: page - 1 }))
              }
            />
          </div>
        )}
      </section>
      {creating && (
        <BaseModal
          open
          wide
          title={COPY.addStation}
          onClose={() => setCreating(false)}
        >
          <StationForm
            operatorLocked={!admin}
            operators={operatorItems}
            types={connectorTypes}
            onSuccess={() => {
              setCreating(false);
              stations.refresh();
            }}
          />
        </BaseModal>
      )}
      {selected && (
        <StationDetails
          key={selected.id}
          user={user}
          initialAction={selected.action}
          canManageFeedback={admin}
          id={selected.id}
          operators={operatorItems}
          types={connectorTypes}
          onClose={() => setSelected(undefined)}
          onChange={stations.refresh}
          onDelete={() => {
            setSelected(undefined);
            setMapSelectedId((id) => (id === selected.id ? undefined : id));
            if (
              !mapMode &&
              filters.page > 0 &&
              (stations.data?.content.length ?? 0) <= 1
            ) {
              setFilters((current) => ({ ...current, page: current.page - 1 }));
            } else stations.refresh();
          }}
        />
      )}
    </div>
  );
}
