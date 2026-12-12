import { BaseButton } from "@/components/base/base-button";
import { COPY } from "@/constants/management";
import type { ResourceFeedbackProps } from "@/types/management-ui";
import { errorMessage } from "@/utils/form-errors";

export function ResourceFeedback({
  loading,
  error,
  refresh,
}: ResourceFeedbackProps) {
  if (loading)
    return (
      <p role="status" className="py-5 text-sm text-muted">
        {COPY.loading}
      </p>
    );
  if (!error) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger-soft p-3.5">
      <p role="alert" className="text-sm text-danger-ink">
        {errorMessage(error)}
      </p>
      <BaseButton size="sm" variant="secondary" onClick={refresh}>
        {COPY.retry}
      </BaseButton>
    </div>
  );
}
