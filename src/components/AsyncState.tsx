// Shared placeholder for pages that depend on the spreadsheet data: shows a loading or error message
// while the data is not ready, so pages only render their real content afterwards.

/** Shared "loading"/"error" placeholder shown by data-driven pages before their real content; returns null once data is ready. */
export function asyncStateView(loading: boolean, error: string | null) {
  if (loading) return <p>Daten werden geladen…</p>;
  if (error) return <p role="alert">{error}</p>;
  return null;
}
