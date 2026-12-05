/**
 * ===========================================================================
 *  WHAT THE WEBSITE AGENT CAN LOOK UP: THE PLATFORM, NOTHING ELSE
 * ===========================================================================
 * Changed on purpose (round 83). This file used to wire the design library
 * into the agent: style and layout entries, starting directions, reference
 * sites and the anti slop evaluator. The owner asked for the model's own
 * judgement with no design rules and no references, so all of that is gone
 * from the agent. What search_knowledge answers now is how Storelib works
 * (lib/storelib-ai/knowledge.ts, the same text the system prompt is made of):
 * the file format, store data, hooks, page templates.
 */
import type { ToolSpec } from "@/lib/sites/agent/types"
import { storelibKnowledgeSearch } from "@/lib/storelib-ai/knowledge"
import type { KnowledgeSearch } from "./ports"

/** search_knowledge over the platform knowledge. Pure, no IO, no model call. */
export function platformKnowledge(): KnowledgeSearch {
  return async (q) => storelibKnowledgeSearch(q.query, q.limit ?? 4).map((e) => ({ id: e.id, kind: "storelib" as const, title: e.title, body: e.body }))
}

export const SEARCH_KNOWLEDGE_TOOL: ToolSpec<"search_knowledge"> = {
  name: "search_knowledge",
  description:
    "Look up how Storelib works when you are unsure: the section file format, settings types, store data and bindings, the cart and search hooks, forms, the blog, page templates, scripts, embeds. Answers platform facts only. Ask in a few words, e.g. \"product grid from a collection\", \"own cart drawer\", \"blog posts list\".",
  parameters: {
    type: "object",
    properties: {
      query: { type: "string", description: "What you need to know, in a few words." },
      limit: { type: "integer", minimum: 1, maximum: 8, description: "Optional: at most this many entries (default 4)." },
    },
    required: ["query"],
    additionalProperties: false,
  },
}
