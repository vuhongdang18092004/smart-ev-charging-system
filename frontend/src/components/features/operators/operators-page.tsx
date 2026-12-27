"use client";

import { useRef, useState } from "react";
import { BaseInput } from "@/components/base/base-input";
import { BaseSelect } from "@/components/base/base-select";
import {
  CATALOG_DEFAULTS,
  CATALOG_LIMITS,
  COPY,
  OPERATOR_ACCESS,
  OPERATOR_ACCESS_SPECIFIC,
  OPERATOR_STATUSES,
  VALUE_LABELS,
} from "@/constants/management";
import {
  inviteOperatorSchema,
  updateOperatorSchema,
} from "@/schemas/management";
import { WEB_AUTH_COPY } from "@/constants/web-auth";
import {
  inviteOperator,
  getOperators,
  updateOperator,
  uploadOperatorLogo,
  deleteOperatorLogo,
  setOperatorLogoUrl,
} from "@/services/operator-service";
import { ApiError } from "@/lib/api-error";
import { errorMessage } from "@/utils/form-errors";
import { valueOptions } from "@/utils/management-options";
import { CatalogPage } from "../management/catalog-page";
import { OperatorLogoFields, readLogoChange } from "./operator-logo-fields";
import { AllowedBrandsForm } from "./allowed-brands-form";

export function OperatorsPage() {
  const [notice, setNotice] = useState("");
  const savedDetails = useRef<{ id: string; fingerprint: string } | undefined>(undefined);
  return (
    <div className="grid gap-3">
    {notice && <p role="status" className="text-sm text-brand-ink">{notice}</p>}
    <CatalogPage
      title={COPY.operators}
      description={COPY.operatorDescription}
      action={WEB_AUTH_COPY.inviteOperator}
      load={getOperators}
      create={(form) =>
        inviteOperator(inviteOperatorSchema.parse(Object.fromEntries(form)))
      }
      editTitle={COPY.editOperator}
      update={async (row, form) => {
        setNotice("");
        const details = updateOperatorSchema.parse(Object.fromEntries(form));
        const logo = readLogoChange(form);
        const fingerprint = JSON.stringify(details);
        if (savedDetails.current?.id !== row.id || savedDetails.current.fingerprint !== fingerprint) {
          await updateOperator(row.id, details);
          savedDetails.current = { id: row.id, fingerprint };
        }
        try {
          if (logo.kind === "file") await uploadOperatorLogo(row.id, logo.file);
          else if (logo.kind === "url" && logo.url !== row.logo_url) await setOperatorLogoUrl(row.id, logo.url);
          else if (logo.kind === "remove") await deleteOperatorLogo(row.id);
        } catch (cause) {
          throw new ApiError("Thông tin đơn vị đã lưu. Logo chưa lưu. " + errorMessage(cause), undefined, undefined, cause);
        }
        savedDetails.current = undefined;
        setNotice("Đã cập nhật đơn vị vận hành.");
      }}
      secondaryAction={{
        label: "Hãng cho phép",
        render: (row, onSuccess) => <AllowedBrandsForm operatorId={row.id} onSuccess={onSuccess} />,
      }}
      fields={(row) => (
        <>
          <BaseInput
            label={COPY.name}
            name="name"
            maxLength={CATALOG_LIMITS.name}
            defaultValue={row?.name}
            required
          />
          <BaseInput
            label={COPY.email}
            name="email"
            type="email"
            maxLength={CATALOG_LIMITS.email}
            defaultValue={row?.email}
            required
          />
          {row && (
            <>
              <BaseInput
                label={COPY.password}
                name="password"
                type="password"
                autoComplete="new-password"
                aria-describedby="operator-password-hint"
              />
              {row && (
                <p
                  id="operator-password-hint"
                  className="text-sm text-muted"
                >
                  {COPY.optionalPassword}
                </p>
              )}
              {row && (
                <BaseSelect
                  label={COPY.status}
                  name="status"
                  options={[
                    { value: "", label: COPY.empty },
                    ...valueOptions(OPERATOR_STATUSES),
                  ]}
                  defaultValue={row.status ?? ""}
                />
              )}
              <BaseSelect
                label={COPY.access}
                name="access_type"
                options={valueOptions(OPERATOR_ACCESS)}
                defaultValue={
                  row?.access_type ?? CATALOG_DEFAULTS.operatorAccess
                }
              />
              <BaseInput
                label={COPY.endpoint}
                name="api_endpoint"
                maxLength={CATALOG_LIMITS.url}
                defaultValue={row?.api_endpoint ?? ""}
              />
              <OperatorLogoFields current={row.logo_url} />
            </>
          )}
        </>
      )}
      columns={[
        { id: "name", header: COPY.name, render: (row) => row.name },
        { id: "email", header: COPY.email, render: (row) => row.email },
        {
          id: "status",
          header: COPY.status,
          render: (row) => (row.status ? VALUE_LABELS[row.status] : COPY.empty),
        },
        {
          id: "allowed-brands",
          header: COPY.allowedBrands,
          render: (row) =>
            row.access_type !== OPERATOR_ACCESS_SPECIFIC ? (
              <span className="rounded-full bg-workspace px-2 py-1">
                {VALUE_LABELS[row.access_type]}
              </span>
            ) : row.allowedBrands.length ? (
              <ul className="flex flex-wrap gap-1">
                {row.allowedBrands.map((brand) => (
                  <li
                    key={brand.id}
                    className="rounded-full bg-workspace px-2 py-1"
                  >
                    {brand.name}
                  </li>
                ))}
              </ul>
            ) : (
              COPY.noAllowedBrands
            ),
        },
      ]}
    />
    </div>
  );
}
