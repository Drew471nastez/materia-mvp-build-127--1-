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

/**
 * Round 85: THE PLATFORM TEXT IN THIS AGENT'S OWN TOOLS. The shared knowledge names the editor assistant's tools
 * (read_menus, edit_menu, read_blog, add_block), which this agent does not have: a model that followed it called
 * a tool that does not exist and spent a turn on "There is no tool". The same sentences, with the tool that does
 * the job here. The external agents' reference does the same with its own names (lib/agent-access/reference.ts).
 */
export function forSiteBuilder(text: string): string {
  return text
    .replace(/read_menus then edit_menu/g, "set_menu")
    .replace(/read_blog says what the blog holds/g, "list_capabilities says how many posts the blog has")
    .replace(/add_block takes parentBlockId to add inside a group/g, "set_section_blocks takes parentBlockId to work inside a group")
}

/** search_knowledge over the platform knowledge. Pure, no IO, no model call. */
export function platformKnowledge(): KnowledgeSearch {
  return async (q) => storelibKnowledgeSearch(q.query, q.limit ?? 4).map((e) => ({ id: e.id, kind: "storelib" as const, title: e.title, body: forSiteBuilder(e.body) }))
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
