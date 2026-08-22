import { SpinnerIcon } from './Icons'

export function Loading({ label = 'loading…' }) {
  return (
    <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted">
      <SpinnerIcon />
      {label}
    </div>
  )
}

export function EmptyState({ title, hint }) {
  return (
    <div className="px-5 py-16 text-center">
      <p className="font-serif text-2xl text-rose">{title}</p>
      {hint && <p className="mt-2 text-sm text-muted">{hint}</p>}
    </div>
  )
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="px-5 py-12 text-center">
      <p className="text-sm text-rose-deep">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 rounded-full border border-line px-4 py-1.5 text-sm text-ink transition hover:bg-blush"
        >
          try again
        </button>
      )}
    </div>
  )
}
