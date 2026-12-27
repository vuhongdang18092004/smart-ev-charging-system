// Marker images come from remote operator profiles. Reject unusable URLs before mounting Image.
export function operatorMarkerLogoUrl(value?: string | null): string | undefined {
  if (!value?.trim()) return undefined;
  try {
    const url = new URL(value.trim());
    return (url.protocol === 'https:' || url.protocol === 'http:') && !!url.hostname
      ? value.trim() : undefined;
  } catch {
    return undefined;
  }
}
