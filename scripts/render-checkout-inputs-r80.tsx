/**
 * Round 80's fields for scripts/check-checkout-inputs-r80.mjs, drawn by their
 * real components:
 *
 *   ?which=product   Storelib's own checkout (checkout-client.tsx), a paid
 *                    download, Stripe stood in for as round 78's probe does
 *   ?which=parts     the shared pieces on one page: Email with its question
 *                    mark at the very top (no room above it, so the bubble
 *                    goes under), a Country/region select with a value and
 *                    an empty one, the native card form (the security code's
 *                    question mark), a ticked box, and an order panel that
 *                    clips its content (overflow: hidden) with Shipping and
 *                    its question mark at the panel's right edge
 */
import React from "react"
import { createRoot } from "react-dom/client"
import { ChevronDown } from "lucide-react"
import CheckoutPageClient from "@/app/(storelib)/checkout/checkout-client"
import { NativeCardFields, EMPTY_CARD, type NativeCard } from "@/app/(storelib)/checkout/parts/native-card"
import { CheckRow, CheckoutAccent, Field, TextInput, inputClass } from "@/components/checkout/parts/ui"
import { InfoTip } from "@/components/checkout/parts/info-tip"
import { checkoutConfig } from "@/lib/store/checkout-config"
import { cn } from "@/lib/utils"

const which = new URLSearchParams(location.search).get("which") || "parts"

function Parts() {
  const [email, setEmail] = React.useState("")
  const [card, setCard] = React.useState<NativeCard>(EMPTY_CARD)
  const [country, setCountry] = React.useState("RO")
  const [region, setRegion] = React.useState("")
  const [news, setNews] = React.useState(true)
  const select = (id: string, label: string, value: string, set: (v: string) => void, options: [string, string][]) => (
    <Field id={id} label={label}>
      <select id={id} value={value} data-empty={value ? undefined : ""} onChange={(e) => set(e.target.value)} className={cn(inputClass, "cursor-pointer appearance-none pr-9")}>
        <option value="">{label}</option>
        {options.map(([code, name]) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden className="ck-chevron" />
    </Field>
  )
  return (
    <CheckoutAccent>
      <main className="mx-auto max-w-[520px] px-5 pb-10 pt-1">
        <div className="space-y-3.5">
          <Field id="probe-email" label="Email" tip="Your receipt and order updates go here.">
            <TextInput id="probe-email" type="email" inputMode="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <CheckRow id="probe-news" checked={news} onChange={setNews}>
            Email me with news and offers
          </CheckRow>
          {select("probe-country", "Country/Region", country, setCountry, [["RO", "Romania"], ["DE", "Germany"], ["US", "United States"]])}
          {select("probe-region", "County", region, setRegion, [["B", "Bucharest"], ["CJ", "Cluj"]])}
          <Field id="probe-address" label="Address">
            <TextInput id="probe-address" autoComplete="address-line1" placeholder="Address" />
          </Field>
          <div data-probe-card="">
            <NativeCardFields value={card} onChange={setCard} />
          </div>
        </div>
        <div data-probe-clip="" className="mt-8 h-[60px] overflow-hidden rounded-[10px] bg-[#f5f5f5] px-4 py-3">
          <dl className="text-[14px]">
            <div className="flex justify-between gap-4">
              <dd className="tabular-nums text-[#6b7280]">$4.99</dd>
              <dt className="flex items-center gap-1.5 text-[#6b7280]">
                Shipping
                <InfoTip text="The cost depends on your address and the delivery method you choose." />
              </dt>
            </div>
          </dl>
        </div>
      </main>
    </CheckoutAccent>
  )
}

function plain(width: number, height: number, color: string): string {
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext("2d")!
  ctx.fillStyle = color
  ctx.fillRect(0, 0, width, height)
  return canvas.toDataURL("image/png")
}

const root = createRoot(document.getElementById("app")!)
if (which === "product") {
  root.render(
    <CheckoutPageClient
      product={{
        id: "2bfe1ed7-0769-4ff0-a4a4-efb90f13e897",
        title: "Linen overshirt pattern",
        slug: "linen-overshirt-pattern",
        description: null,
        price_cents: 2900,
        thumbnail_url: plain(240, 240, "#c8b8a6"),
        type: "digital",
      }}
      creator={{ id: "c1", name: "Luca Dragoste", avatar_url: null, username: "lucadragoste" }}
      userEmail={null}
      isLoggedIn={false}
      checkoutConfig={checkoutConfig({ marketingOptIn: true })}
    />,
  )
} else {
  root.render(<Parts />)
}
