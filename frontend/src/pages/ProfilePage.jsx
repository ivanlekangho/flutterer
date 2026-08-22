import { useState } from 'react'
import { useParams } from 'react-router-dom'

import Avatar from '../components/Avatar'
import { ErrorState, Loading } from '../components/FeedStates'
import PostList from '../components/PostList'
import { useAuth } from '../context/auth-context'
import {
  useProfile,
  useToggleFollow,
  useUpdateProfile,
  useUserPosts,
} from '../hooks/queries'
import { readApiError } from '../lib/api'

function Stat({ value, label }) {
  return (
    <span className="text-sm text-muted">
      <span className="font-medium tabular-nums text-ink">{value}</span> {label}
    </span>
  )
}

function EditProfileForm({ profile, onDone }) {
  const updateProfile = useUpdateProfile()
  const { setUser } = useAuth()
  const [displayName, setDisplayName] = useState(profile.display_name ?? '')
  const [bio, setBio] = useState(profile.bio ?? '')
  const [avatar, setAvatar] = useState(null)
  const [error, setError] = useState('')

  async function handleSubmit(event) {
    event.preventDefault()
    try {
      const updated = await updateProfile.mutateAsync({
        display_name: displayName,
        bio,
        avatar,
      })
      setUser({
        username: updated.username,
        display_name: updated.display_name,
        avatar: updated.avatar,
      })
      onDone()
    } catch (submitError) {
      setError(readApiError(submitError, 'Could not save your profile.'))
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-3">
      <label className="text-sm text-muted">
        display name
        <input
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
          maxLength={50}
          className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-[15px] text-ink"
        />
      </label>
      <label className="text-sm text-muted">
        bio
        <textarea
          value={bio}
          onChange={(event) => setBio(event.target.value)}
          maxLength={160}
          rows={2}
          className="mt-1 w-full resize-none rounded-lg border border-line bg-surface px-3 py-2 text-[15px] text-ink"
        />
        <span className="mt-1 block text-right text-xs tabular-nums">{160 - bio.length}</span>
      </label>
      <label className="text-sm text-muted">
        avatar
        <input
          type="file"
          accept="image/*"
          onChange={(event) => setAvatar(event.target.files?.[0] ?? null)}
          className="mt-1 block w-full text-sm text-ink file:mr-3 file:rounded-full file:border-0 file:bg-blush file:px-4 file:py-1.5 file:text-sm file:text-rose-deep"
        />
      </label>
      {error && <p className="text-sm text-rose-deep">{error}</p>}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={updateProfile.isPending}
          className="rounded-full bg-rose px-5 py-1.5 text-sm font-medium text-white transition hover:bg-rose-deep disabled:opacity-50"
        >
          {updateProfile.isPending ? 'saving…' : 'save'}
        </button>
        <button
          type="button"
          onClick={onDone}
          className="rounded-full px-4 py-1.5 text-sm text-muted transition hover:text-ink"
        >
          cancel
        </button>
      </div>
    </form>
  )
}

export default function ProfilePage() {
  const { username } = useParams()
  const profile = useProfile(username)
  const posts = useUserPosts(username)
  const toggleFollow = useToggleFollow(username)
  // Storing *which* profile the editor was opened for, rather than a plain
  // boolean, means navigating to another profile closes it for free. A boolean
  // would need an effect to reset it, which causes an extra render pass.
  const [editingFor, setEditingFor] = useState(null)
  const editing = editingFor === username

  if (profile.isPending) return <Loading />
  if (profile.isError) {
    return (
      <ErrorState
        message={
          profile.error?.response?.status === 404
            ? `no one is using @${username}.`
            : 'Could not load this profile.'
        }
      />
    )
  }

  const data = profile.data
  const identity = {
    username: data.username,
    display_name: data.display_name,
    avatar: data.avatar,
  }

  return (
    <>
      <header className="border-b border-line px-5 py-6">
        <div className="flex items-start gap-4">
          <Avatar user={identity} size={72} />
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-serif text-2xl text-ink">
              {data.display_name || data.username}
            </h1>
            <p className="text-sm text-muted">@{data.username}</p>
          </div>

          {data.is_self ? (
            <button
              type="button"
              onClick={() => setEditingFor(editing ? null : username)}
              className="shrink-0 rounded-full border border-line px-4 py-1.5 text-sm text-ink transition hover:bg-blush"
            >
              {editing ? 'close' : 'edit profile'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => toggleFollow.mutate(data.is_following)}
              disabled={toggleFollow.isPending}
              className={`shrink-0 rounded-full px-5 py-1.5 text-sm font-medium transition disabled:opacity-50 ${
                data.is_following
                  ? 'border border-line text-ink hover:bg-blush'
                  : 'bg-rose text-white hover:bg-rose-deep'
              }`}
            >
              {data.is_following ? 'following' : 'follow'}
            </button>
          )}
        </div>

        {data.bio && !editing && (
          <p className="mt-3 text-[15px] leading-relaxed text-ink">{data.bio}</p>
        )}

        {editing ? (
          <EditProfileForm profile={data} onDone={() => setEditingFor(null)} />
        ) : (
          <div className="mt-3 flex gap-4">
            <Stat value={data.post_count} label="posts" />
            <Stat value={data.follower_count} label="followers" />
            <Stat value={data.following_count} label="following" />
          </div>
        )}
      </header>

      <PostList
        query={posts}
        emptyTitle="nothing posted yet"
        emptyHint={data.is_self ? 'your posts will show up here.' : undefined}
      />
    </>
  )
}
