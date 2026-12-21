// Aggregate committed UI work, not camera frames. Never emit IDs, coordinates or native payloads.
type Counter = 'screen' | 'canvas' | 'marker' | 'refresh' | 'camera' | 'arrays' | 'added' | 'removed' | 'idle';
const counts: Partial<Record<Counter, number>> = {};
let timer: ReturnType<typeof setTimeout> | undefined;

export function countDiscovery(event: Counter, amount = 1) {
  if (typeof __DEV__ === 'undefined' || !__DEV__) return;
  counts[event] = (counts[event] ?? 0) + amount;
  if (timer !== undefined) return;
  timer = setTimeout(() => {
    console.info('[Discovery] UI totals', { ...counts });
    timer = undefined;
  }, 1500);
}

export function countRefresh() {
  countDiscovery('refresh');
}
