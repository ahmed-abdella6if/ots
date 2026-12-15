// Fires a PageView on every ad pixel (Meta, Snapchat, TikTok) on each in-app
// route change. The snippets in index.html already sent the PageView for
// the first load, so the first render here is skipped to avoid counting it
// twice. Admin routes are not tracked. Renders nothing.

import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { trackPageView } from '../utils/tracking'
import { setTrackingUser } from '../utils/metaCapi'
import { useAuth } from '../hooks/useAuth'

export default function PixelRouteTracker() {
  // Logged-in customer's details improve Meta's event matching (hashed server-side).
  const { user, profile } = useAuth()
  useEffect(() => {
    setTrackingUser(
      user ? { email: user.email, phone: profile?.phone, fullName: profile?.full_name } : null
    )
  }, [user, profile])

  const { pathname } = useLocation()
  const isFirstRender = useRef(true)

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false
      return
    }
    if (pathname.startsWith('/admin')) return
    trackPageView()
  }, [pathname])

  return null
}
