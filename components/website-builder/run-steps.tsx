"use client"

/**
 * ===========================================================================
 *  A RUN'S STEPS, DRAWN
 * ===========================================================================
 * Round 83. The one list both of Storelib's AI surfaces draw: Ask Storelib's
 * thread (theme-chat.tsx) and a site build's card (ai-generation/
 * agent-progress-panel.tsx). The list itself is lib/website-builder/
 * run-steps.ts; this file only draws it.
 *
 *   A ROW        one line, whatever it says: a mark for its state, its
 *                words, and while it works the thing in hand beside them in
 *                grey ("Writing Hero  Editing the Hero section"). The words
 *                in hand change in place and are held for a moment each, so
 *                a run that makes a dozen calls a second does not flicker.
 *   ITS STATES   waiting: a ring. working: a violet dot that breathes, the
 *                only colour in the list. done: a check. failed: amber, and
 *                why. stopped: a grey square. The mark's shapes are all in
 *                the row from the start and cross fade, so a row that
 *                finishes settles and never blinks.
 *   OPENED       a row that did several things opens under itself to list
 *                them, when it is pressed. Nothing in the thread opens by
 *                itself, so nothing above a row ever changes height by
 *                itself; on a build's card the step in hand is open so what
 *                it made can be read, and folds when the next begins.
 *   THINKING     the plan when it is said, and what the model says between
 *                steps: under the last row, at most three lines, so more
 *                words never make it taller. Folded when a step begins. It
 *                is under every row, so its coming and going moves none.
 *
 * NOTHING ON SCREEN MOVES. A row is keyed by its step for the life of the
 * run and only ever appended; a new row grows from no height under the rows
 * that are there. Measured by scripts/check-ask-states-r83.mjs.
 *
 * CSS: `.run-*` in app/globals.css. Still under prefers-reduced-motion.
 */
import * as React from "react"
import { Check, ChevronRight } from "lucide-react"

import { cn } from "@/lib/utils"
import { tt } from "@/lib/i18n/text"
import { OPENING_KEY, PLAN_KEY, openRun, type RunList, type RunStep } from "@/lib/website-builder/run-steps"

/** How long the words in hand stay before the next may replace them. */
export const DETAIL_HOLD_MS = 450
/** How near the end of a list still counts as reading its newest row. */
export const STICK_SLACK_PX = 24

/** The newest value, shown no sooner than `ms` after the one before it. Cleared at once. */
function useHeld(text: string | undefined, ms = DETAIL_HOLD_MS): string | undefined {
  const [shown, setShown] = React.useState(text)
  const at = React.useRef(0)
  React.useEffect(() => {
    if (text === shown) return
    const wait = text ? ms - (performance.now() - at.current) : 0
    const show = () => {
      at.current = performance.now()
      setShown(text)
    }
    if (wait <= 0) {
      show()
      return
    }
    const later = window.setTimeout(show, wait)
    return () => window.clearTimeout(later)
  }, [text, shown, ms])
  return shown
}

/**
 * A scrolling list that follows its newest row only while the reader is at
 * the end of it. Scroll up to read and it stays where it was put; scroll
 * back to the end and it follows again. The list's own scrollTop, never
 * scrollIntoView, which would move every scrolling ancestor too.
 */
export function useStickToEnd<T extends HTMLElement>(mounted: unknown = true): { ref: React.RefObject<T | null>; onScroll: (event: React.UIEvent<T>) => void } {
  const ref = React.useRef<T | null>(null)
  const pinned = React.useRef(true)
  React.useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === "undefined") return
    const follow = () => {
      if (pinned.current) el.scrollTop = el.scrollHeight
    }
    follow()
    /* What is inside it grew or folded: its first child holds every row. */
    const seen = new ResizeObserver(follow)
    for (const child of Array.from(el.children)) seen.observe(child)
    seen.observe(el)
    return () => seen.disconnect()
    /* `mounted` changes when the list is taken away and put back (a card folded and opened). */
  }, [mounted])
  const onScroll = React.useCallback((event: React.UIEvent<T>) => {
    const el = event.currentTarget
    pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight <= STICK_SLACK_PX
  }, [])
  return { ref, onScroll }
}

const Row = React.memo(function Row({
  step,
  open,
  onToggle,
  phone,
  showDetail,
}: {
  step: RunStep
  open: boolean
  onToggle: (key: string, open: boolean) => void
  phone: boolean
  showDetail: boolean
}) {
  const detail = useHeld(showDetail && step.state === "working" ? step.detail : undefined)
  const label = step.key === PLAN_KEY ? tt("Plan") : step.label
  const canOpen = step.lines.length > 0 || !!step.reason
  const note = step.state === "failed" ? tt("did not work") : step.state === "stopped" && step.count > 0 ? tt("stopped") : step.state === "stopped" ? tt("not started") : null
  const line = (
    <>
      <span aria-hidden className="run-mark">
        <span className="run-mark-dot" />
        <Check className="run-mark-check" strokeWidth={2.5} />
      </span>
      <span className="run-label">{label}</span>
      {step.count > 1 && <span className="run-count">{step.count}</span>}
      {detail && (
        <span key={detail} className="run-detail" data-run-detail="">
          {detail}
        </span>
      )}
      {note && <span className="run-note">{note}</span>}
      {canOpen && <ChevronRight aria-hidden className="run-chevron" strokeWidth={2.25} />}
    </>
  )
  return (
    <li data-run-step={step.key} data-state={step.state} data-open={open && canOpen ? "" : undefined} className="run-row">
      <div className="run-row-in">
        {canOpen ? (
          <button type="button" className={cn("run-line", phone && "run-line-phone")} aria-expanded={open} onClick={() => onToggle(step.key, !open)}>
            {line}
          </button>
        ) : (
          <div className={cn("run-line", phone && "run-line-phone")}>{line}</div>
        )}
        {canOpen && (
          <div className="run-more" inert={!open} aria-hidden={!open}>
            <div className="run-more-in">
              {step.reason && <p className="run-reason">{step.reason}</p>}
              {step.lines.length > 0 && (
                <ul className="run-lines">
                  {step.lines.map((l) => (
                    <li key={l.key} data-run-line={l.state} data-problem={l.problem ? "" : undefined}>
                      <span className="run-line-text">{l.label}</span>
                      {l.count > 1 && <span className="run-count">{l.count}</span>}
                      {l.state === "failed" && <span className="run-note">{tt("did not work")}</span>}
                    </li>
                  ))}
                  {step.more > 0 && <li data-run-line="done">{tt("and {count} more", { count: step.more })}</li>}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    </li>
  )
})

export function RunSteps({
  list,
  live,
  liveLog = false,
  showDetail = true,
  phone = false,
  opening,
  label,
  className,
}: {
  list: RunList
  /** The run is still going: the opening row shows before the first event, and thinking is drawn. */
  live: boolean
  /** The step in hand stays open, so what it made can be read as it lands (a site build). */
  liveLog?: boolean
  /** The thing in hand is said beside the working row. Off where the surface says it elsewhere (a build's card says it under its title). */
  showDetail?: boolean
  phone?: boolean
  /** The opening row's words before the server has said anything. */
  opening?: string
  /** What the list is, for a screen reader. */
  label?: string
  className?: string
}) {
  /* Before the first event the list is its opening row, under the key the reducer gives it, so the row is not swapped when the run speaks. */
  const shown = React.useMemo(() => (list.steps.length === 0 && live ? openRun(opening ?? tt("Reading the page")) : list), [list, live, opening])
  const steps = opening && live && shown.steps.length === 1 && shown.steps[0].key === OPENING_KEY && shown.steps[0].label !== opening ? [{ ...shown.steps[0], label: opening }] : shown.steps

  /** Rows opened or closed by hand. A row left alone follows the rules above. */
  const [chosen, setChosen] = React.useState<Record<string, boolean>>({})
  const toggle = React.useCallback((key: string, open: boolean) => setChosen((was) => ({ ...was, [key]: open })), [])

  /* The words it last thought stay in the fold while it closes. Words that grow from the ones before are still arriving. */
  const thought = React.useRef({ text: "", tail: false })
  if (shown.thinking && shown.thinking !== thought.current.text) {
    const was = thought.current.text
    thought.current = { text: shown.thinking, tail: !!was && shown.thinking.length > was.length && shown.thinking.startsWith(was.slice(0, Math.min(was.length, 40))) }
  }
  const thinking = live && !!shown.thinking

  if (steps.length === 0) return null
  return (
    <div data-run={shown.status} className={cn("run", className)}>
      <ol className="run-steps" aria-label={label ?? tt("What it did")}>
        {steps.map((step) => {
          const auto = live && liveLog && step.state === "working"
          return <Row key={step.key} step={step} open={chosen[step.key] ?? auto} onToggle={toggle} phone={phone} showDetail={showDetail} />
        })}
      </ol>
      {live && (
        <div className="run-think" data-open={thinking ? "" : undefined} aria-hidden={!thinking}>
          <div className="run-think-in">
            <p data-run-thinking="" data-tail={thought.current.tail ? "" : undefined}>
              {thought.current.tail ? <span>{thought.current.text}</span> : <span key={thought.current.text}>{thought.current.text}</span>}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * WHAT CHANGED, with each section a way to it. "Changed Hero, FAQ and
 * Footer": a name the page still has is pressed to bring that section into
 * view; one it no longer has is only its name. More than five are counted.
 */
export function ChangedSections({
  names,
  targets,
  also,
  find,
  onShow,
  extra,
}: {
  names: string[]
  /** Round 84: the changed sections with their ids, as the run read them off the draft. With them, a link is by id and a name is only what is shown. */
  targets?: { id: string; name: string }[]
  /** One more thing changed that is not a section (the site's settings), said after the targets. */
  also?: string
  find: (name: string) => string | null
  onShow: (id: string) => void
  extra?: string | null
}) {
  const NAMED = 5
  const byId = targets?.length ? [...targets.map((t) => ({ name: t.name, id: find(t.id) ?? find(t.name) })), ...(also ? [{ name: also, id: null }] : [])] : null
  const all = byId ?? names.map((name) => ({ name, id: find(name) }))
  const shown = all.slice(0, NAMED)
  const more = all.length - shown.length
  return (
    <span data-run-changed="">
      {tt("Changed")}{" "}
      {shown.map(({ name, id }, i) => {
        const sep = i === 0 ? "" : i === shown.length - 1 && more === 0 ? ` ${tt("and")} ` : ", "
        return (
          <React.Fragment key={id ?? name}>
            {sep}
            {id ? (
              <button type="button" data-run-section={id} onClick={() => onShow(id)} className="run-section">
                {name}
              </button>
            ) : (
              <span>{name}</span>
            )}
          </React.Fragment>
        )
      })}
      {more > 0 && ` ${tt("and {count} more", { count: more })}`}
      {extra ? `, ${extra}` : ""}
    </span>
  )
}
