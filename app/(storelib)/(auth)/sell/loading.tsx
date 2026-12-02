/* The same dark ground and spinner the page opens on (./sell-onboarding.tsx), so a link pressed inside the site shows one screen, not two, and nothing flashes white before the film. The ground is there at once; the spinner waits (.skeleton-deferred, on its own box so its spin keeps its animation), so a fast answer never shows it. */
export default function Loading() {
  return (
    <div className="flex min-h-svh w-full items-center justify-center bg-[#0b0b0f]">
      <div className="skeleton-deferred">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-white/15 border-t-white" />
      </div>
    </div>
  )
}
