'use client'

// Replaces the root layout when it crashes, so styles may be missing:
// keep it inline-styled.
export default function GlobalError() {
  return (
    <html lang="en">
      <body
        style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 16,
          fontFamily: 'sans-serif',
          margin: 0,
        }}
      >
        <div style={{ background: '#000', color: '#fff', padding: '2px 8px', fontWeight: 700, textTransform: 'uppercase' }}>
          Something went wrong
        </div>
        <button
          onClick={() => window.location.reload()}
          style={{ padding: '8px 16px', border: '2px solid #000', background: '#fff', fontWeight: 700, textTransform: 'uppercase' }}
        >
          Reload
        </button>
      </body>
    </html>
  )
}
