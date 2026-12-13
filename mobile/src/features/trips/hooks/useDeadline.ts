import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

export function useDeadline(deadline?: number) {
  const [elapsed, setElapsed] = useState<number>();
  useEffect(() => {
    if (deadline == null) return;
    const check = () => { if (Date.now() >= deadline) setElapsed(deadline); };
    const timer = setTimeout(check, Math.max(0, deadline - Date.now()));
    const subscription = AppState.addEventListener('change', check);
    return () => { clearTimeout(timer); subscription.remove(); };
  }, [deadline]);
  return deadline != null && elapsed === deadline;
}
