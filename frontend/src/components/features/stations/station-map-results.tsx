"use client";

import { formatVnd } from "@/lib/format-vnd";
import dynamic from "next/dynamic";
import { BaseButton } from "@/components/base/base-button";
import { BaseSelect } from "@/components/base/base-select";
import { COPY, VALUE_LABELS } from "@/constants/management";
import { STATION_MAP_COPY as text } from "@/constants/station-map";
import type { StationMapResultsProps } from "@/types/management-ui";
import {
  canManageStation,
  hasStationCoordinates,
} from "@/utils/station-management";
import { formatStationRating } from "@/utils/station-media";

const StationMap = dynamic(
  () => import("./station-map").then((module) => module.StationMap),
  {
    ssr: false,
    loading: () => (
      <div
        className="grid h-104 place-items-center rounded-xl bg-workspace text-sm"
        role="status"
      >
        {COPY.loading}
      </div>
    ),
  },
);

export function StationMapResults({
  stations,
  selectedId,
  onSelect,
  user,
  operators,
  onOpen,
}: StationMapResultsProps) {
  const selected = stations.find((station) => station.id === selectedId);
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <StationMap
        stations={stations}
        selectedId={selected?.id}
        onSelect={onSelect}
      />
      <aside className="grid content-start gap-4 rounded-xl border border-line bg-surface-muted p-4">
        <div>
          <h2 className="font-semibold text-ink">{text.results}</h2>
          <p className="text-sm text-muted">
            {text.located(
              stations.filter(hasStationCoordinates).length,
              stations.length,
            )}
          </p>
        </div>
        {stations.length > 0 ? (
          <BaseSelect
            label={COPY.station}
            value={selected?.id ?? ""}
            onChange={(event) => onSelect(event.target.value)}
            options={[
              { label: COPY.select, value: "" },
              ...stations.map(({ id, name }) => ({ label: name, value: id })),
            ]}
          />
        ) : (
          <p className="text-sm text-muted">{text.empty}</p>
        )}
        {selected ? (
          <div
            className="grid gap-3 rounded-xl border border-line bg-surface p-4 shadow-2xs"
            aria-live="polite"
          >
            <div>
              <h3 className="font-semibold text-ink">{selected.name}</h3>
              <p className="text-sm text-muted">{selected.address}</p>
            </div>
            <dl className="grid gap-2 text-sm">
              <div>
                <dt className="font-medium">{COPY.price}</dt>
                <dd>{selected.price_per_kwh == null ? COPY.empty : `${formatVnd(selected.price_per_kwh)}/kWh`}</dd>
              </div>
              <div>
                <dt className="font-medium">{COPY.phone}</dt>
                <dd>{selected.phone ?? COPY.empty}</dd>
              </div>
              <div>
                <dt className="font-medium">{COPY.operator}</dt>
                <dd>
                  {operators.find(({ id }) => id === selected.operator_id)
                    ?.name ?? COPY.empty}
                </dd>
              </div>
              <div>
                <dt className="font-medium">{COPY.status}</dt>
                <dd>
                  {selected.status ? VALUE_LABELS[selected.status] : COPY.empty}
                </dd>
              </div>
            </dl>
            <p className="text-sm">
              {formatStationRating(selected.avg_rating, selected.rating_count)}
            </p>
            {!hasStationCoordinates(selected) && (
              <p className="text-sm">{text.noCoordinates}</p>
            )}
            <div className="flex flex-wrap gap-2">
              <BaseButton
                size="sm"
                variant="primary"
                onClick={() => onOpen(selected.id)}
              >
                {COPY.view}
              </BaseButton>
              {canManageStation(user, selected) && (
                <>
                  <BaseButton
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      onOpen(selected.id, { kind: "edit-station" })
                    }
                  >
                    {COPY.edit}
                  </BaseButton>
                  <BaseButton
                    size="sm"
                    variant="danger"
                    onClick={() =>
                      onOpen(selected.id, { kind: "delete-station" })
                    }
                  >
                    {COPY.delete}
                  </BaseButton>
                </>
              )}
            </div>
          </div>
        ) : (
          stations.length > 0 && (
            <p className="text-sm text-muted">{text.choose}</p>
          )
        )}
      </aside>
    </div>
  );
}
