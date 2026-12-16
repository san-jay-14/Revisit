import { useCallback, useEffect, useState } from "react";

interface AsyncState<T> {
  data: T | null;
  error: Error | null;
  loading: boolean;
}

/**
 * Runs `loader` on mount and again on every `reload()`. A result that arrives after unmount,
 * or after a newer reload started, is ignored. `loader` must be a stable function.
 */
export function useAsync<T>(loader: () => Promise<T>) {
  const [state, setState] = useState<AsyncState<T>>({ data: null, error: null, loading: true });
  const [run, setRun] = useState(0);

  useEffect(() => {
    let stale = false;
    setState((previous) => ({ ...previous, error: null, loading: true }));
    loader().then(
      (data) => {
        if (!stale) setState({ data, error: null, loading: false });
      },
      (error: unknown) => {
        if (!stale) setState({ data: null, error: error instanceof Error ? error : new Error(String(error)), loading: false });
      },
    );
    return () => {
      stale = true;
    };
  }, [loader, run]);

  const reload = useCallback(() => setRun((count) => count + 1), []);
  return { ...state, reload };
}
