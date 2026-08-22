import { useSearchParams } from 'react-router-dom'

import Composer from '../components/Composer'
import PostList from '../components/PostList'
import { useFeed } from '../hooks/queries'

const TABS = [
  { key: 'global', label: 'everyone' },
  { key: 'following', label: 'following' },
]

export default function FeedPage() {
  // The tab lives in the URL, not component state, so a refresh or a shared
  // link keeps you on the same feed. This is the "stateful routing" piece.
  const [searchParams, setSearchParams] = useSearchParams()
  const mode = searchParams.get('feed') === 'following' ? 'following' : 'global'
  const query = useFeed(mode)

  return (
    <>
      <header className="sticky top-0 z-10 border-b border-line bg-paper/85 backdrop-blur">
        <h1 className="px-5 pt-4 font-serif text-2xl lowercase text-ink">home</h1>
        <div role="tablist" aria-label="Feed selection" className="flex gap-1 px-3 pt-2">
          {TABS.map((tab) => {
            const isActive = tab.key === mode
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setSearchParams(tab.key === 'global' ? {} : { feed: tab.key })}
                className={`relative px-4 py-2.5 text-sm transition ${
                  isActive ? 'font-medium text-rose-deep' : 'text-muted hover:text-ink'
                }`}
              >
                {tab.label}
                {isActive && (
                  <span className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-rose" />
                )}
              </button>
            )
          })}
        </div>
      </header>

      <Composer />

      <PostList
        query={query}
        emptyTitle={mode === 'following' ? 'a quiet timeline' : 'nothing here yet'}
        emptyHint={
          mode === 'following'
            ? 'follow a few people and their posts will show up here.'
            : 'be the first to post something.'
        }
      />
    </>
  )
}
