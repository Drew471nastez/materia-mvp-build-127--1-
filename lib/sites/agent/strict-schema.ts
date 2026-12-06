/**
 * WHICH TOOL SCHEMAS MAY BE SENT AS STRICT
 *
 * A strict tool's schema must close every object: `additionalProperties:
 * false` on each one, at every depth. A schema that leaves one open (a free
 * form settings map, say) is a 400 for the WHOLE request: "tools.2.custom:
 * For 'object' type, 'additionalProperties' must be explicitly set to false".
 * That stopped every AI website build at its first call (November 2026).
 *
 * So a tool is sent strict only when its schema is ready for it; any other
 * tool is sent as is and its arguments are checked by the executor, as they
 * always were. OpenAI's strict mode also wants every property listed in
 * `required` (`allRequired`).
 *
 * Anthropic's strict mode also refuses numeric and length limits and complex
 * array rules (minimum, maxLength, maxItems...): the SDK's parse helper strips
 * them, but these schemas are sent raw, so a schema using one is not strict.
 */
type Schema = Record<string, unknown>

const NESTED_LISTS = ["anyOf", "oneOf", "allOf", "prefixItems"] as const
const NESTED_MAPS = ["$defs", "definitions"] as const
const UNSUPPORTED = ["minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "multipleOf", "minLength", "maxLength", "pattern", "maxItems", "uniqueItems", "minProperties", "maxProperties", "patternProperties", "not", "if", "then", "else", "contains"] as const

export function strictReady(schema: unknown, opts: { allRequired?: boolean } = {}): boolean {
  const ok = (node: unknown, depth: number): boolean => {
    if (depth > 32) return false
    if (node === true || node === false || node === undefined) return true
    if (!node || typeof node !== "object" || Array.isArray(node)) return false
    const s = node as Schema
    if (UNSUPPORTED.some((k) => s[k] !== undefined)) return false
    if (typeof s.minItems === "number" && s.minItems > 1) return false
    const types = Array.isArray(s.type) ? s.type : [s.type]
    const isObject = types.includes("object") || (s.properties !== undefined && s.type === undefined)
    if (isObject) {
      if (s.additionalProperties !== false) return false
      const props = (s.properties ?? {}) as Record<string, unknown>
      if (opts.allRequired) {
        const req = new Set(Array.isArray(s.required) ? (s.required as string[]) : [])
        if (Object.keys(props).some((k) => !req.has(k))) return false
      }
      for (const v of Object.values(props)) if (!ok(v, depth + 1)) return false
    }
    if (s.items !== undefined && !ok(s.items, depth + 1)) return false
    for (const k of NESTED_LISTS) if (Array.isArray(s[k]) && !(s[k] as unknown[]).every((v) => ok(v, depth + 1))) return false
    for (const k of NESTED_MAPS) if (s[k] && typeof s[k] === "object" && !Object.values(s[k] as Record<string, unknown>).every((v) => ok(v, depth + 1))) return false
    return true
  }
  return ok(schema, 0)
}

/**
 * WHAT A STRICT SCHEMA COSTS THE GRAMMAR. Anthropic limits the strict schemas
 * of one request TOGETHER: at most 20 strict tools, 24 optional parameters
 * (every property not in its object's `required`, at any depth) and 16
 * parameters with a union type (`anyOf`/`oneOf` or a type array).
 *
 * Production, 6 December 2026: the site AI's menu, SEO and item tools brought
 * the first 20 strict tools to 36 optional parameters, and every Start with AI
 * build died at its first call ("Planning pages: did not work") on
 * "Schemas contains too many optional parameters (36) ... (limit: 24)".
 */
export const STRICT_LIMITS = { tools: 20, optional: 24, unions: 16 } as const

export function strictCost(schema: unknown): { optional: number; unions: number } {
  let optional = 0
  let unions = 0
  const walk = (node: unknown, depth: number): void => {
    if (depth > 32 || !node || typeof node !== "object" || Array.isArray(node)) return
    const s = node as Schema
    if (Array.isArray(s.type) && s.type.length > 1) unions++
    if (Array.isArray(s.anyOf) || Array.isArray(s.oneOf)) unions++
    const props = s.properties && typeof s.properties === "object" ? (s.properties as Record<string, unknown>) : null
    if (props) {
      const req = new Set(Array.isArray(s.required) ? (s.required as string[]) : [])
      for (const [k, v] of Object.entries(props)) {
        if (!req.has(k)) optional++
        walk(v, depth + 1)
      }
    }
    if (s.items !== undefined) walk(s.items, depth + 1)
    for (const k of NESTED_LISTS) if (Array.isArray(s[k])) for (const v of s[k] as unknown[]) walk(v, depth + 1)
    for (const k of NESTED_MAPS) if (s[k] && typeof s[k] === "object") for (const v of Object.values(s[k] as Record<string, unknown>)) walk(v, depth + 1)
  }
  walk(schema, 0)
  return { optional, unions }
}

/**
 * Which of a request's tools go strict: in the order the agent lists them, a
 * tool whose schema is ready (strictReady) and still fits what is left of the
 * request's budget. A tool that does not fit is sent plain and its arguments
 * are checked by the executor, as they always were; a later, smaller tool can
 * still fit.
 */
export function strictPicks(schemas: readonly unknown[], limits: { tools: number; optional: number; unions: number } = STRICT_LIMITS): boolean[] {
  let tools = limits.tools
  let optional = limits.optional
  let unions = limits.unions
  return schemas.map((schema) => {
    if (tools <= 0 || !strictReady(schema)) return false
    const cost = strictCost(schema)
    if (cost.optional > optional || cost.unions > unions) return false
    tools--
    optional -= cost.optional
    unions -= cost.unions
    return true
  })
}
