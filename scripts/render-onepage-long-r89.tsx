/**
 * ROUND 89, for scripts/check-onepage-long-r89.mjs. The real published
 * OnePage (components/onepage/public-onepage) on a theme from the Design tab,
 * with the data a real creator types: a long name and bio, link buttons with
 * long labels and a word that has no place to break, products with long
 * titles and big prices in yen, a newsletter, a FAQ, a promo code, a heading
 * and a countdown.
 *
 *   ?theme=<template id>
 */
import React from "react"
import { createRoot } from "react-dom/client"
import { PublicOnePage } from "@/components/onepage/public-onepage"
import { THEME_TEMPLATES } from "@/components/onepage/tabs/design-tab"
import { defaultTheme, defaultSettings, createDefaultBlock } from "@/lib/onepage/types"

const px = (n: number, w = 600, h = 450) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="hsl(${n * 47},45%,52%)"/></svg>`)}`

window.fetch = async () => new Response("{}", { status: 200, headers: { "content-type": "application/json" } })

const LONG = "Handgeschöpftes Büttenpapier-Notizbuch mit Fadenheftung und Lederrücken in limitierter Sonderauflage"
const WORD = new URLSearchParams(location.search).get("word") || "Donaudampfschifffahrtsgesellschaftskapitänsmütze"
let order = 0
const b = (type: string, data: Record<string, unknown>) => {
  const base = createDefaultBlock(type as never) as unknown as { data: Record<string, unknown> }
  return { ...base, id: `b${order}`, sort_order: order++, data: { ...base.data, ...data } } as never
}
const product = { product_id: "p-live", show_price: true, show_description: true, product_title: LONG, product_thumbnail: px(1, 900, 300), product_description: LONG + " " + LONG, product_price_cents: 123456789, product_currency: "jpy", product_slug: "x", product_type: "digital" }

const params = new URLSearchParams(location.search)
const named = params.get("theme") || "default"
const template = THEME_TEMPLATES.find((t) => t.id === named)
const theme = { ...defaultTheme, ...(template?.theme_config || {}), template_id: template?.id || "default" }
const blocks = [
  b("header", { show_avatar: true, show_name: true, show_bio: true }),
  b("social_row", { platforms: ["instagram", "tiktok", "youtube", "x", "facebook", "linkedin", "pinterest", "spotify", "threads", "twitch", "github", "discord"].map((p) => ({ platform: p, url: `https://${p}.com/maria` })), style: "icons" }),
  b("link_button", { label: LONG, url: "https://example.com/a", thumbnail_url: px(3, 300, 800) }),
  b("link_button", { label: WORD, url: "https://example.com/b" }),
  b("heading", { text: WORD + " " + LONG }),
  b("product", { ...product, style: "button", cta_text: "Jetzt herunterladen und sofort loslegen" }),
  b("product", { ...product, style: "callout", cta_text: "Jetzt herunterladen" }),
  b("product", { ...product, style: "row", cta_text: "Ansehen" }),
  b("email_capture", { headline: WORD + " Newsletter", description: LONG, button_text: "Kostenlos abonnieren und Rabatt sichern" }),
  b("faq", { title: WORD, items: [{ id: "q1", question: LONG + "?", answer: WORD }] }),
  b("promo_code", { title: LONG, code: "SOMMERSCHLUSSVERKAUF2026EXTRA", description: LONG, url: "https://example.com" }),
  b("countdown", { title: LONG, target_at: new Date(Date.now() + 9 * 86_400_000).toISOString(), ended_text: "" }),
  b("text", { content: `<p>${WORD} ${LONG}</p>`, alignment: "left" }),
]
const page = { id: "op_r89", slug: "maria", title: "Maria Magdalena Wunderkammer-Papierwerkstatt " + WORD, bio: LONG + " " + WORD, avatar_url: px(9, 160, 160), theme, settings: defaultSettings, social_links: {}, blocks, seller_id: "seller_probe" }
createRoot(document.getElementById("app")!).render(<PublicOnePage onepage={page as never} />)
