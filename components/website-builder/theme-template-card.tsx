"use client"

/**
 * ===========================================================================
 *  A TEMPLATE, AS A CARD: ITS HOME PAGE, ITS NAME, WHO MADE IT, WHAT IT COSTS
 * ===========================================================================
 * One card for both places a creator meets a template in /app: the Browse
 * themes grid on the Website page (size "sm", a 4:3 cover) and the theme
 * marketplace popup (size "lg", a 5:4 cover). Both draw the same parts in
 * the same places: the cover, then the name, who made it and what it costs,
 * with the one action at the end of that line.
 *
 * ONE ACTION, ITS STATES IN ONE PLACE. Add to library (Add on the small
 * card) is the dark button; it turns into Adding with a spinner, then into
 * a quiet In library with a check, all in the same box so the line does not
 * jump. With the library full it reads Library full and still answers a
 * press, with the full library sheet. A theme with a price or a plan has
 * View instead, to the page that says its terms.
 *
 * PREVIEW IS THE COVER. A press on the picture opens the template's preview
 * over the page (app/(storelib)/app/website-builder/themes/theme-preview.tsx).
 * Under a mouse a white Preview label rises onto the cover while the page
 * slides; on a touch screen the label is there all the time, smaller, so a
 * finger knows the picture is a button.
 *
 * THE COVER IS THE PAGE, FROM ITS TOP. A listing's cover is a tall full page
 * screenshot. The frame keeps a fixed shape, so nothing under it moves when
 * the picture arrives, and shows the top of the page. Under a mouse the
 * picture slides up through the page at reading speed and comes back when
 * the pointer leaves: a transform and nothing else, so it is the
 * compositor's work. Reduced motion: it stays where it is.
 *
 * ONE HOVER, ONE SWITCH (templates round 17). "When the mouse leaves a card
 * quickly, the card goes back glitchy." The slide was a CSS transition of
 * several seconds, and a transition sent back to where it started is cut
 * short by the browser in proportion to how far it had got (the spec's
 * reversing shortening): a second into a nine second slide, the way back
 * lasted a few milliseconds, a jump. The slide is now an animation of its
 * own (the Web Animations API) from wherever the picture is to where it is
 * going, both ways on the same in and out curve, so it starts from still
 * and never jumps. will-change is put on only while it moves.
 *
 * Everything else the hover does (the deeper shadow, the faint dim and the
 * Preview label rising) reads one attribute, data-hover on the card's cover,
 * set by the pointer entering and leaving that box, which never moves: a
 * child moving under the pointer cannot switch it off and on. All three run
 * HOVER_MS on one curve both ways, on opacity and translate only. The label
 * used to transition `transform` while Tailwind moves it with `translate`,
 * so its rise was not animated at all, only its fade.
 *
 * THE PICTURE IS ASKED FOR AT THE SIZE IT IS DRAWN. It goes through the
 * optimizer (lib/images/optimized-url.ts) with the widths a card can have
 * and a `sizes` that says which, and it is lazy unless the card says it is
 * on the first screen, where it is asked for first. A cover the optimizer
 * will not fetch loads as it is. The page's row and the marketplace's grid
 * pick the same width at every window size, so one cover is one request.
 *
 * A COVER ARRIVES ONCE (templates round 21, "the covers flash and glitch
 * while scrolling"). A cover seen for the first time fades in over the
 * frame's grey when it has loaded, instead of landing in one frame. A cover
 * this tab has already drawn (the marketplace opened a second time, a card
 * in both the row and the grid, a category switched back) is asked for at
 * once and decoded with the frame, so it is there on the card's first frame:
 * no lazy wait, no grey frame, no second fade.
 *
 * A COVER CAN BE READY BEFORE ITS CARD IS SHOWN (round 58). The marketplace
 * keeps every card and hides the ones a category leaves out, so a card can
 * be shown long after it was built. A card told `eager` asks for its
 * picture when it is built, at a low priority, hidden or not, and
 * `warmTemplateCover` decodes a cover while nothing is moving and counts it
 * as drawn, so a card shown later has its picture on its first frame.
 *
 * A listing with no picture draws Storelib's own theme from its definition
 * (./theme-cover.tsx), or says the theme's name on the plain frame.
 */
import * as React from "react"
import { Check, Loader2, Plus } from "lucide-react"

import { cn } from "@/lib/utils"
import { tt } from "@/lib/i18n/text"
import { ThemeCover, coverSpecFromDefinition } from "@/components/website-builder/theme-cover"
import { getThemeDefinition } from "@/lib/website-builder/theme-registry"
import { tierLabel, type ThemeListing } from "@/lib/themes/marketplace-shared"
import { WARM_AFTER_MS, warmPreviewPicture, warmTemplatePreview } from "@/lib/themes/warm-template-preview"
import { SITE_PICTURE_QUALITY, isOptimizableImage, optimizedImageUrl, optimizedSrcSet } from "@/lib/images/optimized-url"

/** Pixels a second the page slides at: about a screen of a long page in a second and a half. */
const PAN_SPEED = 240
const PAN_MIN_MS = 1600
const PAN_MAX_MS = 9000
/** The way back to the top, from wherever the picture is. scripts/check-theme-popup.mjs measures it frame by frame. */
const PAN_BACK_MIN_MS = 420
const PAN_BACK_MAX_MS = 900
/** In and out: the picture starts from still and stops still, so turning round halfway never jerks. */
const PAN_EASE = "cubic-bezier(0.37, 0, 0.25, 1)"

/** The hover's shadow, dim and Preview label, the same length and curve in and out. */
export const HOVER_MS = 240
const HOVER_EASE = "cubic-bezier(0.33, 1, 0.68, 1)"
const HOVER_TIMING: React.CSSProperties = { transitionDuration: `${HOVER_MS}ms`, transitionTimingFunction: HOVER_EASE }

/** A card must stay on a phone's screen this long before the picture its preview opens on is fetched. */
const PICTURE_DWELL_MS = 400
const phoneScreen = () => typeof window !== "undefined" && !!window.matchMedia?.("(max-width: 767.98px)").matches

/** Where the picture is now, mid slide included. */
function offsetOf(img: HTMLElement): number {
  const t = getComputedStyle(img).transform
  return t && t !== "none" ? new DOMMatrixReadOnly(t).m42 : 0
}

/** Covers this tab has drawn, by their picture: drawn again at once, with the frame, without a fade. */
const SEEN = new Set<string>()
/** A cover seen for the first time fades in over the frame's grey. */
const ARRIVE_MS = 200

/** The widths a cover is ever drawn at, times two for a dense screen. All are sizes the optimizer accepts. */
const COVER_WIDTHS = [384, 640, 750, 828, 1080]

/** How wide a card is at each window width: the popup's grid, and the page's row. */
export const TEMPLATE_CARD_SIZES = {
  lg: "(min-width: 1280px) 356px, (min-width: 1024px) 31vw, (min-width: 768px) 46vw, 100vw",
  sm: "(min-width: 1200px) 368px, (min-width: 1024px) 31vw, (min-width: 640px) 46vw, 100vw",
} as const

/** The picture a card draws for a listing, or null when it draws the theme or the name instead. */
const pictureOf = (listing: ThemeListing) => listing.cover ?? listing.screenshots[0] ?? null

/**
 * Fetch and decode a listing's cover at the size a card of `size` asks for
 * (the same srcset and sizes, so the same file), and count it as drawn: a
 * card built or shown after this draws it on its first frame, with no fade.
 * Resolves when it is ready, or when it could not be had.
 */
export function warmTemplateCover(listing: ThemeListing, size: "sm" | "lg"): Promise<void> {
  const picture = pictureOf(listing)
  if (!picture || SEEN.has(picture) || typeof Image === "undefined") return Promise.resolve()
  const img = new Image()
  img.decoding = "async"
  if (isOptimizableImage(picture)) {
    img.sizes = TEMPLATE_CARD_SIZES[size]
    img.srcset = optimizedSrcSet(picture, COVER_WIDTHS, SITE_PICTURE_QUALITY)
  }
  img.src = optimizedImageUrl(picture, 414, SITE_PICTURE_QUALITY)
  return img.decode().then(
    () => {
      SEEN.add(picture)
    },
    () => {},
  )
}

export type TemplateCardState = "add" | "adding" | "in-library" | "full"

const FRAME =
  "relative block w-full overflow-hidden rounded-xl bg-[#eef0f3] text-left shadow-[0_0_0_1px_rgba(17,24,39,0.06),0_1px_2px_rgba(17,24,39,0.04),0_8px_20px_-14px_rgba(17,24,39,0.16)] outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a2e]/30 focus-visible:ring-offset-2 [-webkit-tap-highlight-color:transparent]"

/** The deeper shadow under a mouse: drawn once, behind the frame, and faded in rather than a box-shadow eased frame by frame. */
const LIFT_SHADOW =
  "pointer-events-none absolute inset-0 rounded-xl opacity-0 shadow-[0_0_0_1px_rgba(17,24,39,0.09),0_2px_4px_rgba(17,24,39,0.05),0_16px_32px_-16px_rgba(17,24,39,0.24)] transition-opacity motion-reduce:transition-none pointer-fine:group-data-[hover]/frame:opacity-100"

/** Every state of the action shares this box: the same height, the same corners, the colour eased between them. */
const ACTION =
  "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-semibold outline-none transition-[background-color,color,box-shadow] duration-200 ease-[cubic-bezier(0.33,1,0.68,1)] focus-visible:ring-2 focus-visible:ring-[#1a1a2e]/25 focus-visible:ring-offset-2 motion-reduce:transition-none [-webkit-tap-highlight-color:transparent]"

const PRIMARY =
  "bg-[#1a1a2e] text-white shadow-[0_1px_2px_rgba(16,24,40,0.18),inset_0_1px_0_rgba(255,255,255,0.08)] pointer-fine:hover:bg-[#2d2d44] active:bg-[#383852] pointer-fine:active:bg-[#383852] disabled:cursor-default"

const QUIET = "bg-[#f1f2f4] text-[#3f3f46]"

const SECONDARY =
  "bg-white text-[#1a1a2e] shadow-[0_0_0_1px_rgba(17,24,39,0.1),0_1px_2px_rgba(16,24,40,0.05)] pointer-fine:hover:bg-[#f8f9fa] active:bg-[#f1f2f4] pointer-fine:active:bg-[#f1f2f4]"

/**
 * The action of a template, in every state: the card's and the preview's top
 * bar's, so the two can never disagree. `long` says Add to library where
 * there is room, Add where there is not.
 */
export function TemplateAction({
  state,
  viewHref = null,
  waiting = false,
  onAdd,
  long = true,
  className,
}: {
  state: TemplateCardState
  viewHref?: string | null
  waiting?: boolean
  onAdd: () => void
  /** Add to library, or Add; "md" says Add on a phone and Add to library from 768px. */
  long?: boolean | "md"
  className?: string
}) {
  if (state === "in-library") {
    return (
      <span data-template-action="in-library" className={cn(ACTION, QUIET, className)}>
        <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
        {tt("In library")}
      </span>
    )
  }
  if (viewHref) {
    return (
      <a href={viewHref} target="_blank" rel="noopener" data-template-action="view" className={cn(ACTION, SECONDARY, className)}>
        {tt("View")}
      </a>
    )
  }
  if (state === "full") {
    /* Never dead: the press says why, with the full library sheet. */
    return (
      <button type="button" onClick={onAdd} aria-haspopup="dialog" data-template-action="full" className={cn(ACTION, SECONDARY, "text-[#6b7280]", className)}>
        {tt("Library full")}
      </button>
    )
  }
  const adding = state === "adding"
  return (
    <button
      type="button"
      onClick={onAdd}
      disabled={adding || waiting}
      aria-busy={adding || undefined}
      data-template-action={adding ? "adding" : "add"}
      className={cn(ACTION, PRIMARY, waiting && !adding && "opacity-60", className)}
    >
      {adding ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Plus className="h-4 w-4" strokeWidth={2.25} />}
      {adding ? (
        tt("Adding")
      ) : long === "md" ? (
        <>
          <span className="md:hidden">{tt("Add")}</span>
          <span className="max-md:hidden">{tt("Add to library")}</span>
        </>
      ) : long ? (
        tt("Add to library")
      ) : (
        tt("Add")
      )}
    </button>
  )
}

/*
  Memoised (round 58): the marketplace keeps every card and a category
  switch changes only which are hidden, so a card whose own props did not
  change is not drawn again on the press.
*/
export const ThemeTemplateCard = React.memo(function ThemeTemplateCard({
  listing,
  size = "lg",
  state,
  onPreview,
  viewHref = null,
  waiting = false,
  priority = false,
  eager = false,
  onAdd,
  className,
}: {
  listing: ThemeListing
  /** "lg" in the marketplace popup, "sm" in the Browse themes grid. */
  size?: "sm" | "lg"
  state: TemplateCardState
  /** Opens the template's preview over the page; given the cover, which takes the focus back after. Absent: the cover is only a picture. */
  onPreview?: ((opener: HTMLElement) => void) | null
  /** A theme that cannot be added here (a price, a plan): where its terms are, instead of Add. */
  viewHref?: string | null
  /** Another website is being made: Add waits for it. */
  waiting?: boolean
  /** On the first screen: fetched at once rather than when it scrolls near. */
  priority?: boolean
  /** Kept in the page to be shown later: its picture is asked for now, at a low priority, hidden or not. */
  eager?: boolean
  onAdd: () => void
  className?: string
}) {
  const box = React.useRef<HTMLDivElement>(null)
  const frame = React.useRef<HTMLElement | null>(null)
  const shot = React.useRef<HTMLImageElement>(null)
  const slide = React.useRef<Animation | null>(null)
  /** The mouse is over the cover: a blur does not take the hover away from under it. */
  const inside = React.useRef(false)
  /* Round 28: the wait before a resting pointer fetches the template's website (warmTemplatePreview). */
  const warmTimer = React.useRef(0)
  React.useEffect(() => {
    const timer = warmTimer
    return () => window.clearTimeout(timer.current)
  }, [])
  const [broken, setBroken] = React.useState(false)
  const picture = !broken ? pictureOf(listing) : null
  const def = listing.builtinThemeId ? getThemeDefinition(listing.builtinThemeId) : null
  const lg = size === "lg"
  /* Read once, when the card is first drawn: the picture's own fade is then never started again by a later render. */
  const [seen] = React.useState(() => !!picture && SEEN.has(picture))
  const arrived = React.useCallback(
    (img: HTMLImageElement | null) => {
      if (!img || !picture || !img.complete || img.naturalWidth === 0) return
      SEEN.add(picture)
      if (img.style.opacity !== "0") return
      if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
        img.style.opacity = ""
        return
      }
      /* The clear frame is already painted: a transition has something to run from. */
      img.style.transition = `opacity ${ARRIVE_MS}ms cubic-bezier(0.33, 1, 0.68, 1)`
      img.style.opacity = ""
    },
    [picture],
  )

  React.useEffect(() => () => slide.current?.cancel(), [])

  /*
    ROUND 73: ON A PHONE, THE PICTURE THE PREVIEW OPENS ON, BEFORE THE PRESS.
    There the window shows the phone's first screen, a picture the card does
    not draw. A card that stays on the screen for a moment has it fetched, at
    a low priority and once; a card scrolled past, or hidden by a category,
    asks for nothing.
  */
  const previewable = !!onPreview
  React.useEffect(() => {
    const el = box.current
    if (!previewable || !el || typeof IntersectionObserver === "undefined" || !phoneScreen()) return
    let t = 0
    const io = new IntersectionObserver(
      (entries) => {
        window.clearTimeout(t)
        if (!entries.some((e) => e.isIntersecting)) return
        t = window.setTimeout(() => {
          io.disconnect()
          warmPreviewPicture(listing, "phone")
        }, PICTURE_DWELL_MS)
      },
      { threshold: 0.6 },
    )
    io.observe(el)
    return () => {
      window.clearTimeout(t)
      io.disconnect()
    }
  }, [previewable, listing])

  /* The page slides from wherever it is to the foot (on) or the top (off), never from a fixed start. */
  const pan = (on: boolean) => {
    const f = frame.current
    const img = shot.current
    if (!f || !img || typeof img.animate !== "function") return
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return
    const distance = Math.max(0, img.offsetHeight - f.clientHeight)
    const from = offsetOf(img)
    const to = on ? -Math.round(distance) : 0
    slide.current?.cancel()
    slide.current = null
    const span = Math.abs(to - from)
    /* Where it comes to rest; the animation below draws the way there. */
    img.style.transform = to ? `translate3d(0, ${to}px, 0)` : ""
    if (span < 0.5) {
      img.style.willChange = ""
      return
    }
    const ms = on
      ? Math.min(PAN_MAX_MS, Math.max(PAN_MIN_MS, (span / PAN_SPEED) * 1000))
      : Math.min(PAN_BACK_MAX_MS, Math.max(PAN_BACK_MIN_MS, PAN_BACK_MIN_MS + span * 0.12))
    img.style.willChange = "transform"
    const a = img.animate([{ transform: `translate3d(0, ${from}px, 0)` }, { transform: `translate3d(0, ${to}px, 0)` }], { duration: Math.round(ms), easing: PAN_EASE })
    slide.current = a
    a.onfinish = () => {
      if (slide.current !== a) return
      slide.current = null
      img.style.willChange = ""
    }
  }

  const hover = (on: boolean) => {
    const b = box.current
    if (!b || (on ? b.hasAttribute("data-hover") : !b.hasAttribute("data-hover"))) return
    if (on) b.setAttribute("data-hover", "")
    else b.removeAttribute("data-hover")
    pan(on)
  }

  const frameProps = {
    "data-template-frame": "",
    /* The shape is the frame's own, so the line under it is where it will be before any picture has come. */
    className: cn(FRAME, lg ? "aspect-[5/4]" : "aspect-[4/3]"),
  }

  const cover = picture ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={(img) => {
        shot.current = img
        arrived(img)
      }}
      /* One fallback for both sizes: the same picture, whichever card a browser without srcset draws it in first. */
      src={optimizedImageUrl(picture, 414, SITE_PICTURE_QUALITY)}
      srcSet={isOptimizableImage(picture) ? optimizedSrcSet(picture, COVER_WIDTHS, SITE_PICTURE_QUALITY) : undefined}
      sizes={isOptimizableImage(picture) ? TEMPLATE_CARD_SIZES[size] : undefined}
      alt=""
      loading={priority || seen || eager ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : eager ? "low" : undefined}
      decoding={seen ? "sync" : "async"}
      draggable={false}
      onLoad={(e) => arrived(e.currentTarget)}
      onError={() => setBroken(true)}
      data-template-shot=""
      data-template-seen={seen ? "" : undefined}
      className="absolute inset-x-0 top-0 block h-auto min-h-full w-full select-none object-cover object-top"
      /* A first arrival starts clear (the ref takes a picture that was already in, before the page came to life); a cover seen before is there. */
      style={seen ? undefined : { opacity: 0 }}
    />
  ) : def ? (
    <ThemeCover spec={coverSpecFromDefinition(def)} className="absolute inset-0 h-full w-full" />
  ) : (
    <span className="absolute inset-0 flex items-center justify-center px-6 text-center text-[15px] font-semibold text-[#9ca3af]">{listing.name}</span>
  )

  return (
    <article data-template-card={listing.slug} data-size={size} className={cn("min-w-0", className)}>
      {/* The box the pointer is in or not: it never moves, so nothing moving inside it can switch the hover off and on. */}
      <div
        ref={box}
        data-template-cover=""
        className="group/frame relative"
        onPointerEnter={(e) => {
          if (e.pointerType !== "mouse") return
          inside.current = true
          hover(true)
          /* Round 28: a pointer resting on the card fetches the template's website, so Preview opens on files already here. */
          if (onPreview) {
            window.clearTimeout(warmTimer.current)
            warmTimer.current = window.setTimeout(() => warmTemplatePreview(listing), WARM_AFTER_MS)
          }
        }}
        onPointerLeave={(e) => {
          if (e.pointerType !== "mouse") return
          inside.current = false
          hover(false)
          window.clearTimeout(warmTimer.current)
        }}
      >
        <span aria-hidden data-template-lift="" className={LIFT_SHADOW} style={HOVER_TIMING} />
        {onPreview ? (
          <button
            {...frameProps}
            ref={(node) => {
              frame.current = node
            }}
            type="button"
            aria-haspopup="dialog"
            aria-label={tt("Preview {name}", { name: listing.name })}
            data-template-preview=""
            /*
              The press, a moment before the click: the website is fetched now, at a high priority, whether or not
              a hover had (round 73: a mouse that presses within WARM_AFTER_MS had fetched nothing), and on a phone
              the phone's first screen the window opens on.
            */
            onPointerDown={() => {
              warmTemplatePreview(listing, true)
              if (phoneScreen()) warmPreviewPicture(listing, "phone", true)
            }}
            onClick={(e) => onPreview(e.currentTarget)}
            /* A key's focus shows what a mouse's hover does; a click's focus changes nothing. */
            onFocus={(e) => {
              if (e.currentTarget.matches(":focus-visible")) hover(true)
            }}
            onBlur={() => {
              if (!inside.current) hover(false)
            }}
          >
            {cover}
            {/* A faint dim under a mouse, so the label reads on a white page as well as a dark one. */}
            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 z-[1] bg-[#1a1a2e]/[0.05] opacity-0 transition-opacity motion-reduce:transition-none pointer-fine:group-data-[hover]/frame:opacity-100"
              style={HOVER_TIMING}
            />
            <span
              aria-hidden
              data-template-hint=""
              style={HOVER_TIMING}
              className={cn(
                "pointer-events-none absolute z-[2] inline-flex items-center rounded-full bg-white/95 font-semibold text-[#1a1a2e] shadow-[0_0_0_1px_rgba(17,24,39,0.06),0_6px_16px_-6px_rgba(17,24,39,0.35)] [backface-visibility:hidden]",
                "transition-[opacity,translate] motion-reduce:transition-none",
                /* A finger: always there, small, in the corner. */
                "bottom-2.5 right-2.5 h-8 px-3 text-[12.5px]",
                /* A mouse: centred at the foot of the cover, risen into place on hover or a key's focus. */
                "pointer-fine:bottom-3.5 pointer-fine:left-1/2 pointer-fine:right-auto pointer-fine:h-9 pointer-fine:-translate-x-1/2 pointer-fine:translate-y-1.5 pointer-fine:px-4 pointer-fine:text-[13.5px] pointer-fine:opacity-0 pointer-fine:group-data-[hover]/frame:translate-y-0 pointer-fine:group-data-[hover]/frame:opacity-100",
              )}
            >
              {tt("Preview")}
            </span>
          </button>
        ) : (
          <div
            {...frameProps}
            ref={(node) => {
              frame.current = node
            }}
          >
            {cover}
          </div>
        )}
      </div>

      <div className={cn("flex items-center justify-between gap-3", lg ? "mt-3.5" : "mt-3")}>
        <div className="min-w-0">
          <h3 className={cn("truncate font-semibold leading-tight text-[#1a1a2e]", lg ? "text-[16px]" : "text-[15px]")}>{listing.name}</h3>
          <p className="mt-1 truncate text-[13px] leading-tight text-[#6b7280]">
            {tt("by {author}", { author: listing.author })}
            <span className="text-[#c4c8cf]"> · </span>
            <span data-template-price="">{tt(tierLabel(listing))}</span>
          </p>
        </div>
        <TemplateAction
          state={state}
          viewHref={viewHref}
          waiting={waiting}
          onAdd={onAdd}
          long={lg}
          className={lg ? "h-11 px-4 text-[14px] md:h-10 md:text-[13.5px]" : "h-11 px-4 text-[13.5px] sm:h-9 sm:px-3.5 sm:text-[13px]"}
        />
      </div>
    </article>
  )
})
