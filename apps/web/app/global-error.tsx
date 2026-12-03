'use client'

/**
 * Last-resort boundary: this replaces the root layout, so it must render its own html/body and
 * cannot rely on the design-system stylesheet being loaded.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          background: '#f3f7f4',
          color: '#122327',
          fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
          padding: 24,
        }}
      >
        <main style={{ maxWidth: 520, textAlign: 'center' }}>
          <p style={{ letterSpacing: '.14em', textTransform: 'uppercase', fontSize: 12, color: '#5a6e66' }}>
            RemoteBPO Hub
          </p>
          <h1 style={{ fontSize: 28, margin: '10px 0 8px' }}>Something went wrong</h1>
          <p style={{ lineHeight: 1.6, color: '#344b46' }}>
            We could not load this page. Try again
            {error.digest ? `, or quote reference ${error.digest} if you contact support` : ''}.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: 20,
              minHeight: 44,
              padding: '0 22px',
              borderRadius: 8,
              border: 0,
              background: '#122327',
              color: '#fff',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  )
}
