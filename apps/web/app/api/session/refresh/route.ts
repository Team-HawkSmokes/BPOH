import { NextRequest, NextResponse } from 'next/server'
import { safeNext } from '@/lib/session'
import { clearSessionCookies, refreshSession, setSessionCookies } from '@/lib/session-server'

export const dynamic = 'force-dynamic'
export async function GET(request: NextRequest) {
  const next = safeNext(request.nextUrl.searchParams.get('next'))
  const result = await refreshSession(request.headers.get('cookie') ?? '')
  if (!result.ok && result.status !== 401) {
    const url = new URL('/session-unavailable', request.url)
    url.searchParams.set('next', next)
    const response = NextResponse.redirect(url)
    response.headers.set('Cache-Control', 'no-store')
    return response
  }
  const response = NextResponse.redirect(new URL(next, request.url))
  response.headers.set('Cache-Control', 'no-store')
  if (result.ok) setSessionCookies(response, result.session, result.csrfToken)
  else clearSessionCookies(response)
  return response
}
