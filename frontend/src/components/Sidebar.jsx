import { Link, NavLink } from 'react-router-dom'

import { useAuth } from '../context/auth-context'
import Avatar from './Avatar'
import { HomeIcon, LogoutIcon, UserIcon } from './Icons'
import Wordmark from './Wordmark'

function navClass({ isActive }) {
  return [
    'flex items-center gap-3 rounded-full px-4 py-2.5 text-[15px] transition',
    isActive ? 'bg-blush font-medium text-rose-deep' : 'text-ink hover:bg-blush/60',
  ].join(' ')
}

export default function Sidebar() {
  const { user, logout } = useAuth()

  return (
    <aside className="flex flex-col gap-6 md:sticky md:top-0 md:h-screen md:w-60 md:py-8">
      <Link to="/" className="px-4">
        <Wordmark className="text-3xl" />
      </Link>

      <nav className="flex flex-col gap-1">
        <NavLink to="/" end className={navClass}>
          <HomeIcon />
          home
        </NavLink>
        {user && (
          <NavLink to={`/u/${user.username}`} className={navClass}>
            <UserIcon />
            profile
          </NavLink>
        )}
      </nav>

      {user && (
        <div className="mt-auto flex flex-col gap-3 px-1">
          <Link
            to={`/u/${user.username}`}
            className="flex items-center gap-3 rounded-2xl px-3 py-2 transition hover:bg-blush/60"
          >
            <Avatar user={user} size={36} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-ink">
                {user.display_name || user.username}
              </span>
              <span className="block truncate text-xs text-muted">@{user.username}</span>
            </span>
          </Link>
          <button
            type="button"
            onClick={logout}
            className="flex items-center gap-3 rounded-full px-4 py-2 text-sm text-muted transition hover:bg-blush/60 hover:text-ink"
          >
            <LogoutIcon />
            sign out
          </button>
        </div>
      )}
    </aside>
  )
}
