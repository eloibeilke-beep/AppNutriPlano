import { useCallback, useEffect, useState, type DependencyList, type SetStateAction } from 'react';

interface LoaderState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
}

type Setter<T> = (value: SetStateAction<T>) => void;

export function useLoader<T>(
  loader: (signal: AbortSignal) => Promise<T>,
  deps: DependencyList,
): LoaderState<T> & {
  setData: Setter<T | null>;
  reload: () => void;
  setError: Setter<string | null>;
} {
  const [state, setState] = useState<LoaderState<T>>({ data: null, loading: true, error: null });
  const [tick, setTick] = useState(0);

  const reload = useCallback(() => setTick((value) => value + 1), []);

  const setData = useCallback<Setter<T | null>>((value) => {
    setState((current) => ({
      ...current,
      data: typeof value === 'function' ? (value as (prev: T | null) => T | null)(current.data) : value,
    }));
  }, []);

  const setError = useCallback<Setter<string | null>>((value) => {
    setState((current) => ({
      ...current,
      error: typeof value === 'function' ? (value as (prev: string | null) => string | null)(current.error) : value,
    }));
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setState((current) => ({ ...current, loading: true, error: null }));
    loader(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setState({ data, loading: false, error: null });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || (error as Error)?.name === 'AbortError') return;
        setState((current) => ({
          ...current,
          loading: false,
          error: (error as Error)?.message || 'Não foi possível carregar os dados.',
        }));
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  return { ...state, setData, reload, setError };
}

export function useDebouncedValue<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia(query).matches;
  });
  useEffect(() => {
    const media = window.matchMedia(query);
    const handler = () => setMatches(media.matches);
    handler();
    media.addEventListener('change', handler);
    return () => media.removeEventListener('change', handler);
  }, [query]);
  return matches;
}
