import { secondaryButton } from '@shared/ui/button';

export function LoadMore({
  hasMore,
  loading,
  failed,
  onLoadMore,
}: {
  hasMore: boolean;
  loading: boolean;
  failed: boolean;
  onLoadMore: () => void;
}) {
  if (!hasMore) return null;
  return (
    <div className="mt-4 flex flex-col items-center gap-2">
      {failed && (
        <p className="text-[13px] text-danger" role="alert">
          The next page could not be loaded.
        </p>
      )}
      <button
        className={secondaryButton}
        disabled={loading}
        onClick={onLoadMore}
        type="button"
      >
        {loading ? 'Loading…' : failed ? 'Try again' : 'Load more'}
      </button>
    </div>
  );
}
