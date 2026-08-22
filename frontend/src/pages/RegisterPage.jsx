import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import Wordmark from '../components/Wordmark'
import { useAuth } from '../context/auth-context'
import { readApiError } from '../lib/api'

export default function RegisterPage() {
  const { register } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({ username: '', email: '', password: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const update = (field) => (event) => {
    setForm((previous) => ({ ...previous, [field]: event.target.value }))
    setError('')
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (!form.username.trim() || !form.password) {
      setError('A handle and password are required.')
      return
    }
    setBusy(true)
    try {
      await register(form.username.trim(), form.email.trim(), form.password)
      navigate('/', { replace: true })
    } catch (submitError) {
      setError(readApiError(submitError, 'Could not create that account.'))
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
          <h1 className="font-serif text-2xl lowercase text-ink">make an account</h1>

          <label className="mt-5 block text-sm text-muted">
            handle
            <input
              value={form.username}
              onChange={update('username')}
              autoComplete="username"
              autoFocus
              className="mt-1 w-full rounded-lg border border-line bg-paper px-3 py-2 text-[15px] text-ink"
            />
            <span className="mt-1 block text-xs text-muted">
              letters, numbers and underscores. this is your @handle.
            </span>
          </label>

          <label className="mt-4 block text-sm text-muted">
            email <span className="text-xs">(optional)</span>
            <input
              type="email"
              value={form.email}
              onChange={update('email')}
              autoComplete="email"
              className="mt-1 w-full rounded-lg border border-line bg-paper px-3 py-2 text-[15px] text-ink"
            />
          </label>

          <label className="mt-4 block text-sm text-muted">
            password
            <input
              type="password"
              value={form.password}
              onChange={update('password')}
              autoComplete="new-password"
              className="mt-1 w-full rounded-lg border border-line bg-paper px-3 py-2 text-[15px] text-ink"
            />
          </label>

          {error && <p className="mt-3 text-sm text-rose-deep">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="mt-6 w-full rounded-full bg-rose py-2.5 text-sm font-medium text-white transition hover:bg-rose-deep disabled:opacity-50"
          >
            {busy ? 'creating…' : 'create account'}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-muted">
          already have one?{' '}
          <Link to="/login" className="text-rose-deep underline">
            sign in
          </Link>
        </p>
      </div>
    </div>
  )
}
