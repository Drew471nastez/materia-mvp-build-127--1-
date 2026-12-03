/**
 * ===========================================================================
 *  ROUND 81: ANDROID'S SIGN IN OVERLAY ALWAYS COMES DOWN
 * ===========================================================================
 * Google or Apple sign in in the app opens a browser sheet with the native
 * overlay up behind it. The sheet closing (browserFinished), the app coming
 * back (resume) and the deep link (appUrlOpen) arrive in any order, at any
 * gap. A resume re-showed the overlay while __oauthStarting was set and
 * nothing took it down again, so a person who backed out could be left
 * behind a spinner. lib/native-oauth-overlay.ts settles it.
 *
 * Driven here with a fake clock: every order of the events, every gap that
 * matters (inside and outside the pages' own 400 ms, inside and outside the
 * settle window), with the page's own handler present or gone, with a stale
 * nativeAuthInProgress flag, and with no browserFinished at all. The world
 * below is the phone: the overlay, the window's flags, the login page's own
 * browserFinished handler (400 ms, then the guarded nativeAppReady), and the
 * exchange in lib/native-oauth.ts (which navigates when it is done).
 */
import { readFileSync } from "node:fs"
import { createNativeOAuthOverlay, SETTLE_MS, type NativeOAuthOverlay } from "@/lib/native-oauth-overlay"

let passed = 0
let failed = 0
const failures: string[] = []
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
  } else {
    failed++
    failures.push(name)
    console.log(`  FAIL  ${name}${detail === undefined ? "" : `   ${JSON.stringify(detail)}`}`)
  }
}

/** A clock whose timers run only when it is moved on. */
function fakeClock() {
  let now = 0
  let seq = 0
  const timers = new Map<number, { at: number; fn: () => void }>()
  return {
    now: () => now,
    setTimeout(fn: () => void, ms: number) {
      const id = ++seq
      timers.set(id, { at: now + ms, fn })
      return id
    },
    clearTimeout(id: unknown) {
      timers.delete(id as number)
    },
    /** Move to `to`, running each timer due on the way, in order. */
    advanceTo(to: number) {
      for (;;) {
        let next: [number, { at: number; fn: () => void }] | null = null
        for (const e of timers) if (e[1].at <= to && (!next || e[1].at < next[1].at || (e[1].at === next[1].at && e[0] < next[0]))) next = e
        if (!next) break
        timers.delete(next[0])
        now = next[1].at
        next[1].fn()
      }
      now = Math.max(now, to)
    },
    clearAll: () => timers.clear(),
  }
}

type Event = "browserFinished" | "resume" | "appUrlOpen"

function phone(o: { page?: boolean; staleFlag?: boolean; flag?: "__oauthStarting" | "__appleOAuthStarting" } = {}) {
  const clock = fakeClock()
  const flags: { __oauthStarting?: boolean; __appleOAuthStarting?: boolean } = {}
  const s = {
    visible: false,
    /* sessionStorage.nativeAuthInProgress */
    authInProgress: Boolean(o.staleFlag),
    pageSpinning: false,
    cancelledEvents: 0,
    navigated: false,
    exchangeStartedAt: -1,
    hiddenAfterExchange: false,
    log: [] as string[],
  }
  const overlay: NativeOAuthOverlay = createNativeOAuthOverlay({
    flags,
    show: () => {
      s.visible = true
    },
    dismiss: () => {
      if (s.exchangeStartedAt >= 0) s.hiddenAfterExchange = true
      s.visible = false
    },
    cancelled: () => {
      s.cancelledEvents++
      s.pageSpinning = false
    },
    now: clock.now,
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
  })
  const flag = o.flag ?? "__oauthStarting"
  /* lib/native-bridge.ts nativeAppReady: a no-op while nativeAuthInProgress is set. */
  const guardedReady = () => {
    if (s.authInProgress) return
    if (s.exchangeStartedAt >= 0) s.hiddenAfterExchange = true
    s.visible = false
  }
  return {
    s,
    flags,
    clock,
    /** The page's tap: flag, its own browserFinished handler, the overlay, the sheet. */
    start() {
      flags[flag] = true
      s.pageSpinning = true
      s.visible = true
    },
    fire(e: Event) {
      s.log.push(`${clock.now()}:${e}`)
      if (s.navigated) return
      if (e === "browserFinished") {
        overlay.browserFinished()
        if (o.page !== false) {
          /* app/(storelib)/(auth)/login/page.tsx: 400 ms, then the flag, the spinner, the guarded ready. */
          clock.setTimeout(() => {
            if (s.navigated) return
            flags[flag] = false
            s.pageSpinning = false
            guardedReady()
          }, 400)
        }
      } else if (e === "resume") {
        overlay.resume()
      } else {
        /* lib/native-oauth.ts handleOAuthCallback: overlay up, flag set, exchange, then a navigation. */
        s.visible = true
        s.authInProgress = true
        s.exchangeStartedAt = clock.now()
        overlay.exchangeStarted()
        clock.setTimeout(() => {
          s.authInProgress = false
          overlay.exchangeFinished()
          /* goToAuthHref: a document load, so this page's timers stop with it. */
          s.navigated = true
          clock.clearAll()
        }, 1500)
      }
    },
  }
}

function permutations<T>(xs: T[]): T[][] {
  if (xs.length <= 1) return [xs]
  return xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]))
}

const GAPS = [0, 100, 399, 400, 401, 450, 700, SETTLE_MS - 1, SETTLE_MS + 1, 1000, 5000]

console.log("\n1. Cancelled: the sheet closed and no deep link came, in every order and gap")
{
  let cases = 0
  for (const page of [true, false])
    for (const staleFlag of [false, true])
      for (const flag of ["__oauthStarting", "__appleOAuthStarting"] as const)
        for (const order of [["browserFinished", "resume"], ["resume", "browserFinished"], ["resume"], ["browserFinished"]] as Event[][])
          for (const lead of [0, 3000])
            for (const gap of order.length === 1 ? [0] : GAPS) {
              const p = phone({ page, staleFlag, flag })
              p.start()
              p.clock.advanceTo(lead)
              p.fire(order[0])
              if (order[1]) {
                p.clock.advanceTo(lead + gap)
                p.fire(order[1])
              }
              p.clock.advanceTo(lead + gap + 60_000)
              cases++
              const label = `${order.join(" then ")} ${gap} ms apart (page handler ${page ? "there" : "gone"}, ${staleFlag ? "stale nativeAuthInProgress" : "no stale flag"}, ${flag})`
              check(`overlay down: ${label}`, !p.s.visible, p.s)
              check(`flags cleared: ${label}`, !p.flags.__oauthStarting && !p.flags.__appleOAuthStarting, p.flags)
              check(`buttons stopped: ${label}`, !p.s.pageSpinning, p.s)
            }
  console.log(`  ${cases} event sequences driven`)
}

console.log("\n2. Cancelled, and the app resumes again later: the overlay stays down")
{
  for (const gap of GAPS) {
    const p = phone()
    p.start()
    p.fire("browserFinished")
    p.clock.advanceTo(gap)
    p.fire("resume")
    p.clock.advanceTo(gap + 2000)
    p.fire("resume")
    p.clock.advanceTo(gap + 60_000)
    check(`a second resume ${gap} ms in does not put the spinner back`, !p.s.visible, p.s)
  }
}

console.log("\n3. Signed in: the deep link came, in every order with the sheet closing and the resume")
{
  let cases = 0
  for (const order of permutations<Event>(["appUrlOpen", "browserFinished", "resume"]))
    for (const gap of [0, 100, 399, 401, SETTLE_MS - 1]) {
      const p = phone()
      p.start()
      let t = 0
      for (const e of order) {
        p.fire(e)
        t += gap
        p.clock.advanceTo(t)
      }
      p.clock.advanceTo(t + 60_000)
      cases++
      const label = `${order.join(", ")} ${gap} ms apart`
      check(`the exchange ran and navigated: ${label}`, p.s.navigated, p.s)
      check(`the overlay was never taken down once the exchange began: ${label}`, !p.s.hiddenAfterExchange && p.s.visible, p.s)
    }
  console.log(`  ${cases} event sequences driven`)
}

console.log("\n4. A deep link later than the settle window: never stuck, the exchange puts its own overlay up")
{
  const p = phone()
  p.start()
  p.fire("resume")
  p.clock.advanceTo(SETTLE_MS + 200)
  check("the overlay came down when nothing came back in time", !p.s.visible)
  p.fire("appUrlOpen")
  p.clock.advanceTo(60_000)
  check("  and the late deep link still signs in", p.s.navigated && p.s.visible)
}

console.log("\n5. A resume with no sign in about touches nothing")
{
  const shown = phone()
  shown.s.visible = true
  shown.fire("resume")
  shown.clock.advanceTo(60_000)
  check("an overlay someone else owns (the /app gate) stays up", shown.s.visible && shown.s.cancelledEvents === 0)
  const hidden = phone()
  hidden.fire("resume")
  hidden.fire("browserFinished")
  hidden.clock.advanceTo(60_000)
  check("  and none is shown", !hidden.s.visible && hidden.s.cancelledEvents === 0)
}

console.log("\n6. Wired in the app")
{
  const bridge = readFileSync("app/NativeOAuthBridge.tsx", "utf8")
  const oauth = readFileSync("lib/native-oauth.ts", "utf8")
  check("the bridge's resume goes to the coordinator", /const onResume = useCallback\(\(\) => \{\s*nativeOAuthOverlay\(\)\?\.resume\(\)/.test(bridge))
  check("  and it hears browserFinished itself, whichever page opened the sheet", /Browser\.addListener\("browserFinished", \(\) => nativeOAuthOverlay\(\)\?\.browserFinished\(\)\)/.test(bridge))
  check("the exchange tells it when it starts and when it is done", /sessionStorage\.setItem\('nativeAuthInProgress', '1'\) \} catch \{\}\s*\/\*[^*]*\*\/\s*nativeOAuthOverlay\(\)\?\.exchangeStarted\(\)/.test(oauth) && /finally \{[\s\S]{0,300}nativeOAuthOverlay\(\)\?\.exchangeFinished\(\)/.test(oauth))
  for (const f of ["app/(storelib)/(auth)/login/page.tsx", "app/(storelib)/(auth)/signup/page.tsx"]) {
    check(`${f} stops its buttons when the coordinator cancels`, /window\.addEventListener\(NATIVE_OAUTH_CANCELLED, stop\)/.test(readFileSync(f, "utf8")))
  }
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) {
  console.log(`\nFailed (${failures.length}):\n${failures.slice(0, 40).map((f) => `  - ${f}`).join("\n")}`)
  process.exit(1)
}
