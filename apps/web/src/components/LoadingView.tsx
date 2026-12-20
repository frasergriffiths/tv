export function LoadingView() {
  return (
    <div className="loading-page" role="status" aria-live="polite">
      <span className="page-spinner" aria-hidden="true" />
      <span className="sr-only">Looking for screens</span>
    </div>
  );
}
