/**
 * ===========================================================================
 *  THE APP ASKS FOR NOTIFICATIONS, AND EVERY SALE ARRIVES WITH A SOUND (r79)
 * ===========================================================================
 * The real modules run, bundled with esbuild, with the phone stubbed at the
 * edge: @capacitor/core and @capacitor/push-notifications are recorders whose
 * answers each check sets, and fetch records what reaches /api/push/register.
 *
 *   asking        lib/native-push.ts (read never prompts, ask prompts once
 *                 and registers on a yes) and the gentle ask's rule
 *                 (lib/native-permissions-rule.ts: after sign in, Storelib's
 *                 sheet first, Settings after a no, at most once a week)
 *   the token     lib/push/client.ts registerDevice: sent for whoever is
 *                 signed in, once per person and token, again after Log out
 *                 (lib/push/unregister.ts), which removes it
 *   channels      lib/push/sound.ts: "sales" and "default", importance high
 *   the payload   lib/push/sender.ts fcmMessage for FCM and APNs: sound,
 *                 channel, the order a tap opens
 *   once a sale   lib/orders/sale-events.ts: one push per order whatever
 *                 path or retry, a tip once per checkout session, and the
 *                 creator's Sales preference respected
 *   with the app open  lib/push/foreground.ts: Storelib's banner only when
 *                 the phone did not show the push itself
 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { build } from "esbuild"

let passed = 0
let failed = 0
/* Kept before the client's own logging is quieted below. */
const out = console.log.bind(console)
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    out(`  ok    ${name}`)
  } else {
    failed++
    out(`  FAIL  ${name}${detail === undefined ? "" : `   (${JSON.stringify(detail).slice(0, 500)})`}`)
  }
}
const code = (f: string) => readFileSync(f, "utf8")

/* ── The phone, as a recorder ─────────────────────────────────────────── */
type Any = any // eslint-disable-line @typescript-eslint/no-explicit-any
const G = globalThis as Any
G.__phone = {
  native: true,
  platform: "android",
  receive: "prompt",
  answer: "granted",
  asked: 0,
  registered: 0,
  channels: [] as Any[],
  failChannel: null as string | null,
  listeners: {} as Record<string, (e: Any) => void>,
  delivered: [] as Any[],
}
G.__session = { id: "user-1", access_token: "at-1" }

const dir = mkdtempSync(join(process.env.PUSH_TEST_OUT || tmpdir(), "native-push-r79-"))
const stubFile = (name: string, source: string) => {
  const file = join(dir, `${name}.mjs`)
  writeFileSync(file, source)
  return file
}
const STUBS: { filter: RegExp; file: string; importer?: RegExp }[] = [
  {
    filter: /^@capacitor\/core$/,
    file: stubFile("cap-core", `export const Capacitor = { isNativePlatform: () => globalThis.__phone.native, getPlatform: () => globalThis.__phone.platform }`),
  },
  {
    filter: /^@capacitor\/push-notifications$/,
    file: stubFile(
      "cap-push",
      `const p = () => globalThis.__phone
export const PushNotifications = {
  async checkPermissions() { return { receive: p().receive } },
  async requestPermissions() { p().asked++; p().receive = p().answer; return { receive: p().answer } },
  async register() { p().registered++ },
  async createChannel(c) { if (p().failChannel === c.id) throw new Error("refused"); p().channels.push(c) },
  async addListener(name, fn) { p().listeners[name] = fn; return { remove() {} } },
  async getDeliveredNotifications() { return { notifications: p().delivered } },
  async removeAllDeliveredNotifications() {},
}`,
    ),
  },
  {
    filter: /lib\/supabase\/client$/,
    file: stubFile(
      "supabase-client",
      `export function createClient() { return { auth: { async getSession() { const s = globalThis.__session; return { data: { session: s ? { user: { id: s.id }, access_token: s.access_token } : null } } } } } }`,
    ),
  },
  { filter: /lib\/native-bridge$/, file: stubFile("native-bridge", `export function navigateInApp() { return true }`) },
  { filter: /lib\/navigation\/app-router-handle$/, file: stubFile("router", `export function appRouter() { return null }`) },
  { filter: /lib\/native-permissions$/, file: stubFile("native-permissions", `export function openAppSettings() { globalThis.__phone.settingsOpened = true; return true }`) },
  /* Only the sale's own "after the response": everything else keeps the real next/server. */
  { filter: /^next\/server$/, importer: /lib\/orders\/sale-events\.ts$/, file: stubFile("next-server", `export function after(task) { globalThis.__after = (globalThis.__after || 0) + 1; return task() }`) },
  {
    filter: /lib\/notify\/outbox$/,
    file: stubFile(
      "outbox",
      `const keys = new Set()
export async function emit(e) {
  if (globalThis.__outboxDown) return { ok: false }
  const fresh = !keys.has(e.key)
  keys.add(e.key)
  return { ok: true, fresh, eventId: e.key }
}`,
    ),
  },
  {
    filter: /lib\/push\/notifications$/,
    file: stubFile("push-notifications", `export async function notifySale(userId, opts) { (globalThis.__salePushes ||= []).push({ userId, ...opts }); return {} }`),
  },
]

async function bundle(name: string, entry: string): Promise<Any> {
  const file = join(dir, `${name}.bundle.mjs`)
  await build({
    stdin: { contents: entry, resolveDir: process.cwd(), loader: "ts" },
    outfile: file,
    bundle: true,
    format: "esm",
    platform: "node",
    target: "node20",
    logLevel: "error",
    alias: { "@": process.cwd() },
    packages: "external",
    plugins: [
      {
        name: "phone",
        setup(b) {
          for (const s of STUBS) b.onResolve({ filter: s.filter }, (a) => (!s.importer || s.importer.test(a.importer) ? { path: s.file } : undefined))
        },
      },
    ],
    external: ["server-only"],
    banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  })
  return import(pathToFileURL(file).href)
}

/* A browser's window, enough for the client: events, timers, fetch. */
const events = new EventTarget()
G.window = G
G.addEventListener = events.addEventListener.bind(events)
G.removeEventListener = events.removeEventListener.bind(events)
G.dispatchEvent = events.dispatchEvent.bind(events)
G.document = { visibilityState: "visible", addEventListener() {}, removeEventListener() {} }
G.Capacitor = { isNativePlatform: () => G.__phone.native, getPlatform: () => G.__phone.platform }
const requests: { method: string; url: string; body: Any; auth: string | null }[] = []
G.fetch = async (url: string, init: Any = {}) => {
  requests.push({ method: init.method || "GET", url: String(url), body: init.body ? JSON.parse(init.body) : null, auth: init.headers?.Authorization ?? null })
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json" } })
}
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms))
const quiet = { log: console.log, error: console.error }

async function main() {
  const RULE = await bundle("rule", `export * from "@/lib/native-permissions-rule"`)
  /* One bundle, so the ask and the client share the one registration a launch has. */
  const NP = await bundle("phone", `export * from "@/lib/native-push"; export * from "@/lib/push/client"; export * from "@/lib/push/unregister"`)
  const CLIENT = NP
  const SOUND = await bundle("sound", `export * from "@/lib/push/sound"; export * from "@/lib/push/foreground"; export { fcmMessage, threadOf } from "@/lib/push/sender"; export { pushTapTarget } from "@/lib/push/tap"; export { saleText } from "@/lib/push/sale-text"`)
  const SALES = await bundle("sales", `export * from "@/lib/orders/sale-events"`)

  /* The client logs every step; the suite's lines are the ones that matter. */
  console.log = () => undefined
  console.error = () => undefined
  const say = (s: string) => quiet.log(s)

  /* ── Asking ─────────────────────────────────────────────────────────── */
  say("\nAsking for notifications")
  const DAY = 24 * 3600 * 1000
  const now = 1_900_000_000_000
  const ctx = (o: Any) => ({ signedIn: true, askedThisSession: false, permission: "prompt", record: null, ...o })
  check("first launch after install, signed in: Storelib's sheet first", RULE.permissionAskStep(ctx({}), now) === "explain")
  check("never before sign in", RULE.permissionAskStep(ctx({ signedIn: false }), now) === null)
  check("turned off later: the sheet that opens the phone's Settings", RULE.permissionAskStep(ctx({ permission: "denied" }), now) === "settings")
  check("at most once a week", RULE.permissionAskStep(ctx({ permission: "denied", record: { at: now - 6 * DAY, count: 1 } }), now) === null && RULE.permissionAskStep(ctx({ permission: "denied", record: { at: now - 7 * DAY, count: 1 } }), now) === "settings")
  check("  and never twice in one launch", RULE.permissionAskStep(ctx({ askedThisSession: true }), now) === null)
  check("allowed: nothing to ask", RULE.permissionAskStep(ctx({ permission: "granted" }), now) === null)

  G.__phone.native = false
  check("in a browser nothing is read or asked", (await NP.readPushPermission()) === "unsupported" && (await NP.askPushPermission()) === "unsupported" && G.__phone.asked === 0)
  G.__phone.native = true

  G.__phone.receive = "prompt"
  check("reading never shows the phone's prompt", (await NP.readPushPermission()) === "prompt" && G.__phone.asked === 0)
  G.__phone.receive = "prompt-with-rationale"
  check("Android 13's second chance is still a question to ask", (await NP.readPushPermission()) === "prompt")

  /* A yes registers the phone at once: channels, register(), and the token for the person signed in. */
  G.__phone.receive = "prompt"
  G.__phone.answer = "granted"
  const answer = await NP.askPushPermission()
  await tick(10)
  check("Allow shows the phone's own prompt once", answer === "granted" && G.__phone.asked === 1)
  check("  a yes registers this phone", G.__phone.registered === 1)
  const ids = G.__phone.channels.map((c: Any) => c.id)
  check("  Android: both channels made before register()", ids.includes("sales") && ids.includes("default"), ids)
  const sales = G.__phone.channels.find((c: Any) => c.id === "sales")
  check("  the sales channel: high importance, vibration, the system sound", sales?.importance === 4 && sales?.vibration === true && !sales?.sound, sales)

  /* ── The token ──────────────────────────────────────────────────────── */
  say("\nThe token")
  G.__phone.listeners.registration({ value: "android-token-1" })
  await tick(10)
  const posts = () => requests.filter((r) => r.method === "POST" && r.url === "/api/push/register")
  check("the FCM token is saved for whoever is signed in, with the access token", posts().length === 1 && posts()[0].body.token === "android-token-1" && posts()[0].body.platform === "android" && posts()[0].auth === "Bearer at-1", posts())
  await CLIENT.registerDevice()
  G.__phone.listeners.registration({ value: "android-token-1" })
  await tick(10)
  check("  every launch asks again, but the same person and token is sent once", posts().length === 1, posts().length)
  G.__session = { id: "user-2", access_token: "at-2" }
  await CLIENT.registerDevice()
  await tick(10)
  check("  a sign in as someone else sends it for them", posts().length === 2 && posts()[1].auth === "Bearer at-2")

  const removed = await CLIENT.forgetThisDevicePush("at-2")
  const del = requests.find((r) => r.method === "DELETE")
  check("Log out removes this phone's token from the account", removed === true && del?.url === "/api/push/register" && del.body.token === "android-token-1" && del.auth === "Bearer at-2", del)
  await CLIENT.registerDevice()
  await tick(10)
  check("  and the next sign in registers it again, even for the same person", posts().length === 3)
  G.__session = null
  const before = posts().length
  await CLIENT.registerDevice()
  await tick(10)
  check("  signed out: nothing is sent", posts().length === before)
  G.__session = { id: "user-2", access_token: "at-2" }

  const init = code("components/native-push-init.tsx")
  check("the phone registers at launch, at sign in and when the app comes forward", /getSession\(\)/.test(init) && /event === "SIGNED_IN"/.test(init) && /visibilitychange/.test(init))

  /* ── Channels ───────────────────────────────────────────────────────── */
  say("\nAndroid channels")
  const maker = { made: [] as string[], async createChannel(c: Any) { if (c.id === "sales") throw new Error("refused"); this.made.push(c.id) } }
  const made = await SOUND.makeAndroidChannels(maker)
  check("one refused channel does not stop the next", made.length === 1 && made[0] === "default" && maker.made[0] === "default", made)
  check("every channel a push names is one the app makes", ["sales", "default"].every((id) => SOUND.ANDROID_CHANNELS.some((c: Any) => c.id === id)))
  check("channel names say what they hold, no AI words", SOUND.ANDROID_CHANNELS.every((c: Any) => !/unlock|elevate|seamless|powerful|effortless|supercharge|transform|—/i.test(`${c.name} ${c.description}`)))

  /* ── The payload ────────────────────────────────────────────────────── */
  say("\nThe payload FCM and APNs receive")
  const saleData = { type: "sale", orderId: "ord_123", productId: "p1" }
  const salePayload = { title: "🎉 You made a sale!", body: "You sold Mug for $12.00", data: saleData, sound: "cash", collapseKey: "sale:ord_123" }
  const ios = SOUND.fcmMessage("ios-token", "ios", salePayload.title, salePayload.body, salePayload)
  check("iOS: the system sound, since no app bundles cash.caf yet", ios.apns.payload.aps.sound === "default", ios.apns)
  check("  alert at priority 10, badge, stacked with sales, collapsed by order", ios.apns.headers["apns-priority"] === "10" && ios.apns.headers["apns-push-type"] === "alert" && ios.apns.payload.aps.badge === 1 && ios.apns.payload.aps.threadId === "sales" && ios.apns.headers["apns-collapse-id"] === "sale:ord_123")
  check("  a tap opens that order", SOUND.pushTapTarget(ios.data) === "/app/orders?order=ord_123" && !("android" in ios))
  const android = SOUND.fcmMessage("a-token", "android", salePayload.title, salePayload.body, salePayload)
  check("Android: the sales channel, priority high, the system sound and vibration", android.android.notification.channelId === "sales" && android.android.priority === "high" && android.android.notification.sound === "default" && android.android.notification.defaultSound === true && android.android.notification.defaultVibrateTimings === true, android.android)
  check("  the data a tap reads, all strings", Object.values(android.data).every((v) => typeof v === "string") && android.data.orderId === "ord_123")
  const payout = SOUND.fcmMessage("a-token", "android", "Payout available", "Money is ready", { title: "x", body: "y", data: { type: "payout_available" } })
  check("anything else lands in the default channel", payout.android.notification.channelId === "default")
  const tipData = { type: "notification", kind: "tip", url: "/app/onepage" }
  check("a tip is money coming in: sales channel, sales stack", SOUND.channelFor(tipData) === "sales" && SOUND.threadOf({ data: tipData }) === "sales" && SOUND.pushTapTarget(tipData) === "/app/onepage")
  check("a sound only once it is bundled", SOUND.pushSound("cash") === "default" && SOUND.apnsSound(undefined) === "default" && SOUND.BUNDLED_SOUNDS.size === 0)
  const tipText = SOUND.saleText({ productName: "a tip", amountCents: 500, currency: "usd", kind: "tip" }, "Your 10th sale")
  check("a tip says so, in its currency, never a sales milestone or the tipper's name", tipText.title === "You got a tip" && tipText.body === "Someone tipped you $5.00 on your page", tipText)

  /* ── Once per sale ──────────────────────────────────────────────────── */
  say("\nOne push per sale")
  type Row = Record<string, Any>
  const db = (prefs: Row[] | "broken" = []) => ({
    from(table: string) {
      const q: Any = {
        _t: table,
        select() { return q },
        eq() { return q },
        in() { return q },
        not() { return q },
        gt() { return q },
        update() { return q },
        async maybeSingle() {
          if (table === "creators") return { data: { user_id: "seller-1", first_sale_email_sent: true }, error: null }
          if (table === "communities") return { data: { owner_user_id: "owner-1" }, error: null }
          return { data: null, error: null }
        },
        then(res: Any, rej: Any) {
          if (table === "notification_preferences") {
            if (prefs === "broken") return Promise.resolve({ data: null, error: { code: "42P01", message: "missing" } }).then(res, rej)
            return Promise.resolve({ data: prefs, error: null }).then(res, rej)
          }
          return Promise.resolve({ data: [], error: null, count: 0 }).then(res, rej)
        },
      }
      return q
    },
  })
  const notice = (orderId: string) => ({ creatorId: "creator-1", purchase: { orderId, amountCents: 2400, lineCount: 2 }, lines: [{ orderId, productId: "p1", productTitle: "Mug", amountCents: 1200 }], currency: "GBP", correlationId: "evt_1" })
  G.__salePushes = []
  await SALES.raiseSaleEvents(db(), notice("order-1"))
  await SALES.raiseSaleEvents(db(), notice("order-1")) /* the buyer's return after the webhook */
  await SALES.raiseSaleEvents(db(), notice("order-1")) /* Stripe sends the event again */
  await tick(10)
  const p1 = G.__salePushes.filter((p: Any) => p.orderId === "order-1")
  check("the webhook, the return and a retry: one push", p1.length === 1, G.__salePushes)
  check("  to the creator, naming the basket in its currency", p1[0]?.userId === "seller-1" && p1[0]?.productName === "Mug" && p1[0]?.more === 1 && p1[0]?.currency === "gbp", p1[0])
  await SALES.raiseSaleEvents(db(), notice("order-2"))
  await tick(10)
  check("  a second sale is its own push", G.__salePushes.filter((p: Any) => p.orderId === "order-2").length === 1)

  say("\nThe creator's Sales preference")
  G.__salePushes = []
  const off = [{ category: "sales", channel: "in_app", enabled: false, updated_at: null }]
  check("Sales turned off: no push", (await SALES.pushPurchase(db(off), "creator-1", { orderId: "o3", productId: null, productTitle: "Tee", amountCents: 900, lineCount: 1, currency: "usd" })) === "off" && G.__salePushes.length === 0)
  check("  the push channel turned off: none either", (await SALES.pushPurchase(db([{ category: "sales", channel: "push", enabled: false, updated_at: null }]), "creator-1", { orderId: "o3", productId: null, productTitle: "Tee", amountCents: 900, lineCount: 1, currency: "usd" })) === "off")
  check("  on by default", (await SALES.pushPurchase(db(), "creator-1", { orderId: "o4", productId: null, productTitle: "Tee", amountCents: 900, lineCount: 1, currency: "usd" })) === "sent" && G.__salePushes.length === 1)
  check("  preferences that cannot be read never lose a sale", (await SALES.pushPurchase(db("broken"), "creator-1", { orderId: "o5", productId: null, productTitle: "Tee", amountCents: 900, lineCount: 1, currency: "usd" })) === "sent")
  check("  another category off changes nothing", (await SALES.salePushAllowed(db([{ category: "product_and_store", channel: "in_app", enabled: false, updated_at: null }]), "seller-1")) === true)

  G.__salePushes = []
  check("a tip reaches the creator", (await SALES.pushTipNow(db(), { creatorId: "creator-1", amountCents: 500, currency: "usd", sessionId: "cs_tip_1" })) === "sent" && G.__salePushes[0]?.kind === "tip" && G.__salePushes[0]?.url === "/app/onepage")
  check("  and follows the Sales preference", (await SALES.pushTipNow(db(off), { creatorId: "creator-1", amountCents: 500, currency: "usd", sessionId: "cs_tip_2" })) === "off")
  const tips = code("lib/onepage/tips-server.ts")
  check("  once per checkout session: only the call that wrote the row pushes", /if \(created && m\.creator_id\) \{[\s\S]{0,200}pushTip\(db, \{ creatorId: m\.creator_id, amountCents: amount, currency, sessionId: session\.id \}\)/.test(tips) && /onConflict: "checkout_session_id", ignoreDuplicates: true/.test(tips))

  G.__salePushes = []
  SALES.pushCommunitySale(db(off), { communityId: "c1", buyerId: "b1", title: "Program", amountCents: 1000, currency: "usd", saleId: "cs_p" })
  await tick(10)
  check("a community program sale follows the same preference", G.__salePushes.length === 0)
  SALES.pushCommunitySale(db(), { communityId: "c1", buyerId: "b1", title: "Program", amountCents: 1000, currency: "usd", saleId: "cs_p" })
  await tick(10)
  check("  and reaches the owner when on", G.__salePushes.length === 1 && G.__salePushes[0].userId === "owner-1")

  /* ── With the app open ──────────────────────────────────────────────── */
  say("\nA push with the app open")
  const push = { id: "m1", title: "🎉 You made a sale!", body: "You sold Mug for $12.00", data: saleData }
  check("the phone showed it: no second banner", SOUND.foregroundBanner(push, [{ id: "9", title: push.title, body: push.body }]) === null)
  const banner = SOUND.foregroundBanner(push, [])
  check("it did not: Storelib's banner, opening the order", banner?.title === push.title && banner?.to === "/app/orders?order=ord_123" && banner?.key === "sale:ord_123", banner)
  check("  nothing to say: nothing shown", SOUND.foregroundBanner({ title: "", body: "" }, []) === null)
  const heard: Any[] = []
  G.addEventListener(SOUND.PUSH_BANNER_EVENT, (e: Any) => heard.push(e.detail))
  G.__phone.delivered = []
  G.__phone.listeners.pushNotificationReceived(push)
  await tick(SOUND.FOREGROUND_CHECK_MS + 50)
  check("the client raises the banner when the phone showed nothing", heard.length === 1 && heard[0].to === "/app/orders?order=ord_123", heard)
  G.__phone.delivered = [{ id: "x", title: push.title, body: push.body }]
  G.__phone.listeners.pushNotificationReceived(push)
  await tick(SOUND.FOREGROUND_CHECK_MS + 50)
  check("  and not when it did", heard.length === 1)
  const bannerCode = code("components/notifications/push-banner.tsx")
  check("  the banner sits under the status bar and opens through the app's router", /env\(safe-area-inset-top/.test(bannerCode) && /navigateInApp\(to, appRouter\(\)\)/.test(bannerCode))

  /* ── The native projects ────────────────────────────────────────────── */
  say("\nThe native projects")
  const manifest = code("android/app/src/main/AndroidManifest.xml")
  check("Android 13: the POST_NOTIFICATIONS permission is declared", /android\.permission\.POST_NOTIFICATIONS/.test(manifest))
  check("  Firebase's default channel is ours", /default_notification_channel_id"\s*android:value="default"/.test(manifest))
  const main = code("android/app/src/main/java/com/storelib/app/MainActivity.java")
  check("  the channels exist from the first launch (next release)", /new android\.app\.NotificationChannel\("sales", "Sales", android\.app\.NotificationManager\.IMPORTANCE_HIGH\)/.test(main) && /makeNotificationChannels\(\);/.test(main))
  const plist = code("ios/App/App/Info.plist")
  check("iOS: remote notifications in the background", /<string>remote-notification<\/string>/.test(plist))
  const config = code("capacitor.config.ts")
  check("  a push with the app open shows its banner and sound", /presentationOptions: \['badge', 'sound', 'alert'\]/.test(config))
  check("this suite runs with the others", code("scripts/run-push-tests.mjs").includes('"tests/native-push-r79.test.ts"'))

  console.log = quiet.log
  console.error = quiet.error
  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed > 0) process.exit(1)
  process.exit(0)
}

main().catch((e) => {
  console.log = quiet.log
  console.log("FAIL  the suite did not finish:", e instanceof Error ? e.stack : e)
  process.exit(1)
})
