/**
 * ===========================================================================
 *  ROUND 70: "CANNOT REACH THE SERVER" ONLY FOR AN OUTAGE, AND IT ENDS BY ITSELF
 * ===========================================================================
 * The owner: "Cannot reach the server. You are still signed in. The
 * connection dropped while..." across the whole web app, for blips.
 *
 *   1. the schedule (lib/net/reconnect.ts): 1s doubling to 30s, half of each
 *      wait random, never below half its step
 *   2. the loop on a virtual clock: one try at a time, quiet for 30s before
 *      the screen, never ends by itself, nothing while hidden, a wake tries
 *      at once and starts the waits over, wakes in the same moment are one
 *   3. the cases the owner sees, as timelines: one dropped request, Supabase
 *      503 for 10s, offline for 12s then online, hidden while it came back,
 *      a five minute outage (screen, then back by itself)
 *   4. what wakes it: online, visible again, back/forward cache, app resumed
 *   5. the gate and the Storelib is not answering screen use it
 *
 * Browser half: the real gate bundled with esbuild and driven in Chromium
 * with the network stubbed (numbers in the round 70 report).
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { RECONNECT_BASE_MS, RECONNECT_CAP_MS, RECONNECT_NOTICE_MS, RECONNECT_QUIET_MS, WAKE_DEBOUNCE_MS, onReconnectChance, reconnectDelayMs, startReconnect } from "@/lib/net/reconnect"

let passed = 0
let failed = 0
const failures: string[] = []
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${label}`)
  } else {
    failed++
    failures.push(label)
    console.log(`  FAIL  ${label}${detail !== undefined ? ` (${JSON.stringify(detail)?.slice(0, 300)})` : ""}`)
  }
}
const read = (f: string) => readFileSync(join(process.cwd(), f), "utf8")

/** A clock and timers that only move when told to. */
function virtualClock() {
  let t = 0
  let id = 0
  const timers = new Map<number, { at: number; fn: () => void }>()
  return {
    now: () => t,
    setTimer: (fn: () => void, ms: number) => {
      timers.set(++id, { at: t + ms, fn })
      return id
    },
    clearTimer: (h: unknown) => void timers.delete(h as number),
    /** Moves to `until`, running every timer due on the way, and the promises they start. */
    async advance(until: number) {
      for (;;) {
        await flush()
        let next: [number, { at: number; fn: () => void }] | null = null
        for (const e of timers) if (e[1].at <= until && (!next || e[1].at < next[1].at)) next = e
        if (!next) break
        timers.delete(next[0])
        t = Math.max(t, next[1].at)
        next[1].fn()
      }
      t = Math.max(t, until)
      await flush()
    },
    pending: () => timers.size,
  }
}
const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve()
}

/** Runs a loop against a world whose server answers when `up(t)` says so; each try takes `tryMs`. */
async function timeline({ up, quietMs = RECONNECT_QUIET_MS, hidden = () => false, wakes = [] as number[], until, tryMs = 200 }: { up: (t: number) => boolean; quietMs?: number; hidden?: (t: number) => boolean; wakes?: number[]; until: number; tryMs?: number }) {
  const c = virtualClock()
  const tries: number[] = []
  let persistentAt: number | null = null
  let recoveredAt: number | null = null
  let inFlight = 0
  let overlap = false
  const loop = startReconnect({
    immediate: true,
    quietMs,
    random: () => 0.5,
    now: c.now,
    setTimer: c.setTimer,
    clearTimer: c.clearTimer,
    hidden: () => hidden(c.now()),
    attempt: () =>
      new Promise<boolean>((resolve) => {
        if (++inFlight > 1) overlap = true
        tries.push(c.now())
        c.setTimer(() => {
          inFlight--
          resolve(up(c.now()))
        }, tryMs)
      }),
    onPersistent: () => {
      persistentAt = c.now()
    },
    onRecovered: () => {
      recoveredAt = c.now()
    },
  })
  for (const w of [...wakes].sort((a, b) => a - b)) {
    await c.advance(w)
    loop.wake()
  }
  await c.advance(until)
  return { tries, persistentAt: persistentAt as number | null, recoveredAt: recoveredAt as number | null, overlap, timersLeft: c.pending(), loop }
}

async function main() {
  console.log("\n1. The schedule")
  {
    const low = Array.from({ length: 8 }, (_, i) => reconnectDelayMs(i, () => 0))
    const high = Array.from({ length: 8 }, (_, i) => reconnectDelayMs(i, () => 1))
    check("starts at 1s and doubles", RECONNECT_BASE_MS === 1_000 && high[0] === 1_000 && high[1] === 2_000 && high[2] === 4_000 && high[3] === 8_000, high)
    check("capped at 30s, jitter included", Math.max(...high) === RECONNECT_CAP_MS && high[7] === RECONNECT_CAP_MS, high)
    check("never less than half its step (no hot retry from jitter)", low.every((d, i) => d === high[i] / 2), low)
    check("a negative attempt is the first step", reconnectDelayMs(-3, () => 1) === 1_000)
    check("quiet for 30s before the screen, the short line after 4s", RECONNECT_QUIET_MS === 30_000 && RECONNECT_NOTICE_MS === 4_000)
  }

  console.log("\n2. The loop on a virtual clock")
  {
    const never = await timeline({ up: () => false, until: 10 * 60_000 })
    check(`a server that never answers: the screen after 30s of quiet tries (at ${never.persistentAt}ms)`, never.persistentAt !== null && never.persistentAt >= 30_000 && never.persistentAt < 45_000, never.persistentAt)
    check("  quiet tries before it: at least four", never.tries.filter((t) => t < 30_000).length >= 4, never.tries.slice(0, 8))
    check("  and it never stops by itself (still trying after ten minutes)", never.tries.some((t) => t > 9 * 60_000) && never.timersLeft > 0, never.tries.slice(-3))
    const gaps = never.tries.slice(1).map((t, i) => t - never.tries[i])
    check("  never hot: no two tries closer than 500ms, none further apart than 30s plus a try", gaps.every((g) => g >= 500 && g <= RECONNECT_CAP_MS + 200), gaps)
    check("  one try at a time", !never.overlap)
    never.loop.stop()

    const stops = await timeline({ up: () => true, until: 60_000 })
    check("a try that works ends it, no timer left", stops.tries.length === 1 && stops.recoveredAt === 200 && stops.timersLeft === 0 && stops.persistentAt === null, stops)

    const woke = await timeline({ up: (t) => t >= 40_000, wakes: [40_100], until: 41_000 })
    check(`a wake tries at once, without waiting out a 30s step (back at ${woke.recoveredAt}ms)`, woke.recoveredAt === 40_300, woke.tries.slice(-3))

    const twice = await timeline({ up: () => false, wakes: [20_000, 20_100, 20_200], until: 20_500, quietMs: 1e9 })
    check("wakes in the same moment are one try, not three", twice.tries.filter((t) => t >= 20_000).length === 1, twice.tries)
    twice.loop.stop()

    const hidden = await timeline({ up: () => false, hidden: (t) => t > 5_000, until: 5 * 60_000 })
    check("nothing is sent while the page is hidden", hidden.tries.every((t) => t <= 5_000), hidden.tries)
    hidden.loop.stop()
  }

  console.log("\n3. The cases the owner sees, as timelines")
  {
    const dropped = await timeline({ up: (t) => t > 300, until: 60_000 })
    check(`one dropped request: back on the second try (${dropped.recoveredAt}ms), no screen`, dropped.recoveredAt !== null && dropped.recoveredAt < 2_000 && dropped.persistentAt === null, dropped)
    const auth503 = await timeline({ up: (t) => t >= 10_000, until: 60_000 })
    check(`Supabase answering 503 for 10s: back at ${auth503.recoveredAt}ms, no screen`, auth503.recoveredAt !== null && auth503.recoveredAt < 20_000 && auth503.persistentAt === null, auth503)
    const offline = await timeline({ up: (t) => t >= 12_000, wakes: [12_000], until: 60_000 })
    check(`offline 12s, then online: back ${(offline.recoveredAt ?? 0) - 12_000}ms after the online event, no screen`, offline.recoveredAt !== null && offline.recoveredAt - 12_000 <= 300 && offline.persistentAt === null, offline)
    const away = await timeline({ up: (t) => t >= 20_000, hidden: (t) => t > 2_000 && t < 25_000, wakes: [25_000], until: 60_000 })
    check(`hidden while it came back, shown at 25s: back ${(away.recoveredAt ?? 0) - 25_000}ms after, no screen`, away.recoveredAt !== null && away.recoveredAt - 25_000 <= 300 && away.persistentAt === null, away)
    const outage = await timeline({ up: (t) => t >= 5 * 60_000, until: 7 * 60_000 })
    check(`a five minute outage: the screen at ${outage.persistentAt}ms`, outage.persistentAt !== null && outage.persistentAt >= 30_000 && outage.persistentAt < 45_000)
    check(`  and back by itself ${Math.round(((outage.recoveredAt ?? 0) - 5 * 60_000) / 1000)}s after the server is (30s at most)`, outage.recoveredAt !== null && outage.recoveredAt - 5 * 60_000 <= RECONNECT_CAP_MS + 200, outage.recoveredAt)
    const outageOnline = await timeline({ up: (t) => t >= 5 * 60_000, wakes: [5 * 60_000], until: 7 * 60_000 })
    check("  at once when the device says it is back online", outageOnline.recoveredAt === 5 * 60_000 + 200, outageOnline.recoveredAt)
  }

  console.log("\n4. What wakes it")
  {
    type L = (e: { persisted?: boolean }) => void
    const on = new Map<string, Set<L>>()
    const target = (prefix: string) => ({
      addEventListener: (n: string, f: L) => (on.get(prefix + n) ?? on.set(prefix + n, new Set()).get(prefix + n)!).add(f),
      removeEventListener: (n: string, f: L) => on.get(prefix + n)?.delete(f),
    })
    const fire = (n: string, e: { persisted?: boolean } = {}) => on.get(n)?.forEach((f) => f(e))
    let state = "visible"
    const app: Record<string, (s: { isActive?: boolean }) => void> = {}
    let removedHandles = 0
    const g = globalThis as Record<string, unknown>
    g.window = {
      ...target("w:"),
      Capacitor: { isNativePlatform: () => true, Plugins: { App: { addListener: async (e: string, cb: (s: { isActive?: boolean }) => void) => ((app[e] = cb), { remove: () => void removedHandles++ }) } } },
    }
    g.document = { ...target("d:"), get visibilityState() { return state } }
    let wakes = 0
    const off = onReconnectChance(() => wakes++)
    await flush()
    fire("w:online")
    check("online wakes it", wakes === 1)
    state = "hidden"
    fire("d:visibilitychange")
    check("  hidden does not", wakes === 1)
    state = "visible"
    fire("d:visibilitychange")
    check("  visible again does", wakes === 2)
    fire("w:pageshow", { persisted: false })
    fire("w:pageshow", { persisted: true })
    check("  a page back from the back/forward cache does (a first load does not)", wakes === 3)
    app.resume?.({})
    app.appStateChange?.({ isActive: false })
    app.appStateChange?.({ isActive: true })
    check("  the app resumed on iOS or Android does (Capacitor App: resume, appStateChange active)", wakes === 5, wakes)
    off()
    fire("w:online")
    state = "visible"
    fire("d:visibilitychange")
    check("  and nothing after it stops listening, the app's handles removed", wakes === 5 && removedHandles === 2, { wakes, removedHandles })
    delete g.window
    delete g.document
    check("on the server it does nothing", typeof onReconnectChance(() => {}) === "function")
    check("wakes closer than 750ms are one", WAKE_DEBOUNCE_MS === 750)
  }

  console.log("\n5. The screens use it")
  {
    const gate = read("components/native-auth-gate.tsx")
    check("the gate asks on the shared schedule, not six seconds and ten tries", /startReconnect\(/.test(gate) && !/retryQuietly|BACKGROUND_MAX_TRIES/.test(gate))
    check("  every loop wakes on online, visible and resume", (gate.match(/onReconnectChance\(loop\.wake\)/g) ?? []).length >= 4)
    check("  no 16s on the whole check that went straight to the screen", !/16_000/.test(gate) && /SESSION_READ_MS = 12_000/.test(gate))
    check("  the screen only after the quiet tries (onPersistent), with a session on the device", /onPersistent: \(\) => \{\s*loop\.stop\(\)\s*\/\*\*[\s\S]{0,400}?if \(hasStoredSessionToken\(\)\) giveUp\(lastWhy\)/.test(gate))
    check("  a definite sign out still goes to /login", /if \(isSignedOutAnswer\(false, error\)\) return true/.test(gate) && /if \(!session\) \{\s*router\.replace\("\/login"\)/.test(gate))
    check("  a refresh the server could not answer keeps the page on screen", /const holding = requireAuth && authChecked/.test(gate) && /if \(holding\) \{[\s\S]{0,200}lastGood\.current/.test(gate) && /startRefresh\(\(\) => router\.refresh\(\)\)/.test(gate))
    check("  the short line says Reconnecting, nothing to press", /data-reconnecting/.test(gate) && /Reconnecting\n/.test(gate))
    check("  the screen's own tries never end by themselves", /if \(!stuck\) return[\s\S]{0,200}startReconnect\(\{\s*quietMs: 0/.test(gate))
    check("  the screen's copy: still signed in, comes back by itself, no em dash", /You are still signed in\. This page comes back by itself once the connection does\./.test(gate) && !/—/.test(gate.slice(gate.indexOf("if (stuck) {"))))
    const su = read("components/app/service-unavailable.tsx")
    check("Storelib is not answering: asks again on the schedule, one refresh at a time", /startReconnect\(\{\s*quietMs: 0/.test(su) && /!pendingRef\.current/.test(su) && /onReconnectChance\(loop\.wake\)/.test(su) && !/AUTO_RETRY_MS/.test(su))
    const state = read("app/api/auth/state/route.ts")
    check("GET /api/auth/state is never cached", /"Cache-Control": "no-store"/.test(state) && /dynamic = "force-dynamic"/.test(state))
    check("  and it is asked for 10s, not 8", /askServerState\(timeoutMs = 10_000\)/.test(read("lib/auth/recovery-backoff.ts")))
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) {
    console.log(`\nFailed:\n${failures.map((f) => `  - ${f}`).join("\n")}`)
    process.exit(1)
  }
}
void main()
