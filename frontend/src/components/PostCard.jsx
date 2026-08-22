import { useState } from 'react'
import { Link } from 'react-router-dom'

import { useDeletePost, useToggleLike, useUpdatePost } from '../hooks/queries'
import { readApiError } from '../lib/api'
import { fullTimestamp, timeAgo } from '../lib/time'
import Avatar from './Avatar'
import { CommentIcon, HeartIcon, PencilIcon, TrashIcon } from './Icons'

const MAX_BODY = 500

export default function PostCard({ post, showCommentLink = true }) {
  const toggleLike = useToggleLike()
  const deletePost = useDeletePost()
  const updatePost = useUpdatePost()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(post.body)
  const [error, setError] = useState('')

  const author = post.author

  async function handleSaveEdit(event) {
    event.preventDefault()
    const body = draft.trim()
    if (!body) {
      setError('A post cannot be empty.')
      return
    }
    try {
      await updatePost.mutateAsync({ id: post.id, body })
      setEditing(false)
      setError('')
    } catch (submitError) {
      setError(readApiError(submitError))
    }
  }

  return (
    <article className="border-b border-line px-5 py-4 transition-colors last:border-b-0 hover:bg-paper/60">
      <div className="flex gap-3">
        <Link to={`/u/${author.username}`} className="shrink-0">
          <Avatar user={author} />
        </Link>

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-1.5 text-sm">
            <Link
              to={`/u/${author.username}`}
              className="truncate font-medium text-ink hover:underline"
            >
              {author.display_name || author.username}
            </Link>
            <span className="truncate text-muted">@{author.username}</span>
            <span className="text-muted" aria-hidden="true">
              ·
            </span>
            <time
              dateTime={post.created_at}
              title={fullTimestamp(post.created_at)}
              className="shrink-0 text-muted"
            >
              {timeAgo(post.created_at)}
            </time>
            {post.edited_at && (
              <span className="shrink-0 text-xs text-muted" title={fullTimestamp(post.edited_at)}>
                (edited)
              </span>
            )}
          </div>

          {editing ? (
            <form onSubmit={handleSaveEdit} className="mt-2">
              <textarea
                value={draft}
                onChange={(event) => {
                  setDraft(event.target.value)
                  setError('')
                }}
                maxLength={MAX_BODY}
                rows={3}
                className="w-full resize-none rounded-lg border border-line bg-surface p-2.5 text-[15px] leading-relaxed text-ink"
              />
              {error && <p className="mt-1 text-sm text-rose-deep">{error}</p>}
              <div className="mt-2 flex items-center gap-2">
                <button
                  type="submit"
                  disabled={updatePost.isPending}
                  className="rounded-full bg-rose px-4 py-1.5 text-sm font-medium text-white transition hover:bg-rose-deep disabled:opacity-50"
                >
                  {updatePost.isPending ? 'saving…' : 'save'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false)
                    setDraft(post.body)
                    setError('')
                  }}
                  className="rounded-full px-3 py-1.5 text-sm text-muted hover:text-ink"
                >
                  cancel
                </button>
              </div>
            </form>
          ) : (
            <p className="mt-1 text-[15px] leading-relaxed whitespace-pre-wrap break-words text-ink">
              {post.body}
            </p>
          )}

          {post.image && (
            <img
              src={post.image}
              alt=""
              className="mt-3 max-h-96 w-full rounded-xl border border-line object-cover"
            />
          )}

          <div className="mt-3 flex items-center gap-5 text-sm text-muted">
            <button
              type="button"
              onClick={() => toggleLike.mutate({ id: post.id, isLiked: post.is_liked })}
              aria-pressed={post.is_liked}
              aria-label={post.is_liked ? 'Unlike this post' : 'Like this post'}
              className={`flex items-center gap-1.5 rounded-full px-1 transition hover:text-rose ${
                post.is_liked ? 'text-rose' : ''
              }`}
            >
              <HeartIcon filled={post.is_liked} />
              <span className="tabular-nums">{post.like_count}</span>
            </button>

            {showCommentLink ? (
              <Link
                to={`/p/${post.id}`}
                className="flex items-center gap-1.5 rounded-full px-1 transition hover:text-rose"
              >
                <CommentIcon />
                <span className="tabular-nums">{post.comment_count}</span>
              </Link>
            ) : (
              <span className="flex items-center gap-1.5 px-1">
                <CommentIcon />
                <span className="tabular-nums">{post.comment_count}</span>
              </span>
            )}

            {post.is_author && !editing && (
              <span className="ml-auto flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  aria-label="Edit this post"
                  className="rounded-full p-1.5 transition hover:bg-blush hover:text-rose-deep"
                >
                  <PencilIcon />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm('Delete this post? This cannot be undone.')) {
                      deletePost.mutate(post.id)
                    }
                  }}
                  aria-label="Delete this post"
                  className="rounded-full p-1.5 transition hover:bg-blush hover:text-rose-deep"
                >
                  <TrashIcon />
                </button>
              </span>
            )}
          </div>
        </div>
      </div>
    </article>
  )
}
