import { fetch } from 'expo/fetch';
import { MOBILE_API_URL } from '@/src/constants/config';
import { ApiError } from '@/src/lib/api/apiError';
import { getSessionTransport } from '@/src/lib/api/axiosClient';
import { createSseParser } from '../utils/streamProtocol';
import { AI_API } from './aiChatService';

const SSE_IDLE_TIMEOUT = 25_000;

export async function streamMessage(id: string, signal: AbortSignal, onEvent: (name: string, data: string) => void) {
  const session = getSessionTransport();
  const token = session?.accessToken();
  if (!MOBILE_API_URL) throw new ApiError(undefined, 'error.api-config');
  if (!token || !session) throw new ApiError(401);
  if (signal.aborted) return;
  const url = MOBILE_API_URL.replace(/\/$/, '') + AI_API + '/messages/' + id + '/stream';
  const connection = new AbortController();
  const abort = () => connection.abort();
  signal.addEventListener('abort', abort, { once: true });
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;
  function resetTimeout() {
    clearTimeout(timeout);
    timeout = setTimeout(() => { timedOut = true; abort(); }, SSE_IDLE_TIMEOUT);
  }
  const request = (access: string) => fetch(url, {
    signal: connection.signal, headers: { Authorization: 'Bearer ' + access, Accept: 'text/event-stream' },
  });
  try {
    resetTimeout();
    let response = await request(token);
    if (response.status === 401 && !connection.signal.aborted) {
      await response.body?.cancel();
      if (token === session.accessToken()) await session.refresh();
      const refreshed = session.accessToken();
      if (!refreshed || connection.signal.aborted) throw new ApiError(401);
      response = await request(refreshed);
    }
    if (!response.ok || !response.body || !response.headers.get('content-type')?.includes('text/event-stream')) {
      await response.body?.cancel();
      throw new ApiError(response.status);
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const parse = createSseParser(onEvent);
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done || connection.signal.aborted) break;
        resetTimeout();
        parse(decoder.decode(value, { stream: true }));
      }
      if (!connection.signal.aborted) parse(decoder.decode());
    } finally {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
  } catch (error) {
    if (!timedOut) throw error;
    throw new ApiError(undefined, undefined, 'timeout');
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
  }
}
