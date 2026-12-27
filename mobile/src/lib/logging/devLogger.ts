type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export const isDevelopmentLogging = typeof __DEV__ !== 'undefined' && __DEV__;

// Only explicitly approved fields can leave this module. Never print raw objects or Error instances.
const numberFields = new Set([
  'requestId', 'durationMs', 'status', 'timeoutMs', 'page', 'size', 'total_elements', 'total_pages',
  'search_radius_km', 'initial_soc', 'target_soc', 'reserve_soc', 'top_k', 'd', 't', 'c',
  'initial_range_km', 'direct_distance_km', 'direct_drive_time_min', 'post_charge_range_km',
  'distance_km', 'estimated_minutes', 'cost_vnd', 'rank', 'rating', 'matrix_elements_requested',
  'bounding_box_compatible_candidates', 'total_corridor_candidates', 'compatible_candidates',
  'evaluated_candidates', 'feasible_candidates', 'rankable_candidates', 'returned_candidates',
  'unreachable_candidates', 'energy_rejected_candidates', 'unknown_charging_time_options',
  'unknown_cost_options', 'stationCount', 'corridorCount',
]);
const booleanFields = new Set([
  'success', 'manual_planning_required', 'candidate_search_truncated', 'has_reviewed',
  'hasVehicle', 'hasOrigin', 'hasDestination', 'hasResolvedDestination',
]);
const groupFields = new Set(['params', 'body', 'data', 'result', 'trip_summary', 'metadata', 'weights']);
const arrayFields = new Set(['content', 'stations', 'corridor_stations', 'polyline', 'stops', 'connector_type_ids']);
const hiddenFields = new Set([
  'origin', 'destination', 'user_vehicle_id', 'suggestion_id', 'plan_id', 'vehicle_id',
  'credentials', 'email', 'password', 'otp', 'access_token', 'refresh_token', 'api_key',
]);
const enumStrings = new Set([
  'GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS',
  'NEARBY', 'NO_CHARGE_REQUIRED', 'SINGLE_STOP_POSSIBLE', 'MULTI_STOP_REQUIRED',
  'NO_FEASIBLE_SINGLE_STOP', 'INSUFFICIENT_INITIAL_RANGE',
  'http', 'backend', 'backend-validation', 'configuration', 'network', 'timeout', 'canceled',
  'input-validation', 'response-validation', 'unexpected', 'not-found', 'conflict', 'server',
  'suggest', 'preview', 'save', 'query', 'mutation',
  'plan-invalid', 'preview-expired', 'fallback', 'local-message', 'manual', 'suggested',
  'ERR_NETWORK', 'ECONNABORTED', 'ETIMEDOUT', 'ERR_CANCELED', 'ERR_BAD_RESPONSE', 'ERR_BAD_REQUEST',
]);
const endpointSegments = new Set([
  'api', 'v1', 'auth', 'sign-in', 'login', 'register', 'verify-email', 'verify-otp', 'resend-otp',
  'forgot-password', 'reset-password', 'refresh', 'logout', 'me', 'stations', 'suggestions', 'trips',
  'preview', 'suggest-stations', 'reviews', 'reports', 'feedback', 'images', 'public', 'blog-posts',
  'user-vehicles', 'vehicle-options', 'favorites',
]);

export function safeEndpoint(url?: string) {
  if (!url) return '/';
  const path = url.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, '').split(/[?#]/, 1)[0];
  return '/' + path.split('/').filter(Boolean)
    .map((segment) => endpointSegments.has(segment) ? segment : ':param').join('/');
}

function safeFields(value: unknown, depth = 0): Record<string, unknown> | string | number | boolean | null {
  if (value == null) return null;
  if (Array.isArray(value)) return { count: value.length };
  if (typeof value !== 'object' || depth >= 5) return '[redacted]';
  const filtered: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (numberFields.has(key) && typeof item === 'number' && Number.isFinite(item)) filtered[key] = item;
    else if (booleanFields.has(key) && typeof item === 'boolean') filtered[key] = item;
    else if (groupFields.has(key)) filtered[key] = safeFields(item, depth + 1);
    else if (arrayFields.has(key) && Array.isArray(item)) filtered[key] = { count: item.length };
    else if (hiddenFields.has(key)) filtered[key] = item == null ? null : '[redacted]';
    else if (key === 'endpoint' && typeof item === 'string') filtered[key] = safeEndpoint(item);
    else if (key === 'code' && typeof item === 'string'
        && (/^error\.[a-z-]{1,65}$/.test(item) || enumStrings.has(item))) filtered[key] = item;
    else if (['method', 'mode', 'kind', 'operation', 'ui', 'source'].includes(key)
        && typeof item === 'string' && enumStrings.has(item)) filtered[key] = item;
  }
  return filtered;
}

export function createDevLogger(scope: string) {
  function log(level: LogLevel, event: string, details?: unknown) {
    if (!isDevelopmentLogging) return;
    console[level](`[ChargeOps][${level.toUpperCase()}][${scope}] ${event}`, safeFields(details));
  }
  return {
    debug: (event: string, details?: unknown) => log('debug', event, details),
    info: (event: string, details?: unknown) => log('info', event, details),
    warn: (event: string, details?: unknown) => log('warn', event, details),
    error: (event: string, details?: unknown) => log('error', event, details),
  };
}
