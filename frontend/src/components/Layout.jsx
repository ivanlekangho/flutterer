import { Outlet } from 'react-router-dom'

import Sidebar from './Sidebar'

/** Two-column desktop shell. Stacks to a single column under 768px so the app
 *  degrades rather than breaks on a phone, without being phone-optimised. */
export default function Layout() {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-8 px-4 md:flex-row">
      <Sidebar />
      <main className="min-w-0 flex-1 border-line md:border-x">
        <Outlet />
      </main>
    </div>
  )
}
