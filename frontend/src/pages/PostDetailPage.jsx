import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import Avatar from '../components/Avatar'
import { EmptyState, ErrorState, Loading } from '../components/FeedStates'
import { TrashIcon } from '../components/Icons'
import PostCard from '../components/PostCard'
import {
  useComments,
  useCreateComment,
  useDeleteComment,
  usePost,
} from '../hooks/queries'
import { readApiError } from '../lib/api'
import { fullTimestamp, timeAgo } from '../lib/time'

const MAX_COMMENT = 500

function CommentRow({ comment, postId }) {
  const deleteComment = useDeleteComment(postId)

  return (
    <li className="flex gap-3 border-b border-line px-5 py-3.5 last:border-b-0">
      <Link to={`/u/${comment.author.username}`} className="shrink-0">
        <Avatar user={comment.author} size={32} />
      </Link>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-1.5 text-sm">
          <Link
            to={`/u/${comment.author.username}`}
            className="truncate font-medium text-ink hover:underline"
          >
            {comment.author.display_name || comment.author.username}
          </Link>
          <span className="truncate text-muted">@{comment.author.username}</span>
          <time
            dateTime={comment.created_at}
            title={fullTimestamp(comment.created_at)}
            className="shrink-0 text-muted"
          >
            {timeAgo(comment.created_at)}
          </time>
          {comment.is_author && (
            <button
              type="button"
              onClick={() => {
                if (window.confirm('Delete this comment?')) deleteComment.mutate(comment.id)
              }}
              aria-label="Delete this comment"
              className="ml-auto rounded-full p-1 text-muted transition hover:bg-blush hover:text-rose-deep"
            >
              <TrashIcon width={15} height={15} />
            </button>
          )}
        </div>
        <p className="mt-0.5 text-[15px] leading-relaxed break-words whitespace-pre-wrap text-ink">
          {comment.body}
        </p>
      </div>
    </li>
  )
}

export default function PostDetailPage() {
  const { id } = useParams()
  const post = usePost(id)
  const comments = useComments(id)
  const createComment = useCreateComment(id)
  const [body, setBody] = useState('')
  const [error, setError] = useState('')

  const remaining = MAX_COMMENT - body.length

  async function handleSubmit(event) {
    event.preventDefault()
    if (!body.trim()) {
      setError('Write something first.')
      return
    }
    try {
      await createComment.mutateAsync(body.trim())
      setBody('')
      setError('')
    } catch (submitError) {
      setError(readApiError(submitError, 'Could not add that comment.'))
    }
  }

  if (post.isPending) return <Loading />
  if (post.isError) {
    return (
      <ErrorState
        message={
          post.error?.response?.status === 404
            ? 'That post does not exist, or it was deleted.'
            : 'Could not load this post.'
        }
      />
    )
  }

  const commentRows = comments.data?.pages.flatMap((page) => page.results) ?? []

  return (
    <>
      <header className="sticky top-0 z-10 border-b border-line bg-paper/85 px-5 py-4 backdrop-blur">
        <Link to="/" className="text-sm text-muted transition hover:text-rose">
          ← back to feed
        </Link>
      </header>

      <PostCard post={post.data} showCommentLink={false} />

      <form onSubmit={handleSubmit} className="border-b border-line px-5 py-4">
        <label htmlFor="comment-body" className="sr-only">
          Add a comment
        </label>
        <textarea
          id="comment-body"
          value={body}
          onChange={(event) => {
            setBody(event.target.value)
            setError('')
          }}
          placeholder="add a comment…"
          rows={2}
          maxLength={MAX_COMMENT}
          className="w-full resize-none border-0 bg-transparent p-0 text-[15px] leading-relaxed text-ink placeholder:text-muted focus:outline-none"
        />
        {error && <p className="mt-1 text-sm text-rose-deep">{error}</p>}
        <div className="mt-2 flex items-center gap-3">
          <span className="ml-auto text-xs tabular-nums text-muted">{remaining}</span>
          <button
            type="submit"
            disabled={!body.trim() || createComment.isPending}
            className="rounded-full bg-rose px-4 py-1.5 text-sm font-medium text-white transition hover:bg-rose-deep disabled:opacity-40"
          >
            {createComment.isPending ? 'sending…' : 'reply'}
          </button>
        </div>
      </form>

      {comments.isPending ? (
        <Loading label="loading comments…" />
      ) : commentRows.length === 0 ? (
        <EmptyState title="no replies yet" hint="start the conversation." />
      ) : (
        <>
          <ul>
            {commentRows.map((comment) => (
              <CommentRow key={comment.id} comment={comment} postId={id} />
            ))}
          </ul>
          {comments.hasNextPage && (
            <div className="px-5 py-5 text-center">
              <button
                type="button"
                onClick={() => comments.fetchNextPage()}
                disabled={comments.isFetchingNextPage}
                className="rounded-full border border-line px-5 py-2 text-sm text-ink transition hover:bg-blush disabled:opacity-50"
              >
                {comments.isFetchingNextPage ? 'loading…' : 'more replies'}
              </button>
            </div>
          )}
        </>
      )}
    </>
  )
}
