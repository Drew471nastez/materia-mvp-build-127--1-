/**
 * ===========================================================================
 *  ROUND 89: THE WEBSITE BUILDER AND ITS AI, WHAT THE HUNT FOUND, PINNED
 * ===========================================================================
 * 1. Ask AI in another language. A request is held to "something must
 *    change" (lib/website-builder/agent/act.ts asksForChange): the run is
 *    pushed once when the model only described the change, and ends saying
 *    "Nothing was changed" when the draft is as it was. The test read only
 *    English verbs, so "Rends le titre plus grand" or "Haz el título más
 *    grande" was never held to it: the model's "J'ai agrandi le titre" with
 *    no tool called was reported as done.
 *
 * 2. An AI edit spent on a press that was refused. Every long AI job
 *    reserves one of the month's AI edits before its row is written
 *    (lib/ai-usage/jobs-server.ts reserveJobEdit), and only a job that ran
 *    and failed gives it back. Edit with AI checked the store's live jobs
 *    but not this website's, so pressing it while the website was being
 *    built (or while the last Edit with AI ran) reserved an edit, was
 *    refused by the one live job per website index (23505, "Another AI
 *    build is running on this website") and kept the edit. Start with AI
 *    reserved before its own busy checks, and the Website page sends a new
 *    key after a refusal, so each refused press was an edit. Continue and
 *    Start over did the same against another job on the same website.
 *
 * 3. An imported theme's `{% include 'x' with y %}` and `{% include 'x' for
 *    list %}` (lib/storelib-theme/compat/runtime.ts). The `with` and `for`
 *    were read and then dropped: the snippet was drawn once, without the
 *    object, so an older theme's product card drew nothing in the editor and
 *    on the website, where Shopify draws the card.
 *
 * 4. `split: ' '` (lib/storelib-theme/compat/filters.ts). Shopify's split on
 *    one space is Ruby's: every run of white space, new lines too, and what
 *    leads is dropped. Here it split on each single space, so "Jane  Doe"
 *    gave three words, one empty. Storelib's own Materia templates lean on
 *    it: a review's initials (vsl-reviews, samples-reviews), a testimonial's
 *    word count (testimon4), the slideshow's accent words.
 */
import { asksForChange } from "../lib/website-builder/agent/act"
import { classifyIntent } from "../lib/website-builder/agent/intent"
import { themeAgent, type ThemeAgentInput, type ThemeAgentResult } from "../lib/website-builder/agent/loop"
import { buildSection, type ThemeState } from "../lib/website-builder/agent/operations"
import { ADDABLE_SECTIONS } from "../lib/website-builder/section-schemas"
import type { AgentProvider, ProviderRequest, ProviderTurn, ToolCall } from "../lib/sites/agent/types"

let passed = 0
let failed = 0
const failures: string[] = []
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    failures.push(name)
    console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 600)}`}`)
  }
}

console.log("\n1. Ask AI: a change asked for in another language is a change asked for\n")
{
  const asks = (p: string) => asksForChange(p, classifyIntent(p, {}))
  const edits = [
    "Rends le titre plus grand",
    "Mets le bouton en rouge",
    "Haz el título más grande",
    "Agrega una sección de preguntas frecuentes",
    "Ändere die Überschrift zu Willkommen",
    "Mach den Button rot und größer",
    "Cambia il colore del pulsante in blu",
    "Torne o título maior",
    "Maak de knop groter en blauw",
    "見出しを大きくして",
    "把标题改成红色",
  ]
  for (const p of edits) check(`"${p}" asks for a change`, asks(p) === true)
  /* What is not a change stays an answer: a question, a thank you, a greeting, a word of praise, in any language. */
  const answers = [
    "Pourquoi mon en-tête est sombre ?",
    "¿Por qué el botón es azul?",
    "Wie ändere ich die Schriftart?",
    "見出しはどこですか？",
    "Merci beaucoup",
    "Muchas gracias",
    "Danke schön",
    "Grazie mille",
    "Bonjour",
    "C'est parfait, merci",
    "Très bien",
    "Looks great",
    "Thanks",
    "What can you do?",
    "Why is my header dark?",
  ]
  for (const p of answers) check(`"${p}" is not a change`, asks(p) === false)
  /* English is read as before. */
  check("English: make the heading bigger", asks("Make the heading bigger") === true)
  check("English: a request without a verb from the list stays as it was", asks("Heading in red please") === false)
}

import { readFileSync } from "node:fs"
const read = (p: string) => readFileSync(p, "utf8")
import { liveJobOnWebsite } from "../lib/website-builder/ai-site/start"
import { releaseUnstartedEdit } from "../lib/ai-usage/job-reservation"

async function refusedPressesKeepNoEdit() {
  console.log("\n2. A refused AI press keeps none of the month's AI edits\n")
  const at = (src: string, needle: string) => src.indexOf(needle)
  /* Edit with AI: this website's live job is looked for before the edit is reserved. */
  const edit = read("app/api/website-builder/themes/[installId]/ai-edit/route.ts")
  check("Edit with AI asks for this website's live job", at(edit, "liveJobOnWebsite(") > 0)
  check("before it reserves an edit", at(edit, "liveJobOnWebsite(") > 0 && at(edit, "liveJobOnWebsite(") < at(edit, "reserveJobEdit("))
  check("a row that would not go in gives its edit back", /23505[\s\S]{0,400}releaseUnstartedEdit\(/.test(edit) && /error \|\| !made\)[\s\S]{0,200}releaseUnstartedEdit\(/.test(edit))
  /* Start with AI: its busy checks come before the edit is reserved. */
  const create = read("app/api/website-builder/themes/create/route.ts")
  const reserve = at(create, "reserveJobEdit(")
  check("Start with AI: the burst limit is read before an edit is reserved", at(create, 'bucket: "site-generate"') > 0 && at(create, 'bucket: "site-generate"') < reserve)
  check("Start with AI: three builds running is said before an edit is reserved", at(create, '"ai_busy"') > 0 && at(create, '"ai_busy"') < reserve)
  /* Continue and Start over: another job on this website is looked for first. */
  const cont = read("app/api/website-builder/ai-jobs/[jobId]/continue/route.ts")
  const agentPart = cont.slice(at(cont, "async function agentContinue"))
  const startOver = agentPart.slice(0, at(agentPart, "const plan = planContinue("))
  const revive = agentPart.slice(at(agentPart, "const plan = planContinue("))
  check("Start over looks for another live job on this website before it reserves", at(startOver, "liveJobOnWebsite(") > 0 && at(startOver, "liveJobOnWebsite(") < at(startOver, "reserveJobEdit("))
  check("Continue looks for another live job on this website before it reserves", at(revive, "liveJobOnWebsite(") > 0 && at(revive, "liveJobOnWebsite(") < at(revive, "reserveJobEdit("))

  /* The look up: queued or running on this website, however long ago it was touched (the index blocks them all), this job aside. */
  const calls: string[] = []
  const db = (rows: { id: string }[], error: unknown = null) => ({
    from(table: string) {
      calls.push(table)
      const q: Record<string, unknown> = {}
      const chain = new Proxy(q, {
        get(_t, k: string) {
          if (k === "then") return (res: (v: unknown) => void) => res({ data: rows, error })
          return (...args: unknown[]) => {
            calls.push(`${k}(${JSON.stringify(args)})`)
            return chain
          }
        },
      })
      return chain
    },
  })
  check("a live job on the website is found", (await liveJobOnWebsite(db([{ id: "j2" }]) as never, { creatorId: "c", installId: "w" })) === true)
  check("none: free", (await liveJobOnWebsite(db([]) as never, { creatorId: "c", installId: "w" })) === false)
  calls.length = 0
  await liveJobOnWebsite(db([]) as never, { creatorId: "c", installId: "w", except: "j1" })
  check("by the website, live statuses, this job left out, and not only the last twenty minutes", calls.some((c) => c.startsWith('eq(["install_id","w"]')) && calls.some((c) => c.includes('"queued","running"')) && calls.some((c) => c.startsWith('neq(["id","j1"]')) && !calls.some((c) => c.startsWith("gte(")), calls)
  check("a read that fails is not a live job (the index still refuses one, and the edit goes back then)", (await liveJobOnWebsite(db([], { code: "XX" }) as never, { creatorId: "c", installId: "w" })) === false)

  /* The edit given back: settled as refunded by its reference, never throwing. */
  const rpcs: { fn: string; args: Record<string, unknown> }[] = []
  await releaseUnstartedEdit({ from: () => ({}), rpc: async (fn: string, args: Record<string, unknown>) => (rpcs.push({ fn, args }), { data: null, error: null }) } as never, "c", "ledger-1")
  check("the reserved edit is settled as refunded", rpcs.length === 1 && rpcs[0].fn === "ai_usage_settle" && rpcs[0].args.p_status === "refunded" && rpcs[0].args.p_ref === "ledger-1", rpcs)
  rpcs.length = 0
  await releaseUnstartedEdit({ from: () => ({}), rpc: async () => ({}) } as never, "c", null)
  check("nothing reserved, nothing settled", rpcs.length === 0)
}

import { Ctx, renderString } from "../lib/storelib-theme/compat/runtime"
import { compatFilter } from "../lib/storelib-theme/compat/filters"
import { parseCompat } from "../lib/storelib-theme/compat/parser"

function liquid() {
  console.log("\n3 and 4. An imported theme's include with / for, and split on a space\n")
  const snippets: Record<string, string> = { "product-card": "[{{ product-card.title }}|{{ x }}]", card: "<{{ item.title }}>", shared: "{% assign leaked = 'yes' %}" }
  const env = { snippet: (n: string) => (snippets[n] ? parseCompat(snippets[n]) : null), filter: compatFilter }
  const r = (src: string, g: Record<string, unknown> = {}) => renderString(src, new Ctx(g, env))
  const g = { product: { title: "Hat" }, list: [{ title: "A" }, { title: "B" }] }
  const cases: [string, string, string][] = [
    ["include with: the object under the snippet's name", "{% include 'product-card' with product %}", "[Hat|]"],
    ["include with and arguments", "{% include 'product-card' with product, x: 1 %}", "[Hat|1]"],
    ["include with as", "{% include 'card' with product as item %}", "<Hat>"],
    ["include for: once a member", "{% include 'card' for list as item %}", "<A><B>"],
    ["include for one object: drawn once with it", "{% include 'card' for product as item %}", "<Hat>"],
    ["include still shares its assigns", "{% include 'shared' with product %}{{ leaked }}", "yes"],
    ["render is as it was", "{% render 'card' for list as item %}{% render 'card' with product as item %}", "<A><B><Hat>"],
    ["split on a space: a double space is one gap", "{{ 'Jane  Doe' | split: ' ' | size }}", "2"],
    ["split on a space: leading space dropped", "{{ '  Jane Doe' | split: ' ' | first }}", "Jane"],
    ["split on a space: new lines and tabs split too", "{{ 'one two\nthree\tfour' | split: ' ' | size }}", "4"],
    ["split on a space: only white space is no words", "{{ '   ' | split: ' ' | size }}", "0"],
    ["split on a space: initials of a name typed with two spaces", "{% assign w = 'Jane  Doe' | split: ' ' %}{{ w.first | slice: 0 }}{{ w.last | slice: 0 }}", "JD"],
    ["split on a comma is as it was", "{{ 'a,,b,' | split: ',' | size }}", "3"],
    ["split into letters is as it was", "{{ 'abc' | split: '' | join: '-' }}", "a-b-c"],
  ]
  for (const [name, src, want] of cases) {
    const got = r(src, g)
    check(name, got === want, { got, want })
  }
}

type Scripted = { text?: string; calls?: Array<[string, Record<string, unknown>]> }
function scripted(script: Scripted[], sent: ProviderRequest[]): AgentProvider {
  let n = 0
  return {
    id: "scripted",
    async complete(request): Promise<ProviderTurn> {
      sent.push(request)
      const step = script[n++] ?? { text: "Fait." }
      const toolCalls: ToolCall[] = (step.calls ?? []).map(([name, args], i) => ({ id: `c${n}_${i}`, name, argumentsJson: JSON.stringify(args) }))
      return { text: step.text ?? "", toolCalls, raw: [], usage: { inputTokens: 10, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 5 }, stop: toolCalls.length ? "tool_calls" : "done" }
    },
  }
}
async function runLoop(input: ThemeAgentInput): Promise<ThemeAgentResult> {
  const loop = themeAgent(input)
  for (;;) {
    const next = await loop.next()
    if (next.done === true) return next.value
  }
}
const page = (): ThemeState => ({ sections: [buildSection("header-1", "header")!, { ...buildSection("hero-1", "hero_centered")!, name: "Hero", settings: { heading: "Bienvenue" } }, buildSection("footer-1", "footer")!], settings: {} })

async function loopInFrench() {
  const prompt = "Rends le titre plus grand"
  const sent: ProviderRequest[] = []
  const r = await runLoop({ provider: scripted([{ text: "J'ai agrandi le titre." }, { text: "Le titre est plus grand maintenant." }], sent), model: "m", prompt, state: page(), page: "home", addable: [...ADDABLE_SECTIONS], intent: classifyIntent(prompt, { selected: true, bodySections: 1 }), newId: (t) => `${t}-new`, selectedSectionId: "hero-1", lockToSelection: true, mustAct: "auto" })
  check("the loop: the model that only said it in French is asked again", sent.length === 2, sent.length)
  check("the loop: and the run ends as nothing changed, not as done", r.status === "failed" && r.noChange === true && /^Nothing was changed\./.test(r.error ?? ""), { status: r.status, error: r.error, message: r.message })
}

async function main() {
  await loopInFrench()
  await refusedPressesKeepNoEdit()
  liquid()
  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) {
    console.log(failures.map((f) => `  - ${f}`).join("\n"))
    process.exit(1)
  }
  process.exit(0)
}
void main()
