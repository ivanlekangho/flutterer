import { createContext, useContext } from 'react'

export const AuthContext = createContext(null)

/** Lives beside the context rather than in AuthContext.jsx: a file that
 *  exports both components and plain functions disables React fast refresh
 *  for everything that imports it. */
export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside an AuthProvider')
  return context
}
