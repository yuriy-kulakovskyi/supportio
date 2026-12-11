import { useCallback, useState } from 'react';

import type { Page } from '@shared/api/portal-api.interfaces';
import { useAsync } from '@shared/lib/use-async';

// A cursor-paged list loaded on mount, with "load more". Give the component
// using it a `key` of its filters, so new filters start from the first page.
export function usePagedList<T>(
  loadPage: (cursor?: string) => Promise<Page<T>>,
) {
  const first = useAsync(() => loadPage(), []);
  const [more, setMore] = useState<T[]>([]);
  // Undefined until a further page is loaded: the first page's cursor then.
  const [cursor, setCursor] = useState<string | null | undefined>(undefined);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);

  const nextCursor =
    cursor === undefined ? (first.data?.nextCursor ?? null) : cursor;

  const loadMore = async () => {
    if (!nextCursor) return;
    setLoadingMore(true);
    setMoreFailed(false);
    try {
      const page = await loadPage(nextCursor);
      setMore((items) => [...items, ...page.items]);
      setCursor(page.nextCursor);
    } catch {
      setMoreFailed(true);
    } finally {
      setLoadingMore(false);
    }
  };

  const { reload: reloadFirst } = first;
  const reload = useCallback(() => {
    setMore([]);
    setCursor(undefined);
    reloadFirst();
  }, [reloadFirst]);

  return {
    items: [...(first.data?.items ?? []), ...more],
    loaded: first.data !== null,
    error: first.error,
    reload,
    loadMore,
    hasMore: nextCursor !== null,
    loadingMore,
    moreFailed,
  };
}
