import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { TripDraft } from '../schemas/tripDraftSchema';
import { readTripDraft, saveTripDraft } from '../services/tripDraftStorage';

type DraftState = { status: 'loading' | 'error' } | { status: 'ready'; draft: TripDraft };
const saveDelayMs = 500;

export function useTripDraft(driverId: string) {
  const [state, setState] = useState<DraftState>({ status: 'loading' });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    void readTripDraft(driverId).then(
      (draft) => { if (active) setState({ status: 'ready', draft }); },
      () => { if (active) setState({ status: 'error' }); },
    );
    return () => { active = false; };
  }, [driverId, revision]);

  function retry() {
    setState({ status: 'loading' });
    setRevision((current) => current + 1);
  }

  function change(patch: Partial<TripDraft>) {
    setState((current) => current.status === 'ready'
      ? { status: 'ready', draft: { ...current.draft, ...patch } }
      : current);
  }

  return { state, change, retry };
}

export function useTripDraftAutosave(driverId: string, draft: TripDraft | undefined) {
  const queued = useRef<{ draft: TripDraft; timer?: ReturnType<typeof setTimeout> } | undefined>(undefined);
  const latest = useRef<TripDraft | undefined>(undefined);
  const [saveFailed, setSaveFailed] = useState(false);
  const mounted = useRef(false);
  const flush = useCallback(() => {
    const pending = queued.current;
    if (!pending) return;
    queued.current = undefined;
    clearTimeout(pending.timer);
    void saveTripDraft(driverId, pending.draft).then(
      () => { if (mounted.current && latest.current === pending.draft) setSaveFailed(false); },
      () => {
        if (latest.current !== pending.draft) return;
        if (!queued.current) queued.current = { draft: pending.draft };
        if (mounted.current) setSaveFailed(true);
      },
    );
  }, [driverId]);

  useEffect(() => {
    mounted.current = true;
    const listener = AppState.addEventListener('change', (state) => {
      if (state !== 'active') flush();
    });
    return () => {
      mounted.current = false;
      listener.remove();
      flush();
    };
  }, [flush]);

  useEffect(() => {
    if (!draft) return;
    latest.current = draft;
    clearTimeout(queued.current?.timer);
    queued.current = { draft, timer: setTimeout(flush, saveDelayMs) };
  }, [draft, flush]);

  return { saveFailed, retrySave: flush };
}
