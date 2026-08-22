import axios from 'axios'

import { clearSession, getAccess, getRefresh, storeSession } from './tokens'

const baseURL = import.meta.env.VITE_API_URL || 'http://localhost:8000/api'

export const api = axios.create({ baseURL })

// A separate bare client for the refresh call itself. Using `api` here would
// re-enter the interceptor below on failure and recurse.
const plain = axios.create({ baseURL })

api.interceptors.request.use((config) => {
  const token = getAccess()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

// Single-flight refresh. Access tokens live 15 minutes, so a page with several
// concurrent requests will see them all 401 at once. Without this shared
// promise each one starts its own refresh; with rotation enabled the first
// succeeds and blacklists the token the others are still using, so they fail
// and log the user out mid-session.
let refreshInFlight = null

function refreshAccessToken() {
  if (!refreshInFlight) {
    const refresh = getRefresh()
    if (!refresh) return Promise.reject(new Error('No refresh token'))

    refreshInFlight = plain
      .post('/auth/refresh/', { refresh })
      .then(({ data }) => {
        storeSession({ access: data.access, refresh: data.refresh })
        return data.access
      })
      .finally(() => {
        refreshInFlight = null
      })
  }
  return refreshInFlight
}

let onAuthFailure = () => {}
export const setAuthFailureHandler = (handler) => {
  onAuthFailure = handler
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const { config, response } = error
    const isAuthRoute = config?.url?.includes('/auth/')

    // Only one retry per request, and never retry the auth endpoints
    // themselves -- a failed login is a real 401, not an expired token.
    if (response?.status !== 401 || !config || config._retried || isAuthRoute) {
      throw error
    }

    config._retried = true
    try {
      const access = await refreshAccessToken()
      config.headers.Authorization = `Bearer ${access}`
      return api(config)
    } catch {
      clearSession()
      onAuthFailure()
      throw error
    }
  },
)

/** Turn a DRF field-error object into one readable line. */
export function readApiError(error, fallback = 'Something went wrong.') {
  const data = error?.response?.data
  if (!data) return error?.message || fallback
  if (typeof data === 'string') return data
  if (data.detail) return data.detail
  const first = Object.entries(data)[0]
  if (!first) return fallback
  const [field, messages] = first
  const text = Array.isArray(messages) ? messages[0] : String(messages)
  return field === 'non_field_errors' ? text : `${field}: ${text}`
}
