#!/usr/bin/env node
/**
 * Every API route and what it checks (round 85).
 *
 *   node scripts/audit-api-access-r85.mjs            the table, flagged rows first
 *   node scripts/audit-api-access-r85.mjs --flagged  only the rows to read by hand
 *   node scripts/audit-api-access-r85.mjs --json     the same, as JSON
 *   node scripts/audit-api-access-r85.mjs --since 2026-12-01   only routes changed since
 *
 * For each exported handler (GET, POST, PUT, PATCH, DELETE) of every
 * app/api/** /route.ts it reads the handler's own text, plus the module's
 * helpers it calls, and records:
 *
 *   gate     how the caller is identified: user (a session), admin (staff),
 *            secret (cron or bearer secret), signature (a webhook), key (an
 *            agent or API key), token (a link token in the request), or none
 *   bodyFirst  the body is read before the gate runs
 *   admin    the service role client is used
 *   scoped   a query is scoped by an owner column (creator_id, user_id, ...)
 *            or through an ownership helper
 *   limit    a rate limit is applied
 *   checks   the body is validated (zod, typeof, a closed list, a length cap)
 *
 * A row is flagged when a gate is missing on a handler that writes, when the
 * body is read before the gate, or when the service role client is used
 * behind a user gate with no visible owner scope. The flags are where a
 * person reads the route; the verdicts of that reading for round 85 are in
 * REVIEWED below, so a re-run shows what is new.
 */
import { readFileSync, readdirSync, statSync } from "node:fs"
import { join, relative } from "node:path"
import { execSync } from "node:child_process"

const ROOT = process.cwd()
const API = join(ROOT, "app/api")

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (name === "route.ts" || name === "route.tsx") out.push(p)
  }
  return out
}

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"]

/* How a caller is identified. Order matters only for the label. */
const GATES = [
  ["admin", /\b(requireAdmin|requireStaff|isPlatformAdmin|adminSession|requireAdminSession|isAdmin)\s*\(/],
  ["secret", /\b(requireBearerSecret|matchesSecret|CRON_SECRET|INTERNAL_[A-Z_]*SECRET|REVALIDATE_SECRET|verifyCron\w*)\b/],
  ["signature", /\b(constructEvent\w*|verifyWebhook\w*|verifySignature\w*|timingSafeEqual|createHmac|svix|verifyHmac\w*)\b/],
  ["key", /\b(authenticateAgent|agentFromRequest|resolveToken|hashToken|apiKeyFrom\w*|verifyApiKey|bearerToken\w*)\b/],
  ["user", /\b(routeUser|readUserForRoute|readerForRequest|fullReaderForRequest|strictUserForRequest|requestUserId|currentUserForRequest|fullUserForRequest|readCurrentUser|auth\.getUser|getUser\(|physicalCaller|shopCaller|requireCreator|sessionUserId|signedOutOrRetry|userFor\w*|requireUser\w*|requireSeller\w*|sellerFor\w*|creatorCaller|teamCaller\w*|callerFor\w*|requireTeam\w*|requireMember\w*|withCreator\w*|requireOwner\w*)\b/],
  ["token", /\b(verify\w*Token|readClaim|guestAccess\w*|receiptToken\w*|verifyReceipt\w*|verifyLink\w*|verifyUnsubscribe\w*|verifyOrderLink\w*|downloadAccess\w*|checkGuest\w*|signedLink\w*|verifyAccess\w*|accessLink\w*|siteAccount\w*|siteSession\w*|readSiteSession\w*|buyerSession\w*)\b/],
]
const BODY = /\b(request|req|r)\.(json|formData|text|arrayBuffer)\(\)|\breadBody\(|\breadJson\(|\bparseBody\(/
const ADMIN = /\bcreateAdminClient\(|\bsupabaseAdmin\b|\bserviceClient\(/
const SCOPE = /\.eq\(\s*["'`](creator_id|user_id|owner_id|seller_id|buyer_id|profile_id|author_id|member_id|created_by|business_id|customer_user_id|account_id)["'`]|\.match\(\{\s*(creator_id|user_id|owner_id)|\bowns\w*\(|\bassertOwn\w*\(|\brequireOwn\w*\(|\bownerOf\w*\(|\bcanEdit\w*\(|\bcanManage\w*\(|\bhasAccess\w*\(|\bcheckAccess\w*\(|install\w*For(User|Creator|Owner)\w*\(|\bcaller\.(creatorId|creator\.id|userId)|creator_id:\s*(caller|ctx|creator)|\bscopeTo\w*\(/
const LIMIT = /\brateLimit\(|\buploadRateLimit\(|\breserve\w*Usage\(|\bconsume\w*Credit\w*\(|\bLIMITS\.|\bthrottle\w*\(/
const CHECKS = /\bz\.(object|string|enum)|\.safeParse\(|\.parse\(|typeof [\w.?]+ (===|!==) ["']|\bisUuid\(|\bUUID\.test\(|\.length >|\bincludes\(|\bMAX_\w+/
const WRITES = /\.(insert|update|upsert|delete)\(|\.rpc\(|\.from\(["'`][\w-]+["'`]\)\.(upload|remove|move|copy)|\bsendEmail\w*\(|\bsend\w*Mail\w*\(|stripe\.\w+\.(create|update|del)/

/* Verdicts from reading each flagged route by hand, round 85. "fine: why" or "fixed: commit". */
const REVIEWED = {}

/*
 * A gate that lives in a library: an imported function whose own body (or
 * a function it imports, two levels down) identifies the caller. Learned
 * from the code, so a new helper is seen without editing this list.
 */
const libCache = new Map()
function resolveImport(fromFile, spec) {
  let base
  if (spec.startsWith("@/")) base = join(ROOT, spec.slice(2))
  else if (spec.startsWith(".")) base = join(fromFile, "..", spec)
  else return null
  for (const ext of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    try {
      if (statSync(base + ext).isFile()) return base + ext
    } catch {}
  }
  return null
}
function importsOf(file, src) {
  const out = []
  for (const m of src.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*["']([^"']+)["']/g)) {
    const target = resolveImport(file, m[2])
    if (!target) continue
    for (const part of m[1].split(",")) {
      const [orig, local] = part.trim().replace(/^type\s+/, "").split(/\s+as\s+/)
      if (orig) out.push({ local: (local || orig).trim(), name: orig.trim(), file: target })
    }
  }
  return out
}
function exportedBody(src, name) {
  const re = new RegExp(`(export\\s+)?(async\\s+)?function\\s+${name}\\b|(export\\s+)?const\\s+${name}\\s*=`)
  const m = re.exec(src)
  if (!m) return null
  const rest = src.slice(m.index)
  const end = /\n(export\s|\}\n\n)/.exec(rest.slice(1))
  return end ? rest.slice(0, end.index + 3) : rest
}
function libGate(file, name, depth = 0) {
  const key = `${file}#${name}`
  if (libCache.has(key)) return libCache.get(key)
  libCache.set(key, null)
  let src
  try { src = readFileSync(file, "utf8") } catch { return null }
  const body = exportedBody(src, name)
  let found = null
  if (body) {
    for (const [label, re] of GATES) if (re.test(body)) { found = label; break }
    if (!found && depth < 3) {
      for (const local of new Set([...body.matchAll(/\b([a-zA-Z_]\w*)\s*\(/g)].map((x) => x[1]))) {
        if (local === name || !new RegExp(`function\\s+${local}\\b|const\\s+${local}\\s*=`).test(src)) continue
        found = libGate(file, local, depth + 1)
        if (found) break
      }
    }
    if (!found && depth < 3) {
      for (const imp of importsOf(file, src)) {
        if (new RegExp(`\\b${imp.local}\\s*\\(`).test(body)) {
          found = libGate(imp.file, imp.name, depth + 1)
          if (found) break
        }
      }
    }
  }
  libCache.set(key, found)
  return found
}

function handlerText(src, method) {
  const re = new RegExp(`export\\s+(async\\s+)?function\\s+${method}\\b|export\\s+const\\s+${method}\\s*=`)
  const m = re.exec(src)
  if (!m) {
    const alias = new RegExp(`export\\s*\\{[^}]*\\b(\\w+)\\s+as\\s+${method}\\b`).exec(src)
    if (alias) return handlerText(src.replace(new RegExp(`function\\s+${alias[1]}\\b`), `export function ${method}`), method)
    if (new RegExp(`export\\s*\\{[^}]*\\b${method}\\b`).test(src)) return { text: src, start: 0 }
    return null
  }
  /* To the next top level export, or the end. */
  const rest = src.slice(m.index + m[0].length)
  const next = /\nexport\s/.exec(rest)
  return { text: m[0] + (next ? rest.slice(0, next.index) : rest), start: m.index }
}

/* The module's own helpers a handler calls, one level deep, so `const caller = await gate()` counts. */
function withLocalHelpers(src, text) {
  let out = text
  const called = new Set([...text.matchAll(/\b([a-zA-Z_]\w*)\s*\(/g)].map((m) => m[1]))
  for (const name of called) {
    const def = new RegExp(`(^|\\n)(async\\s+)?function\\s+${name}\\b[\\s\\S]*?\\n\\}`).exec(src) || new RegExp(`(^|\\n)const\\s+${name}\\s*=\\s*(async\\s*)?\\([\\s\\S]*?\\n\\}`).exec(src)
    if (def && !text.includes(def[0])) out += "\n" + def[0]
  }
  return out
}

function firstIndex(text, re) {
  const m = re.exec(text)
  return m ? m.index : -1
}

function audit(file) {
  const src = readFileSync(file, "utf8")
  /* Imported gates, as extra patterns for this file. */
  const libGates = []
  for (const imp of importsOf(file, src)) {
    const label = libGate(imp.file, imp.name)
    if (label) libGates.push([label, new RegExp(`\\b${imp.local}\\s*(<[^()]*>)?\\s*\\(`)])
  }
  const ALL = [...GATES, ...libGates]
  const rel = relative(ROOT, file)
  const rows = []
  for (const method of METHODS) {
    const h = handlerText(src, method)
    if (!h) continue
    const own = h.text
    const text = withLocalHelpers(src, own)
    const gates = [...new Set(ALL.filter(([, re]) => re.test(text)).map(([n]) => n))]
    let gateAt = Infinity
    for (const [, re] of ALL) {
      const i = firstIndex(own, re)
      if (i >= 0 && i < gateAt) gateAt = i
    }
    /* A local helper that holds the gate, called before the body is read. */
    for (const m of own.matchAll(/\b([a-zA-Z_]\w*)\s*\(/g)) {
      const def = new RegExp(`(^|\\n)(async\\s+)?function\\s+${m[1]}\\b[\\s\\S]*?\\n\\}`).exec(src)
      if (def && ALL.some(([, re]) => re.test(def[0])) && m.index < gateAt) gateAt = m.index
    }
    const bodyAt = firstIndex(own, BODY)
    const row = {
      route: rel.replace(/^app\//, "/").replace(/\/route\.tsx?$/, ""),
      method,
      gate: gates.join("+") || "none",
      bodyFirst: bodyAt >= 0 && gates.length > 0 && bodyAt < gateAt,
      admin: ADMIN.test(text),
      scoped: SCOPE.test(text),
      limit: LIMIT.test(text),
      checks: CHECKS.test(text),
      writes: WRITES.test(text),
      reads: bodyAt >= 0,
    }
    const flags = []
    if (row.gate === "none" && row.writes) flags.push("writes with no gate")
    if (row.gate === "none" && row.admin && !row.writes) flags.push("service role read with no gate")
    if (row.bodyFirst) flags.push("body before gate")
    if (row.gate === "user" && row.admin && !row.scoped) flags.push("service role behind a user gate, no owner scope seen")
    if (row.reads && !row.checks && row.writes) flags.push("body not validated")
    row.flags = flags
    const key = `${method} ${row.route}`
    row.review = REVIEWED[key] ?? null
    rows.push(row)
  }
  return rows
}

const args = process.argv.slice(2)
let files = walk(API).sort()
const sinceAt = args.indexOf("--since")
if (sinceAt >= 0) {
  const since = args[sinceAt + 1]
  const changed = new Set(execSync(`git log --since=${since} --name-only --format= -- app/api`, { encoding: "utf8" }).split("\n").filter(Boolean).map((p) => join(ROOT, p)))
  files = files.filter((f) => changed.has(f))
}
const rows = files.flatMap(audit)
const flagged = rows.filter((r) => r.flags.length)

if (args.includes("--json")) {
  console.log(JSON.stringify(args.includes("--flagged") ? flagged : rows, null, 2))
} else {
  const show = args.includes("--flagged") ? flagged : [...flagged, ...rows.filter((r) => !r.flags.length)]
  const yn = (b) => (b ? "y" : ".")
  console.log("method  gate              body1st admin scoped limit checks  route  [flags] {review}")
  for (const r of show) {
    console.log(`${r.method.padEnd(7)} ${r.gate.padEnd(17)} ${yn(r.bodyFirst).padEnd(7)} ${yn(r.admin).padEnd(5)} ${yn(r.scoped).padEnd(6)} ${yn(r.limit).padEnd(5)} ${yn(r.checks).padEnd(6)}  ${r.route}${r.flags.length ? `  [${r.flags.join("; ")}]` : ""}${r.review ? `  {${r.review}}` : ""}`)
  }
  const by = (f) => flagged.filter((r) => r.flags.includes(f)).length
  console.log(`\n${files.length} route files, ${rows.length} handlers, ${flagged.length} flagged`)
  for (const f of ["writes with no gate", "service role read with no gate", "body before gate", "service role behind a user gate, no owner scope seen", "body not validated"]) console.log(`  ${f}: ${by(f)}`)
  console.log(`  flagged and not yet reviewed: ${flagged.filter((r) => !r.review).length}`)
}
