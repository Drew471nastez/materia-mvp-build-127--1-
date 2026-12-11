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
  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) {
    console.log(failures.map((f) => `  - ${f}`).join("\n"))
    process.exit(1)
  }
  process.exit(0)
}
void main()
