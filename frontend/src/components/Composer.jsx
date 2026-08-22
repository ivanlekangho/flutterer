import { useRef, useState } from 'react'

import { useAuth } from '../context/auth-context'
import { useCreatePost } from '../hooks/queries'
import { readApiError } from '../lib/api'
import Avatar from './Avatar'
import { ImageIcon } from './Icons'

const MAX_BODY = 500
const MAX_IMAGE_BYTES = 5 * 1024 * 1024

export default function Composer() {
  const { user } = useAuth()
  const createPost = useCreatePost()
  const [body, setBody] = useState('')
  const [image, setImage] = useState(null)
  const [preview, setPreview] = useState(null)
  const [error, setError] = useState('')
  const fileInput = useRef(null)

  const remaining = MAX_BODY - body.length
  const canSubmit = body.trim().length > 0 && remaining >= 0 && !createPost.isPending

  function handlePickImage(event) {
    const file = event.target.files?.[0]
    if (!file) return
    // Check client-side too, so a 6 MB file fails instantly instead of after
    // a full upload the server will reject anyway.
    if (file.size > MAX_IMAGE_BYTES) {
      setError('Images must be 5 MB or smaller.')
      event.target.value = ''
      return
    }
    setError('')
    setImage(file)
    setPreview(URL.createObjectURL(file))
  }

  function clearImage() {
    setImage(null)
    // Release the blob URL rather than leaking it for the page's lifetime.
    if (preview) URL.revokeObjectURL(preview)
    setPreview(null)
    if (fileInput.current) fileInput.current.value = ''
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (!canSubmit) return
    try {
      await createPost.mutateAsync({ body: body.trim(), image })
      setBody('')
      clearImage()
      setError('')
    } catch (submitError) {
      setError(readApiError(submitError, 'Could not post that.'))
    }
  }

  return (
    <form onSubmit={handleSubmit} className="border-b border-line px-5 py-4">
      <div className="flex gap-3">
        <Avatar user={user} />
        <div className="min-w-0 flex-1">
          <label htmlFor="composer-body" className="sr-only">
            What are you thinking?
          </label>
          <textarea
            id="composer-body"
            value={body}
            onChange={(event) => {
              setBody(event.target.value)
              setError('')
            }}
            placeholder="what are you thinking?"
            rows={3}
            className="w-full resize-none border-0 bg-transparent p-0 text-[15px] leading-relaxed text-ink placeholder:text-muted focus:outline-none"
          />

          {preview && (
            <div className="relative mt-2 inline-block">
              <img
                src={preview}
                alt="Selected image preview"
                className="max-h-64 rounded-xl border border-line object-cover"
              />
              <button
                type="button"
                onClick={clearImage}
                className="absolute top-2 right-2 rounded-full bg-ink/70 px-2 py-0.5 text-xs text-white"
              >
                remove
              </button>
            </div>
          )}

          {error && <p className="mt-2 text-sm text-rose-deep">{error}</p>}

          <div className="mt-3 flex items-center gap-3">
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              aria-label="Attach an image"
              className="rounded-full p-1.5 text-muted transition hover:bg-blush hover:text-rose-deep"
            >
              <ImageIcon />
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              onChange={handlePickImage}
              className="hidden"
            />

            <span
              className={`ml-auto text-xs tabular-nums ${
                remaining < 0 ? 'text-rose-deep' : remaining <= 50 ? 'text-rose' : 'text-muted'
              }`}
            >
              {remaining}
            </span>
            <button
              type="submit"
              disabled={!canSubmit}
              className="rounded-full bg-rose px-5 py-1.5 text-sm font-medium text-white transition hover:bg-rose-deep disabled:cursor-not-allowed disabled:opacity-40"
            >
              {createPost.isPending ? 'posting…' : 'flutter'}
            </button>
          </div>
        </div>
      </div>
    </form>
  )
}
