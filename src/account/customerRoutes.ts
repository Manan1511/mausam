export type CustomerRoute = 'account' | 'login' | 'register' | 'forgot-password' | 'reset-password' | 'verify-email'

export function customerRouteForPath(pathname: string): CustomerRoute | null {
  if (pathname === '/account' || pathname.startsWith('/account/')) return 'account'
  if (pathname === '/login' || pathname === '/register' || pathname === '/forgot-password' ||
    pathname === '/reset-password' || pathname === '/verify-email') return pathname.slice(1) as CustomerRoute
  return null
}
