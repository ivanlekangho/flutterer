import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'

import Wordmark from '../components/Wordmark'
import { useAuth } from '../context/auth-context'
import { readApiError } from '../lib/api'

export default function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    if (!username.trim() || !password) {
      setError('Enter your handle and password.')
      return
    }
    setBusy(true)
    try {
      await login(username.trim(), password)
      // Return people to the page they were trying to reach.
      navigate(location.state?.from ?? '/', { replace: true })
    } catch (submitError) {
      setError(
        submitError?.response?.status === 401
          ? 'That handle and password do not match.'
          : readApiError(submitError, 'Could not sign you in.'),
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <Wordmark className="block text-center text-5xl" />
        <p className="mt-2 mb-8 text-center text-sm text-muted">
          a quieter place to post.
        </p>

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-line bg-surface p-6"
        >
          <h1 className="font-serif text-2xl lowercase text-ink">welcome back</h1>

          <label className="mt-5 block text-sm text-muted">
            handle
            <input
              value={username}
              onChange={(event) => {
                setUsername(event.target.value)
                setError('')
              }}
              autoComplete="username"
              autoFocus
              className="mt-1 w-full rounded-lg border border-line bg-paper px-3 py-2 text-[15px] text-ink"
            />
          </label>

          <label className="mt-4 block text-sm text-muted">
            password
            <input
              type="password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value)
                setError('')
              }}
              autoComplete="current-password"
              className="mt-1 w-full rounded-lg border border-line bg-paper px-3 py-2 text-[15px] text-ink"
            />
          </label>

          {error && <p className="mt-3 text-sm text-rose-deep">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="mt-6 w-full rounded-full bg-rose py-2.5 text-sm font-medium text-white transition hover:bg-rose-deep disabled:opacity-50"
          >
            {busy ? 'signing in…' : 'sign in'}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-muted">
          new here?{' '}
          <Link to="/register" className="text-rose-deep underline">
            make an account
          </Link>
        </p>
      </div>
    </div>
  )
}
