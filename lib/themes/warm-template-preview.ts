/**
 * A TEMPLATE'S WEBSITE, FETCHED WHILE THE POINTER RESTS ON ITS CARD (round 28).
 *
 * On storelib.com the Preview frames the website from www.storelib.com
 * (templatePreviewFrame), a frame with an origin, so the browser keeps its
 * files in the same place it keeps this page's: what is fetched here is what
 * the frame then finds. A pointer resting on a card (or a finger pressing
 * it) fetches the website's home page and asks for the stylesheets and
 * scripts it names, at low priority, so the press opens a website that is
 * mostly here already. Most of those files are the base theme's, shared by
 * every template, so a second card costs little. Once per template, a few
 * templates a visit at most. A frame with no origin (anywhere but
 * storelib.com) keeps nothing, so there it does nothing.
 */
import { CODE_TEMPLATES, CODE_THEME_PACKAGE, templatePreviewFrame, templatePreviewPath, type ThemeListing } from "./marketplace-shared"
import { themeImagePathOf } from "./theme-image-names"
import { versionedPreviewUrl } from "./template-preview-version"

/** A pointer must rest this long on a card before its website is fetched. */
export const WARM_AFTER_MS = 140
const MAX_WARMED = 6
const warmed = new Set<string>()

/** The theme's stylesheets and scripts a page names, as addresses under the preview folder. */
export function previewFilesOf(html: string): string[] {
  const out = new Set<string>()
  for (const m of html.matchAll(/<(?:link|script)\b[^>]*?\b(?:href|src)="(\/theme-previews\/[^"?#]+\.(?:css|js))"/g)) out.add(m[1])
  return [...out]
}

/**
 * `pressed` (round 73): the card was pressed, so the window is opening now:
 * fetched at once, at a high priority, however many cards were warmed
 * before, and on a connection that saves data too (it is about to be asked
 * for anyway). The page's address carries its content's version
 * (templatePreviewFrame), so the frame finds it here without asking again.
 */
export function warmTemplatePreview(listing: Pick<ThemeListing, "codePackage">, pressed = false): void {
  if (typeof window === "undefined" || typeof fetch !== "function") return
  const path = templatePreviewPath(listing)
  if (!path) return
  const frame = templatePreviewFrame(path)
  if (!frame.sandbox.includes("allow-same-origin")) return
  if (warmed.has(frame.src) || (!pressed && warmed.size >= MAX_WARMED)) return
  /* Not on a connection that asks to save data. */
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  if (conn?.saveData && !pressed) return
  warmed.add(frame.src)
  const origin = new URL(frame.src).origin
  void fetch(frame.src, { mode: "cors", credentials: "omit", priority: pressed ? "high" : "low" } as RequestInit)
    .then((r) => (r.ok ? r.text() : ""))
    .then((html) => {
      for (const file of previewFilesOf(html)) {
        const link = document.createElement("link")
        link.rel = "prefetch"
        link.href = origin + file
        link.setAttribute("data-template-warm", "")
        /* Once it is in the browser's cache the element has done its work. */
        link.onload = link.onerror = () => link.remove()
        document.head.appendChild(link)
      }
    })
    .catch(() => {
      warmed.delete(frame.src)
    })
}

/*
  ===========================================================================
   THE PICTURE THE PREVIEW OPENS ON (round 73)
  ===========================================================================
  The owner: "the previews appear too slow in the modal". The window opens
  on the template's first screen, blurred, and the website comes into focus
  over it (theme-preview.tsx, NEVER A BLANK). That picture was asked for on
  the press, with max-age=0, so it came a round trip or two after the window.
  On a computer the window now opens on the card's own picture, which is
  already drawn; on a phone (whose window shows the phone's first screen)
  that picture is fetched while the card rests on the screen or is touched,
  by its content's address (?v=, kept a year), so it is here for the press.
*/
export type PreviewPictureDevice = "desktop" | "phone"

const PHONE_SHOT = /-phone\.(?:webp|png|jpe?g|avif)(?:[?#].*)?$/i

/** The first screen the preview waits on: a code template's own picture by its content's address, or an uploaded one's screenshots. */
export function previewPictureOf(l: Pick<ThemeListing, "codePackage" | "cover" | "screenshots">, device: PreviewPictureDevice): string | null {
  const t = l.codePackage ? CODE_TEMPLATES.find((c) => `${CODE_THEME_PACKAGE}/${c.template}` === l.codePackage) : null
  if (t) return versionedPreviewUrl(themeImagePathOf(t.slug, device === "phone" ? "phone" : "card-480"))
  const phone = l.screenshots.find((s) => PHONE_SHOT.test(s)) ?? null
  const desktop = l.screenshots.find((s) => !PHONE_SHOT.test(s)) ?? l.cover ?? null
  return device === "phone" ? (phone ?? desktop) : desktop
}

const pictured = new Set<string>()
/** Fetch and decode a preview's first picture once, so the window draws it on its first frame. */
export function warmPreviewPicture(l: Pick<ThemeListing, "codePackage" | "cover" | "screenshots">, device: PreviewPictureDevice, pressed = false): void {
  if (typeof Image === "undefined") return
  const src = previewPictureOf(l, device)
  if (!src || pictured.has(src)) return
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  if (conn?.saveData && !pressed) return
  pictured.add(src)
  const img = new Image()
  img.decoding = "async"
  img.setAttribute("fetchpriority", pressed ? "high" : "low")
  img.src = src
  void img.decode().catch(() => pictured.delete(src))
}

/** The card's own picture as it is drawn now (its address at the width it was drawn), once it has arrived: the window opens on it. */
export function drawnCoverOf(opener: HTMLElement | null): string | null {
  const img = opener?.querySelector<HTMLImageElement>("img[data-template-shot]")
  return img && img.complete && img.naturalWidth > 0 ? img.currentSrc || img.src : null
}
