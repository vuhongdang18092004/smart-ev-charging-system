"use client";

import { Fragment, useCallback, useState } from "react";
import { BaseInput } from "@/components/base/base-input";
import { BaseSelect } from "@/components/base/base-select";
import { COPY } from "@/constants/management";
import {
  VEHICLE_CONNECTOR_GROUPS,
  VEHICLE_CONSUMPTION_FIELD,
  VEHICLE_INFO_COPY as text,
  VEHICLE_POWER_FIELDS,
} from "@/constants/vehicle-info";
import { WEB_ROLE } from "@/constants/web-auth";
import { useResource } from "@/hooks/use-resource";
import {
  vehicleInfoFormValues,
  vehicleInfoSchema,
} from "@/schemas/vehicle-info";
import { getConnectorTypes } from "@/services/connector-type-service";
import { getBrands } from "@/services/brand-service";
import {
  deleteVehicleInfo,
  getVehicleInfo,
  getVehicleInfoList,
  saveVehicleInfo,
} from "@/services/vehicle-info-service";
import type { WebUser } from "@/types/web-auth";
import { namedOptions } from "@/utils/management-options";
import { formatVehicleConsumptionEstimate } from "@/utils/vehicle-consumption";
import { CatalogPage } from "../management/catalog-page";
import { ResourceFeedback } from "../management/resource-feedback";
import { VehicleEnergyFields } from "./vehicle-energy-fields";

function VehicleDetail({ id, brand }: { id: string; brand: string }) {
  const load = useCallback(
    (signal: AbortSignal) => getVehicleInfo(id, signal),
    [id],
  );
  const resource = useResource(load);
  const row = resource.data;
  const estimate = row && formatVehicleConsumptionEstimate(row.battery_kwh, row.range_nedc_km);
  return (
    <>
      <ResourceFeedback {...resource} />
      {row && (
        <dl>
          <dt>{COPY.brand}</dt>
          <dd>{brand}</dd>
          <dt>{text.model}</dt>
          <dd>{row.model}</dd>
          <dt>{text.battery}</dt>
          <dd>{row.battery_kwh}</dd>
          <dt>{text.range}</dt>
          <dd>{row.range_nedc_km}</dd>
          <dt>{VEHICLE_CONSUMPTION_FIELD.label}</dt>
          <dd>{row.consumption_kwh_per_km ?? (estimate ? text.consumptionEstimate(estimate) : text.unknown)}</dd>
          {VEHICLE_POWER_FIELDS.map(({ name, label }) => (
            <Fragment key={name}>
              <dt>{label}</dt>
              <dd>{row[name] ?? text.unknown}</dd>
            </Fragment>
          ))}
          <dt>{text.connectors}</dt>
          <dd className="flex flex-wrap gap-2">
            {row.connector_types?.length
              ? row.connector_types.map((connector) => (
                  <span
                    className="rounded-full border border-line px-2 py-1 text-sm"
                    key={connector.id}
                  >
                    {connector.name} · {connector.current_type}
                    {connector.is_active === true ? "" : ` · ${text.inactive}`}
                  </span>
                ))
              : text.unknown}
          </dd>
        </dl>
      )}
    </>
  );
}

export function VehicleInfoPage({ user }: { user: WebUser }) {
  const brands = useResource(getBrands);
  const connectors = useResource(getConnectorTypes);
  const connectorOptions = connectors.data;
  const [keyword, setKeyword] = useState("");
  const [brandId, setBrandId] = useState("");
  const load = useCallback(
    (signal: AbortSignal) => getVehicleInfoList(keyword, brandId, signal),
    [keyword, brandId],
  );
  const brandOptions = namedOptions(brands.data ?? []);
  const brandName = (id: string) =>
    brands.data?.find((brand) => brand.id === id)?.name ?? COPY.empty;
  return (
    <CatalogPage
      title={text.title}
      description={text.description}
      action={text.create}
      load={load}
      editTitle={text.edit}
      toolbar={
        <div className="mb-4 grid gap-4 sm:grid-cols-2">
          <BaseInput
            name="keyword"
            label={text.search}
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
          />
          <BaseSelect
            name="brandId"
            label={COPY.brand}
            value={brandId}
            onChange={(event) => setBrandId(event.target.value)}
            options={[{ value: "", label: text.allBrands }, ...brandOptions]}
          />
          <ResourceFeedback {...brands} />
        </div>
      }
      create={(form) =>
        saveVehicleInfo(vehicleInfoSchema.parse(vehicleInfoFormValues(form)))
      }
      update={(row, form) =>
        saveVehicleInfo(
          vehicleInfoSchema.parse(vehicleInfoFormValues(form)),
          row.id,
        )
      }
      remove={(row) => deleteVehicleInfo(row.id)}
      canEdit={(row) =>
        user.role === WEB_ROLE.admin || row.created_by_user_id === user.id
      }
      secondaryAction={{
        label: text.detail,
        render: (row) => (
          <VehicleDetail id={row.id} brand={brandName(row.brand_id)} />
        ),
      }}
      columns={[
        { id: "model", header: text.model, render: (row) => row.model },
        {
          id: "brand",
          header: COPY.brand,
          render: (row) => brandName(row.brand_id),
        },
        {
          id: "battery",
          header: text.battery,
          render: (row) => row.battery_kwh,
        },
        { id: "range", header: text.range, render: (row) => row.range_nedc_km },
      ]}
      fields={(row) => (
        <>
          <BaseSelect
            name="brand_id"
            label={COPY.brand}
            defaultValue={row?.brand_id ?? ""}
            required
            options={[{ value: "", label: COPY.select }, ...brandOptions]}
          />
          <BaseInput
            name="model"
            label={text.model}
            defaultValue={row?.model}
            required
            maxLength={100}
          />
          <VehicleEnergyFields key={row?.id} vehicle={row} />
          {VEHICLE_POWER_FIELDS.map(({ name, label, step, max }) => (
            <BaseInput
              key={name}
              name={name}
              label={label}
              type="number"
              step={step}
              min={step}
              max={max}
              defaultValue={row?.[name] ?? ""}
            />
          ))}
          <fieldset className="grid gap-4 rounded-xl border border-line bg-surface-muted p-4">
            <legend className="px-1 text-sm font-semibold">
              {text.connectors}
            </legend>
            <ResourceFeedback {...connectors} />
            {connectorOptions && (
              <>
                <input
                  type="hidden"
                  name="connector_types_loaded"
                  value="true"
                />
                {VEHICLE_CONNECTOR_GROUPS.map((group) => {
                  const selected = new Set(
                    row?.connector_types?.map((connector) => connector.id),
                  );
                  const options = connectorOptions.filter(
                    (connector) =>
                      connector.current_type === group &&
                      (connector.is_active === true ||
                        selected.has(connector.id)),
                  );
                  return (
                    <div key={group}>
                      <p className="text-sm font-semibold">{group}</p>
                      {options.length ? (
                        options.map((connector) => (
                          <label
                            key={connector.id}
                            className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-sm hover:bg-surface"
                          >
                            <input
                              type="checkbox"
                              className="size-4 shrink-0 accent-brand"
                              name="connector_type_ids"
                              value={connector.id}
                              defaultChecked={selected.has(connector.id)}
                            />
                            {connector.name} · {connector.code}
                            {connector.is_active === true
                              ? ""
                              : ` · ${text.inactive}`}
                          </label>
                        ))
                      ) : (
                        <p className="text-sm">{text.unknown}</p>
                      )}
                    </div>
                  );
                })}
              </>
            )}
          </fieldset>
        </>
      )}
    />
  );
}
