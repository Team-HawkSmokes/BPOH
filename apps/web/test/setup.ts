import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

// App Router hooks are not available outside Next.js; tests control the pathname through this mock.
export const navigation = { pathname: '/' }
/** The router every component gets, so tests can assert navigation calls. */
export const router = { push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn(), refresh: vi.fn() }

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND')
  },
}))

// jsdom has no IntersectionObserver; next/link then falls back to a timer that updates state outside act().
class NoopIntersectionObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return []
  }
}
globalThis.IntersectionObserver ??= NoopIntersectionObserver as unknown as typeof IntersectionObserver

afterEach(() => {
  cleanup()
  for (const fn of Object.values(router)) fn.mockReset()
  navigation.pathname = '/'
  // Node-environment tests (middleware) have no DOM.
  if (typeof document !== 'undefined') document.body.style.overflow = ''
})
