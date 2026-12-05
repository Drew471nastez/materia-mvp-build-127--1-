/**
 * The kinds of live data storelib_read_data answers (./data.ts), on their own
 * so the tool's schema (./mcp.ts, which has no server in it) and the reader
 * share one list.
 */
export const DATA_KINDS = ["products", "collections", "menus", "pages", "blog", "color_schemes", "theme_settings"] as const
export type DataKind = (typeof DATA_KINDS)[number]
