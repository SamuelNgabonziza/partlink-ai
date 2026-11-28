"use client";

export default function AppError({ reset }: { reset: () => void }) {
  return <main className="error-page">
    <h1>The workspace could not load</h1>
    <p>Try again. Saved local jobs are kept separately.</p>
    <button className="button primary" onClick={reset}>Try again</button>
  </main>;
}
