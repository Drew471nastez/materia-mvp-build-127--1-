/**
 * The parts every Help Center page is drawn with: the container, the
 * breadcrumbs, an article's body and the way to reach a person.
 *
 * Server components. Nothing here needs the browser except the search box,
 * which lives in ./help-search.
 */
import Link from "next/link"
import type { ReactNode } from "react"
import { headingId, plainText, type HelpBlock } from "@/lib/help/articles"
import { HelpFigure } from "./help-figures"
import { helpHref, mainSiteUrl, publicHelpUrl, type HelpBase } from "@/lib/help/paths"

/** The page container every /app page uses, so help sits in the same frame. */
export const HELP_CONTAINER = "mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8"

/**
 * The frame for a topic, an article and the results: narrower, so a reading
 * column of about seventy characters and the list beside it make one block
 * instead of a column of text with a wide gap and a list at the far edge.
 */
export const HELP_READING = "mx-auto w-full max-w-[960px] px-4 sm:px-6 lg:px-8"

/** [label](/path) inside a sentence, as a link. Everything else is text. `base`: the Help Center it is read in (lib/help/paths), so a link to another article stays there. */
export function RichText({ text, base }: { text: string; base?: HelpBase }) {
  const parts: ReactNode[] = []
  const re = /\[([^\]]+)\]\(([^)\s]+)\)/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index))
    const [, label, raw] = m
    const href = helpHref(raw, base)
    const cls = "font-medium text-[#1a1a2e] underline decoration-[#1a1a2e]/25 underline-offset-2 hover:decoration-[#1a1a2e]"
    parts.push(
      href.startsWith("/") ? (
        <Link key={m.index} href={href} className={cls}>
          {label}
        </Link>
      ) : (
        <a key={m.index} href={href} className={cls}>
          {label}
        </a>
      ),
    )
    last = m.index + m[0].length
  }
  if (last < text.length) parts.push(text.slice(last))
  return <>{parts}</>
}

export function Breadcrumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="text-[14px] text-[#4b5563]">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {items.map((item, i) => (
          <li key={item.label} className="flex min-w-0 items-center gap-x-2">
            {i > 0 && (
              <svg aria-hidden viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0 text-[#9ca3af]" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                <path d="m6 4 4 4-4 4" />
              </svg>
            )}
            {item.href ? (
              <Link href={helpHref(item.href)} className="hover:text-[#1a1a2e] hover:underline hover:underline-offset-2">
                {item.label}
              </Link>
            ) : (
              <span aria-current="page" className="truncate text-[#6b7280]">
                {item.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  )
}

/**
 * AN ARTICLE, SET FOR READING. One column no wider than about seventy
 * characters, sixteen pixel type at a generous line height, headings with
 * room above them and little below, so each belongs to what follows it.
 */
export function ArticleBody({ blocks, base }: { blocks: HelpBlock[]; base?: HelpBase }) {
  /* Each heading gets the id the contents list links to (lib/help/articles helpToc): the same words, the same id. */
  const seen = new Map<string, number>()
  const idOf = (text: string) => {
    const base = headingId(text)
    const n = (seen.get(base) ?? 0) + 1
    seen.set(base, n)
    return n === 1 ? base : `${base}-${n}`
  }
  /* A smaller heading has an id to link to, counted apart so the contents list's ids stay as helpToc makes them. */
  const subSeen = new Map<string, number>()
  const subIdOf = (text: string) => {
    const base = headingId(text)
    const n = (subSeen.get(base) ?? 0) + 1
    subSeen.set(base, n)
    return n === 1 ? base : `${base}-${n}`
  }
  return (
    <div className="text-[16px] leading-[1.7] text-[#374151] sm:text-[16.5px]" data-help-body="">
      {blocks.map((b, i) => {
        const gap = i === 0 ? "" : "mt-5"
        switch (b.type) {
          case "p":
            return (
              <p key={i} className={gap}>
                <RichText text={b.text} base={base} />
              </p>
            )
          case "h":
            return (
              <h2 key={i} id={idOf(b.text)} className="mt-12 scroll-mt-24 text-[21px] font-semibold leading-snug tracking-[-0.01em] text-[#1a1a2e] first:mt-0 sm:text-[22px]">
                {b.text}
              </h2>
            )
          case "sub":
            return (
              <h3 key={i} id={subIdOf(b.text)} className="mt-10 scroll-mt-24 text-[18px] font-semibold leading-snug tracking-[-0.005em] text-[#1a1a2e]">
                {b.text}
              </h3>
            )
          case "facts":
            /* Labelled lines, one under the other: the label on the left at a desk, above its words on a phone. */
            return (
              <dl key={i} className={`${gap} divide-y divide-[#f0f0f2] rounded-xl border border-[#e5e7eb]`} data-help-facts="">
                {b.items.map(([label, text], j) => (
                  <div key={j} className="px-4 py-3 sm:grid sm:grid-cols-[168px_minmax(0,1fr)] sm:gap-5">
                    <dt className="text-[14px] font-semibold leading-[1.6] text-[#1a1a2e]">{label}</dt>
                    <dd className="mt-0.5 text-[15px] leading-[1.6] text-[#374151] sm:mt-0">
                      <RichText text={text} base={base} />
                    </dd>
                  </div>
                ))}
              </dl>
            )
          case "steps":
            return (
              <ol key={i} className={`${gap} help-steps space-y-3`}>
                {b.items.map((item, j) => (
                  <li key={j} className="relative pl-10">
                    <span aria-hidden className="absolute left-0 top-[3px] flex h-[26px] w-[26px] items-center justify-center rounded-full bg-[#f1f2f4] text-[13px] font-semibold tabular-nums text-[#1a1a2e]">
                      {j + 1}
                    </span>
                    <RichText text={item} base={base} />
                  </li>
                ))}
              </ol>
            )
          case "list":
            return (
              <ul key={i} className={`${gap} list-disc space-y-2 pl-6 marker:text-[#9ca3af]`}>
                {b.items.map((item, j) => (
                  <li key={j} className="pl-1">
                    <RichText text={item} base={base} />
                  </li>
                ))}
              </ul>
            )
          case "figure":
            return (
              <div key={i} className={`${gap} -mx-1 sm:mx-0`}>
                <HelpFigure figure={b.figure} caption={b.caption} />
              </div>
            )
          case "image":
            return (
              <figure key={i} className={`${gap} my-8`} data-help-image="">
                {/* A screenshot of the real screen (public/help/), at its own size, never wider than the column. On a phone the
                    phone sized picture of the same screen, when there is one. Pressed, it opens full size. */}
                <a href={b.src} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-2xl border border-[#e5e7eb] bg-[#f8f9fa] shadow-[0_1px_3px_rgba(0,0,0,0.04)]" style={{ maxWidth: b.width }} aria-label={`${b.alt} Opens the full size picture.`}>
                  <picture>
                    {b.phone ? <source media="(max-width: 639px)" srcSet={b.phone.src} width={b.phone.width} height={b.phone.height} /> : null}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={b.src} alt={b.alt} width={b.width} height={b.height} loading="lazy" decoding="async" className="block h-auto w-full" />
                  </picture>
                </a>
                {b.caption ? <figcaption className="mt-2.5 text-[14px] leading-snug text-[#6b7280]">{b.caption}</figcaption> : null}
              </figure>
            )
          case "note":
            return (
              <p key={i} className={`${gap} border-l-[3px] border-[#d1d5db] py-0.5 pl-4 text-[15.5px] leading-relaxed text-[#4b5563]`} data-help-note="">
                <RichText text={b.text} base={base} />
              </p>
            )
          case "table":
            return <HelpTable key={i} head={b.head} rows={b.rows} className={gap} base={base} />
        }
      })}
    </div>
  )
}

/**
 * A TABLE THAT READS ON A PHONE. Wide, it is a table. Narrow, each row
 * becomes a little block: its first cell as the heading and every other cell
 * under the column's name, so nothing scrolls sideways or squeezes into one
 * word per line. One markup for both, so a search engine reads one table.
 */
function HelpTable({ head, rows, className, base }: { head: string[]; rows: string[][]; className?: string; base?: HelpBase }) {
  return (
    <div className={`${className ?? ""} overflow-hidden rounded-xl border border-[#e5e7eb]`} data-help-table="">
      <table className="w-full border-separate border-spacing-0 text-left text-[14px] leading-normal max-sm:block">
        <thead className="max-sm:hidden">
          <tr>
            {head.map((h, j) => (
              <th key={j} scope="col" className="border-b border-[#e5e7eb] bg-[#f8f9fa] px-4 py-2.5 font-semibold text-[#1a1a2e]">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="max-sm:block">
          {rows.map((row, j) => (
            <tr key={j} className={`max-sm:block max-sm:px-4 max-sm:py-3 ${j < rows.length - 1 ? "max-sm:border-b max-sm:border-[#f0f0f2]" : ""}`}>
              {row.map((cell, k) => (
                <td
                  key={k}
                  data-label={head[k] ? plainText(head[k]) : undefined}
                  className={[
                    "px-4 py-2.5 align-top max-sm:block max-sm:p-0",
                    j < rows.length - 1 ? "sm:border-b sm:border-[#f0f0f2]" : "",
                    k === 0 ? "font-medium text-[#1a1a2e] max-sm:text-[15px]" : "max-sm:mt-1 max-sm:text-[14px] max-sm:text-[#4b5563]",
                    k > 0 && head[k] ? "max-sm:before:mr-1.5 max-sm:before:font-medium max-sm:before:text-[#6b7280] max-sm:before:content-[attr(data-label)':']" : "",
                    !cell ? "max-sm:hidden" : "",
                  ].join(" ")}
                >
                  <RichText text={cell} base={base} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * ON THIS PAGE. The article's headings as links. Beside the article on a
 * wide screen, it stays in view while the article scrolls; on a phone it is
 * a closed list under the title, opened with one tap.
 */
export function OnThisPage({ items, variant }: { items: { id: string; text: string }[]; variant: "side" | "inline" }) {
  if (items.length < 2) return null
  const list = (
    <ol className="relative space-y-0.5 before:absolute before:inset-y-0 before:left-0 before:w-px before:bg-[#e5e7eb]" data-help-toc="">
      {items.map((t) => (
        <li key={t.id}>
          <a href={`#${t.id}`} className="relative block py-1.5 pl-4 text-[14px] leading-snug text-[#6b7280] transition-colors before:absolute before:inset-y-1 before:left-0 before:w-[2px] before:rounded-full before:bg-transparent before:transition-colors hover:text-[#1a1a2e] aria-[current=true]:font-medium aria-[current=true]:text-[#1a1a2e] aria-[current=true]:before:bg-[#1a1a2e]">
            {t.text}
          </a>
        </li>
      ))}
    </ol>
  )
  if (variant === "side") {
    return (
      <nav aria-label="On this page">
        <h2 className="mb-3 text-[13px] font-semibold text-[#1a1a2e]">On this page</h2>
        {list}
      </nav>
    )
  }
  return (
    <details className="group rounded-2xl border border-[#e5e7eb]/80 bg-white lg:hidden" data-help-toc-inline="">
      <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-3 px-4 text-[14px] font-medium text-[#1a1a2e] [&::-webkit-details-marker]:hidden">
        On this page
        <svg aria-hidden viewBox="0 0 20 20" className="h-4 w-4 text-[#6b7280] transition-[rotate] group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 8l5 5 5-5" />
        </svg>
      </summary>
      <nav aria-label="On this page" className="px-4 pb-3">
        {list}
      </nav>
    </details>
  )
}

/**
 * THE WAY TO A PERSON. A store opens a request in its dashboard (/app/support,
 * answered from /admin/resolution); anyone else, or anyone who'd rather,
 * emails the address that is actually read, with what to put in the message
 * so the first reply can be an answer rather than a question.
 */
/* `inCard`: inside a card of the dashboard's Help (components/help/app-help-views), with no rule above it and a card's padding. */
/*
  `inApp`: drawn in the dashboard's own Help (/app/help on storelib.com), where Open a request is a page of the same app: a
  router link, so it opens without a reload and the iOS and Android shells never leave the page they are on. On the public
  center (help.storelib.com) it is the dashboard on the main domain, a plain link across.
*/
export function ContactSupport({ compact = false, frame = HELP_CONTAINER, inCard = false, inApp = false }: { compact?: boolean; frame?: string; inCard?: boolean; inApp?: boolean }) {
  const requestLink = (className: string) =>
    inApp ? (
      <Link href="/app/support" className={className}>
        Open a request
      </Link>
    ) : (
      <a href={mainSiteUrl("/app/support")} className={className}>
        Open a request
      </a>
    )
  if (compact) {
    return (
      <p className="text-[14px] text-[#6b7280]">
        Still stuck?{" "}
        <a href={publicHelpUrl("/contact")} className="font-medium text-[#1a1a2e] underline decoration-[#1a1a2e]/30 underline-offset-2 hover:decoration-[#1a1a2e]">
          Contact support
        </a>{" "}
        and a person on the team replies by email. Selling on Storelib?{" "}
        {requestLink("font-medium text-[#1a1a2e] underline decoration-[#1a1a2e]/30 underline-offset-2 hover:decoration-[#1a1a2e]")}{" "}
        from your dashboard.
      </p>
    )
  }
  return (
    <section aria-labelledby="contact-support" className={inCard ? undefined : "border-t border-[#e5e7eb]"}>
      <div className={`${inCard ? "px-5 py-5 sm:px-6 sm:py-6" : `${frame} py-10 sm:py-12`} flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between`}>
        <div>
          <h2 id="contact-support" className="text-[18px] font-semibold text-[#1a1a2e]">
            Still need help?
          </h2>
          <p className="mt-1 max-w-[56ch] text-[14px] leading-relaxed text-[#6b7280]">
            Send the team a message and a person replies by email, usually within a day. Selling on Storelib? You can also open a request from your dashboard.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 self-start sm:self-auto">
          <a
            href={publicHelpUrl("/contact")}
            data-help-contact=""
            className="inline-flex h-11 shrink-0 items-center justify-center rounded-xl bg-[#1a1a2e] px-5 text-[14px] font-medium text-white shadow-[0_1px_2px_rgba(16,24,40,0.12),inset_0_1px_0_rgba(255,255,255,0.08)] transition-colors hover:bg-[#2a2a44]"
          >
            Contact support
          </a>
          {requestLink("inline-flex h-11 shrink-0 items-center justify-center rounded-xl border border-[#e5e7eb] bg-white px-5 text-[14px] font-medium text-[#1a1a2e] transition-colors hover:bg-[#f8f9fa]")}
        </div>
      </div>
    </section>
  )
}
