/*
  ═══════════════════════════════════════════════════════════════════════════
   THE CHECKOUT'S SHAPE, WHILE IT IS ASKED FOR
  ═══════════════════════════════════════════════════════════════════════════
  The page's own frame, drawn at once, in round 78's shape
  (components/checkout/parts/frame): the white bar on its hairline with Back,
  the store and the bag; the form on white at the left and the order on the
  grey panel at the right, full height; on a phone the order bar above the
  form, open as the page opens it (round 79). The blocks inside sit where the real page's
  are (the express row and OR, Contact, Payment, Pay; the line with its
  picture, the code field, the totals), so nothing moves when the page
  lands. The blocks appear only after 200ms (skeleton-deferred), so a quick
  arrival shows the frame and then the page, and never a flash of grey bars.
*/
export function CheckoutSkeleton() {
  const bar = "rounded-[6px] bg-[#e7e9ec]"
  const field = "h-12 rounded-[10px] border border-[#e6e6e6] bg-white"
  return (
    <div data-checkout-skeleton="" className="relative flex min-h-dvh flex-col bg-white" aria-busy aria-label="Loading checkout">
      <div className="relative z-10 border-b border-[#dedede] bg-white pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-16 w-full max-w-[1192px] items-center gap-1.5 px-3 sm:px-5 lg:h-[72px] lg:px-[34px]">
          <span className="grid h-11 w-11 place-items-center">
            <span className="h-[18px] w-[18px] rounded-[4px] bg-[#eceef1]" />
          </span>
          <span className="h-7 w-7 rounded-full bg-[#eceef1]" />
          <span className="ml-2 h-4 w-28 rounded-[5px] bg-[#eceef1]" />
          <span className="ml-auto grid h-11 w-11 place-items-center">
            <span className="h-6 w-6 rounded-[6px] bg-[#eceef1]" />
          </span>
        </div>
      </div>
      <div className="grid flex-1 lg:grid-cols-2">
        <div className="border-b border-[#dedede] bg-[#f5f5f5] lg:col-start-2 lg:row-start-1 lg:border-b-0 lg:border-l">
          <div className="flex min-h-[60px] items-center px-5 lg:hidden">
            <div className={`${bar} h-3.5 w-36`} />
            <div className={`${bar} ml-auto h-4 w-20`} />
          </div>
          {/* Round 79: a phone opens the order as the page arrives (checkout-client defaultOpen), so its blocks are drawn there too. */}
          <div className="skeleton-deferred checkout-shimmer-soft px-5 pb-6 pt-1 sm:px-6 lg:px-[38px] lg:pb-16 lg:pt-[38px]">
            <div className="w-full max-w-[460px]">
              <div className="flex items-center gap-3.5">
                <div className="h-16 w-16 shrink-0 rounded-[8px] bg-[#e1e3e7]" />
                <div className="flex-1 space-y-2">
                  <div className={`${bar} h-3.5 w-4/5`} />
                </div>
                <div className={`${bar} h-3.5 w-16`} />
              </div>
              <div className="mt-6 h-12 rounded-[10px] border border-[#e6e6e6] bg-white" />
              <div className="mt-5 flex h-5 items-center justify-between">
                <div className={`${bar} h-3.5 w-16`} />
                <div className={`${bar} h-3.5 w-16`} />
              </div>
              <div className="mt-5 flex h-9 items-center justify-between">
                <div className={`${bar} h-3.5 w-36`} />
                <div className={`${bar} h-3.5 w-4`} />
              </div>
              <div className="mt-5 flex items-center justify-between">
                <div className={`${bar} h-5 w-16`} />
                <div className={`${bar} h-5 w-24`} />
              </div>
            </div>
          </div>
        </div>
        <div className="px-5 pt-6 sm:px-6 lg:col-start-1 lg:row-start-1 lg:px-[38px] lg:pt-[38px]">
          <div className="skeleton-deferred checkout-shimmer-soft mx-auto w-full max-w-[520px] lg:ml-auto lg:mr-0">
            <div className="mx-auto h-3.5 w-32 rounded-[5px] bg-[#f1f2f4]" />
            <div className="mt-3 h-[55px] rounded-[8px] bg-[#f1f2f4]" />
            <div className="my-6 flex items-center gap-4">
              <span className="h-px flex-1 bg-[#eceef1]" />
              <span className="h-3 w-5 rounded-[4px] bg-[#eceef1]" />
              <span className="h-px flex-1 bg-[#eceef1]" />
            </div>
            <div className="h-5 w-48 rounded-[6px] bg-[#eceef1]" />
            <div className={`${field} mt-4`} />
            <div className={`${field} mt-3`} />
            <div className="mt-8 h-5 w-40 rounded-[6px] bg-[#eceef1]" />
            <div className="mt-3 h-3.5 w-64 rounded-[5px] bg-[#f1f2f4]" />
            <div className="mt-4 h-[250px] rounded-[8px] border border-[#e6e6e6] bg-[#fafafa]" />
            <div className="mt-7 h-16 rounded-[8px] bg-[#e7e9ec]" />
          </div>
        </div>
      </div>
    </div>
  )
}
