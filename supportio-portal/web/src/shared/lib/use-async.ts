import { useCallback, useEffect, useState } from 'react';

interface AsyncState<T> {
  data: T | null;
  error: unknown;
  loading: boolean;
}

// Loads on mount and whenever a dependency changes; reload() fetches again,
// keeping the current data on screen meanwhile.
export function useAsync<T>(
  load: () => Promise<T>,
  deps: readonly unknown[],
): AsyncState<T> & { reload: () => void } {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<AsyncState<T>>({
    data: null,
    error: null,
    loading: true,
  });

  useEffect(() => {
    let active = true;
    load().then(
      (data) => active && setState({ data, error: null, loading: false }),
      (error: unknown) =>
        active && setState((prev) => ({ ...prev, error, loading: false })),
    );
    return () => {
      active = false;
    };
    // The caller's deps decide when to reload; `load` is a fresh closure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { ...state, reload };
}
