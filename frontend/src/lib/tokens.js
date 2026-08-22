const ACCESS_KEY = 'flutterer.access'
const REFRESH_KEY = 'flutterer.refresh'
const USER_KEY = 'flutterer.user'

export const getAccess = () => localStorage.getItem(ACCESS_KEY)
export const getRefresh = () => localStorage.getItem(REFRESH_KEY)

export function getStoredUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY)) ?? null
  } catch {
    // A hand-edited or truncated value should not brick the whole app.
    return null
  }
}

export function storeSession({ access, refresh, user }) {
  if (access) localStorage.setItem(ACCESS_KEY, access)
  // Refresh rotation means every refresh returns a NEW refresh token and
  // blacklists the previous one. Failing to persist it here logs the user out
  // on their second refresh.
  if (refresh) localStorage.setItem(REFRESH_KEY, refresh)
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user))
}

export function clearSession() {
  localStorage.removeItem(ACCESS_KEY)
  localStorage.removeItem(REFRESH_KEY)
  localStorage.removeItem(USER_KEY)
}
