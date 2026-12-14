'use client'
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="centered">
      <h1>We couldn’t load this page.</h1>
      <button className="pill" onClick={reset}>
        Try again
      </button>
      <a href="/">Return home</a>
    </main>
  )
}
