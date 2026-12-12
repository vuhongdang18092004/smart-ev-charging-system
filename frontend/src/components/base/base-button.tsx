import type { BaseButtonProps, ButtonSize, ButtonVariant } from "@/types/base-components";

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "border border-transparent bg-brand text-on-brand shadow-xs hover:bg-brand-hover",
  secondary:
    "border border-line bg-surface-muted text-ink shadow-2xs hover:bg-line/70",
  danger:
    "border border-transparent bg-danger text-white shadow-xs hover:opacity-90",
  ghost: "border border-transparent bg-transparent text-muted hover:bg-surface-muted hover:text-ink",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "px-3 py-1.5 text-xs",
  md: "px-4 py-2 text-sm",
};

export function BaseButton({
  type = "button",
  variant,
  size = "md",
  className = "",
  ...props
}: BaseButtonProps) {
  const resolvedVariant: ButtonVariant =
    variant ?? (type === "submit" ? "primary" : "secondary");

  return (
    <button
      {...props}
      type={type}
      className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl font-medium transition-all duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50 ${VARIANT_CLASSES[resolvedVariant]} ${SIZE_CLASSES[size]} ${className}`}
    />
  );
}
