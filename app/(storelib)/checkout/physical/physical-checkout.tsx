"use client"

/**
 * ===========================================================================
 *  THE PHYSICAL CHECKOUT: CONTACT, DELIVERY, PAY
 * ===========================================================================
 * One page, like the big platforms: contact and address on the left, the
 * order on the right (on a phone, a summary that opens at the top). Every
 * number shown comes from /api/physical/checkout/quote, asked again when the
 * cart, the country, the region, the code or the delivery option changes.
 * When the shop offers local pickup for everything in the cart, the buyer
 * picks Ship or Pick up first; picking up needs no address. Where nothing
 * ships to the address, the page says so and Pay stays off.
 * Pay sends ids, the address and the chosen option; the server prices it
 * all again, holds the stock and makes the payment. A failed attempt makes a
 * new key, so the next one is a new checkout.
 *
 * THE PAYMENT STAYS ON THIS PAGE. Pay used to open Stripe's hosted page,
 * with none of the shop on it. Now the page turns to its payment step: the
 * shop's bar stays (./parts/shop-bar), a line says where it is going and
 * how, with Change, and Stripe's form opens under it (Embedded Checkout)
 * with the order, the delivery and the tax as the server priced them.
 * Change lets go of that checkout's stock at once (abandonCheckout) and
 * brings the form back. In the app's shell, where Stripe.js cannot run,
 * Pay opens Stripe's own page as before.
 */

import { CartLineProperties } from "@/components/website-builder/cart-line-properties"
import { codCountryAllowed } from "@/lib/physical/cash-on-delivery"
import * as React from "react"
import { includedTaxLabel } from "@/lib/tax/rules"
import { DEFAULT_CHECKOUT, type CheckoutConfig } from "@/lib/store/checkout-config"
import { CheckoutPhone } from "../parts/phone-input"
import { ChevronDown, Lock, MapPin, Minus, Plus, ShoppingBag, Tag, Trash2, Truck } from "lucide-react"
import { cn } from "@/lib/utils"
import { ProductImg } from "@/components/media/missing-image"
import { COUNTRIES } from "@/lib/checkout/countries"
import { cartStorageKey, parseCart, serializeCart, type CartLine } from "@/lib/website-builder/cart"
import { forgetCart } from "@/lib/website-builder/cart-extras"
import { decodeItems, type LinkItem } from "@/lib/physical/cart-link"
import { postalKey } from "@/lib/physical/local-delivery"
import { regionsOf } from "@/lib/physical/regions"
import { addressFormat } from "@/lib/address/format"
import { countryName } from "@/lib/checkout/countries"
import { actionKey } from "@/components/physical/ui"
import { CheckoutSuggestions, type Suggestion } from "@/components/offers/checkout-suggestions"
import { EmbeddedCheckout, EmbeddedCheckoutProvider } from "@stripe/react-stripe-js"
import { getStripePromise, isCapacitorShell, resetStripePromise } from "@/components/checkout/parts/stripe-loader"
import { backThen } from "@/lib/navigation/go-back"
import { ShopBar, type ShopBrand } from "../parts/shop-bar"
import { VariantEdit } from "../parts/variant-edit"
import type { ChoicesByProduct } from "@/lib/checkout/variant-choices"
import { CheckRow, CheckoutAccent, inputClass, optionCard, useCheckoutCurrency, useMoney } from "@/components/checkout/parts/ui"
import { InfoTip } from "@/components/checkout/parts/info-tip"
import { CheckoutSplit } from "@/components/checkout/parts/frame"
import { useBackFromCache } from "@/hooks/use-back-from-cache"
import { optimisticQuote } from "@/lib/checkout/optimistic-quote"
import { summaryRows } from "@/lib/checkout/summary-rows"
import { sameAsFirstQuote } from "@/lib/physical/first-quote"
import { rememberCheckoutCountry } from "@/lib/checkout/checkout-country"
import { trackFunnelStep } from "@/lib/analytics-utils"

interface QuoteLine {
  productId: string
  variantId: string | null
  title: string
  variantName: string | null
  imageUrl: string | null
  type: string
  quantity: number
  unitCents: number
  discountCents: number
  requiresShipping: boolean
}
interface Quote {
  creatorId: string
  lines: QuoteLine[]
  dropped: string[]
  /** What each line could be changed to (lib/checkout/variant-choices-server). */
  choices?: ChoicesByProduct
  stockIssues: { productId: string; variantId: string | null; title: string; available: number }[]
  requiresShipping: boolean
  coupon: { code: string; label: string | null; freeShipping: boolean } | null
  couponError: string | null
  delivery: { ok: boolean; error?: string; options: { id: string; name: string; priceCents: number; estimate: string }[]; selectedId: string | null; needsCountry: boolean; needsRegion?: boolean; needsAddress?: boolean }
  pickups?: { id: string; name: string; address: string[]; instructions: string | null; ready: string | null }[]
  totals: { itemsSubtotalCents: number; discountCents: number; shippingCents: number; shippingDiscountCents: number; taxCents: number; taxIncluded: boolean; totalCents: number; taxLabel?: string; codFeeCents?: number }
  /* The store's upsells and bundles (lib/offers): what this cart got, and what it could add. */
  offers?: { title: string; savedCents: number }[]
  suggestions?: Suggestion[]
}

/* Round 80: the checkout's own field (components/checkout/parts/ui inputClass), Shopify's 48px, 14px, #dedede, 10px corner. */
const INPUT = inputClass

/*
  THE NAME STAYS IN THE FIELD. A placeholder disappears with the first letter,
  and a filled form became a column of values nobody could tell apart (is that
  the city or the region?). The label sits in the field and moves up, small,
  once something is in it or it has focus, as a store's checkout does on
  Shopify. Pure CSS (the input's own placeholder, kept invisible, tells it).
*/
/* Merged with cn, so the transparent placeholder replaces the field's grey one rather than racing it in the stylesheet. */
const FLOAT_INPUT = cn(INPUT, "peer pt-[18px] pb-[4px] placeholder:text-transparent")
const FLOAT_LABEL =
  "pointer-events-none absolute left-[12px] right-[12px] top-1/2 -translate-y-1/2 truncate text-[14px] leading-4 text-[#707070] transition-[top,font-size,translate,color] duration-150 ease-out peer-focus:top-[6px] peer-focus:translate-y-0 peer-focus:text-[12px] peer-[:not(:placeholder-shown)]:top-[6px] peer-[:not(:placeholder-shown)]:translate-y-0 peer-[:not(:placeholder-shown)]:text-[12px]"
const FLOAT_SELECT = cn(INPUT, "cursor-pointer appearance-none pr-10 pt-[18px] pb-[4px] data-[empty=true]:pt-0 data-[empty=true]:pb-0 data-[empty=true]:text-transparent [&>option]:text-[#1a1a2e]")
const FLOAT_SELECT_LABEL =
  "pointer-events-none absolute left-[12px] right-10 top-[6px] truncate text-[12px] leading-4 text-[#707070] transition-[top,font-size,translate] duration-150 ease-out data-[empty=true]:top-1/2 data-[empty=true]:-translate-y-1/2 data-[empty=true]:text-[14px]"

function guessCountry(): string {
  try {
    const region = new Intl.Locale(navigator.language).maximize().region
    return region && COUNTRIES.some((c) => c.code === region) ? region : ""
  } catch {
    return ""
  }
}

export function PhysicalCheckout({
  shopId,
  shopName,
  brand,
  shopUrl = null,
  config = DEFAULT_CHECKOUT,
  buyer = { signedIn: true, confirmed: true },
  backTo = null,
  initialCountry = null,
  initialQuote = null,
}: {
  /** The delivery country before the first frame (./page.tsx). */
  initialCountry?: string | null
  /** The cart in the link, priced on the server before the first frame (./page.tsx firstQuote, lib/physical/first-quote). */
  initialQuote?: { items: LinkItem[]; country: string; quote: unknown } | null
  shopId: string | null
  shopName: string
  /** The shop across the top: its website's logo, or its photo beside its name (lib/checkout/brand-server). */
  brand?: ShopBrand
  /** The shop's website home, for its name and Continue shopping. */
  shopUrl?: string | null
  /** Where Back goes: the page the buyer came from, when it is one of this store's own sites (checked on the server). */
  backTo?: string | null
  /** The store's Settings › Checkout (lib/store/checkout-config): which fields are asked for, and whether an account comes first. */
  config?: CheckoutConfig
  buyer?: { signedIn: boolean; confirmed: boolean }
}) {
  /* The store's own currency (<CheckoutCurrency> in ./page.tsx): every amount here is in it, and the card is charged in it. */
  const money = useMoney()
  const currency = useCheckoutCurrency()
  const needsSignIn = config.requireAccount && !buyer.signedIn
  const needsConfirm = config.requireConfirmedEmail && buyer.signedIn && !buyer.confirmed
  const [first, setFirst] = React.useState("")
  const [last, setLast] = React.useState("")
  const [emailOptIn, setEmailOptIn] = React.useState(false)
  /* This page's own address, to come back to after signing in: read once mounted, so the server's HTML matches. */
  const [here, setHere] = React.useState("/checkout/physical")
  React.useEffect(() => setHere(window.location.pathname + window.location.search), [])
  const [items, setItems] = React.useState<LinkItem[] | null>(initialQuote?.items ?? null)
  const [fromCart, setFromCart] = React.useState(false)
  const [backUrl, setBackUrl] = React.useState<string | null>(null)
  const [quote, setQuote] = React.useState<Quote | null>((initialQuote?.quote as Quote | undefined) ?? null)
  const [quoteError, setQuoteError] = React.useState<string | null>(null)
  const [quoting, setQuoting] = React.useState(false)

  const [email, setEmail] = React.useState("")
  const [address, setAddress] = React.useState({ name: "", line1: "", line2: "", city: "", region: "", postalCode: "", country: initialCountry ?? "", phone: "", company: "" })
  /* A country the buyer picks is the one their next checkout opens on (lib/checkout/checkout-country). */
  const firstCountry = React.useRef(address.country)
  React.useEffect(() => {
    if (address.country && address.country !== firstCountry.current) rememberCheckoutCountry(address.country)
  }, [address.country])
  /* First and last typed apart, sent as one name, the way every order reads a name. */
  React.useEffect(() => {
    if (config.nameFields !== "first_and_last") return
    setAddress((a) => ({ ...a, name: `${first.trim()} ${last.trim()}`.trim() }))
  }, [first, last, config.nameFields])
  const [optionId, setOptionId] = React.useState<string | null>(null)
  const [mode, setMode] = React.useState<"ship" | "pickup">("ship")
  const [codeOpen, setCodeOpen] = React.useState(false)
  const [code, setCode] = React.useState("")
  const [appliedCode, setAppliedCode] = React.useState<string | null>(null)
  const [note, setNote] = React.useState("")
  const [paying, setPaying] = React.useState(false)
  /* Cash on delivery chosen instead of the card (lib/physical/cash-on-delivery.ts), when the shop offers it. */
  const [byCash, setByCash] = React.useState(false)
  /* Back from the payment page, restored from the browser's cache: not still paying. */
  useBackFromCache(() => setPaying(false))
  const [payError, setPayError] = React.useState<{ message: string; field: string | null } | null>(null)
  const clientKey = React.useRef(actionKey())
  /* The payment step: Stripe's form for the checkout Pay made, inside this page. */
  const [payment, setPayment] = React.useState<{ clientSecret: string } | null>(null)
  const [changing, setChanging] = React.useState(false)
  const bar = brand ?? { name: shopName, imageUrl: null, kind: null }

  /*
    STARTED CHECKOUT, FOR ANALYTICS: once the checkout knows what is in it,
    each product in it, once per visit on the server. A physical checkout
    never said so, so the funnel had no checkout step for anything shipped.
  */
  const quoteCreator = quote?.creatorId ?? null
  const quoteProducts = quote ? [...new Set(quote.lines.map((l) => l.productId))].join(",") : ""
  React.useEffect(() => {
    if (!quoteCreator || !quoteProducts) return
    for (const id of quoteProducts.split(",")) void trackFunnelStep("checkout_start", quoteCreator, id)
  }, [quoteCreator, quoteProducts])

  /* The cart: from the address, else this browser's cart for the shop. */
  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const fromLink = decodeItems(params.get("items"))
    if (backTo) setBackUrl(backTo)
    if (fromLink.length) {
      setItems(fromLink)
    } else if (shopId) {
      try {
        const lines = parseCart(window.localStorage.getItem(cartStorageKey(shopId)))
        /* With each line's personalization answers (lib/products/personalization), which the checkout's server checks again. */
        setItems(lines.map((l) => ({ productId: l.productId, variantId: l.variantId, quantity: l.quantity, ...(typeof l.customPriceCents === "number" ? { customPriceCents: l.customPriceCents } : {}), ...(l.properties ? { properties: l.properties } : {}) })))
        setFromCart(true)
      } catch {
        setItems([])
      }
    } else setItems([])
    setAddress((a) => (a.country ? a : { ...a, country: guessCountry() }))
    const saved = window.sessionStorage?.getItem("storelib.physical.contact")
    if (saved) {
      try {
        const c = JSON.parse(saved)
        if (typeof c.email === "string") setEmail(c.email)
      } catch {
        /* Nothing saved. */
      }
    }
  }, [shopId, backTo])

  /* The server's prices, asked again when anything that changes them changes. The postal code counts once it names an area: it only decides local delivery. */
  const postalForQuote = postalKey(address.postalCode).length >= 3 ? postalKey(address.postalCode) : ""
  /* Asked with the city once it is two letters or more: carrier rates in most of Europe need it, and each keystroke before that would only ask again. */
  const cityForQuote = address.city.trim().length >= 2 ? address.city.trim() : ""
  const ask = React.useRef(0)
  /* The server's answer for the cart in the link, until anything the page would ask with changes (lib/physical/first-quote). */
  const serverQuote = React.useRef(initialQuote)
  React.useEffect(() => {
    if (!items || !shopId) return
    if (items.length === 0) {
      setQuote(null)
      return
    }
    /* What a quote answered means for the delivery chosen: the same whether the server asked it or this page did. */
    const take = (got: Quote) => {
      setQuoteError(null)
      setQuote(got)
      if (got.couponError) setAppliedCode(null)
      /* Picking up, and that point can no longer hand everything over: back to shipping. */
      if (mode === "pickup" && !(got.pickups ?? []).some((p) => p.id === optionId)) {
        const first = got.pickups?.[0]?.id ?? null
        if (first) setOptionId(first)
        else {
          setMode("ship")
          setOptionId(null)
        }
      } else if (mode === "ship" && got.delivery.selectedId !== optionId) setOptionId(got.delivery.selectedId)
    }
    const served = serverQuote.current
    if (served) {
      const got = served.quote as Quote
      if (mode === "ship" && sameAsFirstQuote(served, got.delivery?.selectedId ?? null, { items, couponCode: appliedCode, country: address.country, region: address.region, postalCode: postalForQuote, city: cityForQuote, deliveryOptionId: optionId, cash: byCash && config.cashOnDelivery })) {
        ++ask.current
        take(got)
        return
      }
      serverQuote.current = null
    }
    const n = ++ask.current
    setQuoting(true)
    const t = window.setTimeout(async () => {
      try {
        const res = await fetch("/api/physical/checkout/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          /* Paying on delivery is asked with it: the total then has the shop's fee in it, as the order will. */
          body: JSON.stringify({ shopId, items, couponCode: appliedCode, country: address.country, region: address.region, postalCode: postalForQuote, city: cityForQuote, deliveryOptionId: optionId, email, ...(byCash && config.cashOnDelivery ? { cashOnDelivery: true } : {}) }),
        })
        const data = await res.json().catch(() => ({}))
        if (n !== ask.current) return
        if (!res.ok) {
          setQuoteError(typeof data.error === "string" ? data.error : "Could not load your order.")
          setQuote(null)
        } else take(data as Quote)
      } catch {
        if (n === ask.current) setQuoteError("Check your connection and try again.")
      } finally {
        if (n === ask.current) setQuoting(false)
      }
    }, quote ? 200 : 0)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, shopId, appliedCode, address.country, address.region, postalForQuote, cityForQuote, optionId, byCash])

  /*
    STRIPE.JS BEFORE PAY, NOT AFTER. The payment step is Stripe's form inside
    this page, and it used to start fetching Stripe.js only once Pay had
    made the payment: the buyer waited for the file on top of the payment.
    It loads once the order is on screen and the page is idle, so the form
    mounts as soon as Pay answers. Never in the app's shell, which pays on
    Stripe's own page and must not run Stripe.js (../parts/stripe-loader).
  */
  const hasQuote = !!quote
  React.useEffect(() => {
    if (!hasQuote || isCapacitorShell()) return
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void }
    /* A file that fails to arrive is forgotten, so Pay asks for it afresh as it always did. */
    const warm = () => void getStripePromise().catch(() => resetStripePromise())
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(warm, { timeout: 3000 })
      return () => w.cancelIdleCallback?.(id)
    }
    const t = window.setTimeout(warm, 1200)
    return () => window.clearTimeout(t)
  }, [hasQuote])

  /* A checkout offer taken: into the order, and the cart's too when the cart is where it came from. The server prices it again. */
  const addSuggestion = (sg: Suggestion, v: { id: string; name: string; priceCents: number } | null) => {
    const variantId = sg.product.type === "physical" ? (v?.id ?? null) : null
    setItems((prev) => (prev ? [...prev.filter((x) => !(x.productId === sg.product.id && (x.variantId ?? null) === variantId)), { productId: sg.product.id, variantId, quantity: 1 }] : prev))
    if (fromCart && shopId) {
      try {
        const key = cartStorageKey(shopId)
        const lines = parseCart(window.localStorage.getItem(key))
        const line: CartLine = { productId: sg.product.id, variantId, title: sg.product.title, variantName: v && sg.product.variants.length > 1 ? v.name : null, priceCents: v?.priceCents ?? sg.product.priceCents, thumbnailUrl: sg.product.imageUrl, slug: sg.product.slug, digital: sg.product.type !== "physical", physical: sg.product.type === "physical", quantity: 1 }
        window.localStorage.setItem(key, serializeCart([...lines, line]))
      } catch {
        /* The page still has it. */
      }
    }
  }

  /* A change here is the cart's too, when the cart is where it came from. */
  const changeQty = (i: number, q: number) => changeItems((prev) => (q <= 0 ? prev.filter((_, j) => j !== i) : prev.map((it, j) => (j === i ? { ...it, quantity: Math.min(999, q) } : it))))
  /* Another option of the same product: the line changes (or joins that option's line), and the quote prices it all again. */
  const changeVariant = (i: number, variantId: string) => {
    const line = items?.[i]
    const to = line ? quote?.choices?.[line.productId]?.variants.find((v) => v.id === variantId) : undefined
    if (!line || !to || (line.variantId ?? null) === variantId) return
    changeItems(
      (prev) => {
        const target = prev.findIndex((x, j) => j !== i && x.productId === line.productId && x.variantId === variantId)
        if (target < 0) return prev.map((x, j) => (j === i ? { ...x, variantId } : x))
        return prev.flatMap((x, j) => (j === i ? [] : j === target ? [{ ...x, quantity: Math.min(999, x.quantity + line.quantity) }] : [x]))
      },
      { productId: line.productId, from: line.variantId ?? null, to: { variantId, variantName: to.name || null, priceCents: to.priceCents } },
    )
  }
  /* The buyer took the last line out here: back to the shop they came from, never an empty page of its own. */
  const emptiedHere = React.useRef(false)
  const changeItems = (change: (prev: LinkItem[]) => LinkItem[], swap?: { productId: string; from: string | null; to: { variantId: string; variantName: string | null; priceCents: number } }) => {
    if (items) {
      const next = change(items)
      if (next.length === 0) emptiedHere.current = true
      /* The new amounts at once (lib/checkout/optimistic-quote); the server's quote replaces them when it answers. */
      else if (!swap) setQuote((q) => (q ? (optimisticQuote(q, next) ?? q) : q))
    }
    setItems((prev) => {
      if (!prev) return prev
      const next = change(prev)
      if (fromCart && shopId) {
        try {
          const key = cartStorageKey(shopId)
          const lines = parseCart(window.localStorage.getItem(key))
          const kept: CartLine[] = []
          for (const was of lines) {
            const l = swap && was.productId === swap.productId && (was.variantId ?? null) === swap.from ? { ...was, variantId: swap.to.variantId, variantName: swap.to.variantName, priceCents: swap.to.priceCents } : was
            if (kept.some((k) => k.productId === l.productId && (k.variantId ?? null) === (l.variantId ?? null))) continue
            const match = next.find((x) => x.productId === l.productId && (x.variantId ?? null) === (l.variantId ?? null))
            if (match) kept.push({ ...l, quantity: match.quantity })
          }
          window.localStorage.setItem(key, serializeCart(kept))
        } catch {
          /* The page still has it. */
        }
      }
      return next
    })
  }

  const pay = async () => {
    if (!quote || !shopId || !items) return
    setPaying(true)
    setPayError(null)
    try {
      window.sessionStorage?.setItem("storelib.physical.contact", JSON.stringify({ email }))
    } catch {
      /* Not kept. */
    }
    try {
      const res = await fetch("/api/physical/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shopId,
          items,
          couponCode: appliedCode,
          email,
          name: address.name,
          phone: address.phone,
          address: quote.requiresShipping && mode === "ship" ? address : null,
          deliveryOptionId: optionId,
          buyerNote: note,
          emailOptIn: config.marketingOptIn ? emailOptIn : false,
          clientKey: clientKey.current,
          ...(cashOn ? { cashOnDelivery: true } : {}),
          returnUrl: backUrl ?? window.location.href,
          /* Stripe's form inside this page; Stripe's own page in the app's shell, where Stripe.js cannot run. */
          ...(isCapacitorShell() ? {} : { ui: "embedded" }),
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && typeof data.clientSecret === "string" && data.free !== true) {
        setPayment({ clientSecret: data.clientSecret })
        setPaying(false)
        /* The browser's Back from the payment step comes back to the form, as Change does. */
        try {
          window.history.pushState({ ...(window.history.state ?? {}), physicalStep: "payment" }, "")
        } catch {
          /* Back leaves the page, as before. */
        }
        window.scrollTo({ top: 0 })
        return
      }
      if (!res.ok || typeof data.url !== "string" || !data.url) {
        /* A free order still being placed by the last press keeps its key: pressing again finds it (round AY). */
        if (data.code !== "in_progress") clientKey.current = actionKey()
        setPayError({ message: typeof data.error === "string" ? data.error : "Could not start the payment.", field: typeof data.field === "string" ? data.field : null })
        setPaying(false)
        if (res.status === 409) setItems((x) => (x ? [...x] : x))
        return
      }
      if ((data.free === true || data.cod === true) && fromCart) {
        forgetCart(shopId)
      }
      window.location.href = data.url
    } catch {
      /* A cash order may have been placed without the answer arriving: the same key again finds it rather than placing a second. */
      /* A free order the same (round AY, lib/physical/checkout-server freeOrderOfKey): the same key finds the order it placed. */
      if (!cashOn && quote.totals.totalCents !== 0) clientKey.current = actionKey()
      setPayError({ message: "Could not reach the checkout. Check your connection and try again.", field: null })
      setPaying(false)
    }
  }

  /* Back from the payment step: this checkout lets go of its stock, and the next Pay is a new one. */
  const change = async () => {
    setChanging(true)
    const key = clientKey.current
    clientKey.current = actionKey()
    await fetch("/api/physical/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "abandon", shopId, clientKey: key }) }).catch(() => null)
    setPayment(null)
    setChanging(false)
  }

  React.useEffect(() => {
    if (!payment) return
    const back = () => void change()
    window.addEventListener("popstate", back)
    return () => window.removeEventListener("popstate", back)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payment])

  const missing = (() => {
    if (needsSignIn || needsConfirm) return "account"
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return "email"
    if (!quote?.requiresShipping) return null
    const nameOk = config.nameFields === "first_and_last" ? !!first.trim() && !!last.trim() : !!address.name.trim()
    if (mode === "pickup") return !nameOk ? "name" : config.phone === "required" && !address.phone.trim() ? "phone" : !optionId ? "delivery" : null
    if (!address.country) return "country"
    if (!nameOk) return "name"
    if (config.company === "required" && !address.company.trim()) return "company"
    if (!address.line1.trim()) return "line1"
    if (config.address2 === "required" && !address.line2.trim()) return "line2"
    if (!address.city.trim()) return "city"
    if (addressFormat(address.country).region?.required && !address.region.trim()) return "region"
    if (config.phone === "required" && !address.phone.trim()) return "phone"
    if (addressFormat(address.country).postal.required && !address.postalCode.trim()) return "postalCode"
    if (!optionId) return "delivery"
    return null
  })()
  /*
    WHAT PAY IS WAITING FOR, SAID UNDER IT (round 37). Pay stayed grey with
    no word when one field was empty, most often the state: Safari's
    autofill fills the street and the ZIP code and leaves a select alone,
    so a buyer saw a full address and a button that did nothing. Only the
    delivery method was ever named.
  */
  /* "ZIP code" and "CEP" keep their capitals, "State" reads "state" (as lib/markets/checkout-words lowerLabel, without its word lists in this page). */
  const lowerLabel = (label: string) => (/^[A-Z]{2}/.test(label) ? label : label.charAt(0).toLowerCase() + label.slice(1))
  const regionWord = lowerLabel(addressFormat(address.country).region?.label ?? "state")
  const missingHint = !quote
    ? null
    : ({
        email: "Enter your email to continue.",
        country: "Choose your country to continue.",
        name: "Enter your name to continue.",
        company: "Enter the company name to continue.",
        line1: "Enter your street address to continue.",
        line2: "Enter the apartment, suite or unit to continue.",
        city: "Enter your city to continue.",
        region: `Choose your ${regionWord} to continue.`,
        phone: "Enter a phone number to continue.",
        postalCode: `Enter your ${lowerLabel(addressFormat(address.country).postal.label)} to continue.`,
      } as Record<string, string>)[missing ?? ""] ?? null
  const canPay = !!quote && quote.lines.length > 0 && quote.stockIssues.length === 0 && !missing && !paying && !quoting
  /* Offered when the shop takes cash, everything ships or is picked up, and there is something to pay (codRefusal says the same on the server). */
  const cashOffered =
    config.cashOnDelivery &&
    !!quote?.requiresShipping &&
    !!quote &&
    quote.lines.length > 0 &&
    quote.lines.every((l) => l.type === "physical") &&
    (quote.totals.totalCents ?? 0) > 0 &&
    /* Only to the countries the shop takes cash in; a pickup is paid where it is picked up. */
    (mode === "pickup" || codCountryAllowed(config.codCountries, address.country))
  const cashOn = cashOffered && byCash

  const t = quote?.totals
  const summary = quote ? (
    <div className="space-y-4">
      <ul className="space-y-3">
        {quote.lines.map((l, i) => {
          const idx = items?.findIndex((x) => x.productId === l.productId && (x.variantId ?? null) === (l.variantId ?? null)) ?? i
          return (
            <li key={`${l.productId}:${l.variantId}:${i}`} className="flex items-start gap-3">
              <div className="relative shrink-0">
                <ProductImg src={l.imageUrl} className="h-16 w-16 rounded-[8px] border border-black/[0.1] bg-white object-cover" />
                <span data-qty-badge="" className="absolute -right-2 -top-2 grid h-[22px] min-w-[22px] place-items-center rounded-full bg-[#1a1a1a] px-1.5 text-[12px] font-semibold tabular-nums text-white">{l.quantity}</span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-medium text-[#1a1a2e]">{l.title}</p>
                {/* The buyer's answers for this line (an engraving, a photo: lib/products/personalization, lib/cart-uploads); each set of answers is a line of its own. */}
                <CartLineProperties properties={(l as { properties?: Record<string, string> }).properties} className="mt-0.5 space-y-0.5 text-[12.5px] leading-5 text-[#4b5563]" />
                <VariantEdit
                  choices={quote.choices?.[l.productId]}
                  currentId={l.variantId}
                  currentName={l.variantName}
                  title={l.title}
                  busy={quoting}
                  editable={idx >= 0 && !paying}
                  onChange={(v) => changeVariant(idx, v)}
                />
                {l.type === "physical" && idx >= 0 ? (
                  <div className="mt-1.5 inline-flex h-8 items-center rounded-lg border border-[#e5e7eb]">
                    <button type="button" aria-label="Fewer" onClick={() => changeQty(idx, l.quantity - 1)} className="grid h-8 w-8 place-items-center text-[#4b5563]">
                      {l.quantity <= 1 ? <Trash2 className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}
                    </button>
                    <span className="w-6 text-center text-[13px] tabular-nums">{l.quantity}</span>
                    <button type="button" aria-label="More" onClick={() => changeQty(idx, l.quantity + 1)} className="grid h-8 w-8 place-items-center text-[#4b5563]">
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : null}
              </div>
              <div className="shrink-0 text-right">
                <p className="text-[14px] font-medium tabular-nums text-[#1a1a2e]">{money(l.unitCents * l.quantity - l.discountCents)}</p>
                {l.discountCents > 0 ? <p className="text-[12px] tabular-nums text-[#9ca3af] line-through">{money(l.unitCents * l.quantity)}</p> : null}
              </div>
            </li>
          )
        })}
      </ul>

      <CheckoutSuggestions suggestions={quote.suggestions ?? []} onAdd={addSuggestion} busy={quoting} money={money} />

      <div className="border-t border-[#e5e7eb] pt-4">
        {appliedCode && quote.coupon ? (
          <div className="flex items-center justify-between rounded-lg bg-[#f3f4f6] px-3 py-2 text-[13.5px]">
            <span className="flex items-center gap-2 font-medium text-[#1a1a2e]">
              <Tag className="h-4 w-4" />
              {quote.coupon.code}
              <span className="font-normal text-[#6b7280]">{quote.coupon.label}</span>
            </span>
            <button type="button" className="text-[13px] font-medium text-[#6b7280] underline underline-offset-2" onClick={() => setAppliedCode(null)}>
              Remove
            </button>
          </div>
        ) : codeOpen ? (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (code.trim()) setAppliedCode(code.trim())
            }}
          >
            <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Discount code" className={INPUT} autoCapitalize="characters" />
            <button type="submit" className="h-12 shrink-0 rounded-[10px] border border-[#d9dce1] px-4 text-[14px] font-medium text-[#1a1a2e] hover:bg-[#f7f7f8]">
              Apply
            </button>
          </form>
        ) : (
          <button type="button" className="text-[14px] font-medium text-[#1a1a2e] underline underline-offset-4" onClick={() => setCodeOpen(true)}>
            Add a discount code
          </button>
        )}
        {quote.couponError ? <p className="mt-2 text-[13px] text-[#b42318]">{quote.couponError}</p> : null}
      </div>

      {t ? (
        <dl className="space-y-2 border-t border-[#e5e7eb] pt-4 text-[14px]">
          <div className="flex justify-between">
            <dt className="text-[#4b5563]">Subtotal</dt>
            <dd className="tabular-nums text-[#1a1a2e]">{money(t.itemsSubtotalCents)}</dd>
          </div>
          {/* The offers, then the code's part of the discount: the rows add up to the total (lib/checkout/summary-rows). */}
          {summaryRows(quote).offers.map((o) => (
            <div key={o.title} className="flex justify-between" data-offer-saving="">
              <dt className="truncate text-[#4b5563]">{o.title}</dt>
              <dd className="shrink-0 tabular-nums text-[#166534]">-{money(o.cents)}</dd>
            </div>
          ))}
          {summaryRows(quote).discount > 0 ? (
            <div className="flex justify-between">
              <dt className="text-[#4b5563]">Discount</dt>
              <dd className="tabular-nums text-[#166534]">-{money(summaryRows(quote).discount)}</dd>
            </div>
          ) : null}
          {quote.requiresShipping ? (
            <div className="flex justify-between">
              <dt className="flex items-center gap-1.5 text-[#4b5563]">
                {mode === "pickup" ? "Pickup" : "Shipping"}
                {mode === "pickup" ? null : <InfoTip text="The cost depends on your address and the delivery method you choose." />}
              </dt>
              <dd className="tabular-nums text-[#1a1a2e]">{mode === "pickup" ? "Free" : !optionId ? (quote.delivery.needsRegion ? `Choose your ${(addressFormat(address.country).region?.label ?? "state").toLowerCase()}` : address.country && !quote.delivery.needsAddress ? "Not available" : "Enter your address") : t.shippingCents - t.shippingDiscountCents === 0 ? "Free" : money(t.shippingCents - t.shippingDiscountCents)}</dd>
            </div>
          ) : null}
          {(t.codFeeCents ?? 0) > 0 ? (
            <div className="flex justify-between" data-cod-fee="">
              <dt className="text-[#4b5563]">Cash on delivery fee</dt>
              <dd className="tabular-nums text-[#1a1a2e]">{money(t.codFeeCents ?? 0)}</dd>
            </div>
          ) : null}
          {t.taxCents > 0 ? (
            <div className="flex justify-between">
              <dt className="text-[#4b5563]">{t.taxIncluded ? includedTaxLabel(t.taxLabel) : t.taxLabel || "Tax"}</dt>
              <dd className="tabular-nums text-[#1a1a2e]">{money(t.taxCents)}</dd>
            </div>
          ) : null}
          <div className="flex items-baseline justify-between border-t border-[#e5e7eb] pt-3">
            <dt className="text-[16px] font-semibold text-[#1a1a2e]">Total</dt>
            <dd className="text-[20px] font-bold tabular-nums text-[#1a1a2e]">
              {/* The code before the amount, as Shopify writes it ("USD $51.84"); a currency written by its code already ("RON 51.84") is not named twice. */}
              {money(t.totalCents).includes(currency.toUpperCase()) ? null : <span className="mr-1.5 text-[12px] font-medium text-[#6b7280]">{currency.toUpperCase()}</span>}
              {money(t.totalCents)}
            </dd>
          </div>
        </dl>
      ) : null}
    </div>
  ) : null

  const field = (key: keyof typeof address, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="relative block">
      <input
        {...props}
        value={address[key]}
        placeholder={label}
        aria-label={label}
        aria-invalid={payError?.field === key || undefined}
        onChange={(e) => setAddress((a) => ({ ...a, [key]: e.target.value }))}
        className={FLOAT_INPUT}
      />
      <span aria-hidden className={FLOAT_LABEL}>{label}</span>
    </label>
  )

  /* The phone with its country's code in front, the same field as the website checkout (../parts/phone-input), as tall as this form's fields. */
  const phoneField = (
    <CheckoutPhone
      id="physical-phone"
      value={address.phone}
      country={address.country}
      invalid={payError?.field === "phone"}
      placeholder={config.phone === "required" ? "Phone" : "Phone (optional)"}
      label={config.phone === "required" ? "Phone" : "Phone (optional)"}
      className="h-[52px] rounded-[10px]"
      onChange={(v) => setAddress((a) => ({ ...a, phone: v.slice(0, 40) }))}
    />
  )

  /* One full name, or first and last apart, as Settings › Checkout asks. */
  const nameFields = (purpose?: string) =>
    config.nameFields === "first_and_last" ? (
      <div className="grid grid-cols-2 gap-3">
        <label className="relative block">
          <input value={first} onChange={(e) => setFirst(e.target.value)} placeholder="First name" aria-label="First name" autoComplete="given-name" aria-invalid={payError?.field === "name" || undefined} className={FLOAT_INPUT} />
          <span aria-hidden className={FLOAT_LABEL}>First name</span>
        </label>
        <label className="relative block">
          <input value={last} onChange={(e) => setLast(e.target.value)} placeholder="Last name" aria-label="Last name" autoComplete="family-name" aria-invalid={payError?.field === "name" || undefined} className={FLOAT_INPUT} />
          <span aria-hidden className={FLOAT_LABEL}>Last name</span>
        </label>
      </div>
    ) : (
      field("name", purpose ? `Full name, ${purpose}` : "Full name", { autoComplete: "name" })
    )

  if (items !== null && items.length === 0 && emptiedHere.current && (backUrl || shopUrl)) return <LeaveTo to={(backUrl ?? shopUrl) as string} />
  if (items !== null && (items.length === 0 || !shopId)) {
    return (
      <div className="min-h-dvh bg-[#f8f9fa]">
        <ShopBar brand={bar} backTo={backUrl} shopUrl={shopUrl} />
        <main className="flex min-h-[70vh] flex-col items-center justify-center px-6 text-center">
          <ShoppingBag className="h-8 w-8 text-[#c4c8cf]" strokeWidth={1.5} />
          <h1 className="mt-3 text-[22px] font-semibold text-[#1a1a2e]">Your cart is empty</h1>
          {backUrl || shopUrl ? (
            <a href={shopUrl ?? backUrl ?? "/"} className="mt-3 text-[15px] font-medium text-[#1a1a2e] underline underline-offset-4">
              Continue shopping
            </a>
          ) : null}
        </main>
      </div>
    )
  }

  /* The payment step: where it is going and how, Change, and Stripe's form with the order as the server priced it. */
  if (payment) {
    const shipTo = quote?.requiresShipping
      ? mode === "pickup"
        ? (quote.pickups ?? []).find((p) => p.id === optionId)?.name ?? "Pickup"
        : [address.line1, address.city, address.country ? countryName(address.country) : ""].filter(Boolean).join(", ")
      : null
    const method = quote?.requiresShipping && mode === "ship" ? quote.delivery.options.find((o) => o.id === optionId)?.name ?? null : null
    return (
      <div className="min-h-dvh bg-white" data-physical-step="payment">
        <ShopBar brand={bar} backTo={backUrl} shopUrl={shopUrl} />
        <div className="mx-auto max-w-[1120px] px-4 pt-5 sm:px-7 lg:px-[60px]">
          <div className="flex items-start gap-3 rounded-xl border border-[#e5e7eb] px-4 py-3 text-[13.5px] leading-[20px]" data-payment-recap="">
            <dl className="min-w-0 flex-1 space-y-1">
              <div className="flex gap-3">
                <dt className="w-16 shrink-0 text-[#6b7280]">Contact</dt>
                <dd className="min-w-0 truncate text-[#1a1a2e]">{email}</dd>
              </div>
              {shipTo ? (
                <div className="flex gap-3">
                  <dt className="w-16 shrink-0 text-[#6b7280]">{mode === "pickup" ? "Pickup" : "Ship to"}</dt>
                  <dd className="min-w-0 truncate text-[#1a1a2e]">{shipTo}</dd>
                </div>
              ) : null}
              {method ? (
                <div className="flex gap-3">
                  <dt className="w-16 shrink-0 text-[#6b7280]">Method</dt>
                  <dd className="min-w-0 truncate text-[#1a1a2e]">{method}</dd>
                </div>
              ) : null}
            </dl>
            <button type="button" onClick={() => (window.history.state?.physicalStep === "payment" ? backThen(() => void change()) : void change())} disabled={changing} className="shrink-0 text-[13.5px] font-medium text-[#1a1a2e] underline underline-offset-4 disabled:opacity-50">
              Change
            </button>
          </div>
        </div>
        <div className="checkout-enter mx-auto min-h-[560px] max-w-[1120px] pb-[max(2rem,env(safe-area-inset-bottom))] pt-2 sm:pt-4">
          <EmbeddedCheckoutProvider key={payment.clientSecret} stripe={getStripePromise()} options={{ clientSecret: payment.clientSecret }}>
            <EmbeddedCheckout className="physical-embedded-checkout" />
          </EmbeddedCheckoutProvider>
        </div>
      </div>
    )
  }

  return (
    <CheckoutAccent>
    <div data-page="checkout" data-physical-checkout="" className="flex min-h-dvh flex-col bg-white">
      <ShopBar brand={bar} backTo={backUrl} shopUrl={shopUrl} />

      {/* Round 78: the shared page (components/checkout/parts/frame): the form at the left, the order on grey at the right; on a phone the order folds under Show order summary. */}
      <CheckoutSplit summary={quote ? summary : <div className="h-[260px] animate-pulse rounded-[8px] bg-black/[0.04]" />} total={t ? money(t.totalCents) : ""}>
          <div className="space-y-8">
            {needsSignIn ? (
              <div className="rounded-xl border border-[#d9dce1] bg-[#f8f9fa] px-4 py-4" data-checkout-account="sign-in">
                <p className="text-[15px] font-semibold text-[#1a1a2e]">Sign in to check out</p>
                <p className="mt-1 text-[13.5px] leading-[20px] text-[#4b5563]">{shopName} asks for an account before an order, so you can follow it and find it again.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <a href={`/login?next=${encodeURIComponent(here)}`} className="inline-flex h-10 items-center rounded-[10px] bg-[#1a1a2e] px-4 text-[14px] font-medium text-white">
                    Sign in
                  </a>
                  <a href={`/signup?next=${encodeURIComponent(here)}`} className="inline-flex h-10 items-center rounded-[10px] border border-[#d9dce1] bg-white px-4 text-[14px] font-medium text-[#1a1a2e]">
                    Create an account
                  </a>
                </div>
              </div>
            ) : needsConfirm ? (
              <div className="rounded-xl border border-[#fde68a] bg-[#fffbeb] px-4 py-3.5 text-[14px] text-[#92400e]" data-checkout-account="confirm">
                Confirm your email address to place an order. Open the link we sent when you signed up, then come back to this page.
              </div>
            ) : null}
            {quoteError ? <p className="rounded-xl border border-[#fecaca] bg-[#fef2f2] px-3.5 py-2.5 text-[14px] text-[#991b1b]">{quoteError}</p> : null}
            {quote?.dropped.length ? <p className="rounded-xl border border-[#fde68a] bg-[#fffbeb] px-3.5 py-2.5 text-[14px] text-[#92400e]">Not included: {quote.dropped.join(", ")}.</p> : null}
            {quote?.stockIssues.length ? (
              <div className="rounded-xl border border-[#fecaca] bg-[#fef2f2] px-3.5 py-2.5 text-[14px] text-[#991b1b]">
                {quote.stockIssues.map((s) => (
                  <p key={`${s.productId}:${s.variantId}`}>{s.available > 0 ? `${s.title}: only ${s.available} left. Lower the quantity to continue.` : `${s.title} is sold out. Remove it to continue.`}</p>
                ))}
              </div>
            ) : null}

            <div className="space-y-3">
              <h2 className="text-[20px] font-semibold tracking-[-0.01em] text-[#1a1a2e]">Contact</h2>
              {/* Round 80: what the address is for sits behind the question mark at the field's edge, as Shopify's does, not in a line under it. */}
              <div className="relative">
                <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" inputMode="email" autoComplete="email" placeholder="Email" aria-label="Email" aria-invalid={payError?.field === "email" || undefined} className={FLOAT_INPUT} style={{ paddingRight: 40 }} />
                <span aria-hidden className={cn(FLOAT_LABEL, "right-10")}>Email</span>
                <InfoTip text="Your receipt and shipping updates go here." className="absolute right-[14px] top-4" />
              </div>
              {config.marketingOptIn ? (
                <div data-checkout-news="">
                  <CheckRow id="physical-news" checked={emailOptIn} onChange={setEmailOptIn}>
                    Email me with news and offers
                  </CheckRow>
                </div>
              ) : null}
            </div>

            {quote?.requiresShipping && (quote.pickups?.length ?? 0) > 0 ? (
              <div className="space-y-3">
                <h2 className="text-[20px] font-semibold tracking-[-0.01em] text-[#1a1a2e]">How do you want it?</h2>
                <div role="radiogroup" aria-label="Delivery or pickup" className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: "ship", label: "Ship", icon: Truck },
                      { id: "pickup", label: "Pick up", icon: MapPin },
                    ] as const
                  ).map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      role="radio"
                      aria-checked={mode === o.id}
                      onClick={() => {
                        setMode(o.id)
                        setOptionId(o.id === "pickup" ? (quote.pickups?.[0]?.id ?? null) : null)
                      }}
                      data-option-card=""
                      data-selected={mode === o.id ? "" : undefined}
                      className={optionCard(mode === o.id, cn("flex h-14 items-center justify-center gap-2 text-[15px] font-medium", mode === o.id ? "text-[#1a1a2e]" : "text-[#4b5563]"))}
                    >
                      <o.icon className="h-4 w-4" />
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {quote?.requiresShipping && mode === "pickup" ? (
              <div className="space-y-3" data-pickup="">
                <h2 className="text-[20px] font-semibold tracking-[-0.01em] text-[#1a1a2e]">Pickup point</h2>
                <div className="space-y-2">
                  {(quote.pickups ?? []).map((p) => (
                    <label key={p.id} data-option-card="" data-selected={optionId === p.id ? "" : undefined} className={optionCard(optionId === p.id, "flex min-h-14 cursor-pointer items-start gap-3 px-3.5 py-3.5")}>
                      <input type="radio" name="pickup" checked={optionId === p.id} onChange={() => setOptionId(p.id)} className="mt-1 h-4 w-4 accent-[var(--ck-accent,#2563eb)]" />
                      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                        <span className="block text-[14px] font-medium text-[#1a1a2e]">{p.name}</span>
                        <span className="block text-[13px] leading-[19px] text-[#6b7280]">{p.address.join(", ")}</span>
                        {p.ready ? <span className="mt-0.5 block text-[13px] text-[#166534]">{p.ready}</span> : null}
                        {optionId === p.id && p.instructions ? <span className="mt-1.5 block whitespace-pre-line rounded-lg bg-white px-2.5 py-2 text-[13px] leading-[19px] text-[#4b5563]">{p.instructions}</span> : null}
                      </span>
                      <span className="text-[14px] font-medium text-[#1a1a2e]">Free</span>
                    </label>
                  ))}
                </div>
                {nameFields("for the pickup")}
                {config.phone !== "off" ? phoneField : null}
                <p className="text-[12.5px] text-[#6b7280]">We'll email you when your order is ready to pick up.</p>
              </div>
            ) : null}

            {quote?.requiresShipping !== false && mode === "ship" ? (
              <div className="space-y-3">
                <h2 className="text-[20px] font-semibold tracking-[-0.01em] text-[#1a1a2e]">Delivery</h2>
                <label className="block">
                  <div className="relative">
                    <select value={address.country} data-empty={!address.country} aria-label="Country/region" onChange={(e) => setAddress((a) => ({ ...a, country: e.target.value, region: "" }))} autoComplete="country" aria-invalid={payError?.field === "country" || undefined} className={FLOAT_SELECT}>
                      <option value="">Country/region</option>
                      {COUNTRIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <span aria-hidden data-empty={!address.country} className={FLOAT_SELECT_LABEL}>Country/region</span>
                    <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#707070]" />
                  </div>
                </label>
                {nameFields()}
                {config.company !== "off" ? field("company", config.company === "required" ? "Company" : "Company (optional)", { autoComplete: "organization" }) : null}
                {field("line1", "Address", { autoComplete: "address-line1" })}
                {config.address2 !== "off" ? field("line2", config.address2 === "required" ? "Apartment" : "Apartment (optional)", { autoComplete: "address-line2" }) : null}
                {/* The country's own words and fields (lib/address/format): no state where nobody writes one, a ZIP code in the US, a Postcode in the UK. */}
                <div className={cn("grid gap-3", addressFormat(address.country).region ? "grid-cols-2 sm:grid-cols-3 [&>*:first-child]:col-span-2 sm:[&>*:first-child]:col-span-1" : "grid-cols-2")}>
                  {field("city", "City", { autoComplete: "address-level2" })}
                  {!addressFormat(address.country).region ? null : regionsOf(address.country).length ? (
                    <label className="block">
                      <div className="relative">
                        <select value={address.region} data-empty={!address.region} aria-label={addressFormat(address.country).region?.label} onChange={(e) => setAddress((a) => ({ ...a, region: e.target.value }))} autoComplete="address-level1" aria-invalid={payError?.field === "region" || undefined} className={FLOAT_SELECT}>
                          <option value="">{addressFormat(address.country).region?.label}</option>
                          {regionsOf(address.country).map((r) => (
                            <option key={r.code} value={r.code}>
                              {r.name}
                            </option>
                          ))}
                        </select>
                        <span aria-hidden data-empty={!address.region} className={FLOAT_SELECT_LABEL}>{addressFormat(address.country).region?.label}</span>
                        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#707070]" />
                      </div>
                    </label>
                  ) : (
                    field("region", addressFormat(address.country).region?.required ? addressFormat(address.country).region!.label : `${addressFormat(address.country).region?.label ?? "Region"} (optional)`, { autoComplete: "address-level1" })
                  )}
                  {field("postalCode", addressFormat(address.country || "US").postal.required ? addressFormat(address.country || "US").postal.label : `${addressFormat(address.country).postal.label} (optional)`, { autoComplete: "postal-code" })}
                </div>
                {config.phone !== "off" ? phoneField : null}
              </div>
            ) : null}

            {quote?.requiresShipping && mode === "ship" ? (
              <div className="space-y-3">
                <h2 className="text-[20px] font-semibold tracking-[-0.01em] text-[#1a1a2e]">Shipping method</h2>
                {quote.delivery.needsCountry ? (
                  <p className="rounded-xl bg-[#f3f4f6] px-3.5 py-3 text-[14px] text-[#6b7280]">Choose your country to see delivery options.</p>
                ) : quote.delivery.needsRegion ? (
                  /* The shop ships to some states of this country only: which one decides, so it is asked for, not refused. */
                  <p className="rounded-xl bg-[#f3f4f6] px-3.5 py-3 text-[14px] text-[#6b7280]" data-needs-region="">Choose your {(addressFormat(address.country).region?.label ?? "state").toLowerCase()} to see delivery options.</p>
                ) : quote.delivery.needsAddress ? (
                  /* Priced by the shop's carrier once the postal code and city are in (round 37): asked for, never "isn't available". */
                  <p className="rounded-xl bg-[#f3f4f6] px-3.5 py-3 text-[14px] text-[#6b7280]" data-needs-address="">Enter your address to see delivery options.</p>
                ) : !quote.delivery.ok || quote.delivery.options.length === 0 ? (
                  <div className="rounded-xl border border-[#fecaca] bg-[#fef2f2] px-3.5 py-3 text-[14px] text-[#991b1b]" data-no-shipping="">
                    <p className="font-medium">Shipping isn't available to {address.country ? countryName(address.country) : "this address"}.</p>
                    {/* The server names what can't come and what to do (lib/physical/rates unshippableMessage); its own words stand alone. */}
                    <p className="mt-0.5 text-[13.5px]">{!quote.delivery.ok && quote.delivery.error ? quote.delivery.error : `This shop doesn't ship there yet. ${(quote.pickups?.length ?? 0) > 0 ? "You can choose Pick up above instead." : "Try another address, or contact the shop."}`}</p>
                  </div>
                ) : (
                  <div className="space-y-2" data-shipping-methods="">
                    {quote.delivery.options.map((o) => (
                      <label key={o.id} data-option-card="" data-selected={optionId === o.id ? "" : undefined} className={optionCard(optionId === o.id, "flex min-h-14 cursor-pointer items-center gap-3 px-3.5 py-3.5")}>
                        <input type="radio" name="delivery" checked={optionId === o.id} onChange={() => setOptionId(o.id)} className="h-4 w-4 accent-[var(--ck-accent,#2563eb)]" />
                        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                          <span className="block text-[14px] font-medium text-[#1a1a2e]">{o.name}</span>
                          {o.estimate ? <span className="block text-[13px] text-[#6b7280]">{o.estimate}</span> : null}
                        </span>
                        {/* A free shipping code: every method is free, and what it would have cost is shown struck through. */}
                        {quote.coupon?.freeShipping && o.priceCents > 0 ? (
                          <span className="text-right text-[14px] font-medium tabular-nums text-[#1a1a2e]">
                            <s className="mr-1.5 font-normal text-[#6b7280]">{money(o.priceCents)}</s>Free
                          </span>
                        ) : (
                          <span className="text-[14px] font-medium tabular-nums text-[#1a1a2e]">{o.priceCents === 0 ? "Free" : money(o.priceCents)}</span>
                        )}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            ) : null}

            <details className="group">
              <summary className="cursor-pointer list-none text-[14px] font-medium text-[#1a1a2e] underline underline-offset-4">Add a note for the shop</summary>
              <textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 1000))} rows={3} className="mt-2 w-full rounded-[10px] border border-[#d9dce1] px-3.5 py-2.5 text-[15px] outline-none focus:border-[#1a1a2e]" placeholder="Gift wrap, delivery instructions..." />
            </details>

            {cashOffered ? (
              <div>
                <h2 className="mb-3 text-[19px] font-semibold text-[#1a1a2e]">Payment</h2>
                {/* One row each on a phone, as the shipping methods are; side by side where both names fit. */}
                <div role="radiogroup" aria-label="How to pay" data-pay-choice="" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {([
                    [false, "Card"],
                    [true, "Cash on delivery"],
                  ] as const).map(([value, label]) => (
                    <button
                      key={label}
                      type="button"
                      role="radio"
                      aria-checked={byCash === value}
                      data-pay-cash={value ? "" : undefined}
                      disabled={paying}
                      onClick={() => {
                        setByCash(value)
                        setPayError(null)
                      }}
                      className={cn(
                        "flex h-12 items-center gap-2.5 rounded-[10px] border bg-white px-3.5 text-left text-[15px] font-medium text-[#1a1a2e] transition-colors disabled:cursor-not-allowed",
                        byCash === value ? "border-[#1a1a2e]" : "border-[#d9dce1] hover:border-[#c4c8cf]",
                      )}
                    >
                      <span aria-hidden className={cn("grid h-4 w-4 shrink-0 place-items-center rounded-full border", byCash === value ? "border-[#1a1a2e]" : "border-[#c9ccd2]")}>
                        {byCash === value ? <span className="h-2 w-2 rounded-full bg-[#1a1a2e]" /> : null}
                      </span>
                      <span className="min-w-0">{label}</span>
                    </button>
                  ))}
                </div>
                {cashOn && t ? (
                  <div data-cash-note="" className="mt-2 space-y-1 text-[13.5px] leading-5 text-[#4b5563]">
                    <p>{mode === "pickup" ? `Pay ${money(t.totalCents)} in cash when you pick it up.` : `Pay ${money(t.totalCents)} in cash when it's delivered.`}</p>
                    {/* The shop's own words for it (Settings › Checkout), as the order email repeats them. */}
                    {config.codInstructions ? <p data-cash-instructions="">{config.codInstructions}</p> : null}
                  </div>
                ) : !cashOn && config.cashOnDelivery && (t?.codFeeCents ?? 0) === 0 && config.codFeeCents > 0 && cashOffered ? (
                  <p className="mt-2 text-[13.5px] leading-5 text-[#4b5563]">{`Cash on delivery adds a fee of ${money(config.codFeeCents)}.`}</p>
                ) : null}
              </div>
            ) : null}

            {payError ? <p role="alert" className="rounded-xl border border-[#fecaca] bg-[#fef2f2] px-3.5 py-2.5 text-[14px] text-[#991b1b]">{payError.message}</p> : null}

            <button type="button" onClick={pay} disabled={!canPay} data-pay="" className="flex h-16 w-full items-center justify-center gap-2 rounded-[8px] bg-[var(--ck-accent,#2563eb)] text-[17px] font-semibold text-white transition-[filter,opacity] hover:brightness-[0.93] active:brightness-[0.86] disabled:cursor-not-allowed disabled:opacity-50">
              <Lock className="h-4 w-4" />
              {paying ? (cashOn ? "Placing order" : "Opening payment") : cashOn || (t && t.totalCents === 0) ? "Place order" : "Continue to payment"}
            </button>
            <p className="text-center text-[12.5px] leading-[18px] text-[#6b7280]">
              {missing === "delivery" && quote?.requiresShipping ? (mode === "pickup" ? "Choose a pickup point to continue. " : "Choose a shipping method to continue. ") : missingHint ? `${missingHint} ` : ""}
              {cashOn ? "Nothing is charged now. The shop collects the cash." : "Payment is taken securely by Stripe. Stock is held for you while you pay."}
            </p>
          </div>
      </CheckoutSplit>
    </div>
    </CheckoutAccent>
  )
}

/** Back to the shop at once, with the page's own grey while it goes. */
function LeaveTo({ to }: { to: string }) {
  React.useEffect(() => {
    window.location.replace(to)
  }, [to])
  return <div aria-busy className="min-h-dvh bg-[#f8f9fa]" data-checkout-leaving="" />
}
