import { useCallback, useEffect, useMemo, useState } from 'react'

import { api, setAuthFailureHandler } from '../lib/api'
import { AuthContext } from './auth-context'
import { clearSession, getAccess, getStoredUser, storeSession } from '../lib/tokens'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(getStoredUser)
  // Distinguishes "no session" from "we have a token but have not checked it
  // yet", so the app does not flash the login screen on every reload.
  const [checking, setChecking] = useState(Boolean(getAccess()))

  useEffect(() => {
    setAuthFailureHandler(() => {
      setUser(null)
      clearSession()
    })
  }, [])

  useEffect(() => {
    // `checking` already starts false when there is no token, so there is
    // nothing to reset here -- just skip the validation request.
    if (!getAccess()) return

    let cancelled = false
    api
      .get('/me/')
      .then(({ data }) => {
        if (cancelled) return
        const fresh = {
          username: data.username,
          display_name: data.display_name,
          avatar: data.avatar,
        }
        setUser(fresh)
        storeSession({ user: fresh })
      })
      .catch(() => {
        // The interceptor already tried a refresh; reaching here means the
        // session is genuinely dead.
        if (!cancelled) {
          clearSession()
          setUser(null)
        }
      })
      .finally(() => {
        if (!cancelled) setChecking(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const login = useCallback(async (username, password) => {
    const { data } = await api.post('/auth/login/', { username, password })
    storeSession({ access: data.access, refresh: data.refresh, user: data.user })
    setUser(data.user)
    return data.user
  }, [])

  const register = useCallback(
    async (username, email, password) => {
      await api.post('/auth/register/', { username, email, password })
      // Registering does not return tokens, so sign in immediately after to
      // avoid bouncing the user to a login form they just filled out.
      return login(username, password)
    },
    [login],
  )

  const logout = useCallback(() => {
    clearSession()
    setUser(null)
  }, [])

  const value = useMemo(
    () => ({ user, checking, login, register, logout, setUser }),
    [user, checking, login, register, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
