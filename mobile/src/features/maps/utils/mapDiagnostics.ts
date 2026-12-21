// The SDK logger is global. Only emit allowlisted facts, never native text, tags or URLs.
const lastSeen = new Map<string, number>();

export function handleMapLog({ level, message, tag }: { level: string; message: string; tag?: string }) {
  const sensitive = /https?:|api[_ -]?key|token|authorization|bearer|credential|signature|[a-z0-9_-]{24,}/i.test(message + ' ' + (tag ?? ''));
  if (!__DEV__) return sensitive;

  const status = /\b(?:HTTP(?:\/\d(?:\.\d)?)?|status(?: code)?|response code|code)[:=\s]+([45]\d\d)\b/i.exec(message)?.[1];
  if (!sensitive && !status && !/map|style|glyph|sprite|tile|network|exception|timeout|resolve host|ssl|tls/i.test(message)) {
    return false;
  }
  if (level !== 'error' && level !== 'warning' && !status && !/failed|exception|error/i.test(message)) {
    return sensitive;
  }

  const category = /quota|rate limit|too many requests/i.test(message) ? 'quota'
    : /unauthori[sz]ed|forbidden|invalid (api )?key/i.test(message) ? 'authorization'
    : /unknownhost|resolve host|dns|getaddrinfo/i.test(message) ? 'dns'
    : /certificate|handshake|ssl|tls/i.test(message) ? 'tls'
    : /timeout|timed out/i.test(message) ? 'timeout'
    : /cancell?ed/i.test(message) ? 'cancelled'
    : /opengl|egl|renderer|gpu/i.test(message) ? 'renderer'
    : /parse|malformed|decode/i.test(message) ? 'decode'
    : /network|connection|unreachable/i.test(message) ? 'network'
    : status ? 'http' : 'other';
  const resource = /style\.json|\bstyle\b/i.test(message) ? 'style'
    : /sprite/i.test(message) ? 'sprite' : /glyph|font/i.test(message) ? 'glyph'
    : /tile|\.pbf/i.test(message) ? 'tile' : 'unknown';
  const severity = level === 'error' ? 'error' : 'warning';
  const signature = [severity, category, resource, status].join(':');
  const now = Date.now();
  if (now - (lastSeen.get(signature) ?? -Infinity) >= 20000) {
    lastSeen.set(signature, now);
    console.warn('[VietMap] native', { severity, category, resource, status });
  }
  // A falsy return makes the SDK print the original message and the entire native object.
  return true;
}
