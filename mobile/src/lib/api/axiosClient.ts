import { create, isAxiosError, isCancel, type InternalAxiosRequestConfig } from 'axios';
import { AUTH_API } from '@/src/constants/apiEndpoints';
import { API_TIMEOUT_MS, MOBILE_API_URL } from '@/src/constants/config';
import type { ApiFailure } from '@/src/types/api';
import { createDevLogger, isDevelopmentLogging } from '@/src/lib/logging/devLogger';
import { ApiError } from './apiError';

const publicRoutes = new Set<string>(Object.values(AUTH_API).filter((path) => path !== AUTH_API.me));
export const axiosClient = create({ baseURL: MOBILE_API_URL, timeout: API_TIMEOUT_MS });
const log = createDevLogger('HTTP');
const requests = new WeakMap<InternalAxiosRequestConfig, { requestId: number; started: number }>();
let sequence = 0;

const aiRoute = (url?: string) => url?.startsWith('/v1/ai/') === true;

function requestDetails(request?: InternalAxiosRequestConfig) {
  const trace = request && requests.get(request);
  return {
    requestId: trace?.requestId,
    method: request?.method?.toUpperCase(),
    endpoint: request?.url,
    durationMs: trace && Math.max(0, Date.now() - trace.started),
  };
}

interface SessionTransport {
  accessToken(): string | undefined;
  refresh(): Promise<unknown>;
}

let session: SessionTransport | undefined;
export function configureSessionTransport(transport: SessionTransport) { session = transport; }

export function getSessionTransport() { return session; }

axiosClient.interceptors.request.use((request) => {
  if (isDevelopmentLogging) {
    requests.set(request, { requestId: ++sequence, started: Date.now() });
    log.debug('request', { ...requestDetails(request), params: request.params, body: aiRoute(request.url) ? undefined : request.data, timeoutMs: request.timeout });
  }
  if (!MOBILE_API_URL) {
    log.error('request blocked', { ...requestDetails(request), kind: 'configuration', code: 'error.api-config' });
    throw new ApiError(undefined, 'error.api-config');
  }
  if (request.url && !publicRoutes.has(request.url)) {
    const token = session?.accessToken();
    if (token) request.headers.set('Authorization', `Bearer ${token}`);
  }
  return request;
});

axiosClient.interceptors.response.use((response) => {
  if (isDevelopmentLogging) log.info('response', {
    ...requestDetails(response.config), status: response.status, body: aiRoute(response.config.url) ? undefined : response.data,
  });
  return response;
}, async (error: unknown) => {
  if (!isAxiosError<Partial<ApiFailure>>(error)) throw error;
  const request = error.config;
  if (isCancel(error)) {
    if (isDevelopmentLogging) log.debug('request canceled', { ...requestDetails(request), kind: 'canceled' });
    throw error;
  }
  const kind = error.response ? 'http'
    : error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT' ? 'timeout' : 'network';
  if (isDevelopmentLogging) {
    const details = { ...requestDetails(request), kind, status: error.response?.status,
      timeoutMs: request?.timeout, code: error.code, body: aiRoute(request?.url) ? undefined : error.response?.data };
    if (error.response && error.response.status < 500) log.warn('request failed', details);
    else log.error('request failed', details);
  }
  const transport = session;
  if (error.response?.status === 401 && request?.url && !publicRoutes.has(request.url)
      && !('sessionRetried' in request) && transport?.accessToken()) {
    const issued = request.headers.get('Authorization');
    if (issued === `Bearer ${transport.accessToken()}`) await transport.refresh();
    if (isDevelopmentLogging) log.debug('retry after session refresh', requestDetails(request));
    const retry = { ...request, sessionRetried: true };
    return axiosClient.request(retry);
  }
  throw new ApiError(error.response?.status, error.response?.data?.code, kind);
});
