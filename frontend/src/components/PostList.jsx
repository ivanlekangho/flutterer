import { EmptyState, ErrorState, Loading } from './FeedStates'
import PostCard from './PostCard'

/** Shared renderer for every infinite post list: feed, timeline, profile. */
export default function PostList({ query, emptyTitle, emptyHint }) {
  const {
    data,
    isPending,
    isError,
    error,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = query

  if (isPending) return <Loading />
  if (isError) {
    return (
      <ErrorState
        message={error?.message ?? 'Could not load posts.'}
        onRetry={() => refetch()}
      />
    )
  }

  const posts = data.pages.flatMap((page) => page.results)
  if (posts.length === 0) return <EmptyState title={emptyTitle} hint={emptyHint} />

  return (
    <>
      {posts.map((post) => (
        <PostCard key={post.id} post={post} />
      ))}

      {hasNextPage && (
        <div className="px-5 py-6 text-center">
          <button
            type="button"
            onClick={() => fetchNextPage()}
            disabled={isFetchingNextPage}
            className="rounded-full border border-line px-5 py-2 text-sm text-ink transition hover:bg-blush disabled:opacity-50"
          >
            {isFetchingNextPage ? 'loading…' : 'load more'}
          </button>
        </div>
      )}
    </>
  )
}
