/* A spinner only on a slow answer (.skeleton-deferred, on its own box so the spin keeps its animation): a fast one goes straight to the page, with no spinner and no line of text in between. */
export default function Loading() {
  return (
    <div className="flex min-h-screen items-center justify-center" aria-busy="true">
      <div className="skeleton-deferred">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-gray-300 border-t-black" />
      </div>
      <span className="sr-only">Loading</span>
    </div>
  )
}
