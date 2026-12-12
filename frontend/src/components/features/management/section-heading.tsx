import { BaseButton } from "@/components/base/base-button";
import type { SectionHeadingProps } from "@/types/management-ui";

export function SectionHeading({
  title,
  description,
  action,
  onAction,
  disabled,
}: SectionHeadingProps) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-line/70 pb-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          {title}
        </h1>
        {description && <p className="mt-1.5 text-sm text-muted">{description}</p>}
      </div>
      {action && <BaseButton
        variant="primary"
        disabled={disabled}
        onClick={onAction}
      >
        {action}
      </BaseButton>}
    </header>
  );
}
