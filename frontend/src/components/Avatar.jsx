/** Falls back to the handle's first letter when there is no uploaded image. */
export default function Avatar({ user, size = 40 }) {
  const initial = (user?.display_name || user?.username || '?').charAt(0).toLowerCase()
  const style = { width: size, height: size }

  if (user?.avatar) {
    return (
      <img
        src={user.avatar}
        alt={`${user.username}'s avatar`}
        style={style}
        className="shrink-0 rounded-full border border-line object-cover"
      />
    )
  }

  return (
    <span
      style={{ ...style, fontSize: size * 0.42 }}
      className="flex shrink-0 items-center justify-center rounded-full border border-line bg-blush font-serif text-rose-deep select-none"
      aria-hidden="true"
    >
      {initial}
    </span>
  )
}
