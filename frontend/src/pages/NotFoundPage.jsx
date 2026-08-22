import { Link } from 'react-router-dom'

export default function NotFoundPage() {
  return (
    <div className="px-5 py-24 text-center">
      <p className="font-serif text-4xl text-rose">nothing here</p>
      <p className="mt-2 text-sm text-muted">that page does not exist.</p>
      <Link
        to="/"
        className="mt-6 inline-block rounded-full border border-line px-5 py-2 text-sm text-ink transition hover:bg-blush"
      >
        back to the feed
      </Link>
    </div>
  )
}
