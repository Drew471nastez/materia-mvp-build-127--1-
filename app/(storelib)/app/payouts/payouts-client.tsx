"use client";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  PAYOUTS: WHAT YOU HAVE, WHAT CAME IN, AND WHAT WENT TO YOUR BANK
 * ═══════════════════════════════════════════════════════════════════════════
 * "Update the payouts page to be more like our Polaris / Apple / Shopify /
 * Storelib UI, like we did recently with the entire app."
 *
 * So it is built from the parts the redone pages already use, rather than a
 * look of its own. The bar at the top is the Orders and Products bar
 * (PaneBar, app/app/orders/order-parts), with the title, one line under it,
 * and the page's two actions on the right as depth buttons
 * (components/ui/depth-button): Export, white with a hairline, and Cash out,
 * the near black primary. Those two are drawn by this client into a slot the
 * server page leaves in its bar (`data-payouts-actions`), because the bar
 * lands the moment Payouts is pressed and the balance they act on streams in
 * behind it (app/app/payouts/page.tsx).
 *
 * Then, top to bottom, the order a creator looks for things in:
 *
 *   one notice      the single most important thing about the account, calm,
 *                   with at most one action (a dispute, a failed payout,
 *                   Stripe asking for something)
 *   Balance         three figures in the Home and Analytics figure style:
 *                   available, arriving soon, on the way to the bank. While
 *                   Stripe answers they are drawn soft (blurred), never as
 *                   grey bars, the way MetricTab waits
 *   Revenue         the one chart, with the period picker every page shares
 *   Sales/Payouts   one list card, drawn like Orders and Products: a toolbar,
 *                   light rows with Orders' status badges, a footer with the
 *                   range and the arrows. A phone gets rows, not a table
 *   Payout account  the bank Stripe pays into, and the one button to change it
 *
 * Every read, every write and every figure is the one it was: the Stripe
 * balance and its refresh every 30 seconds, the cash out, the refund, the
 * resend, the invoice, the order timeline, the holds, the CSV exports, the
 * account links. Only how they are drawn changed, and where two panels said
 * the same thing (a Breakdown and a See details, both a balance with rows)
 * they are one Details panel now.
 *
 * On a phone every panel is the shared bottom sheet
 * (components/ui/bottom-sheet), every menu is ResponsiveActionMenu's sheet,
 * every press is at least 44px, and nothing scrolls sideways.
 */

import { displayEmail } from "@/lib/businesses/email-alias"
import React, {
  createContext,
  useContext,
  forwardRef,
  useState,
  useEffect,
  useCallback,
  useRef,
  useMemo,
  useLayoutEffect,
  type ButtonHTMLAttributes,
} from "react";
import { StorelibPaymentsInline } from "@/components/app/settings/storelib-payments-inline";

/*
  WHETHER THIS PERSON MAY CHANGE THE STORE'S PAYOUTS (round 42). The owner
  always; a team member only with Change payouts (lib/team/money). Without
  it the page shows the balance, the payouts and the bank on file, and none
  of Cash out, Update bank or Use a different account. Only ever hides: the
  routes refuse those for them anyway.
*/
const PayoutsManage = createContext(true);
import { createPortal } from "react-dom";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  FileText,
  Landmark,
  ListFilter,
  Loader2,
  Mail,
  Package,
  RotateCcw,
  Send,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Shimmer, ShimmerBlock, ShimmerChart, ShimmerRows } from "@/components/ui/shimmer";
import { DateRangePicker } from "@/components/app/date-range-picker";
import { HelpLabel } from "@/components/app/help-label";
import { ResponsiveActionMenu, type ActionMenuItem } from "@/components/ui/responsive-action-menu";
import { accentDepth, criticalDepth, primaryDepth, secondaryDepth } from "@/components/ui/depth-button";
import { decimalsOf, formatStripeMinor, plainStripeMinor } from "@/lib/payments/money";
import { allPayoutPages, mergePayoutPages } from "@/lib/payments/payout-pages";
import { pickBalance } from "@/lib/payments/display-currency";
import { forgetOverview, warmOverview } from "@/lib/payments/overview-cache";
import { RowMenuButton, StatusBadge, card, iconButton } from "@/app/(storelib)/app/orders/order-parts";
import { PullToRefresh } from "@/components/ui/pull-to-refresh";
import { useRouter } from "next/navigation";
import { viewerTimeZone } from "@/lib/orders/time-zone";
import { boundsOf, resolveValue, todayIn, type RangeValue } from "@/lib/date-range/range";
import { useToast } from "@/hooks/use-toast";
import { useReasons } from "@/lib/store/use-reasons";
import type { StorelibStatusView } from "@/lib/payments/stripe/status";
import { tt } from "@/lib/i18n/text"
import { refundBalanceEffect } from "@/lib/payments/refund-balance"
import { calculateStorelibFee } from "@/lib/payments/fees/calculate"
import { ratePercentLabel } from "@/lib/payments/fees/config"
import { appLocale, zoned } from "@/lib/i18n/format"

// ─── Types ────────────────────────────────────────────────────────────────────

interface Creator {
  id: string;
  username?: string;
  stripe_account_id?: string;
  stripe_onboarding_status?: string;
  charges_enabled?: boolean;
  payouts_enabled?: boolean;
  default_currency?: string;
  payout_schedule?: string;
}

interface OrderPayment {
  id: string;
  amount_cents: number;
  fee_cents: number;
  /** The currency the sale was charged in. */
  currency?: string | null;
  created_at: string;
  status: string;
  customer_email?: string;
  buyer_email?: string;
  product_id: string;
  stripe_payment_intent_id?: string;
  refund_reason?: string | null;
  refund_amount_cents?: number | null;
  refunded_at?: string | null;
  stripe_refund_id?: string | null;
  receipt_token?: string;
  buyer_first_name?: string | null;
  buyer_last_name?: string | null;
  payment_method?: string;
  card_brand?: string | null;
  card_last4?: string | null;
  buyer_country?: string | null;
  buyer_device_type?: string | null;
  buyer_os?: string | null;
  buyer_browser?: string | null;
  product?: {
    id?: string;
    title: string;
    thumbnail_url?: string | null;
    type?: string;
  } | null;
  buyer?: { email: string; display_name: string } | null;
}

interface StripePayout {
  id: string;
  amount: number;
  currency: string;
  status: string;
  arrival_date: number | null;
  created: number;
  method: string;
  destination: string | null;
  description?: string | null;
}

interface TimelineItem {
  id: string;
  label: string;
  description: string;
  timestamp: string | null;
  status: "completed" | "pending" | "upcoming";
}

interface ChartPoint {
  date: string;
  revenue: number;
  gross: number;
  refundsAbs: number;
  count: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * An amount in its own currency, with that currency's decimals (0 for yen, 2 for lei and dollars), counted as
 * Stripe counts it: 500 ISK from Stripe is 5 kr, and forints are written whole (lib/payments/money).
 * "25.00 lei" as Orders and the receipt write it, never "RON 25.00" (lib/markets/money formatCurrency).
 */
function fmt(minor: number, currency = "usd") {
  return formatStripeMinor(minor, currency || "usd", appLocale());
}

/**
 * WHICH RULE TOOK THIS FEE, read back from the sale itself: the fee the
 * Free, Grow and Pro plans would each charge for this amount and currency
 * (lib/payments/fees), matched against the fee Stripe actually took. Only a
 * match is named; a fee from an older rule just reads "Storelib fee".
 * A product that ships is matched against the physical rates, which are
 * lower on Free and Grow (lib/payments/fees/defaults).
 */
function feeRuleOf(amountMinor: number, feeMinor: number, currency: string, productType?: string | null): string | null {
  if (!(amountMinor > 0) || !(feeMinor >= 0)) return null
  const productKind = productType === "physical" ? "physical" : "digital"
  for (const plan of ["free", "paid", "scale"] as const) {
    try {
      const r = calculateStorelibFee({ grossMinor: amountMinor, currency: currency.toUpperCase(), sellerPlan: plan, productKind })
      /* The fee Stripe took is the whole application fee: Storelib's fee and, since wave 19, the payment processing recovered with it. */
      if (r.applicationFeeMinor !== feeMinor) continue
      const name = plan === "free" ? tt("Free plan") : plan === "scale" ? tt("Pro plan") : tt("Grow plan")
      return tt("{plan} · Storelib fee {rate} + payment processing (Stripe) {processing}", { plan: name, rate: ratePercentLabel(r.platformFeeRate), processing: fmt(r.processingRecoveryMinor, currency) })
    } catch {
      return null
    }
  }
  return null
}

/** A chart axis figure in the page's language, with the currency's mark: "$1.2K", "1,2 k €". */
function fmtCompact(minor: number, currency = "usd") {
  const code = (currency || "usd").toUpperCase();
  const val = minor / 10 ** decimalsOf(code);
  try {
    return new Intl.NumberFormat(appLocale(), {
      style: "currency",
      currency: code,
      notation: "compact",
      minimumFractionDigits: 0,
      maximumFractionDigits: Math.abs(val) >= 1_000 || val % 1 === 0 ? 1 : 2,
    }).format(val);
  } catch {
    return fmt(minor, code);
  }
}

/** A day from Stripe (YYYY-MM-DD) as people read it: "Oct 12". */
function fmtDay(day: string) {
  const d = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return day;
  return d.toLocaleDateString(appLocale(), zoned({ month: "short", day: "numeric", timeZone: "UTC" }));
}

/** The settlement wait in words, from the account's own schedule when Stripe gave it. */
function settleText(days: number | null) {
  return days && days > 0
    ? tt("New sales become available about {days} days after they are paid.", { days })
    : tt("New sales become available after a short settlement wait.");
}

/** The help article on how payouts work (lib/help/articles.ts). */
const HOW_PAYOUTS_WORK = "/help/orders-and-payouts/how-payouts-work";

function fmtDate(dateStr: string) {
  const tz = typeof window !== "undefined" ? localStorage.getItem("storelib_timezone") || undefined : undefined;
  return new Date(dateStr).toLocaleDateString(appLocale(), zoned({
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: tz,
  }));
}

function fmtFullDate(dateStr: string) {
  const tz = typeof window !== "undefined" ? localStorage.getItem("storelib_timezone") || undefined : undefined;
  return new Date(dateStr).toLocaleDateString(appLocale(), zoned({
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
    timeZone: tz,
  }));
}

/**
 * A payout's arrival day. Stripe sends it as midnight UTC on that day, so it
 * is read in UTC: in the creator's own zone it would fall on the day before
 * anywhere west of UTC. Changed on purpose (r35).
 */
function fmtArrival(ts: number) {
  return new Date(ts * 1000).toLocaleDateString(appLocale(), zoned({
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }));
}

function fmtUnix(ts: number) {
  const tz = typeof window !== "undefined" ? localStorage.getItem("storelib_timezone") || undefined : undefined;
  return new Date(ts * 1000).toLocaleDateString(appLocale(), zoned({
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: tz,
  }));
}

/* ─── Statuses, in Orders' badges ─────────────────────────────────────────── */

/**
 * THE SAME WORDS AND TINTS AS ORDERS. A sale here is an order there, so it
 * says what the Orders list says about it (lib/orders/order-view
 * PAYMENT_LABEL): Paid in grey, Payment pending with the attention ring,
 * Refunded in grey, Disputed and Failed in red with the ring. It used to be
 * a violet "Completed" pill with a tick, which read like a different product.
 */
type Tone = "neutral" | "attention" | "critical" | "success";

function saleStatus(status: string): { tone: Tone; label: string } {
  switch (status) {
    case "completed":
      return { tone: "neutral", label: tt("Paid") };
    case "pending":
      return { tone: "attention", label: tt("Payment pending") };
    case "refunded":
      return { tone: "neutral", label: tt("Refunded") };
    case "disputed":
      return { tone: "critical", label: tt("Disputed") };
    case "failed":
      return { tone: "critical", label: tt("Failed") };
    default:
      return { tone: "neutral", label: status ? status.charAt(0).toUpperCase() + status.slice(1).replace(/_/g, " ") : tt("Unknown") };
  }
}

function SaleBadge({ status }: { status: string }) {
  const s = saleStatus(status);
  return <StatusBadge tone={s.tone}>{s.label}</StatusBadge>;
}

/**
 * A payout's status. Paid is the one place a green tint is earned: the
 * money is in the bank. On its way is grey, a payout Stripe has not sent
 * yet carries the attention ring, and one that bounced is red.
 */
function payoutStatusConfig(status: string): { tone: Tone; label: string } {
  switch (status) {
    case "paid":
      return { tone: "success", label: tt("Paid") };
    case "in_transit":
      return { tone: "neutral", label: tt("In transit") };
    case "pending":
      return { tone: "attention", label: tt("Pending") };
    case "failed":
      return { tone: "critical", label: tt("Failed") };
    case "canceled":
      return { tone: "neutral", label: tt("Canceled") };
    default:
      return { tone: "neutral", label: status };
  }
}

/** The name the list and the order's panel give a buyer. */
function customerNameOf(order: OrderPayment): string | null {
  return (
    order.buyer?.display_name ||
    (order.buyer_first_name && order.buyer_last_name
      ? `${order.buyer_first_name} ${order.buyer_last_name}`
      : null)
  );
}

/* ─── The look ────────────────────────────────────────────────────────────── */

/*
  THE BUTTONS ARE THE APP'S DEPTH BUTTONS, AT THE LIST PAGES' 32px. White
  with a hairline for everything but the one thing the page is for, which
  is near black (the owner asked for no purple on the app's actions). A
  phone draws them the same size and gives each a 44px press around it
  (Press, below), the way the Products bar does.
*/
const LOOK_SECONDARY = cn(secondaryDepth, "h-8 rounded-lg px-3 text-[13px]");
const LOOK_PRIMARY = cn(primaryDepth, "h-8 gap-1.5 rounded-lg px-3 text-[13px]");
/** Cash out, the page's one violet action (the owner: "you can make the Cash out button purple"). */
const LOOK_CASH_OUT = cn(accentDepth, "h-8 gap-1.5 rounded-lg px-3 text-[13px]");
/** The square beside the primary on a phone (Export as a download icon). */
const LOOK_ICON = cn(secondaryDepth, "h-8 w-8 rounded-lg px-0 text-[#4b5563]");
/** A pager arrow in a list's footer. */
const LOOK_ARROW = cn(secondaryDepth, "h-7 w-8 rounded-lg px-0 text-[#4b5563]");

/*
  IN A SHEET OR A PANEL, BIG ENOUGH FOR A THUMB. A phone's sheet has the
  room, so its buttons are drawn at 44px and 12px round, the iOS size, and
  step down to the 32px list size from 640px, where the panels are dialogs.
*/
const SHEET_SECONDARY = cn(secondaryDepth, "h-11 rounded-xl px-4 text-[14px] sm:h-8 sm:rounded-lg sm:px-3 sm:text-[13px]");
const SHEET_PRIMARY = cn(primaryDepth, "h-11 gap-1.5 rounded-xl px-4 text-[14px] sm:h-8 sm:rounded-lg sm:px-3 sm:text-[13px] disabled:cursor-not-allowed disabled:opacity-50");
const SHEET_CASH_OUT = cn(accentDepth, "h-11 gap-1.5 rounded-xl px-4 text-[14px] sm:h-8 sm:rounded-lg sm:px-3 sm:text-[13px] disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:opacity-50");

/** Orders' dialog: white, 16px round, a deep soft shadow, no padding of its own. */
const DIALOG_PANEL =
  "relative flex max-h-[88vh] w-full flex-col overflow-hidden rounded-2xl border border-[#e5e7eb] bg-white shadow-[0_24px_60px_-12px_rgba(17,24,39,0.3)]";

/** A field in a panel: 16px on a phone so iOS does not zoom into it, 13px wider. */
const FIELD =
  "h-11 w-full rounded-lg border border-[#d5d7dd] bg-white px-3 text-[16px] text-[#1a1a2e] outline-none transition-colors focus:border-[#1a1a2e] sm:h-9 sm:px-2.5 sm:text-[13px]";

/**
 * A button that is its drawing on a computer and a 44px press around the
 * same drawing on a phone: Products' Press, for the same reason. Chromium
 * clips a button's hit test to its own box, so the press is the button and
 * the drawing is the span inside it. It passes on its ref and everything it
 * is given, so it can be ResponsiveActionMenu's trigger.
 */
const Press = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { look: string }>(function Press(
  { look, className, children, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      {...rest}
      className={cn(
        "group/press inline-flex shrink-0 cursor-pointer items-center justify-center outline-none disabled:cursor-not-allowed max-md:min-h-11 max-md:min-w-11",
        "[&:focus-visible>span]:outline-2 [&:focus-visible>span]:outline-offset-2 [&:focus-visible>span]:outline-[#1a1a2e]/40 [&:focus-visible>span]:outline-solid",
        className,
      )}
    >
      <span className={cn(look, "group-disabled/press:opacity-50 group-aria-disabled/press:opacity-50")}>{children}</span>
    </button>
  );
});

/* ─── A notice ────────────────────────────────────────────────────────────── */

type NoticeTone = "neutral" | "attention" | "critical";

const NOTICE_TONE: Record<NoticeTone, { box: string; dot: string }> = {
  neutral: { box: "border-[#e5e7eb] bg-white", dot: "bg-[#9ca3af]" },
  attention: { box: "border-[#f3e3b3] bg-[#fffaeb]", dot: "bg-[#d9a400]" },
  critical: { box: "border-[#f5c9c3] bg-[#fef3f2]", dot: "bg-[#d92d20]" },
};

/**
 * ONE CALM LINE ABOUT THE ACCOUNT, WITH ONE THING TO DO. What Orders shows
 * when payouts are not set up: a tinted strip with the words and a single
 * action, no icon tile, no second button. The dot says how much it matters
 * without a colour doing all the talking: grey for news, amber for something
 * Stripe wants, red for money that did not arrive or was taken back. On a
 * phone the action drops under the words at a thumb's 44px.
 */
function Notice({
  tone,
  title,
  body,
  action,
  className,
}: {
  tone: NoticeTone;
  title: string;
  body?: React.ReactNode;
  action?: { label: string; onClick: () => void; busy?: boolean };
  className?: string;
}) {
  const t = NOTICE_TONE[tone];
  return (
    <div
      role={tone === "critical" ? "alert" : "status"}
      data-payouts-notice={tone}
      className={cn("flex flex-col gap-3 rounded-xl border px-4 py-3 sm:flex-row sm:items-center", t.box, className)}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        <span aria-hidden className={cn("mt-[7px] h-[7px] w-[7px] shrink-0 rounded-full", t.dot)} />
        <div className="min-w-0">
          <p className="text-[13px] font-medium leading-5 text-[#1a1a2e]">{title}</p>
          {body ? <div className="mt-0.5 text-[13px] leading-5 text-[#4b5563]">{body}</div> : null}
        </div>
      </div>
      {action ? (
        <button
          type="button"
          onClick={action.onClick}
          disabled={action.busy}
          className={cn(secondaryDepth, "h-11 w-full rounded-xl px-4 text-[14px] sm:ml-2 sm:h-8 sm:w-auto sm:rounded-lg sm:px-3 sm:text-[13px]")}
        >
          {action.busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
          {action.label}
        </button>
      ) : null}
    </div>
  );
}

/* ─── A figure ────────────────────────────────────────────────────────────── */

/**
 * ONE FIGURE, DRAWN LIKE A HOME AND ANALYTICS TAB (components/app/metric-tab)
 * without being a tab: there is nothing to switch to. The label in grey, the
 * figure in tight semibold figures of one width, a quiet line under it. While
 * Stripe answers it shows what the server read, soft (2px of blur on the
 * figure, 1px on the line), and clears over 700ms when the answer lands: no
 * grey bar standing in for a number.
 */
function Figure({
  label,
  value,
  foot,
  loading,
  critical = false,
  big = false,
  className,
}: {
  label: string;
  value: string;
  foot: string;
  loading: boolean;
  critical?: boolean;
  /** The one that matters most, larger on a phone where it has the row to itself. */
  big?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0 px-4 py-3 sm:py-3.5", className)} data-figure={label}>
      <span className="block truncate text-[12px] font-medium text-[#4b5563]">{label}</span>
      <span
        className={cn(
          "mt-0.5 block truncate font-semibold tabular-nums tracking-tight transition-[filter] duration-[700ms] ease-[cubic-bezier(0.32,0.72,0,1)] sm:text-[22px]",
          big ? "text-[26px] leading-8 sm:leading-normal" : "text-[18px]",
          critical ? "text-[#b42318]" : "text-[#1a1a2e]",
          loading ? "blur-[2px]" : "blur-0",
        )}
      >
        {value}
      </span>
      <span
        className={cn(
          "mt-0.5 block truncate text-[11px] text-[#9ca3af] transition-[filter] duration-[700ms] ease-[cubic-bezier(0.32,0.72,0,1)]",
          loading ? "blur-[1px]" : "blur-0",
        )}
      >
        {foot}
      </span>
    </div>
  );
}

/** A label and an amount on one line, the way an order's payment card lists them. */
function Line({ label, value, strong, muted }: { label: React.ReactNode; value: React.ReactNode; strong?: boolean; muted?: boolean }) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-3 py-1 text-[13px]",
        strong ? "font-semibold text-[#1a1a2e]" : muted ? "text-[#6b7280]" : "text-[#303036]",
      )}
    >
      <span className="min-w-0 truncate">{label}</span>
      <span className="shrink-0 tabular-nums">{value}</span>
    </div>
  );
}

/** A product's picture, or a quiet box where there is none. */
function Thumb({ src, size = 40 }: { src?: string | null; size?: 32 | 40 | 44 }) {
  const box = size === 32 ? "h-8 w-8 rounded-md" : size === 40 ? "h-10 w-10 rounded-lg" : "h-11 w-11 rounded-lg";
  return (
    <span className={cn("relative flex shrink-0 items-center justify-center overflow-hidden border border-[#eceef1] bg-[#f4f5f7] text-[#9ca3af]", box)}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" width={size} height={size} decoding="async" loading="lazy" className="h-full w-full object-cover" />
      ) : (
        <Package className="h-4 w-4" />
      )}
    </span>
  );
}

/**
 * A DIALOG ON A COMPUTER. Drawn from 640px only; under that the same content
 * is the shared bottom sheet, which each caller draws beside it. Escape and
 * a press outside close it, as they close every dialog in the app.
 */
function DesktopDialog({
  open,
  onClose,
  label,
  width = "max-w-[440px]",
  z = "z-[80]",
  dim = true,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  width?: string;
  z?: string;
  /** false: no second shade, when a dialog takes the place of one already dimming the page. */
  dim?: boolean;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && window.matchMedia("(min-width: 640px)").matches) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className={cn("fixed inset-0 hidden items-center justify-center p-4 sm:flex", z)}>
      <div className={cn("absolute inset-0", dim && "bg-black/40 animate-in fade-in duration-200")} onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className={cn(DIALOG_PANEL, width, "animate-in fade-in-0 zoom-in-[0.97] slide-in-from-bottom-1 duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]")}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * THE REFUND REASON, a field like any other: it shows the reason picked and
 * opens into the list under it, with a check on the one chosen. It grows in
 * place (a grid-rows height animation) instead of floating, so a dialog's
 * rounded edge never cuts it off, and it closes as soon as one is picked.
 */
function RefundReasonField({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <div className="grid gap-1.5">
      <span id="refund-reason-label" className="text-[12px] font-medium text-[#4b5563]">{label}</span>
      <div className="overflow-hidden rounded-xl border border-[#e5e7eb] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.05)] transition-[border-color,box-shadow] duration-200 focus-within:border-[#c9cdd3]">
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-labelledby="refund-reason-label"
          onClick={() => setOpen((v) => !v)}
          onKeyDown={(e) => e.key === "Escape" && open && (e.stopPropagation(), setOpen(false))}
          className="flex h-11 w-full items-center justify-between gap-3 px-3.5 text-left text-[15px] text-[#1a1a2e] outline-none [-webkit-tap-highlight-color:transparent] sm:h-10 sm:text-[13.5px]"
        >
          <span className={cn("min-w-0 truncate", !current && "text-[#9ca3af]")}>{current?.label ?? label}</span>
          <ChevronDown className={cn("h-4 w-4 shrink-0 text-[#6b7280] transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]", open && "rotate-180")} />
        </button>
        <div
          className={cn(
            "grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]",
            open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
          )}
        >
          <div className="min-h-0 overflow-hidden">
            <div role="listbox" aria-labelledby="refund-reason-label" className="wb-slim-scroll max-h-[208px] overflow-y-auto overscroll-contain border-t border-[#f1f2f4] p-1">
              {options.map((opt) => {
                const on = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={on}
                    tabIndex={open ? 0 : -1}
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={cn(
                      "flex h-11 w-full items-center justify-between gap-3 rounded-lg px-2.5 text-left text-[15px] transition-colors duration-150 [-webkit-tap-highlight-color:transparent] sm:h-9 sm:text-[13.5px]",
                      on ? "bg-[#f5f6f7] font-medium text-[#1a1a2e]" : "text-[#374151] hover:bg-[#f8f9fa] active:bg-[#f3f4f6]",
                    )}
                  >
                    <span className="min-w-0 truncate">{opt.label}</span>
                    {on ? <Check className="h-4 w-4 shrink-0 text-[#1a1a2e]" strokeWidth={2.25} /> : null}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** A dialog's or a sheet's heading: the title, a line under it, and the close button on a computer. */
function PanelHead({ title, description, onClose }: { title: string; description?: React.ReactNode; onClose?: () => void }) {
  return (
    <div className="flex items-start justify-between gap-3 px-5 pb-1 pt-2 sm:pt-5">
      <div className="min-w-0">
        <h2 className="text-[16px] font-semibold text-[#1a1a2e]">{title}</h2>
        {description ? <p className="mt-1 text-[13px] leading-5 text-[#6b7280]">{description}</p> : null}
      </div>
      {onClose ? (
        <button type="button" aria-label={tt("Close")} onClick={onClose} className={cn(iconButton, "-mr-1.5 -mt-1 hidden sm:inline-flex")}>
          <X className="h-4 w-4" />
        </button>
      ) : null}
    </div>
  );
}

// ─── Revenue ──────────────────────────────────────────────────────────────────

/**
 * THE REVENUE CARD. One figure and its chart, the way a chosen tab and its
 * chart sit on Analytics: the label (with its note on a pointer or a press,
 * components/app/help-label), the figure, and the period picker every page
 * in /app shares at the right. While a period is read the figure stays and
 * goes soft, so the card never drops a number for a grey bar; the chart,
 * which has no number to keep, waits as its own shape (ShimmerChart), which
 * shows only after 200ms, so a quick answer never flashes one.
 */
function RevenueChart({ initialCurrency }: { initialCurrency: string }) {
  /* The date picker every page in /app shares. All time by default, as before. */
  const timeZone = useMemo(() => viewerTimeZone(), []);
  const today = todayIn(timeZone, Date.now());
  const [period, setPeriod] = useState<RangeValue>(() => resolveValue({ preset: "all_time" }, today, "all_time"));
  const periodKey = `${period.preset}:${period.start}:${period.end}`;
  const [data, setData] = useState<ChartPoint[]>([]);
  const [total, setTotal] = useState(0);
  const [totalGross, setTotalGross] = useState(0);
  const [totalRefunds, setTotalRefunds] = useState(0);
  const [currency, setCurrency] = useState(initialCurrency);
  /* Sales in another currency in the period: shown beside the chart, never added into it. */
  const [otherCurrencies, setOtherCurrencies] = useState<Array<{ currency: string; gross: number }>>([]);
  const [isHourly, setIsHourly] = useState(false); // true for today/yesterday (hourly buckets)
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (p: RangeValue, silent = false) => {
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      /* All time starts at the first sale, which only the server knows. */
      const b = boundsOf(p, timeZone, Date.now());
      const q =
        p.preset === "all_time"
          ? "timeframe=all_time"
          : `start=${encodeURIComponent(new Date(b.start).toISOString())}&end=${encodeURIComponent(new Date(b.end).toISOString())}&tz=${encodeURIComponent(timeZone)}`;
      const r = await fetch(`/api/stripe/revenue-chart?${q}`);
      const json = await r.json();
      if (json.error) throw new Error(json.error);
      setData(json.data || []);
      setTotal(json.total || 0);
      setTotalGross(json.totalGross || 0);
      setTotalRefunds(json.totalRefunds || 0);
      setIsHourly(json.isHourly || false);
      if (json.currency) setCurrency(json.currency.toLowerCase());
      setOtherCurrencies(Array.isArray(json.otherCurrencies) ? json.otherCurrencies : []);
    } catch (e: any) {
      if (!silent) setError(e.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [timeZone]);

  useEffect(() => {
    load(period);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodKey, load]);

  useEffect(() => {
    /* Coming back fires visibilitychange and focus together: one read for both, as the balances below already do. */
    let lastRead = 0;
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastRead < 10000) return;
      lastRead = now;
      load(period, true);
    };
    /* Once a minute in the background (it was every 15s); coming back to the tab reads at once. Changed on purpose (the owner: lower Vercel costs). */
    const id = window.setInterval(tick, 60000);
    const onVisible = () => tick();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodKey, load]);

  // Clamp each bucket to >= 0 for a clean chart; preserve refundsAbs as-is.
  const chartData = data.map((d) => ({
    ...d,
    gross: Math.max(0, d.gross),
    refundsAbs: d.refundsAbs || 0,
    revenue: Math.max(0, d.revenue),
  }));
  const hasData = chartData.some((d) => d.gross > 0 || d.refundsAbs > 0);

  // Converts a zero-padded hour string "00" to "23" to a readable label
  const fmtHour = (h: string) => {
    const n = parseInt(h, 10);
    if (n === 0) return "12am";
    if (n === 12) return "12pm";
    if (n < 12) return `${n}am`;
    return `${n - 12}pm`;
  };

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload?.length) return null;
    const labelText = isHourly
      ? fmtHour(label)
      : new Date(label + "T00:00:00").toLocaleDateString(appLocale(), {
          month: "short",
          day: "numeric",
          year: "numeric",
        });
    const grossVal = payload.find((p: any) => p.dataKey === "gross");
    const refundVal = payload.find((p: any) => p.dataKey === "refundsAbs");
    return (
      <div className="rounded-lg border border-[#e5e7eb] bg-white px-3 py-2 text-[12px] shadow-[0_10px_30px_-8px_rgba(17,24,39,0.18),0_2px_6px_rgba(17,24,39,0.06)]">
        <p className="text-[#6b7280]">{labelText}</p>
        {grossVal && (
          <p className="mt-0.5 text-[13px] font-semibold tabular-nums text-[#1a1a2e]">
            {fmt(grossVal.value, currency)}
          </p>
        )}
        {refundVal && refundVal.value > 0 && (
          <p className="tabular-nums text-[#b42318]">
            −{fmt(refundVal.value, currency)} {tt("refunded")}
          </p>
        )}
        {payload[0]?.payload?.count > 0 && (
          <p className="text-[#9ca3af]">
            {tt("{count, plural, one {# sale} other {# sales}}", { count: payload[0].payload.count })}
          </p>
        )}
      </div>
    );
  };

  return (
    <section aria-label={tt("Revenue")} className={cn(card, "min-w-0 overflow-hidden")}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 px-4 pt-3.5">
        <div className="min-w-0">
          <HelpLabel
            label={tt("Revenue")}
            description={tt("What your completed sales took in over this period, before fees and refunds.")}
            className="text-[12px] font-medium text-[#4b5563]"
          />
          {/* The figure it had, soft, while the period is read: never a grey bar. */}
          <p
            data-revenue-figure=""
            className={cn(
              "mt-0.5 text-[22px] font-semibold tabular-nums tracking-tight text-[#1a1a2e] transition-[filter] duration-[700ms] ease-[cubic-bezier(0.32,0.72,0,1)]",
              loading ? "blur-[2px]" : "blur-0",
            )}
          >
            {fmt(Math.max(0, totalGross), currency)}
          </p>
        </div>

        {/* The period: the same picker as every page in /app, a thumb's 44px on a phone. */}
        <DateRangePicker value={period} onChange={setPeriod} today={today} align="end" className="max-md:h-11 max-md:rounded-xl max-md:px-3.5 max-md:text-[14px]" />
      </div>

      <div className="px-2 pb-1 pt-4 sm:px-3">
        {loading ? (
          <ShimmerChart height={192} />
        ) : error ? (
          <div className="flex h-48 items-center justify-center px-4 text-center">
            <p className="text-[13px] text-[#b42318]">{error}</p>
          </div>
        ) : !hasData && !isHourly && otherCurrencies.length > 0 ? (
          /* Only sales in another currency no rate converts yet: shown as paid, never as "no revenue". */
          <div className="flex h-48 flex-col items-center justify-center px-4 text-center">
            <p className="text-[28px] font-semibold tabular-nums tracking-tight text-[#1a1a2e]">
              {otherCurrencies.map((o) => fmt(o.gross, o.currency)).join(" + ")}
            </p>
            <p className="mt-1 text-[13px] text-[#6b7280]">{tt("As paid. Converted once the day's rate arrives.")}</p>
          </div>
        ) : !hasData && !isHourly ? (
          /* Daily mode, no sales in the period. */
          <div className="flex h-48 flex-col items-center justify-center px-4 text-center">
            <p className="text-[14px] font-medium text-[#1a1a2e]">{tt("No revenue in this period")}</p>
            <p className="mt-1 text-[13px] text-[#6b7280]">{tt("Pick a longer period, or come back after your next sale.")}</p>
          </div>
        ) : !isHourly && chartData.length <= 1 ? (
          /* Daily mode, a single day: a lone dot says nothing, so the day's figure and count instead. */
          <div className="flex h-48 flex-col items-center justify-center text-center">
            <p className="text-[28px] font-semibold tabular-nums tracking-tight text-[#1a1a2e]">
              {fmt(Math.max(0, totalGross), currency)}
            </p>
            <p className="mt-0.5 text-[13px] text-[#6b7280]">
              {chartData[0]?.count
                ? `${chartData[0].count} sale${chartData[0].count !== 1 ? "s" : ""}`
                : tt("No sales yet")}
            </p>
          </div>
        ) : (
          /* Hourly (today/yesterday) or multi-day area chart */
          <ResponsiveContainer width="100%" height={200}>
            <AreaChart
              data={chartData}
              margin={{ top: 4, right: 4, left: 0, bottom: 0 }}
            >
              <defs>
                <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.14} />
                  <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="refundGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.1} />
                  <stop offset="95%" stopColor="#f43f5e" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#f0f1f3"
                vertical={false}
              />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 11, fill: "#9ca3af" }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v) =>
                  isHourly
                    ? fmtHour(v)
                    : new Date(v + "T00:00:00").toLocaleDateString(appLocale(), {
                        month: "short",
                        day: "numeric",
                      })
                }
                // For hourly: show a tick every 4 hours (0, 4, 8, 12, 16, 20)
                // For daily:  preserve start + end labels automatically
                interval={isHourly ? 3 : "preserveStartEnd"}
              />
              <YAxis
                tick={{ fontSize: 11, fill: "#9ca3af" }}
                tickLine={false}
                axisLine={false}
                domain={[0, "auto"]}
                tickFormatter={(v) => fmtCompact(v, currency)}
                width={40}
              />
              <Tooltip content={<CustomTooltip />} cursor={{ stroke: "#e5e7eb" }} />
              <Area
                type="monotone"
                dataKey="refundsAbs"
                stroke="#f43f5e"
                strokeWidth={totalRefunds > 0 ? 1.5 : 0}
                strokeOpacity={totalRefunds > 0 ? 1 : 0}
                fill="url(#refundGrad)"
                fillOpacity={totalRefunds > 0 ? 1 : 0}
                dot={false}
                activeDot={totalRefunds > 0 ? { r: 3, fill: "#f43f5e", strokeWidth: 0 } : false}
                name={tt("Refunds")}
                animationDuration={1200}
                animationEasing="ease-in-out"
                animationBegin={200}
              />
              <Area
                type="monotone"
                dataKey="gross"
                stroke="#8b5cf6"
                strokeWidth={2}
                fill="url(#revGrad)"
                dot={false}
                activeDot={{ r: 4, fill: "#8b5cf6", strokeWidth: 0 }}
                name={tt("Revenue")}
                animationDuration={1200}
                animationEasing="ease-in-out"
                animationBegin={0}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* The key, always there so the card never changes height when an answer lands. */}
      <div className="flex h-10 items-center gap-4 border-t border-[#f0f1f3] px-4 text-[12px] text-[#6b7280]">
        <span className="flex items-center gap-1.5">
          <span className="h-[3px] w-3 shrink-0 rounded-full bg-[#8b5cf6]" />
          {tt("Revenue")}
        </span>
        {!loading && !error && totalRefunds > 0 ? (
          <span className="flex items-center gap-1.5">
            <span className="h-[3px] w-3 shrink-0 rounded-full bg-[#f43f5e]" />
            {tt("Refunds")} <span className="tabular-nums">−{fmt(totalRefunds, currency)}</span>
          </span>
        ) : null}
        {!loading && !error && otherCurrencies.length > 0 ? (
          <span className="ml-auto truncate tabular-nums text-[#9ca3af]" data-other-currencies="">
            Plus {otherCurrencies.map((o) => fmt(o.gross, o.currency)).join(", ")}
          </span>
        ) : null}
      </div>
    </section>
  );
}

// ─── Balance ──────────────────────────────────────────────────────────────────

/**
 * THE CASH OUT, AS ONE PIECE OF STATE. The bar's Cash out and the Details
 * panel's both press it, and the balance card shows what came of it, so it
 * lives above all three. The request, the toast and the eight seconds the
 * "on its way" line stays before the page refreshes and shows the payout in
 * the list are exactly what the old panel did.
 */
function useWithdraw(onSuccess: () => void) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successPayout, setSuccessPayout] = useState<{
    amount: number;
    currency: string;
  } | null>(null);
  const { toast } = useToast();

  const handleWithdraw = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetch("/api/stripe/cashout", { method: "POST" });
      const json = await r.json();
      if (!r.ok || json.error)
        throw new Error(json.error || tt("Withdrawal failed"));
      setSuccessPayout({
        amount: json.payout.amount,
        currency: json.payout.currency,
      });
      toast({
        title: tt("Withdrawal sent"),
        description: tt("{value} is on its way to your bank.", { value: fmt(json.payout.amount, json.payout.currency) }),
      });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  // Auto-dismiss the success line after 8 seconds
  useEffect(() => {
    if (!successPayout) return;
    const timer = setTimeout(() => {
      setSuccessPayout(null);
      onSuccess();
    }, 8000);
    return () => clearTimeout(timer);
  }, [successPayout, onSuccess]);

  const dismiss = useCallback(() => {
    setSuccessPayout(null);
    onSuccess();
  }, [onSuccess]);

  return { loading, error, successPayout, handleWithdraw, dismiss, clearError: () => setError(null) };
}

type Withdraw = ReturnType<typeof useWithdraw>;

/** Money becoming available on a day, from Stripe's pending balance transactions. */
type Upcoming = { date: string; amount: number; currency: string };

/**
 * THE BALANCE CARD. Three figures on one row from 640px, and on a phone the
 * one that matters (what can be cashed out now) across the top at 26px with
 * the other two under it, the way Wallet leads with the balance. Every
 * figure is Stripe's, in the currency Stripe holds it in; "Arriving soon"
 * says the day the next of it becomes available, from Stripe's own pending
 * transactions, not a guessed "2 to 7 days". Under them one plain line on
 * what Cash out does, or why it cannot yet. Details opens the panel with the
 * days money arrives and the bank it goes to.
 */
function BalanceCard({
  available,
  pending,
  inTransit,
  negativeBalance,
  balanceReady,
  balanceKnown = true,
  payoutsRead,
  currency,
  upcoming,
  settleDays,
  payoutsEnabled,
  withdraw,
  onDetails,
}: {
  available: number;
  pending: number;
  inTransit: number;
  negativeBalance: number;
  balanceReady: boolean;
  /** False while Stripe has not given a balance yet (an outage): the figures say so instead of a made up 0. */
  balanceKnown?: boolean;
  /** "On the way" is the payouts list's, read after the page lands. */
  payoutsRead: boolean;
  currency: string;
  upcoming: Upcoming[];
  settleDays: number | null;
  payoutsEnabled: boolean;
  withdraw: Withdraw;
  onDetails: () => void;
}) {
  /* Stripe's available balance already carries a refund or a dispute taken back; below zero is shown as it is. */
  const effectiveBalance = available;
  const isNegative = effectiveBalance < 0;
  const canCashOut = effectiveBalance > 0 && negativeBalance === 0;
  const next = upcoming[0];

  /* Read and still unknown: Stripe did not answer. The page keeps asking (refreshBalances). */
  const unknown = balanceReady && !balanceKnown;
  const helper = !payoutsEnabled
    ? tt("Finish setting up payments to cash out.")
    : unknown
      ? tt("Could not load. Try again in a moment.")
    : isNegative
      ? tt("Your balance is below zero after a refund or dispute. New sales cover it first, with nothing for you to do.")
      : effectiveBalance <= 0
        ? next
          ? tt("{value} becomes available on {date}.", { value: fmt(next.amount, next.currency), date: fmtDay(next.date) })
          : settleText(settleDays)
        : tt("Cash out sends your whole available balance to your bank.");

  return (
    <section aria-label={tt("Balance")} data-balance="" className={cn(card, "overflow-hidden")}>
      {withdraw.successPayout ? (
        <div role="status" className="flex flex-col gap-3 border-b border-[#eef0f2] bg-[#f6fbf7] px-4 py-3 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#15803d]" />
            <p className="text-[13px] leading-5 text-[#1a1a2e]">
              <span className="font-semibold tabular-nums">{fmt(withdraw.successPayout.amount, withdraw.successPayout.currency)}</span> {tt("is on its way to your bank.")}
              <span className="text-[#4b5563]"> {tt("It usually arrives in 1 to 3 business days.")}</span>
            </p>
          </div>
          <button type="button" onClick={withdraw.dismiss} className={cn(secondaryDepth, "h-11 w-full rounded-xl px-4 text-[14px] sm:h-8 sm:w-auto sm:rounded-lg sm:px-3 sm:text-[13px]")}>
            {tt("View payouts")}
          </button>
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-3 pl-4 pr-2.5 pt-2 sm:pt-2.5">
        <h2 className="text-[13px] font-semibold text-[#1a1a2e]">{tt("Balance")}</h2>
        <Press look={cn(secondaryDepth, "h-7 rounded-lg px-2.5 text-[12px]")} onClick={onDetails} aria-haspopup="dialog" data-balance-details="">
          {tt("Details")}
        </Press>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3">
        <Figure
          big
          className="col-span-2 border-b border-[#eef0f2] sm:col-span-1 sm:border-b-0"
          label={tt("Available")}
          value={unknown ? tt("Couldn't load") : isNegative ? `-${fmt(Math.abs(effectiveBalance), currency)}` : fmt(effectiveBalance, currency)}
          foot={unknown ? tt("Trying again shortly") : isNegative ? tt("Owed after a refund or dispute") : canCashOut ? tt("Ready to cash out") : tt("Nothing ready yet")}
          loading={!balanceReady}
          critical={isNegative}
        />
        <Figure
          className="border-[#eef0f2] sm:border-l"
          label={tt("Arriving soon")}
          value={unknown ? tt("Couldn't load") : fmt(pending, currency)}
          foot={unknown ? tt("Trying again shortly") : pending > 0 && next ? tt("Next on {date}", { date: fmtDay(next.date) }) : pending > 0 ? tt("Settling") : tt("Nothing settling")}
          loading={!balanceReady}
        />
        <Figure
          className="border-l border-[#eef0f2]"
          label={tt("On the way")}
          value={fmt(inTransit, currency)}
          foot={inTransit > 0 ? tt("Due in 1 to 3 days") : tt("Nothing in transit")}
          loading={!payoutsRead}
        />
      </div>

      {withdraw.error ? (
        <div role="alert" className="flex items-start gap-2 border-t border-[#f5c9c3] bg-[#fef3f2] px-4 py-2.5">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#b42318]" />
          <p className="min-w-0 flex-1 text-[13px] text-[#8a1c0f]">{withdraw.error}</p>
          <button type="button" aria-label={tt("Dismiss")} onClick={withdraw.clearError} className="-my-1 -mr-1 flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-[#8a1c0f]/70 hover:bg-[#fde8e7]">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-[#eef0f2] bg-[#fafafb] px-4 py-2.5">
        <p className={cn("min-w-0 text-[12px] leading-5", isNegative ? "text-[#8a1c0f]" : "text-[#6b7280]")}>{helper}</p>
        <a
          href={HOW_PAYOUTS_WORK}
          className="shrink-0 text-[12px] font-medium text-[#4b5563] underline-offset-2 hover:text-[#1a1a2e] hover:underline max-md:-my-3 max-md:inline-flex max-md:h-11 max-md:items-center"
        >
          {tt("How payouts work")}
        </a>
      </div>
    </section>
  );
}

/**
 * DETAILS: THE ROWS BEHIND THE FIGURES. A dialog on a computer, the shared
 * sheet on a phone: what is available, what is arriving and the day each
 * part of it becomes available (Stripe's pending transactions, read with
 * the balance), what is on the way to the bank, and the bank it goes to,
 * read from /api/stripe/payout-method the first time it opens.
 */
function BalanceDetails({
  open,
  onClose,
  available,
  pending,
  inTransit,
  currency,
  upcoming,
  upcomingLoading,
  settleDays,
  bank,
  bankUnknown,
  bankLoading,
  onUpdateBank,
  payoutsEnabled,
  canCashOut,
  cashingOut,
  onCashOut,
}: {
  open: boolean;
  onClose: () => void;
  available: number;
  pending: number;
  inTransit: number;
  currency: string;
  upcoming: Upcoming[];
  upcomingLoading: boolean;
  settleDays: number | null;
  bank: { bankName: string | null; last4: string; currency: string } | null;
  /** The bank could not be read: say so, never "Add a bank account". */
  bankUnknown?: boolean;
  bankLoading: boolean;
  onUpdateBank: () => void;
  payoutsEnabled: boolean;
  canCashOut: boolean;
  cashingOut: boolean;
  onCashOut: () => void;
}) {
  const canManage = useContext(PayoutsManage);
  const body = (
    <div className="px-5 pb-2 pt-3">
      <div className="rounded-xl border border-[#eceef1] px-3 py-2">
        <Line label={tt("Available to cash out")} value={fmt(available, currency)} />
        <Line label={tt("Arriving soon")} value={fmt(pending, currency)} />
        {/* The day each part of it becomes available, from Stripe. */}
        {upcomingLoading ? (
          <ShimmerRows className="pb-1 pl-3" rows={3} rowHeight={20} cols={["45%", "22%"]} divided={false} inset={false} />
        ) : upcoming.length > 0 ? (
          <ul className="mb-1 ml-3 border-l border-[#eceef1] pl-3" data-upcoming="">
            {upcoming.map((item) => (
              <li key={item.date} className="flex items-baseline justify-between gap-3 py-0.5 text-[12px] text-[#6b7280]">
                <span className="min-w-0 truncate">{tt("Available")} {fmtDay(item.date)}</span>
                <span className="shrink-0 whitespace-nowrap tabular-nums">{fmt(item.amount, item.currency)}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="my-1.5 border-t border-[#f0f1f3]" />
        <Line label={tt("Total balance")} value={fmt(available + pending, currency)} strong />
        {inTransit > 0 ? <Line label={tt("On the way to your bank")} value={fmt(inTransit, currency)} muted /> : null}
      </div>
      <p className="mt-3 text-[12px] leading-5 text-[#6b7280]">
        {settleDays && settleDays > 0
          ? tt("Each sale becomes available about {settleDays} days after it is paid. That wait is set by our payment partner for your country and protects against refunds and disputes.", { settleDays })
          : tt("Each sale becomes available after a short settlement wait set by our payment partner for your country.")}{" "}
        {tt("Once it is available you can cash it out, and it usually reaches your bank in 1 to 3 business days.")}
      </p>
      <div className="mt-3 border-t border-[#f0f1f3] pt-3">
        {bankLoading ? (
          <Shimmer className="flex h-5 items-center">
            <ShimmerBlock className="h-3 w-56 rounded-full" />
          </Shimmer>
        ) : (
          <p className="text-[13px] leading-5 text-[#4b5563]">
            {bank ? (
              <>
                {tt("Cash outs go to")}{" "}
                <span className="font-medium text-[#1a1a2e]">
                  {bank.bankName || tt("Bank account")} ••••{bank.last4}
                </span>
                .{" "}
              </>
            ) : bankUnknown ? (
              <span data-bank-unknown="">{tt("We couldn't check your bank account right now")}. </span>
            ) : null}
            {canManage ? (
              <button
                type="button"
                onClick={onUpdateBank}
                className="cursor-pointer font-medium text-[#1a1a2e] underline underline-offset-2"
              >
                {bank || bankUnknown ? tt("Update bank") : tt("Add a bank account")}
              </button>
            ) : null}
          </p>
        )}
      </div>
    </div>
  );
  const footer = (
    <div className="flex flex-col-reverse gap-2 border-t border-[#eef0f2] px-5 py-3 sm:flex-row sm:justify-end">
      <button type="button" className={SHEET_SECONDARY} onClick={onClose}>
        {tt("Close")}
      </button>
      {payoutsEnabled && canManage ? (
        <button type="button" className={SHEET_CASH_OUT} onClick={onCashOut} disabled={cashingOut} aria-disabled={!canCashOut || undefined}>
          {cashingOut ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {cashingOut ? tt("Cashing out") : canCashOut ? tt("Cash out {value}", { value: fmt(available, currency) }) : tt("Cash out")}
        </button>
      ) : null}
    </div>
  );
  return (
    <>
      <DesktopDialog open={open} onClose={onClose} label={tt("Balance details")}>
        <PanelHead title={tt("Balance details")} onClose={onClose} />
        <div className="min-h-0 flex-1 overflow-y-auto">{body}</div>
        {footer}
      </DesktopDialog>
      {/* A phone: the shared sheet. */}
      <BottomSheet isOpen={open} onClose={onClose} label={tt("Balance details")}>
        <PanelHead title={tt("Balance details")} />
        {body}
        {footer}
      </BottomSheet>
    </>
  );
}

// ─── Disputes ─────────────────────────────────────────────────────────────────

type CreatorDispute = {
  id: string;
  amountMinor: number;
  currency: string;
  productTitle: string | null;
  reason: string;
  stage: "inquiry" | "respond" | "review" | "won" | "lost" | "closed";
  label: string;
  line: string;
  tone: "neutral" | "attention" | "critical" | "good";
  openedAt: string | null;
  evidenceDueBy: string | null;
  closedAt: string | null;
  noteSent: boolean;
  canAddNote: boolean;
};

const DISPUTE_TONE: Record<CreatorDispute["tone"], Tone> = { neutral: "neutral", attention: "attention", critical: "critical", good: "success" };

/**
 * DISPUTES, IN STORELIB'S WORDS. Drawn only when there is a case: each one
 * with the sale, Stripe's reason in plain words, where it is, the day
 * evidence is due while it is open, and how it ended once it is closed.
 * Storelib answers the bank (the sale was charged on Storelib's own
 * account), so the creator's part is Add evidence: what proves the sale,
 * kept for Storelib to send. Read from /api/payments/disputes; nothing here
 * names a Stripe id. `#disputes` is where the dispute emails link to.
 */
function DisputesCard() {
  const [rows, setRows] = useState<CreatorDispute[] | null>(null);
  const [noteFor, setNoteFor] = useState<CreatorDispute | null>(null);
  const [showPast, setShowPast] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/payments/disputes", { cache: "no-store" });
      const json = await r.json();
      setRows(Array.isArray(json.disputes) ? json.disputes : []);
    } catch {
      setRows([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /* Landing on #disputes from an email: scroll to it once it is drawn. */
  useEffect(() => {
    if (!rows?.length || window.location.hash !== "#disputes") return;
    document.getElementById("disputes")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [rows]);

  if (!rows || rows.length === 0) return null;
  const open = rows.filter((r) => !r.closedAt);
  const past = rows.filter((r) => r.closedAt);
  const shown = showPast ? rows : open.length > 0 ? open : past.slice(0, 3);

  return (
    <section id="disputes" aria-label={tt("Disputes")} data-disputes="" className={cn(card, "scroll-mt-24 overflow-hidden animate-in fade-in-0 duration-300")}>
      <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-3">
        <h2 className="text-[13px] font-semibold text-[#1a1a2e]">{tt("Disputes")}</h2>
        <span className="text-[12px] text-[#6b7280]">{open.length > 0 ? tt("{length} open", { length: open.length }) : tt("None open")}</span>
      </div>
      <ul>
        {shown.map((d) => {
          const due = d.evidenceDueBy ? new Date(d.evidenceDueBy).toLocaleDateString(appLocale(), zoned({ month: "short", day: "numeric" })) : null;
          return (
            <li key={d.id} data-dispute={d.stage} className="flex flex-col gap-2.5 border-t border-[#f1f2f4] px-4 py-3.5 sm:flex-row sm:items-center sm:gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="min-w-0 truncate text-[14px] font-medium text-[#1a1a2e]">{d.productTitle || tt("A sale")}</span>
                  <StatusBadge tone={DISPUTE_TONE[d.tone]}>{d.label}</StatusBadge>
                </div>
                <p className="mt-1 text-[12.5px] leading-[18px] text-[#4b5563]">{d.reason}</p>
                <p className="mt-0.5 text-[12px] leading-[17px] text-[#6b7280]">
                  {d.line}
                  {due ? <span className="font-medium text-[#1a1a2e]"> {tt("Evidence by {due}.", { due })}</span> : null}
                </p>
              </div>
              <div className="flex shrink-0 items-center justify-between gap-3 sm:flex-col sm:items-end sm:gap-1.5">
                <span className="text-[14px] font-semibold tabular-nums text-[#1a1a2e]">{fmt(d.amountMinor, d.currency)}</span>
                {d.canAddNote ? (
                  <button
                    type="button"
                    onClick={() => setNoteFor(d)}
                    className={cn(secondaryDepth, "h-11 rounded-xl px-4 text-[14px] sm:h-8 sm:rounded-lg sm:px-3 sm:text-[13px]")}
                  >
                    {d.noteSent ? tt("Update evidence") : tt("Add evidence")}
                  </button>
                ) : d.noteSent ? (
                  <span className="inline-flex items-center gap-1 text-[12px] text-[#067647]">
                    <Check className="h-3 w-3" strokeWidth={3} /> {tt("Evidence sent")}
                  </span>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      {past.length > 0 && (open.length > 0 || past.length > 3) ? (
        <button
          type="button"
          onClick={() => setShowPast((v) => !v)}
          className="flex h-11 w-full cursor-pointer items-center justify-center border-t border-[#f1f2f4] bg-[#fafafb] text-[12px] font-medium text-[#4b5563] transition-colors hover:text-[#1a1a2e] md:h-10"
        >
          {showPast ? tt("Show open only") : tt("Show {length} closed", { length: past.length })}
        </button>
      ) : null}
      <EvidencePanel dispute={noteFor} onClose={() => setNoteFor(null)} onSaved={() => { setNoteFor(null); void load(); }} />
    </section>
  );
}

/** Add evidence: a few plain sentences about the sale, kept for Storelib to send to the bank. A dialog on a computer, the shared sheet on a phone. */
function EvidencePanel({ dispute, onClose, onSaved }: { dispute: CreatorDispute | null; onClose: () => void; onSaved: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();
  const open = !!dispute;

  useEffect(() => {
    if (open) {
      setText("");
      setError(null);
    }
  }, [open, dispute?.id]);

  const save = async () => {
    if (!dispute || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/payments/disputes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: dispute.id, note: text }),
      });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(typeof json.error === "string" ? json.error : tt("We couldn't save that just now."));
      toast({ title: tt("Evidence sent"), description: tt("Storelib includes it in the answer to the bank.") });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : tt("We couldn't save that just now."));
    } finally {
      setBusy(false);
    }
  };

  const body = (
    <div className="px-5 pb-2 pt-3">
      <p className="text-[13px] leading-5 text-[#4b5563]">
        {tt("Describe what shows the sale was real: what the buyer bought, that the files were delivered or downloaded, and any messages with them. Plain words are best.")}
      </p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, 4000))}
        rows={6}
        placeholder={tt("The buyer bought my preset pack on Oct 3, got the download email and downloaded the files twice the same day.")}
        className="mt-3 w-full resize-y rounded-[10px] border border-[#e3e5e8] bg-white px-3 py-2.5 text-[16px] leading-6 text-[#1a1a2e] outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-[#9ca3af] focus:border-[#c9ccd3] focus:shadow-[0_0_0_3px_rgba(17,17,19,0.06)] sm:text-[14px] sm:leading-5"
      />
      <div className="mt-1 flex items-center justify-between text-[11px] text-[#9ca3af]">
        <span>{error ? <span className="text-[#c4290c]">{error}</span> : tt("Only Storelib sees this.")}</span>
        <span className="tabular-nums">{text.length} / 4000</span>
      </div>
    </div>
  );
  const footer = (
    <div className="flex flex-col-reverse gap-2 border-t border-[#eef0f2] px-5 py-3 sm:flex-row sm:justify-end">
      <button type="button" className={SHEET_SECONDARY} onClick={onClose}>{tt("Cancel")}</button>
      <button type="button" className={SHEET_PRIMARY} onClick={() => void save()} disabled={busy || text.trim().length < 10}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        {busy ? tt("Sending") : tt("Send evidence")}
      </button>
    </div>
  );
  return (
    <>
      <DesktopDialog open={open} onClose={onClose} label={tt("Add evidence")}>
        <PanelHead title={tt("Add evidence")} description={dispute ? `${dispute.productTitle || tt("A sale")}, ${fmt(dispute.amountMinor, dispute.currency)}` : undefined} onClose={onClose} />
        {body}
        {footer}
      </DesktopDialog>
      <BottomSheet isOpen={open} onClose={onClose} label={tt("Add evidence")}>
        <PanelHead title={tt("Add evidence")} description={dispute ? `${dispute.productTitle || tt("A sale")}, ${fmt(dispute.amountMinor, dispute.currency)}` : undefined} />
        {body}
        {footer}
      </BottomSheet>
    </>
  );
}

// ─── Order Timeline ────────────────────────────────────────────────────────────

function OrderTimeline({
  orderId,
  amountCents,
}: {
  orderId: string;
  amountCents: number;
}) {
  const isFree = !amountCents || amountCents === 0;
  const [timeline, setTimeline] = useState<TimelineItem[]>([]);
  const [loading, setLoading] = useState(!isFree);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isFree) return;
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const r = await fetch(`/api/stripe/order-timeline?orderId=${orderId}`);
        const json = await r.json();
        if (cancelled) return;
        if (json.error) throw new Error(json.error);
        setTimeline(json.timeline || []);
      } catch (e: any) {
        if (!cancelled) setError(e.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [orderId, isFree]);

  if (isFree)
    return <p className="text-[13px] text-[#6b7280]">{tt("A free order has no payout.")}</p>;
  /* The timeline's own shape, three steps of it, while it is read. */
  if (loading) return <ShimmerRows rows={3} rowHeight={45} cols={["40%", "20%"]} divided={false} lead inset={false} />;
  if (error) return <p className="text-[13px] text-[#b42318]">{error}</p>;
  if (!timeline.length)
    return <p className="text-[13px] text-[#6b7280]">{tt("Nothing to show yet.")}</p>;

  /*
    Each step a dot on a thin line: done in ink with a tick, waiting on
    Stripe with the attention ring, still to come as an empty ring. The same
    three states the Orders timeline draws, in its colours rather than violet.
  */
  return (
    <ol className="space-y-0.5">
      {timeline.map((item, i) => {
        const isLast = i === timeline.length - 1;
        return (
          <li key={item.id} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span
                className={cn(
                  "flex h-5 w-5 shrink-0 items-center justify-center rounded-full",
                  item.status === "completed"
                    ? "bg-[#1a1a2e] text-white"
                    : item.status === "pending"
                      ? "border-[1.5px] border-[#d9a400] bg-[#fffaeb]"
                      : "border-[1.5px] border-[#d1d5db] bg-white",
                )}
              >
                {item.status === "completed" ? <Check className="h-3 w-3" strokeWidth={3} /> : null}
              </span>
              {!isLast && (
                <span
                  className={cn(
                    "mt-0.5 min-h-[16px] w-px flex-1",
                    item.status === "completed" ? "bg-[#c9ccd3]" : "bg-[#e5e7eb]",
                  )}
                />
              )}
            </div>
            <div className="min-w-0 pb-3">
              <p
                className={cn(
                  "text-[13px] font-medium leading-5",
                  item.status === "upcoming" ? "text-[#9ca3af]" : "text-[#1a1a2e]",
                )}
              >
                {item.label}
              </p>
              <p className="mt-0.5 text-[12px] leading-snug text-[#6b7280]">
                {item.description}
              </p>
              {item.timestamp && (
                <p className="mt-0.5 text-[12px] tabular-nums text-[#9ca3af]">
                  {fmtDate(item.timestamp)}
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

// ─── An order, opened from the list ────────────────────────────────────────────

/** A titled part of an order's panel, with a hairline above every part but the first. */
function Part({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="border-t border-[#f0f1f3] pt-3.5 first:border-t-0 first:pt-0">
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <h3 className="text-[13px] font-semibold text-[#1a1a2e]">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[96px_minmax(0,1fr)] items-baseline gap-3 py-1 text-[13px] sm:grid-cols-[110px_minmax(0,1fr)]">
      <dt className="text-[#6b7280]">{label}</dt>
      <dd className="min-w-0 break-words text-[#303036]">{children}</dd>
    </div>
  );
}

/**
 * ONE SALE, IN THE ORDERS PAGE'S TERMS. What was bought and for how much,
 * then the payment (what was paid, the fee, what the creator keeps, how it
 * was paid, a refund if there was one), the buyer, the details, and when the
 * money reaches the balance. The actions are the order page's: Invoice,
 * Resend receipt, Change email, and Refund as the one dark button. A
 * dialog from 640px, the shared sheet with the actions pinned under it on a
 * phone.
 *
 * Change email used to be a form whose Save closed it and changed nothing.
 * It sends the address to the same route the Orders page does
 * (app/api/app/orders/[id]/email), which checks the order is this creator's,
 * moves every row of it to the new address and emails the receipt there.
 */
function OrderDetailsModal({
  order: orderProp,
  currency,
  refundOnOpen = false,
  onClose,
  onRefundSuccess,
}: {
  order: OrderPayment | null;
  currency: string;
  /** Opened from a row's Refund: the refund's own panel comes up over it. */
  refundOnOpen?: boolean;
  onClose: () => void;
  /** What this refund gave back (the server's answer) and the order it came from. */
  onRefundSuccess?: (refundedAmountCents: number, order: OrderPayment) => void;
}) {
  const [isVisible, setIsVisible] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [showTimeline, setShowTimeline] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [refundLoading, setRefundLoading] = useState(false);
  const [refundDone, setRefundDone] = useState(false);
  const [showRefundConfirm, setShowRefundConfirm] = useState(false);
  const [refundReason, setRefundReason] = useState("");
  /* The store's own refund reasons (Settings › Returns and refunds), kept on the order. */
  const REFUND_REASONS = useReasons("refund");
  const [refundError, setRefundError] = useState<string | null>(null);
  // Change email + Resend
  const [showEditEmail, setShowEditEmail] = useState(false);
  const [editEmail, setEditEmail] = useState("");
  const [emailSaving, setEmailSaving] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  /* The address an order was moved to in this visit, shown at once. */
  const [emailOverrides, setEmailOverrides] = useState<Record<string, string>>({});
  const [resendLoading, setResendLoading] = useState(false);
  const [receiptResendCounts, setReceiptResendCounts] = useState<Record<string, number>>({});
  // A short notice at the top of the screen, the Orders page's
  const [notification, setNotification] = useState<{ message: string; visible: boolean; type: "success" | "error" }>({ message: "", visible: false, type: "success" });
  const notificationTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showNotification = (message: string, type: "success" | "error" = "success") => {
    if (notificationTimer.current) clearTimeout(notificationTimer.current);
    setNotification({ message, visible: true, type });
    notificationTimer.current = setTimeout(() => setNotification(n => ({ ...n, visible: false })), 4000);
  };
  /**
   * THE ORDER IT WAS SHOWING, KEPT WHILE IT LEAVES. The parent clears the
   * order the moment it is closed, and this returned null on that render, so
   * the phone sheet vanished instead of sliding down.
   */
  const lastOrderRef = useRef(orderProp);
  if (orderProp) lastOrderRef.current = orderProp;
  const order = orderProp ?? lastOrderRef.current;
  const isOpen = !!orderProp;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (isOpen) {
      // Open (or re-open while closing): always re-trigger the open animation
      document.body.style.overflow = "hidden";
      setIsVisible(true);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => setIsAnimating(true)),
      );
    } else {
      // Close animation
      setIsAnimating(false);
      document.body.style.overflow = "";
      const t = setTimeout(() => {
        setIsVisible(false);
      }, 400);
      return () => clearTimeout(t);
    }
    return () => {
      document.body.style.overflow = "";
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]); // Only depend on isOpen to avoid re-trigger loops

  useEffect(() => {
    setShowTimeline(false);
    setRefundDone(false);
    setCopiedId(false);
    setShowRefundConfirm(false);
    setRefundReason("");
    setRefundError(null);
    setShowEditEmail(false);
    setEmailError(null);
  }, [order?.id]);

  /* A row's Refund: the refund's panel over the order's, once the order is there. */
  useEffect(() => {
    if (!orderProp || !refundOnOpen || orderProp.status !== "completed") return;
    setRefundReason("requested_by_customer");
    setRefundError(null);
    setShowRefundConfirm(true);
  }, [orderProp, refundOnOpen]);

  const handleClose = () => {
    setIsAnimating(false);
    setTimeout(() => onClose(), 400);
  };

  /* Escape closes the order on a computer, unless one of its own panels is open over it. */
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || showRefundConfirm || showEditEmail) return;
      if (!window.matchMedia("(min-width: 640px)").matches) return;
      handleClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, showRefundConfirm, showEditEmail]);

  const closeRefundSheet = () => {
    if (refundLoading) return;
    setShowRefundConfirm(false); // useEffect handles the animation
  };

  const openRefund = () => {
    setRefundReason("requested_by_customer");
    setRefundError(null);
    setShowRefundConfirm(true);
  };

  const handleResend = async () => {
    if (!order) return;
    const currentCount = receiptResendCounts[order.id] || 0;
    if (currentCount >= 5) {
      showNotification(tt("Resend limit reached"), "error");
      return;
    }
    if (!order.receipt_token) {
      showNotification(tt("This order has no receipt to send"), "error");
      return;
    }
    setResendLoading(true);
    try {
      const r = await fetch("/api/receipt/resend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ receiptToken: order.receipt_token, orderId: order.id, resendType: "buyer" }),
      });
      const data = await r.json();
      if (r.ok && data.success) {
        const newCounts = { ...receiptResendCounts, [order.id]: currentCount + 1 };
        setReceiptResendCounts(newCounts);
        showNotification(tt("Receipt sent to buyer ({value}/5)", { value: currentCount + 1 }));
      } else {
        showNotification(data.error || tt("Could not resend. Try again."), "error");
      }
    } catch {
      showNotification(tt("Could not resend. Try again."), "error");
    } finally {
      setResendLoading(false);
    }
  };

  const openEditEmail = () => {
    if (!order) return;
    const email = displayEmail(emailOverrides[order.id] || order.buyer?.email || order.buyer_email || order.customer_email) || "";
    setEditEmail(email);
    setEmailError(null);
    setShowEditEmail(true);
  };

  const closeEditEmail = () => {
    if (emailSaving) return;
    setShowEditEmail(false);
  };

  const handleSaveEmail = async () => {
    if (!order) return;
    const email = editEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setEmailError(tt("Enter a full address, like name@example.com"));
      return;
    }
    setEmailSaving(true);
    setEmailError(null);
    try {
      const r = await fetch(`/api/app/orders/${encodeURIComponent(order.id)}/email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data?.error || tt("The email was not changed. Try again."));
      const saved = typeof data?.email === "string" ? data.email : email;
      setEmailOverrides((prev) => ({ ...prev, [order.id]: saved }));
      setShowEditEmail(false);
      showNotification(data?.sent > 0 ? tt("Email changed, receipt sent") : tt("Email changed"));
    } catch (e: any) {
      setEmailError(e?.message || tt("The email was not changed. Try again."));
    } finally {
      setEmailSaving(false);
    }
  };

  const handleCopyId = () => {
    if (!order) return;
    navigator.clipboard.writeText(order.id);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const handleRefundConfirm = async () => {
    if (!order || !refundReason) return;
    setRefundLoading(true);
    setRefundError(null);
    try {
      const r = await fetch("/api/stripe/refund", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id, reason: refundReason }),
      });
      const json = await r.json();
      if (!r.ok || json.error) throw new Error(json.error || tt("Refund failed"));
      setShowRefundConfirm(false);
      if (json.pending) {
        showNotification(tt("Refund is processing"));
        return;
      }
      setRefundDone(true);
      /* What this refund gave back, as the server says (what was left of the order, not the whole of it), so the figures move by that. */
      onRefundSuccess?.(typeof json.amount === "number" ? json.amount : Math.max(0, (order.amount_cents || 0) - (order.status === "refunded" ? order.refund_amount_cents || 0 : 0)), order);
      showNotification(tt("Refund issued"));
    } catch (e: any) {
      setRefundError(e.message);
      showNotification(tt("Could not refund"), "error");
    } finally {
      setRefundLoading(false);
    }
  };

  if (!order || !mounted) return null;

  const net = order.amount_cents - (order.fee_cents || 0);
  const feeRule = order.amount_cents > 0 ? feeRuleOf(order.amount_cents, order.fee_cents || 0, currency, order.product?.type) : null;
  const buyerName = customerNameOf(order);
  const buyerEmail =
    displayEmail(emailOverrides[order.id] || order.buyer?.email || order.buyer_email || order.customer_email);
  const coverImage = order.product?.thumbnail_url;
  const productTitle = order.product?.title || tt("Unknown product");
  const productType = order.product?.type || tt("Digital product");
  const shortId = order.id.slice(0, 8);
  const status = refundDone ? "refunded" : order.status;
  /* A free order took no money: no Refund button at all. */
  const canRefund = order.status === "completed" && !refundDone && order.amount_cents > 0;
  const device = [order.buyer_device_type, order.buyer_os, order.buyer_browser].filter(Boolean).join(", ");
  const method =
    order.payment_method === "card" && order.card_brand
      ? `${order.card_brand.charAt(0).toUpperCase()}${order.card_brand.slice(1)}${order.card_last4 ? ` •••• ${order.card_last4}` : ""}`
      : order.payment_method === "paypal"
        ? "PayPal"
        : order.payment_method === "free"
          ? "Free"
          : order.payment_method
            ? order.payment_method.charAt(0).toUpperCase() + order.payment_method.slice(1)
            : tt("Card");

  const content = (phone: boolean) => (
    <div className="space-y-3.5">
      {/* What was bought */}
      <div className="flex items-center gap-3">
        <Thumb src={coverImage} size={44} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-medium text-[#1a1a2e]">{productTitle}</p>
          <p className="truncate text-[12px] capitalize text-[#6b7280]">{productType}</p>
        </div>
        <span className="shrink-0 text-[14px] font-semibold tabular-nums text-[#1a1a2e]">{fmt(order.amount_cents, currency)}</span>
      </div>

      {order.status === "disputed" ? (
        <Notice
          tone="critical"
          title={tt("The buyer disputed this payment")}
          body={
            <>
              {tt("Your share of this")} {fmt(order.amount_cents, currency)} {tt("sale is held while the buyer's bank decides, which usually takes 60 to 75 days. Storelib answers the bank for you; add your evidence under Disputes on Payouts.")}
            </>
          }
        />
      ) : null}

      {refundDone ? (
        <Notice tone="neutral" title={tt("Refund issued")} body={tt("The buyer gets the money back on their original payment method.")} />
      ) : null}

      <div className="space-y-3.5">
        <Part title={tt("Payment")}>
          <div className="rounded-xl border border-[#eceef1] px-3 py-1.5">
            <Line label={tt("Paid")} value={fmt(order.amount_cents, currency)} />
            <Line
              label={
                <span className="flex min-w-0 flex-col">
                  <span>{tt("Storelib fee")}</span>
                  {feeRule ? <span className="text-[11.5px] font-normal text-[#9ca3af]">{feeRule}</span> : null}
                </span>
              }
              value={`−${fmt(order.fee_cents || 0, currency)}`}
              muted
            />
            <div className="my-1 border-t border-dashed border-[#eceef1]" />
            <Line label={tt("You receive")} value={fmt(net, currency)} strong />
            {order.status === "refunded" && order.refund_amount_cents ? (
              <Line label={tt("Refunded")} value={`−${fmt(order.refund_amount_cents, currency)}`} />
            ) : null}
          </div>
          <dl className="mt-1.5">
            <Field label={tt("Method")}>{method}</Field>
            {order.status === "refunded" && order.refunded_at ? <Field label={tt("Refunded")}>{fmtFullDate(order.refunded_at)}</Field> : null}
            {order.status === "refunded" && order.refund_reason ? <Field label={tt("Reason")}>{order.refund_reason}</Field> : null}
          </dl>
        </Part>

        <Part
          title={tt("Customer")}
          aside={
            <button type="button" onClick={openEditEmail} className="-mr-1 cursor-pointer rounded-md px-1 text-[12px] font-medium text-[#4b5563] underline-offset-2 hover:text-[#1a1a2e] hover:underline max-sm:-my-3 max-sm:h-11">
              {tt("Change email")}
            </button>
          }
        >
          <dl>
            <Field label={tt("Name")}>{buyerName || <span className="text-[#9ca3af]">{tt("Not given")}</span>}</Field>
            <Field label={tt("Email")}>{buyerEmail ? <span className="break-all">{buyerEmail}</span> : <span className="text-[#9ca3af]">{tt("No email")}</span>}</Field>
            {order.buyer_country ? <Field label={tt("Country")}>{order.buyer_country}</Field> : null}
            {device ? <Field label={tt("Device")}>{device}</Field> : null}
          </dl>
        </Part>

        <Part title={tt("Details")}>
          <dl>
            <Field label={tt("Placed")}>{fmtFullDate(order.created_at)}</Field>
            <Field label={tt("Order")}>
              <span className="inline-flex items-center gap-1.5">
                <code className="rounded bg-[#f3f4f6] px-1.5 py-0.5 font-mono text-[12px] text-[#303036]">#{shortId}</code>
                <button
                  type="button"
                  onClick={handleCopyId}
                  aria-label={tt("Copy order ID")}
                  className="-my-1 flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-[#9ca3af] hover:bg-[#f1f2f4] hover:text-[#4b5563] max-sm:-my-2.5 max-sm:h-11 max-sm:w-11"
                >
                  {copiedId ? <Check className="h-3.5 w-3.5 text-[#15803d]" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              </span>
            </Field>
          </dl>
        </Part>

        <Part title={tt("Payout")}>
          {order.amount_cents === 0 ? (
            <p className="text-[13px] text-[#6b7280]">{tt("A free order has no payout.")}</p>
          ) : phone || showTimeline ? (
            <OrderTimeline orderId={order.id} amountCents={order.amount_cents} />
          ) : (
            <button
              type="button"
              onClick={() => setShowTimeline(true)}
              className={cn(secondaryDepth, "h-8 rounded-lg px-3 text-[13px]")}
            >
              <Clock className="h-3.5 w-3.5" /> {tt("Show when it reaches your balance")}
            </button>
          )}
        </Part>
      </div>
    </div>
  );

  /* The four actions, in the order a creator reaches for them. */
  const invoice = order.stripe_payment_intent_id ? (
    <a
      href={`/api/stripe/invoice?orderId=${order.id}`}
      target="_blank"
      rel="noopener noreferrer"
      className={SHEET_SECONDARY}
    >
      <FileText className="h-3.5 w-3.5" />
      {tt("Invoice")}
    </a>
  ) : (
    <button type="button" disabled className={SHEET_SECONDARY} title={tt("No invoice for this order")}>
      <FileText className="h-3.5 w-3.5" />
      {tt("Invoice")}
    </button>
  );
  const resend = (
    <button type="button" onClick={handleResend} disabled={resendLoading} className={SHEET_SECONDARY}>
      {resendLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
      {resendLoading ? tt("Sending") : tt("Resend receipt{value}", { value: receiptResendCounts[order.id] ? ` (${receiptResendCounts[order.id]}/5)` : "" })}
    </button>
  );
  const changeEmail = (
    <button type="button" onClick={openEditEmail} className={SHEET_SECONDARY}>
      <Mail className="h-3.5 w-3.5" />
      {tt("Change email")}
    </button>
  );
  const refund = canRefund ? (
    <button type="button" onClick={openRefund} className={SHEET_PRIMARY}>
      <RotateCcw className="h-3.5 w-3.5" />
      {tt("Refund")}
    </button>
  ) : null;

  const refundBody = (
    <div className="grid gap-3 px-5 py-4">
      <div className="flex items-center gap-3 rounded-xl border border-[#eceef1] p-3">
        <Thumb src={order.product?.thumbnail_url} size={40} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium text-[#1a1a2e]">{order.product?.title || tt("Product")}</p>
          <p className="truncate text-[12px] text-[#6b7280]">{displayEmail(order.buyer_email || order.customer_email) || ""}</p>
        </div>
        <p className="shrink-0 text-[13px] font-semibold tabular-nums text-[#1a1a2e]">{fmt(order.amount_cents, currency)}</p>
      </div>
      {/* The reason: one field showing the choice, opening into the list right under it (in place, so the dialog never clips it). */}
      <RefundReasonField label={tt("Reason")} options={REFUND_REASONS.filter((opt) => opt.value)} value={refundReason} onChange={setRefundReason} />
      {refundError ? (
        <p role="alert" className="flex items-start gap-2 rounded-lg bg-[#fef3f2] px-3 py-2 text-[13px] text-[#8a1c0f]">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {refundError}
        </p>
      ) : null}
    </div>
  );
  const refundFooter = (
    <div className="flex flex-col-reverse gap-2 border-t border-[#eef0f2] px-5 py-3 sm:flex-row sm:justify-end">
      <button type="button" onClick={closeRefundSheet} disabled={refundLoading} className={SHEET_SECONDARY}>
        {tt("Cancel")}
      </button>
      <button type="button" onClick={handleRefundConfirm} disabled={refundLoading || !refundReason} className={SHEET_PRIMARY}>
        {refundLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        {refundLoading ? tt("Refunding") : tt("Refund {value}", { value: fmt(order.amount_cents, currency) })}
      </button>
    </div>
  );
  const refundDescription = tt("The money goes back to the buyer's original payment method, and they get an email about it.");

  const trimmedEmail = editEmail.trim();
  const currentEmail = (buyerEmail || "").trim().toLowerCase();
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail) && trimmedEmail.toLowerCase() !== currentEmail;
  const emailBody = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (emailValid) handleSaveEmail();
      }}
    >
      <div className="px-5 py-4">
        <input
          type="email"
          inputMode="email"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-label={tt("New email address")}
          value={editEmail}
          onChange={(e) => setEditEmail(e.target.value)}
          placeholder="name@example.com"
          className={FIELD}
        />
        {emailError ? <p role="alert" className="mt-1.5 text-[12px] text-[#b42318]">{emailError}</p> : null}
      </div>
      <div className="flex flex-col-reverse gap-2 border-t border-[#eef0f2] px-5 py-3 sm:flex-row sm:justify-end">
        <button type="button" onClick={closeEditEmail} disabled={emailSaving} className={SHEET_SECONDARY}>
          {tt("Cancel")}
        </button>
        <button type="submit" disabled={!emailValid || emailSaving} className={SHEET_PRIMARY}>
          {emailSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {emailSaving ? tt("Saving") : tt("Save and send")}
        </button>
      </div>
    </form>
  );
  const emailDescription = tt("Order #{shortId} moves to the new address, and the receipt with the download link is sent there.", { shortId });

  return createPortal(
    <>
      {/* ── A computer: a dialog ── */}
      {isVisible && (
      <div className="fixed inset-0 z-50 hidden items-center justify-center p-4 sm:flex">
        <div
          className={cn(
            "absolute inset-0 bg-black/40 transition-opacity",
            isAnimating ? "opacity-100" : "opacity-0",
          )}
          style={{ transitionDuration: "400ms" }}
          onClick={handleClose}
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-label={tt("Order #{shortId}", { shortId })}
          className={cn(
            DIALOG_PANEL,
            "max-h-[min(78vh,720px)] max-w-[520px] transition-[opacity,scale]",
            /* The refund takes the order's place, under the same shade: one dialog at a time, never one stacked on another. */
            isAnimating && !showRefundConfirm ? "opacity-100 scale-100" : "pointer-events-none opacity-0 scale-[0.97]",
          )}
          style={{
            transitionDuration: "400ms",
            transitionTimingFunction: "cubic-bezier(0.32,0.72,0,1)",
          }}
        >
          <div className="flex items-start justify-between gap-3 border-b border-[#eef0f2] px-5 pb-3 pt-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <h2 className="text-[16px] font-semibold text-[#1a1a2e]">{tt("Order #{shortId}", { shortId })}</h2>
                <SaleBadge status={status} />
              </div>
              <p className="mt-0.5 truncate text-[13px] text-[#6b7280]">
                {fmtDate(order.created_at)}
                {buyerName ? ` · ${buyerName}` : buyerEmail ? ` · ${buyerEmail}` : ""}
              </p>
            </div>
            <button type="button" aria-label={tt("Close")} onClick={handleClose} className={cn(iconButton, "-mr-1.5")}>
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="wb-slim-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
            {content(false)}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#eef0f2] px-5 py-3">
            {invoice}
            {resend}
            {changeEmail}
            {refund}
          </div>
        </div>
      </div>
      )}

      {/* ── A phone: the shared sheet ──
          Change email and Refund open over it rather than closing it first:
          closing cleared the order, and the refund sheet that was meant to
          follow 450ms later had no order to show. */}
      <BottomSheet
        isOpen={isOpen}
        onClose={onClose}
        label={tt("Order #{shortId}", { shortId })}
        fill
        maxHeight="min(86dvh, 720px)"
        header={
          <div className="flex items-start justify-between gap-3 border-b border-[#eef0f2] px-4 pb-3 pt-1">
            <div className="min-w-0">
              <h3 className="text-[16px] font-semibold text-[#1a1a2e]">{tt("Order #{shortId}", { shortId })}</h3>
              <p className="mt-0.5 truncate text-[12px] text-[#6b7280]">{fmtDate(order.created_at)}</p>
            </div>
            <SaleBadge status={status} />
          </div>
        }
      >
        <div className="wb-slim-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 [-webkit-overflow-scrolling:touch]">
          {content(true)}
        </div>
        {/* The actions, pinned under the order: two to a row, each 44px. */}
        <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-[#eef0f2] bg-white px-4 pb-2 pt-3">
          {invoice}
          {resend}
          {changeEmail}
          {refund}
        </div>
      </BottomSheet>

      {/* ── Refund: a dialog over the order on a computer ── */}
      <DesktopDialog open={showRefundConfirm} onClose={closeRefundSheet} label={tt("Refund this sale")} z="z-[60]" dim={false}>
        <PanelHead title={tt("Refund this sale")} description={refundDescription} onClose={closeRefundSheet} />
        {refundBody}
        {refundFooter}
      </DesktopDialog>

      {/* A phone: the shared sheet, over the order's own. */}
      <BottomSheet isOpen={showRefundConfirm} onClose={closeRefundSheet} label={tt("Refund this sale")} dismissible={!refundLoading}>
        <PanelHead title={tt("Refund this sale")} description={refundDescription} />
        {refundBody}
        {refundFooter}
      </BottomSheet>

      {/* ── Change email: a dialog on a computer ── */}
      {showEditEmail && order && (
        <div data-app-sheet="open" className="fixed inset-0 z-[210] hidden items-center justify-center p-4 sm:flex">
          <div className="absolute inset-0 bg-black/40 animate-in fade-in duration-200" onClick={closeEditEmail} />
          <div role="dialog" aria-modal="true" aria-label={tt("Change customer email")} className={cn(DIALOG_PANEL, "max-w-[440px] animate-in fade-in-0 zoom-in-95 duration-200")}>
            <PanelHead title={tt("Change customer email")} description={emailDescription} onClose={closeEditEmail} />
            {emailBody}
          </div>
        </div>
      )}

      {/* A phone: the shared sheet, on the keyboard. */}
      <BottomSheet isOpen={showEditEmail} onClose={closeEditEmail} label={tt("Change customer email")} aboveKeyboard dismissible={!emailSaving}>
        <PanelHead title={tt("Change customer email")} description={emailDescription} />
        {emailBody}
      </BottomSheet>

      {/* The notice at the top of the screen, the Orders page's own */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed left-1/2 top-[calc(68px+env(safe-area-inset-top,0px)+12px)] z-[220] -translate-x-1/2 md:top-[calc(58px+env(safe-area-inset-top,0px)+12px)]"
      >
        {notification.visible ? (
          <div
            className={cn(
              "flex max-w-[calc(100vw-2rem)] items-center gap-2 truncate rounded-xl px-4 py-2.5 text-[13px] font-medium text-white shadow-lg animate-in fade-in-0 slide-in-from-top-2 duration-200",
              notification.type === "error" ? "bg-[#b42318]" : "bg-[#1a1a2e]",
            )}
          >
            {notification.type === "error" ? <AlertCircle className="h-4 w-4 shrink-0 text-white/80" /> : <Check className="h-4 w-4 shrink-0 text-[#86efac]" />}
            <span className="truncate">{notification.message}</span>
          </div>
        ) : null}
      </div>
    </>,
    document.body,
  );
}

// ─── CSV Export helpers ───────────────────────────────────────────────────────

function downloadCsv(filename: string, rows: string[][]): void {
  const header = rows[0];
  const body = rows.slice(1);
  const escape = (v: string) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = [header, ...body].map((r) => r.map(escape).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function exportOrdersCsv(orders: OrderPayment[], currency: string): void {
  /* Each sale in the currency it was charged in, with that currency's decimals, and the currency in its own column. */
  const plain = (minor: number, c: string) => plainStripeMinor(minor, c);
  const rows: string[][] = [
    [tt("Date"), tt("Order ID"), tt("Product"), tt("Customer Email"), tt("Amount"), tt("Currency"), tt("Status"), tt("Refunded Amount")],
    ...orders.map((o) => {
      const c = (o.currency || currency).toUpperCase();
      return [
        new Date(o.created_at).toLocaleDateString(appLocale(), zoned()),
        o.id,
        o.product?.title || "",
        displayEmail(o.buyer_email || o.customer_email) || "",
        plain(o.amount_cents, c),
        c,
        o.status,
        o.refund_amount_cents ? plain(o.refund_amount_cents, c) : "",
      ];
    }),
  ];
  downloadCsv(`earnings-${new Date().toISOString().split("T")[0]}.csv`, rows);
}

/** One page of payouts from /api/stripe/payouts: the first (after null), or the page after a payout. */
async function payoutPage(after: string | null): Promise<{ payouts: StripePayout[]; hasMore: boolean }> {
  const r = await fetch(after ? `/api/stripe/payouts?after=${encodeURIComponent(after)}` : "/api/stripe/payouts");
  const json = await r.json();
  if (!r.ok || json.error || json.unavailable?.payouts) throw new Error("payouts read failed");
  return { payouts: Array.isArray(json.payouts) ? json.payouts : [], hasMore: (after ? json.hasMore : json.payoutsHasMore) === true };
}

/** The payouts file, every payout and not only the latest 100 (lib/payments/payout-pages). False when there was nothing to put in it. */
async function exportPayoutsCsv(): Promise<boolean> {
  const { payouts } = await allPayoutPages(payoutPage);
  if (!payouts.length) return false;
  const rows: string[][] = [
    [tt("Date"), tt("Amount"), tt("Currency"), tt("Status"), tt("Arrival Date"), tt("Destination")],
    ...payouts.map((p: any) => [
      new Date(p.created * 1000).toLocaleDateString(appLocale(), zoned()),
      plainStripeMinor(p.amount, p.currency || "usd"),
      p.currency.toUpperCase(),
      p.status,
      p.arrival_date
        ? new Date(p.arrival_date * 1000).toLocaleDateString(appLocale(), zoned({ timeZone: "UTC" }))
        : "",
      p.destination || "",
    ]),
  ];
  downloadCsv(`payouts-${new Date().toISOString().split("T")[0]}.csv`, rows);
  return true;
}

// ─── Tax Documents Section ────────────────────────────────────────────────────

function TaxDocumentsSection({
  taxData,
  currency,
}: {
  taxData: {
    currentYear: { year: number; grossCents: number; transactionCount: number; isEligible: boolean };
    previousYear: { year: number; grossCents: number; transactionCount: number; isEligible: boolean };
    stripeExpressDashboardUrl: string | null;
  } | null;
  currency: string;
}) {
  const [downloadingYear, setDownloadingYear] = useState<number | null>(null);
  const [summaryData, setSummaryData] = useState<any>(null);
  const [showSummary, setShowSummary] = useState(false);

  if (!taxData) return null;

  const years = [taxData.previousYear, taxData.currentYear].filter(
    (y) => y.grossCents > 0 || y.transactionCount > 0,
  );

  // Don't show section if seller has never earned anything
  if (years.length === 0) return null;

  const handleDownloadDraft = async (year: number) => {
    setDownloadingYear(year);
    try {
      const r = await fetch(`/api/stripe/tax-summary?year=${year}`);
      if (!r.ok) throw new Error(tt("Failed to fetch"));
      const data = await r.json();
      setSummaryData(data);
      setShowSummary(true);
    } catch {
      // silent
    } finally {
      setDownloadingYear(null);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const fmtUsd = (cents: number) =>
    new Intl.NumberFormat(appLocale(), {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 2,
    }).format(cents / 100);

  return (
    <>
      <div className="bg-white rounded-2xl border border-[#e5e7eb]/60 shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#f3f4f6] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#f5f3ff] flex items-center justify-center">
              <FileText className="h-4 w-4 text-[#8b5cf6]" />
            </div>
            <div>
              <h3 className="text-[14px] font-semibold text-[#1a1a2e]">{tt("Tax Documents")}</h3>
              <p className="text-[11px] text-[#9ca3af]">{tt("1099-K forms and earnings summaries")}</p>
            </div>
          </div>
        </div>

        <div className="divide-y divide-[#f3f4f6]">
          {years.map((yearData) => {
            const threshold = 2000000; // $20,000 in cents
            const txThreshold = 200;
            const progressPct = Math.min(100, Math.round((yearData.grossCents / threshold) * 100));
            const txProgressPct = Math.min(100, Math.round((yearData.transactionCount / txThreshold) * 100));
            const isCurrentYear = yearData.year === new Date().getFullYear();

            return (
              <div key={yearData.year} className="px-5 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-semibold text-[#1a1a2e]">
                        {tt("{year} Tax Year", { year: yearData.year })}
                      </span>
                      {yearData.isEligible ? (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#dcfce7] text-[#16a34a]">
                          {tt("1099-K Eligible")}
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#f3f4f6] text-[#6b7280]">
                          {tt("Below Threshold")}
                        </span>
                      )}
                    </div>

                    <div className="mt-2 space-y-1.5">
                      {/* Gross earnings progress */}
                      <div>
                        <div className="flex items-center justify-between mb-0.5">
                          <span className="text-[11px] text-[#6b7280]">
                            {tt("Gross earnings:")} {fmtUsd(yearData.grossCents)}
                          </span>
                          <span className="text-[11px] text-[#9ca3af]">
                            {fmtUsd(threshold)} {tt("threshold")}
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-[#f3f4f6] rounded-full overflow-hidden">
                          <div
                            className={cn(
                              "h-full rounded-full transition-all",
                              yearData.grossCents >= threshold ? "bg-[#16a34a]" : "bg-[#8b5cf6]",
                            )}
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                      </div>

                      {/* Transaction count progress */}
                      <div>
                        <div className="flex items-center justify-between mb-0.5">
                          <span className="text-[11px] text-[#6b7280]">
                            {tt("Transactions: {value}", { value: yearData.transactionCount.toLocaleString(appLocale()) })}
                          </span>
                          <span className="text-[11px] text-[#9ca3af]">
                            {tt("{txThreshold} threshold", { txThreshold })}
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-[#f3f4f6] rounded-full overflow-hidden">
                          <div
                            className={cn(
                              "h-full rounded-full transition-all",
                              yearData.transactionCount >= txThreshold ? "bg-[#16a34a]" : "bg-[#8b5cf6]",
                            )}
                            style={{ width: `${txProgressPct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    {yearData.isEligible ? (
                      <p className="text-[11px] text-[#16a34a] mt-2">
                        {isCurrentYear
                          ? tt("You're on track to receive a 1099-K. Stripe will email it by January 31.")
                          : tt("Your 1099-K is available. Check your email or download from Stripe.")
                        }
                      </p>
                    ) : (
                      <p className="text-[11px] text-[#6b7280] mt-2">
                        {isCurrentYear
                          ? tt("You haven't met the federal 1099-K threshold yet this year.")
                          : tt("You didn't meet the threshold. Download a draft summary for your tax professional.")
                        }
                      </p>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex flex-col gap-1.5 shrink-0">
                    {yearData.isEligible && !isCurrentYear && taxData.stripeExpressDashboardUrl ? (
                      <a
                        href={taxData.stripeExpressDashboardUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium text-white bg-[#8b5cf6] hover:bg-[#7c3aed] rounded-lg transition-colors"
                      >
                        <Download className="h-3 w-3" />
                        {tt("1099-K")}
                      </a>
                    ) : null}
                    {!isCurrentYear && (
                      <button
                        onClick={() => handleDownloadDraft(yearData.year)}
                        disabled={downloadingYear === yearData.year}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium text-[#374151] bg-[#f3f4f6] hover:bg-[#e5e7eb] rounded-lg transition-colors disabled:opacity-50"
                      >
                        {downloadingYear === yearData.year ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <FileText className="h-3 w-3" />
                        )}
                        {tt("Draft Summary")}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Info footer */}
        <div className="px-5 py-3 bg-[#fafafa] border-t border-[#f3f4f6]">
          <p className="text-[11px] text-[#9ca3af] leading-relaxed">
            {tt("You'll receive a 1099-K if you earned $20,000+ across 200+ transactions in a tax year. Stripe sends official forms directly to your email by January 31.")}
            {taxData.stripeExpressDashboardUrl && (
              <>
                {" "}{tt("You can also access forms from your")}{" "}
                <a
                  href={taxData.stripeExpressDashboardUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#8b5cf6] hover:underline"
                >
                  {tt("Stripe Dashboard")}
                </a>.
              </>
            )}
          </p>
        </div>
      </div>

      {/* ── Draft Summary Modal ── */}
      {showSummary && summaryData && createPortal(
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center"
          onClick={(e) => { if (e.target === e.currentTarget) setShowSummary(false); }}
        >
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
          <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl shadow-2xl m-4">
            {/* Header */}
            <div className="sticky top-0 bg-white border-b border-[#e5e7eb] px-6 py-4 flex items-center justify-between rounded-t-2xl z-10">
              <div>
                <h2 className="text-[16px] font-bold text-[#1a1a2e]">
                  {tt("{year} Earnings Summary", { year: summaryData.year })}
                </h2>
                <p className="text-[11px] text-[#9ca3af] mt-0.5">{tt("Draft, not an official tax document")}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handlePrint}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium text-[#374151] bg-[#f3f4f6] hover:bg-[#e5e7eb] rounded-lg transition-colors"
                >
                  <Download className="h-3 w-3" />
                  {tt("Print / Save PDF")}
                </button>
                <button onClick={() => setShowSummary(false)} className="p-1.5 hover:bg-[#f3f4f6] rounded-lg transition-colors">
                  <X className="h-4 w-4 text-[#6b7280]" />
                </button>
              </div>
            </div>

            {/* Content */}
            <div className="px-6 py-5 space-y-6 print:px-0">
              {/* Disclaimer */}
              <div className="px-4 py-3 bg-[#fffbeb] border border-[#fde68a] rounded-xl">
                <div className="flex gap-2">
                  <AlertCircle className="h-4 w-4 text-[#d97706] shrink-0 mt-0.5" />
                  <p className="text-[12px] text-[#92400e] leading-relaxed">
                    {summaryData.disclaimer}
                  </p>
                </div>
              </div>

              {/* Summary totals */}
              <div>
                <h3 className="text-[13px] font-semibold text-[#1a1a2e] mb-3">{tt("Summary for {sellerName}", { sellerName: summaryData.sellerName })}</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-[#f9fafb] rounded-xl px-4 py-3">
                    <p className="text-[11px] text-[#6b7280]">{tt("Gross Earnings")}</p>
                    <p className="text-[16px] font-bold text-[#1a1a2e] mt-0.5">{fmtUsd(summaryData.grossEarnings)}</p>
                  </div>
                  <div className="bg-[#f9fafb] rounded-xl px-4 py-3">
                    <p className="text-[11px] text-[#6b7280]">{tt("Platform Fees")}</p>
                    <p className="text-[16px] font-bold text-[#ef4444] mt-0.5">-{fmtUsd(summaryData.platformFees)}</p>
                  </div>
                  <div className="bg-[#f9fafb] rounded-xl px-4 py-3">
                    <p className="text-[11px] text-[#6b7280]">{tt("Refunds")}</p>
                    <p className="text-[16px] font-bold text-[#ef4444] mt-0.5">-{fmtUsd(summaryData.refunds)}</p>
                  </div>
                  <div className="bg-[#f5f3ff] rounded-xl px-4 py-3">
                    <p className="text-[11px] text-[#6b7280]">{tt("Net Earnings")}</p>
                    <p className="text-[16px] font-bold text-[#8b5cf6] mt-0.5">{fmtUsd(summaryData.netEarnings)}</p>
                  </div>
                </div>
                <p className="text-[11px] text-[#9ca3af] mt-2">
                  {tt("{value} transactions total", { value: summaryData.transactionCount.toLocaleString(appLocale()) })}
                </p>
                {summaryData.disputesLost > 0 ? (
                  <p className="text-[11px] text-[#9ca3af] mt-1" data-disputes-lost="">
                    {tt("Lost disputes: -{amount}, already taken off net earnings", { amount: fmtUsd(summaryData.disputesLost) })}
                  </p>
                ) : null}
              </div>

              {/* Monthly breakdown */}
              {summaryData.monthlyBreakdown?.length > 0 && (
                <div>
                  <h3 className="text-[13px] font-semibold text-[#1a1a2e] mb-3">{tt("Monthly Breakdown")}</h3>
                  <div className="border border-[#e5e7eb] rounded-xl overflow-hidden">
                    <table className="w-full text-[12px]">
                      <thead>
                        <tr className="bg-[#f9fafb]">
                          <th className="text-left px-4 py-2.5 text-[#6b7280] font-medium">{tt("Month")}</th>
                          <th className="text-right px-4 py-2.5 text-[#6b7280] font-medium">{tt("Gross")}</th>
                          <th className="text-right px-4 py-2.5 text-[#6b7280] font-medium">{tt("Fees")}</th>
                          <th className="text-right px-4 py-2.5 text-[#6b7280] font-medium">{tt("Net")}</th>
                          <th className="text-right px-4 py-2.5 text-[#6b7280] font-medium">{tt("# Txns")}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#f3f4f6]">
                        {summaryData.monthlyBreakdown.map((m: any) => (
                          <tr key={m.month} className="hover:bg-[#fafafa]">
                            <td className="px-4 py-2.5 text-[#374151] font-medium">{m.monthLabel}</td>
                            <td className="px-4 py-2.5 text-right text-[#374151]">{fmtUsd(m.grossCents)}</td>
                            <td className="px-4 py-2.5 text-right text-[#ef4444]">-{fmtUsd(m.feesCents)}</td>
                            <td className="px-4 py-2.5 text-right text-[#1a1a2e] font-medium">{fmtUsd(m.netCents)}</td>
                            <td className="px-4 py-2.5 text-right text-[#6b7280]">{m.transactionCount}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Product breakdown */}
              {summaryData.productBreakdown?.length > 0 && (
                <div>
                  <h3 className="text-[13px] font-semibold text-[#1a1a2e] mb-3">{tt("By Product")}</h3>
                  <div className="border border-[#e5e7eb] rounded-xl overflow-hidden">
                    <table className="w-full text-[12px]">
                      <thead>
                        <tr className="bg-[#f9fafb]">
                          <th className="text-left px-4 py-2.5 text-[#6b7280] font-medium">{tt("Product")}</th>
                          <th className="text-right px-4 py-2.5 text-[#6b7280] font-medium">{tt("Gross")}</th>
                          <th className="text-right px-4 py-2.5 text-[#6b7280] font-medium">{tt("Net")}</th>
                          <th className="text-right px-4 py-2.5 text-[#6b7280] font-medium">{tt("# Sales")}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#f3f4f6]">
                        {summaryData.productBreakdown.map((p: any) => (
                          <tr key={p.productId} className="hover:bg-[#fafafa]">
                            <td className="px-4 py-2.5 text-[#374151] font-medium max-w-[200px] truncate">{p.productName}</td>
                            <td className="px-4 py-2.5 text-right text-[#374151]">{fmtUsd(p.grossCents)}</td>
                            <td className="px-4 py-2.5 text-right text-[#1a1a2e] font-medium">{fmtUsd(p.netCents)}</td>
                            <td className="px-4 py-2.5 text-right text-[#6b7280]">{p.transactionCount}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Eligibility note */}
              <div className="px-4 py-3 bg-[#f9fafb] rounded-xl">
                <p className="text-[11px] text-[#6b7280] leading-relaxed">
                  <strong>{tt("1099-K eligibility:")}</strong>{" "}
                  {summaryData.isEligible ? (
                    <>{tt("You met the federal threshold (")}{fmtUsd(summaryData.grossEarnings)} {tt("gross across {transactionCount} transactions). Stripe will send your official 1099-K by January 31.", { transactionCount: summaryData.transactionCount })}</>
                  ) : (
                    <>{tt("You did not meet the federal threshold ($20,000 + 200 transactions). This draft summary is for your records. Ask a tax professional for filing guidance.")}</>
                  )}
                </p>
              </div>

              {/* Generated timestamp */}
              <p className="text-[10px] text-[#9ca3af] text-center">
                {tt("Generated {date} · Storelib", { date: new Date(summaryData.generatedAt).toLocaleDateString(appLocale(), zoned({ month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })) })}
              </p>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

// ─── Payout Method Card ───────────────────────────────────────────────────────

type PayoutMethodData = {
  bankAccount: {
    bankName: string | null;
    last4: string;
    currency: string;
    routingNumber: string | null;
    accountHolderName: string | null;
    status: string | null;
  } | null;
  /** Stripe could not say whether there is a bank (or the read failed): bankAccount null is then unknown, not none. */
  bankUnknown?: boolean;
  payoutSchedule: {
    interval: string;
    weeklyAnchor: string | null;
    monthlyAnchor: number | null;
    delayDays: number | null;
  } | null;
  payoutsEnabled: boolean;
  chargesEnabled?: boolean;
  detailsSubmitted?: boolean;
  requirementsDue?: string[];
  requirementsPastDue?: string[];
  requirementsEventuallyDue?: string[];
};

/* What the card shows when the first read failed: nothing known, the bank included. */
const UNKNOWN_PAYOUT_METHOD: PayoutMethodData = {
  bankAccount: null,
  bankUnknown: true,
  payoutSchedule: null,
  payoutsEnabled: true,
  detailsSubmitted: true,
};

// Storelib model: every account is manual, and sellers cash out with the button
function payoutSpeedLabel(_schedule: PayoutMethodData["payoutSchedule"]): string {
  return tt("Manual cash outs");
}

// Friendly labels for Stripe requirement keys
const REQUIREMENT_LABELS: Record<string, string> = {
  get "individual.verification.document"() { return tt("Photo ID") },
  get "individual.verification.additional_document"() { return tt("Additional ID document") },
  get "individual.id_number"() { return tt("SSN or tax ID") },
  get "individual.dob.day"() { return tt("Date of birth") },
  get "individual.dob.month"() { return tt("Date of birth") },
  get "individual.dob.year"() { return tt("Date of birth") },
  get "individual.address.line1"() { return tt("Home address") },
  get "individual.address.city"() { return tt("Home address") },
  get "individual.address.state"() { return tt("Home address") },
  get "individual.address.postal_code"() { return tt("Home address") },
  get "individual.first_name"() { return tt("Legal name") },
  get "individual.last_name"() { return tt("Legal name") },
  get "individual.email"() { return tt("Email address") },
  get "individual.phone"() { return tt("Phone number") },
  get "individual.ssn_last_4"() { return tt("Last 4 of SSN") },
  get "business_profile.url"() { return tt("Website URL") },
  get "business_profile.mcc"() { return tt("Business category") },
  get "company.tax_id"() { return tt("Business tax ID") },
  get "company.name"() { return tt("Business name") },
  get "company.address.line1"() { return tt("Business address") },
  get "company.address.city"() { return tt("Business address") },
  get "company.address.state"() { return tt("Business address") },
  get "company.address.postal_code"() { return tt("Business address") },
  get "external_account"() { return tt("Bank account") },
  get "tos_acceptance.date"() { return tt("Terms of service") },
  get "tos_acceptance.ip"() { return tt("Terms of service") },
};

function friendlyRequirements(keys: string[]): string[] {
  const seen = new Set<string>();
  return keys
    .map((k) => REQUIREMENT_LABELS[k] || k.split(".").pop()?.replace(/_/g, " ") || k)
    .filter((label) => {
      if (seen.has(label)) return false;
      seen.add(label);
      return true;
    });
}


/**
 * THE BANK STRIPE PAYS INTO. A card with the bank's name, its last four,
 * the currency and whether Stripe has verified it, and one button to change
 * it in Stripe. When Stripe wants something before it will pay out, the one
 * most pressing thing is a strip at the top of the card with its own button,
 * where it used to be up to three separate banners stacked above it. With no
 * bank at all the card says so and its button is Add bank.
 */
function PayoutMethodCard({
  onManage,
  opening,
  onDisconnected,
  currency,
  available,
  pending,
}: {
  onManage: (mode?: "setup") => void;
  /** The account panel was asked for and is not on screen yet. */
  opening: boolean;
  onDisconnected: () => void;
  currency: string;
  available: number;
  pending: number;
}) {
  const canManage = useContext(PayoutsManage);
  const [data, setData] = useState<PayoutMethodData | null>(null);
  const [loading, setLoading] = useState(true);
  const [switching, setSwitching] = useState(false);

  /*
    A read that failed (no answer, or the server's 5xx) keeps what was last
    shown; with nothing shown yet it is "could not check", never "no bank"
    (PAY-5): that would ask for a new bank in the middle of an outage.
  */
  const loadData = useCallback(() => {
    fetch("/api/stripe/payout-method")
      .then(async (r) => {
        if (r.status >= 500) throw new Error(`payout-method ${r.status}`);
        return r.json();
      })
      /* A bank Stripe could not list this time keeps the one already on screen. */
      .then((json: PayoutMethodData) => setData((prev) => (json?.bankUnknown && !json.bankAccount && prev?.bankAccount ? { ...json, bankAccount: prev.bankAccount, bankUnknown: false } : json)))
      .catch(() => setData((prev) => prev ?? { ...UNKNOWN_PAYOUT_METHOD }))
      .finally(() => setLoading(false));
  }, []);

  // Initial load + refresh on focus (catches bank updates from Stripe's hosted form)
  useEffect(() => {
    loadData();
    const onFocus = () => loadData();
    const onVisible = () => {
      if (document.visibilityState === "visible") loadData();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [loadData]);

  const bank = data?.bankAccount;
  const bankUnknown = !bank && !!data?.bankUnknown;
  const needsBank = data && !bank && !bankUnknown;
  // Requirements straight from Stripe: a notice only when something is actually due
  const hasPastDueRequirements = data && (data.requirementsPastDue?.length ?? 0) > 0;
  const hasVerificationNeeded = data && !data.payoutsEnabled && data.detailsSubmitted && !needsBank;
  // "Finish setup" only before the details were first sent (first-time onboarding)
  const needsOnboarding = data && !data.detailsSubmitted && !data.payoutsEnabled;
  const allRequirements = [
    ...(data?.requirementsPastDue || []),
    ...(data?.requirementsDue || []),
  ];
  const friendlyReqs = allRequirements.length > 0 ? friendlyRequirements(allRequirements) : [];

  /*
    Stripe asked for something after setup, or before payouts can start. One
    short line, including while payouts are still on: the email says the same
    thing once, and Continue opens Stripe's setup for whatever is left.
  */
  const moreDue = !!data?.detailsSubmitted && friendlyReqs.length > 0
  const notice: { title: string; body?: string; action: string; setup?: boolean } | null = loading
    ? null
    : moreDue
      ? {
          title: !data?.payoutsEnabled || hasPastDueRequirements ? tt("More information is needed for payouts") : tt("Stripe needs a little more"),
          body: friendlyReqs.slice(0, 2).join(" · ") + (friendlyReqs.length > 2 ? ` · +${friendlyReqs.length - 2}` : ""),
          action: tt("Continue"),
          setup: true,
        }
      : needsOnboarding && !needsBank
        ? { title: tt("Finish your account setup to receive payouts"), action: tt("Continue"), setup: true }
        : hasVerificationNeeded
          ? { title: tt("Complete verification to receive payouts"), action: tt("Continue"), setup: true }
          : null;

  const meta = bank
    ? [
        bank.currency ? bank.currency.toUpperCase() : null,
        payoutSpeedLabel(data?.payoutSchedule ?? null),
        bank.status && bank.status !== "new" ? bank.status.charAt(0).toUpperCase() + bank.status.slice(1) : null,
      ].filter(Boolean)
    : [];

  return (
    <section aria-label={tt("Payout account")} data-payout-account="" className={cn(card, "overflow-hidden")}>
      {notice ? (
        <button
          type="button"
          onClick={() => onManage(notice.setup ? "setup" : undefined)}
          disabled={opening}
          data-payout-notice=""
          className="flex w-full items-center gap-2 border-b border-[#f3e3b3] bg-[#fffaeb] px-4 py-2 text-left [-webkit-tap-highlight-color:transparent]"
        >
          <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#d9a400]" />
          <span className="min-w-0 flex-1 truncate text-[12px] leading-5 text-[#1a1a2e]">
            <span className="font-medium">{notice.title}</span>
            {notice.body ? <span className="text-[#4b5563]"> · {notice.body}</span> : null}
          </span>
          <span className="shrink-0 text-[12px] font-semibold text-[#1a1a2e]">{opening ? tt("Opening") : notice.action}</span>
        </button>
      ) : null}

      <div className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#eceef1] bg-[#f4f5f7] text-[#6b7280]">
            <Landmark className="h-[18px] w-[18px]" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-medium text-[#6b7280]">{tt("Payout account")}</p>
            {loading ? (
              <Shimmer className="flex h-5 items-center">
                <ShimmerBlock className="h-3.5 w-48 rounded-full" />
              </Shimmer>
            ) : bank ? (
              <p className="text-[14px] leading-5 text-[#1a1a2e] sm:truncate">
                <span className="font-semibold">{bank.bankName || tt("Bank account")}</span>{" "}
                <span className="tabular-nums text-[#6b7280]">••••{bank.last4}</span>
                {meta.length ? (
                  <span className="block truncate text-[13px] text-[#6b7280] sm:inline sm:text-[14px]">
                    <span className="hidden sm:inline">{" · "}</span>
                    {meta.join(" · ")}
                  </span>
                ) : null}
              </p>
            ) : bankUnknown ? (
              <p className="text-[14px] leading-5 text-[#4b5563]" data-bank-unknown="">{tt("We couldn't check your bank account right now")}</p>
            ) : (
              <p className="text-[14px] leading-5 text-[#4b5563]">{tt("No bank account yet")}</p>
            )}
          </div>
        </div>
        {/* The press says so at once: the panel it opens has to be fetched first. */}
        {canManage ? <button
          type="button"
          onClick={() => onManage()}
          disabled={loading || opening}
          aria-busy={opening || undefined}
          className={cn(secondaryDepth, "h-11 gap-1.5 rounded-xl px-4 text-[14px] sm:h-8 sm:rounded-lg sm:px-3 sm:text-[13px]")}
          data-update-bank=""
        >
          {opening ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
          {opening ? tt("Opening") : needsBank ? tt("Add bank") : tt("Update bank")}
        </button> : null}
      </div>

      {/*
        USING A DIFFERENT ACCOUNT. A creator may have set payments up on the
        wrong account, or a business they no longer use. This is the quiet
        way out of it, under the bank rather than beside it, because it is
        rarely what anybody came here for. What it does is spelled out
        before it happens, and the server refuses while money is still in
        the account (lib/payments/stripe/connect disconnectStripeAccount).
      */}
      {!loading && data && canManage ? (
        <div className="flex items-center justify-between gap-3 border-t border-[#f1f2f4] bg-[#fafafb] px-4 py-2.5">
          <p className="min-w-0 text-[12px] leading-5 text-[#6b7280]">{tt("Selling under a different name or business?")}</p>
          <button
            type="button"
            onClick={() => setSwitching(true)}
            className="shrink-0 cursor-pointer text-[12px] font-medium text-[#4b5563] underline-offset-2 transition-colors hover:text-[#1a1a2e] hover:underline max-md:-my-3 max-md:inline-flex max-md:h-11 max-md:items-center"
            data-switch-account=""
          >
            {tt("Use a different account")}
          </button>
        </div>
      ) : null}

      <SwitchAccountPanel
        open={switching}
        onClose={() => setSwitching(false)}
        currency={currency}
        available={available}
        pending={pending}
        onDone={() => {
          setSwitching(false);
          onDisconnected();
        }}
      />
    </section>
  );
}

/**
 * LETTING GO OF THIS PAYMENTS ACCOUNT, AND SETTING ONE UP AGAIN. A dialog
 * on a computer and the shared sheet on a phone, because it is the one
 * thing on this page that turns selling off, and it should read like it.
 *
 * It says plainly what stays (orders, payouts, buyers' access, everything
 * already paid out) and what stops (checkout, until payments are set up
 * again). The server decides, not this: it refuses while there is money in
 * the account, so nothing is ever stranded, and the confirmation sent here
 * is the second yes, after this panel is the first.
 */
function SwitchAccountPanel({
  open,
  onClose,
  onDone,
  currency,
  available,
  pending,
}: {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
  currency: string;
  available: number;
  pending: number;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const holding = available + pending;

  useEffect(() => {
    if (open) setError(null);
  }, [open]);

  const disconnect = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/payments/disconnect", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ confirm: true }),
      });
      const json = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw new Error(json.error || tt("We couldn't disconnect just now. Nothing was changed."));
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : tt("We couldn't disconnect just now. Nothing was changed."));
      setBusy(false);
    }
  };

  const body = (
    <div className="px-5 pb-2 pt-3">
      <p className="text-[13px] leading-5 text-[#4b5563]">
        {tt("Your payments account is disconnected and you set payments up again, on whichever account you like. It is the way to move to a different name, a business, or a different bank country.")}
      </p>
      <ul className="mt-3 space-y-1.5 text-[13px] leading-5 text-[#4b5563]">
        <li className="flex gap-2">
          <Check className="mt-[3px] h-3.5 w-3.5 shrink-0 text-[#15803d]" strokeWidth={3} />
          <span>{tt("Your orders, payouts and everything already paid out stay exactly as they are.")}</span>
        </li>
        <li className="flex gap-2">
          <Check className="mt-[3px] h-3.5 w-3.5 shrink-0 text-[#15803d]" strokeWidth={3} />
          <span>{tt("Buyers keep their files and their access.")}</span>
        </li>
        <li className="flex gap-2">
          <AlertCircle className="mt-[3px] h-3.5 w-3.5 shrink-0 text-[#b54708]" />
          <span>{tt("Checkout is closed until payments are set up again, so buyers cannot pay you in the meantime.")}</span>
        </li>
      </ul>
      {holding > 0 ? (
        <p className="mt-3 rounded-xl border border-[#f3e3b3] bg-[#fffaeb] px-3.5 py-2.5 text-[12.5px] leading-5 text-[#8a5a08]">
          {tt("You still have")} {fmt(holding, currency)} {tt("in this account. Cash out everything available and wait for the rest to settle first: it cannot be moved to a new account afterwards.")}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-3 rounded-xl border border-[#f5c9c3] bg-[#fef3f2] px-3.5 py-2.5 text-[12.5px] leading-5 text-[#8a1c0f]">
          {error}
        </p>
      ) : null}
    </div>
  );
  const footer = (
    <div className="flex flex-col-reverse gap-2 border-t border-[#eef0f2] px-5 py-3 sm:flex-row sm:justify-end">
      <button type="button" className={SHEET_SECONDARY} onClick={onClose} disabled={busy}>
        {tt("Keep this account")}
      </button>
      <button
        type="button"
        onClick={() => void disconnect()}
        disabled={busy}
        className={cn(criticalDepth, "h-11 gap-1.5 rounded-xl px-4 text-[14px] sm:h-8 sm:rounded-lg sm:px-3 sm:text-[13px] disabled:cursor-not-allowed disabled:opacity-50")}
        data-confirm-switch=""
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        {busy ? tt("Disconnecting") : tt("Disconnect and set up again")}
      </button>
    </div>
  );
  return (
    <>
      <DesktopDialog open={open} onClose={onClose} label={tt("Use a different account")} width="max-w-[480px]">
        <PanelHead title={tt("Use a different account")} onClose={onClose} />
        {body}
        {footer}
      </DesktopDialog>
      <BottomSheet isOpen={open} onClose={onClose} label={tt("Use a different account")}>
        <PanelHead title={tt("Use a different account")} />
        {body}
        {footer}
      </BottomSheet>
    </>
  );
}

// ─── Payouts History List ─────────────────────────────────────────────────────

/**
 * The payouts list, drawn from the one read PayoutsClient makes (MEDIUM-4: it used to fetch /api/stripe/payouts
 * itself, beside PayoutsClient's own fetch of the same answer). null: not read yet. `stale`: the last refresh could
 * not reach Stripe, so these are the rows last shown, with a quiet note (MEDIUM-5), never an empty list.
 */
function PayoutsHistoryList({
  payouts,
  loadError,
  stale = false,
  page = 0,
  pageSize = 10,
}: {
  payouts: StripePayout[] | null;
  loadError: string | null;
  stale?: boolean;
  page?: number;
  pageSize?: number;
}) {
  if (payouts === null && !loadError) {
    return <ShimmerRows rows={3} rowHeight={56} cols={["30%", "18%", "12%"]} />;
  }

  if (payouts === null) {
    return (
      <div className="flex items-center justify-center gap-2 px-6 py-12 text-center">
        <AlertCircle className="h-4 w-4 text-[#b42318]" />
        <p className="text-[13px] text-[#b42318]">{loadError}</p>
      </div>
    );
  }

  const visiblePayouts = payouts.slice(
    page * pageSize,
    page * pageSize + pageSize,
  );
  const staleNote = stale ? (
    <p data-payouts-stale="" role="status" className="px-4 pb-1 pt-3 text-[12px] text-[#6b7280]">
      {tt("Couldn't refresh just now. Showing the last list we had.")}
    </p>
  ) : null;

  if (!payouts.length) {
    return (
      <div data-empty="" className="flex flex-col items-center px-6 py-14 text-center">
        {staleNote}
        <p className="text-[15px] font-semibold text-[#1a1a2e]">{tt("No payouts yet")}</p>
        <p className="mt-1 max-w-[340px] text-[13px] text-[#6b7280]">
          {tt("Every cash out to your bank shows up here, with the day it arrives.")}
        </p>
      </div>
    );
  }

  /* A page past the payouts held: the next hundred are on their way from Stripe. */
  if (!visiblePayouts.length) {
    return <ShimmerRows rows={3} rowHeight={56} cols={["30%", "18%", "12%"]} />;
  }

  const arrival = (p: StripePayout) =>
    p.arrival_date ? (p.status === "paid" ? tt("Arrived {arrival_date}", { arrival_date: fmtArrival(p.arrival_date) }) : tt("Due {arrival_date}", { arrival_date: fmtArrival(p.arrival_date) })) : null;

  return (
    <>
      {staleNote}
      {/* A phone: one 64px row per payout, the amount and its days, the status at the right. */}
      <ul aria-label={tt("Payouts")} className="md:hidden">
        {visiblePayouts.map((p) => {
          const cfg = payoutStatusConfig(p.status);
          return (
            <li key={p.id} className="relative flex h-16 items-center gap-3 px-4 [&+li]:before:absolute [&+li]:before:left-4 [&+li]:before:right-0 [&+li]:before:top-0 [&+li]:before:h-px [&+li]:before:bg-[#eceef1]">
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-medium tabular-nums text-[#1a1a2e]">{fmt(p.amount, p.currency)}</p>
                <p className="mt-0.5 truncate text-[12px] text-[#6b7280]">
                  {fmtUnix(p.created)}
                  {arrival(p) ? ` · ${arrival(p)}` : ""}
                  {p.destination ? ` · ${p.destination}` : ""}
                </p>
              </div>
              <StatusBadge tone={cfg.tone}>{cfg.label}</StatusBadge>
            </li>
          );
        })}
      </ul>

      {/* A computer: the same rows as a light table. */}
      <table className="hidden w-full table-fixed border-separate border-spacing-0 text-[13px] md:table">
        <thead>
          <tr className="h-9 text-left text-[12px] text-[#6b7280]">
            <th scope="col" className="w-[124px] border-b border-[#eef0f2] pl-4 pr-3 font-medium">{tt("Date")}</th>
            <th scope="col" className="w-[120px] border-b border-[#eef0f2] px-3 text-right font-medium">{tt("Amount")}</th>
            <th scope="col" className="w-[124px] border-b border-[#eef0f2] px-3 font-medium">{tt("Status")}</th>
            <th scope="col" className="border-b border-[#eef0f2] px-3 font-medium">{tt("Arrival")}</th>
            <th scope="col" className="hidden border-b border-[#eef0f2] px-3 font-medium lg:table-cell">{tt("Destination")}</th>
            <th scope="col" className="hidden w-[250px] border-b border-[#eef0f2] pl-3 pr-4 font-medium xl:table-cell">{tt("Payout ID")}</th>
          </tr>
        </thead>
        <tbody className="[&>tr+tr>td]:border-t [&>tr+tr>td]:border-[#f1f2f4]">
          {visiblePayouts.map((p) => {
            const cfg = payoutStatusConfig(p.status);
            return (
              <tr key={p.id} className="h-12 hover:[&>td]:bg-[#fafafb]">
                <td className="whitespace-nowrap bg-white pl-4 pr-3 text-[#4b5563]">{fmtUnix(p.created)}</td>
                <td className="whitespace-nowrap bg-white px-3 text-right font-medium tabular-nums text-[#1a1a2e]">{fmt(p.amount, p.currency)}</td>
                <td className="bg-white px-3">
                  <StatusBadge tone={cfg.tone}>{cfg.label}</StatusBadge>
                </td>
                <td className="truncate bg-white px-3 text-[#4b5563]">
                  {arrival(p) ?? <span className="text-[#9ca3af]">{tt("Usually 1 to 3 business days")}</span>}
                </td>
                <td className="hidden truncate bg-white px-3 text-[#4b5563] lg:table-cell">
                  {p.destination || <span className="text-[#9ca3af]">&ndash;</span>}
                </td>
                <td className="hidden truncate bg-white pl-3 pr-4 xl:table-cell">
                  <span className="select-all font-mono text-[12px] text-[#9ca3af]">{p.id}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

// ─── Tips ──────────────────────────────────────────────────────────────────────

/** A OnePage tip as the ledger has it (lib/onepage/tips-ledger payoutTips). */
interface PayoutTipRow {
  id: string;
  name: string | null;
  amountCents: number;
  currency: string;
  netCents: number;
  walletCurrency: string;
  createdAt: string;
  status: "paid" | "refunded" | "disputed";
  /** Not on the balance yet: kept in its own currency until there is an exchange rate (lib/payments/awaiting-rate). */
  awaitingRate?: boolean;
}

/** "Tip from Sam", or from Anonymous when the tipper left no name. */
function tipLabel(name: string | null): string {
  return tt("Tip from {name}", { name: name || tt("Anonymous") });
}

/**
 * THE TIPS ON YOUR ONEPAGE, as they reached the balance (run-now part 471):
 * who, how much they gave, what you keep after the fee, and a status only
 * when it is not simply paid. Drawn like the payouts beside it.
 */
function TipsList({ tips, page = 0, pageSize = 10 }: { tips: PayoutTipRow[]; page?: number; pageSize?: number }) {
  const visible = tips.slice(page * pageSize, page * pageSize + pageSize);
  const day = (iso: string) => new Date(iso).toLocaleDateString(appLocale(), zoned({ month: "short", day: "numeric", year: "numeric" }));
  const badge = (t: PayoutTipRow) =>
    t.awaitingRate && t.status === "paid" ? <StatusBadge tone="attention">{tt("Not converted yet")}</StatusBadge> : t.status === "paid" ? null : <SaleBadge status={t.status} />;
  return (
    <>
      <ul aria-label={tt("Tips")} className="md:hidden" data-tips-list="">
        {visible.map((t) => (
          <li key={t.id} className="relative flex h-16 items-center gap-3 px-4 [&+li]:before:absolute [&+li]:before:left-4 [&+li]:before:right-0 [&+li]:before:top-0 [&+li]:before:h-px [&+li]:before:bg-[#eceef1]">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-medium text-[#1a1a2e]">{tipLabel(t.name)}</p>
              <p className="mt-0.5 truncate text-[12px] text-[#6b7280]">{day(t.createdAt)}</p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <p className="text-[14px] font-medium tabular-nums text-[#1a1a2e]">{fmt(t.amountCents, t.currency)}</p>
              {badge(t)}
            </div>
          </li>
        ))}
      </ul>
      <table className="hidden w-full table-fixed border-separate border-spacing-0 text-[13px] md:table">
        <thead>
          <tr className="h-9 text-left text-[12px] text-[#6b7280]">
            <th scope="col" className="w-[124px] border-b border-[#eef0f2] pl-4 pr-3 font-medium">{tt("Date")}</th>
            <th scope="col" className="border-b border-[#eef0f2] px-3 font-medium">{tt("From")}</th>
            <th scope="col" className="w-[120px] border-b border-[#eef0f2] px-3 text-right font-medium">{tt("Amount")}</th>
            <th scope="col" className="hidden w-[120px] border-b border-[#eef0f2] px-3 text-right font-medium lg:table-cell">{tt("You keep")}</th>
            <th scope="col" className="w-[124px] border-b border-[#eef0f2] pl-3 pr-4 font-medium">{tt("Status")}</th>
          </tr>
        </thead>
        <tbody className="[&>tr+tr>td]:border-t [&>tr+tr>td]:border-[#f1f2f4]">
          {visible.map((t) => (
            <tr key={t.id} className="h-12 hover:[&>td]:bg-[#fafafb]">
              <td className="whitespace-nowrap bg-white pl-4 pr-3 text-[#4b5563]">{day(t.createdAt)}</td>
              <td className="truncate bg-white px-3 text-[#1a1a2e]">{tipLabel(t.name)}</td>
              <td className="whitespace-nowrap bg-white px-3 text-right font-medium tabular-nums text-[#1a1a2e]">{fmt(t.amountCents, t.currency)}</td>
              <td className="hidden whitespace-nowrap bg-white px-3 text-right tabular-nums text-[#4b5563] lg:table-cell">{fmt(t.netCents, t.walletCurrency)}</td>
              <td className="bg-white pl-3 pr-4">{badge(t) ?? <SaleBadge status="completed" />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

// ─── Main Component ────────────────────────────────────────────────────────────

interface PayoutsClientProps {
  paymentsReady: boolean;
  /** Round 42: false for a team member with Payouts but not Change payouts. */
  canManage?: boolean;
  creator: Creator;
  initialData: {
    /** The currency Stripe holds the balance in (lib/payments/display-currency pickBalance). */
    balanceCurrency: string;
    /** The store's currency: sales and disputes are reported in it, each converted at its own day's rate. */
    salesCurrency: string;
    /** The wallet ledger's own currency (lib/payments/ledger-currency): a negative balance is in it. */
    ledgerCurrency?: string;
    pendingAmount: number;
    availableBalance: number;
    /** Stripe answered the server: the figures are real, not a placeholder of 0. */
    stripeRead?: boolean;
    negativeBalance?: number;
    activeDisputeCount?: number;
    totalDisputedAmount?: number;
    taxData?: {
      currentYear: { year: number; grossCents: number; transactionCount: number; isEligible: boolean };
      previousYear: { year: number; grossCents: number; transactionCount: number; isEligible: boolean };
      stripeExpressDashboardUrl: string | null;
    } | null;
  };
  initialOrders?: OrderPayment[];
  /** OnePage tips on the balance (lib/onepage/tips-ledger payoutTips): their own tab when there are any. */
  initialTips?: PayoutTipRow[];
}

/** How many rows a page of the list holds before the footer's arrows take over. */
const PAGE_SIZE = 10;

type SalesFilter = "all" | "completed" | "refunded" | "disputed";
const FILTER_LABEL: Record<SalesFilter, string> = {
  get all() { return tt("All") },
  get completed() { return tt("Paid") },
  get refunded() { return tt("Refunded") },
  get disputed() { return tt("Disputed") },
};

/**
 * THE SLOT IN THE PAGE'S BAR. The bar is sent with the heading, before
 * Stripe has answered (app/app/payouts/page.tsx), and leaves an empty box
 * for the actions, marked `data-payouts-actions`. Found once this client
 * mounts; where there is no such box (a probe drawing only this client) the
 * actions are drawn at the top of the page instead, so they are never lost.
 */
function usePageSlot(selector: string): HTMLElement | null | undefined {
  const [slot, setSlot] = useState<HTMLElement | null | undefined>(undefined);
  useLayoutEffect(() => {
    setSlot(document.querySelector<HTMLElement>(selector));
  }, [selector]);
  return slot;
}

export function PayoutsClient({
  paymentsReady,
  canManage = true,
  creator,
  initialData,
  initialOrders = [],
  initialTips = [],
}: PayoutsClientProps) {
  /*
    EVERY FIGURE IN ITS OWN CURRENCY (lib/payments/display-currency). The
    balance in the currency Stripe holds it in, each sale in the currency it
    was charged in, each payout in the currency it was paid in. Nothing is
    converted to dollars for show any more.
  */
  const [balanceCurrency, setBalanceCurrency] = useState(initialData.balanceCurrency);
  const salesCurrency = initialData.salesCurrency;
  const walletCurrency = initialData.ledgerCurrency || salesCurrency;
  /* Stripe's pending transactions, as the days they become available, and the account's settlement delay. */
  const [upcoming, setUpcoming] = useState<Array<{ date: string; amount: number; currency: string }>>([]);
  const [settleDays, setSettleDays] = useState<number | null>(null);
  const [recentTab, setRecentTab] = useState<"sales" | "payouts" | "tips">("sales");
  const [salesFilter, setSalesFilter] = useState<SalesFilter>("all");
  const [recentPage, setRecentPage] = useState(0);
  const [isPageLoading, setIsPageLoading] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<OrderPayment | null>(null);
  const [refundOnOpen, setRefundOnOpen] = useState(false);
  /* The payouts list: null until the first read answers; kept as last shown when a refresh cannot reach Stripe. */
  const [payoutRows, setPayoutRows] = useState<StripePayout[] | null>(null);
  const [payoutsLoadError, setPayoutsLoadError] = useState<string | null>(null);
  /* The last refresh did not get everything from Stripe: the page shows what it had, with a quiet note. */
  const [refreshStale, setRefreshStale] = useState(false);
  const payoutsShown = useRef(false);
  /* Stripe has payouts older than the ones held: the list fetches the next hundred as it is paged to them. */
  const [payoutsMore, setPayoutsMore] = useState(false);
  const payoutPagesRef = useRef<{ rows: StripePayout[] | null; more: boolean; loading: boolean }>({ rows: null, more: false, loading: false });
  /* Raised by a notice or Update bank: opens the Storelib Payments card's account form on this page. */
  const [manageRequest, setManageRequest] = useState(0);
  /* A notice opens Stripe's setup for what is still due. Update bank does not. */
  const [openAs, setOpenAs] = useState<"setup" | null>(null);
  /* The press is waiting for the panel to appear: the button it came from says so. */
  const [opening, setOpening] = useState(false);
  const openAccountPanel = useCallback((mode?: "setup") => {
    /* A team member without Change payouts never opens the account form (round 42). */
    if (!canManage) return;
    setOpenAs(mode ?? null);
    setOpening(true);
    setManageRequest((n) => n + 1);
  }, [canManage]);
  /* The account was let go: the page is a setup page again, so it is read afresh from the server. */
  const onDisconnected = useCallback(() => {
    forgetOverview();
    window.location.reload();
  }, []);
  /* Stripe's balance came with the page: the figures are drawn sharp at once, and the read on mount only freshens them. */
  const [balanceReady, setBalanceReady] = useState(!!initialData.stripeRead);
  /* Stripe has answered with a balance at least once. Until it has, the figures are not a real 0 (r35). */
  const [balanceKnown, setBalanceKnown] = useState(!!initialData.stripeRead);
  /* The payouts list and what is arriving come only from the read on mount. */
  const [payoutsRead, setPayoutsRead] = useState(false);
  const [availableBalance, setAvailableBalance] = useState(
    initialData.availableBalance,
  );
  const [pendingBalance, setPendingBalance] = useState(
    initialData.pendingAmount,
  );
  // Payout status tracking for the notice and the On the way figure
  const [latestPayoutStatus, setLatestPayoutStatus] = useState<{
    hasInTransit: boolean;
    hasFailed: boolean;
    totalPayouts: number;
    failedAmount: number;
    inTransitAmount: number;
  }>({ hasInTransit: false, hasFailed: false, totalPayouts: 0, failedAmount: 0, inTransitAmount: 0 });

  // The account's payments status, for the notice
  const [paymentsStatus, setPaymentsStatus] = useState<StorelibStatusView | null>(null);

  // Dispute & negative balance state
  const [negativeBalance, setNegativeBalance] = useState(
    initialData.negativeBalance || 0,
  );
  const [activeDisputeCount, setActiveDisputeCount] = useState(
    initialData.activeDisputeCount || 0,
  );
  const [totalDisputedAmount, setTotalDisputedAmount] = useState(
    initialData.totalDisputedAmount || 0,
  );

  // 1099-K tax data
  const [taxData, setTaxData] = useState<{
    currentYear: { year: number; grossCents: number; transactionCount: number; isEligible: boolean };
    previousYear: { year: number; grossCents: number; transactionCount: number; isEligible: boolean };
    stripeExpressDashboardUrl: string | null;
  } | null>(initialData.taxData || null);

  const hasStripe = !!creator.stripe_account_id;
  const payoutsEnabled = creator.payouts_enabled !== false;
  const { toast } = useToast();

  /*
    ONE READ FOR THE WHOLE PAGE (MEDIUM-4). The figures and the payouts list come from this one answer; the list no
    longer fetches its own. A user action (a cash out, a refund, pull to refresh) asks the server for a fresh read;
    a background tick takes the server's half minute answer. A part Stripe did not give this time (`unavailable`,
    MEDIUM-5) keeps what the page last showed, and a failed refresh keeps everything, with a quiet note.
  */
  const refreshBalances = useCallback(async (opts?: { fresh?: boolean }) => {
    try {
      const r = await fetch(opts?.fresh ? "/api/stripe/payouts?fresh=1" : "/api/stripe/payouts");
      const json = await r.json();
      if (!r.ok || json.error) throw new Error("payouts read failed");
      const missing = (json.unavailable ?? {}) as { payouts?: boolean; balance?: boolean; account?: boolean; pending?: boolean };
      setRefreshStale(!!(missing.payouts || missing.balance || missing.account || missing.pending));
      if (!missing.payouts) {
        /* The fresh first page with the older pages already fetched, so a refresh does not take them away. */
        const merged = mergePayoutPages<StripePayout>(Array.isArray(json.payouts) ? json.payouts : [], json.payoutsHasMore === true, payoutPagesRef.current.rows, payoutPagesRef.current.more);
        payoutPagesRef.current = { ...payoutPagesRef.current, rows: merged.rows, more: merged.hasMore };
        setPayoutRows(merged.rows);
        setPayoutsMore(merged.hasMore);
        setPayoutsLoadError(null);
        payoutsShown.current = true;
      } else if (!payoutsShown.current) {
        setPayoutsLoadError(tt("Payouts couldn't be loaded just now. They'll show here in a moment."));
      }
      /* Stripe's balance, in the currency it holds it in: below zero stays below zero. */
      const picked = missing.balance ? null : pickBalance(json.balance, json.balanceCurrency);
      const shownCurrency = picked?.currency ?? (typeof json.balanceCurrency === "string" ? json.balanceCurrency : null);
      if (!missing.balance) setBalanceKnown(true);
      if (picked) {
        setBalanceCurrency(picked.currency);
        setAvailableBalance(picked.available);
        setPendingBalance(picked.pending);
      } else if (shownCurrency) {
        setBalanceCurrency(shownCurrency);
      }
      if (Array.isArray(json.upcoming) && !missing.pending) setUpcoming(json.upcoming);
      if (typeof json.payoutScheduleDelay === "number") setSettleDays(json.payoutScheduleDelay);
      // Payout status for the notice and the On the way figure, in the balance's currency
      if (json.payouts && !missing.payouts) {
        const payouts = json.payouts as Array<{ status: string; amount: number; currency?: string }>;
        const same = (p: { currency?: string }) => !shownCurrency || (p.currency || "").toLowerCase() === shownCurrency.toLowerCase();
        setLatestPayoutStatus({
          hasInTransit: payouts.some((p) => p.status === "in_transit" || p.status === "pending"),
          /* Only the latest payout (Stripe lists newest first, as the list shows them): an old failure followed by a paid one is settled. Changed on purpose (r35). */
          hasFailed: payouts[0]?.status === "failed",
          totalPayouts: payouts.length,
          failedAmount: payouts.filter((p) => p.status === "failed" && same(p)).reduce((s, p) => s + p.amount, 0),
          inTransitAmount: payouts.filter((p) => (p.status === "in_transit" || p.status === "pending") && same(p)).reduce((s, p) => s + p.amount, 0),
        });
      }
      // Update account status for the notice
      if (json.paymentsStatus) setPaymentsStatus(json.paymentsStatus);
      // Update dispute data
      if (json.disputeData) {
        setNegativeBalance(json.disputeData.negativeBalance || 0);
        setActiveDisputeCount(json.disputeData.activeDisputes || 0);
        setTotalDisputedAmount(json.disputeData.totalDisputedAmount || 0);
      }
      // Update tax data
      if (json.taxData) {
        setTaxData(json.taxData);
      }
      setBalanceReady(true);
      setPayoutsRead(true);
    } catch {
      /* On error the figures and the list stay as last shown (never emptied), so they do not stay soft forever either. */
      setBalanceReady(true);
      setPayoutsRead(true);
      setRefreshStale(true);
      if (!payoutsShown.current) setPayoutsLoadError(tt("Payouts couldn't be loaded just now. They'll show here in a moment."));
    }
  }, []);
  const payoutCount = payoutRows?.length ?? 0;

  /* The next hundred payouts, after the oldest one held. A failure leaves the list as it is; paging back here tries again. */
  const loadMorePayouts = useCallback(async () => {
    const held = payoutPagesRef.current;
    const last = held.rows?.[held.rows.length - 1];
    if (held.loading || !held.more || !last) return;
    payoutPagesRef.current = { ...held, loading: true };
    try {
      const next = await payoutPage(last.id);
      const now = payoutPagesRef.current;
      const seen = new Set((now.rows ?? []).map((p) => p.id));
      const rows = [...(now.rows ?? []), ...next.payouts.filter((p) => !seen.has(p.id))];
      payoutPagesRef.current = { rows, more: next.hasMore && next.payouts.length > 0, loading: false };
      setPayoutRows(rows);
      setPayoutsMore(payoutPagesRef.current.more);
    } catch {
      payoutPagesRef.current = { ...payoutPagesRef.current, loading: false };
    }
  }, []);

  const openOrderDetails = useCallback((order: OrderPayment, refund = false) => {
    setRefundOnOpen(refund);
    setSelectedOrder(order);
  }, []);

  const filteredOrders = salesFilter === "all"
    ? initialOrders
    : initialOrders.filter((o) => o.status === salesFilter);
  const listLength = recentTab === "sales" ? filteredOrders.length : recentTab === "tips" ? initialTips.length : payoutCount;
  /* One page past the payouts held while Stripe has more, so Next stays on; it is fetched as the last held page opens. */
  const morePage = recentTab === "payouts" && payoutsMore ? 1 : 0;
  const pageCount = Math.max(1, Math.ceil(listLength / PAGE_SIZE) + morePage);
  const pagedOrders = filteredOrders.slice(recentPage * PAGE_SIZE, recentPage * PAGE_SIZE + PAGE_SIZE);

  // Smooth crossfade: gentle fade out, swap data, fade back in
  const smoothSwitch = useCallback((swapFn: () => void) => {
    setIsPageLoading(true);
    // Wait for the CSS fade-out to finish before swapping content
    setTimeout(() => {
      swapFn();
      // Double rAF ensures the DOM has painted with new content before fading back in
      requestAnimationFrame(() => {
        requestAnimationFrame(() => setIsPageLoading(false));
      });
    }, 150);
  }, []);
  const changePage = (next: number) => smoothSwitch(() => setRecentPage(next));
  useEffect(() => {
    if (recentTab === "payouts" && payoutsMore && (recentPage + 1) * PAGE_SIZE >= payoutCount) void loadMorePayouts();
  }, [recentTab, recentPage, payoutsMore, payoutCount, loadMorePayouts]);

  /* The overview the account panel needs, fetched while the page is being read rather than on the press. */
  useEffect(() => {
    if (paymentsReady) warmOverview();
  }, [paymentsReady]);

  useEffect(() => {
    if (!hasStripe) { setBalanceReady(true); return; }
    let lastRefresh = 0;
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      // Debounce: skip if refreshed less than 10s ago
      if (now - lastRefresh < 10000) return;
      lastRefresh = now;
      refreshBalances();
    };
    tick();
    /* Every two minutes in the background (it was every 30s, four Stripe reads each); focus, visibility and actions still read at once. Changed on purpose (the owner: lower Vercel costs). */
    const id = window.setInterval(tick, 120000);
    const onVisible = () => tick();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [hasStripe, refreshBalances]);

  /*
    PULL TO REFRESH: Stripe's figures and the sales list, both read again,
    and the spinner waits for the two answers (the list's is the server's
    page arriving with new orders), or 8 seconds.
  */
  const router = useRouter();
  const ordersArrived = useRef<(() => void) | null>(null);
  useEffect(() => {
    ordersArrived.current?.();
    ordersArrived.current = null;
  }, [initialOrders]);
  const onPullRefresh = useCallback(
    () =>
      Promise.all([
        refreshBalances({ fresh: true }),
        new Promise<void>((resolve) => {
          ordersArrived.current = resolve;
          router.refresh();
          window.setTimeout(resolve, 8000);
        }),
      ]),
    [refreshBalances, router],
  );

  /* ── The cash out ─────────────────────────────────────────────────────── */
  const onWithdrawn = useCallback(() => {
    refreshBalances({ fresh: true });
    setRecentTab("payouts");
    setRecentPage(0);
  }, [refreshBalances]);
  const withdraw = useWithdraw(onWithdrawn);

  /* Stripe's own figures. A dispute or a refund taken back shows in Stripe's available balance itself, so it is not taken off a second time. */
  const available = availableBalance;
  const pending = pendingBalance;
  const inTransit = latestPayoutStatus.inTransitAmount;
  const effectiveBalance = available;
  const canCashOut = effectiveBalance > 0 && negativeBalance === 0;

  /* Cash out with nothing ready says why, rather than doing nothing. */
  const onCashOut = useCallback(() => {
    if (withdraw.loading) return;
    if (!canCashOut) {
      toast({
        title: tt("Nothing to cash out yet"),
        description: effectiveBalance < 0
          ? tt("Your available balance has to be above zero first.")
          : upcoming[0]
            ? tt("{value} becomes available on {date}.", { value: fmt(upcoming[0].amount, upcoming[0].currency), date: fmtDay(upcoming[0].date) })
            : settleText(settleDays),
      });
      return;
    }
    withdraw.handleWithdraw();
  }, [withdraw, canCashOut, effectiveBalance, toast, upcoming, settleDays]);

  /* ── Details: read the first time it opens ─────────────────────────────── */
  const [detailsOpen, setDetailsOpen] = useState(false);
  const closeDetails = useCallback(() => setDetailsOpen(false), []);
  const [detailsBank, setDetailsBank] = useState<{ bankName: string | null; last4: string; currency: string } | null>(null);
  const [detailsBankRead, setDetailsBankRead] = useState(false);
  const [detailsBankUnknown, setDetailsBankUnknown] = useState(false);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const openDetails = async () => {
    setDetailsOpen(true);
    if (detailsBankRead) return; // already read
    setDetailsLoading(true);
    try {
      const res = await fetch("/api/stripe/payout-method");
      if (res.status >= 500) throw new Error(`payout-method ${res.status}`);
      const methodRes = await res.json();
      if (methodRes.bankAccount) setDetailsBank(methodRes.bankAccount);
      /* Unknown is asked again the next time the panel opens; a real answer is kept. */
      const unknown = !methodRes.bankAccount && !!methodRes.bankUnknown;
      setDetailsBankUnknown(unknown);
      setDetailsBankRead(!unknown);
    } catch {
      // non-fatal: the panel still shows the balance, and says the bank could not be checked
      if (!detailsBank) setDetailsBankUnknown(true);
    } finally {
      setDetailsLoading(false);
    }
  };

  /* ── The page's actions, in its bar ────────────────────────────────────── */
  const slot = usePageSlot("[data-payouts-actions]");
  const exportItems = useMemo<ActionMenuItem[]>(
    () => [
      {
        label: tt("Earnings summary (CSV)"),
        icon: <FileText />,
        onClick: () => exportOrdersCsv(filteredOrders, salesCurrency),
      },
      {
        label: tt("Payouts history (CSV)"),
        icon: <Landmark />,
        onClick: () => {
          exportPayoutsCsv()
            .then((saved) => {
              if (!saved) toast({ title: tt("No payouts to export yet") });
            })
            .catch(() => toast({ title: tt("Export failed. Try again."), variant: "destructive" }));
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filteredOrders, toast],
  );
  /*
    On a phone Export is the download icon beside Cash out, as on Products,
    each drawn at 32px in a 44px press. Cash out with nothing ready is drawn
    at half strength and still says why when pressed. Without payouts turned
    on there is no Cash out at all: the notice under the bar carries the one
    way forward.
  */
  const actions = paymentsReady ? (
    <>
      <ResponsiveActionMenu
        title={tt("Export")}
        align="end"
        menuWidth="w-60"
        trigger={
          <Press aria-label={tt("Export")} className="max-md:hidden" look={LOOK_SECONDARY} data-payouts-export="">
            <Download className="h-3.5 w-3.5 text-[#6b7280]" />
            {tt("Export")}
          </Press>
        }
        items={exportItems}
      />
      <ResponsiveActionMenu
        title={tt("Export")}
        align="end"
        trigger={
          <Press aria-label={tt("Export")} className="md:hidden" look={LOOK_ICON} data-payouts-export="">
            <Download className="h-4 w-4" />
          </Press>
        }
        items={exportItems}
      />
      {payoutsEnabled && canManage ? (
        <Press
          look={LOOK_CASH_OUT}
          onClick={onCashOut}
          disabled={withdraw.loading}
          aria-disabled={!canCashOut || undefined}
          data-cash-out=""
        >
          {withdraw.loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
          {withdraw.loading ? tt("Cashing out") : tt("Cash out")}
        </Press>
      ) : null}
    </>
  ) : null;

  const actionsInBar = slot && actions ? createPortal(actions, slot) : null;

  /*
    Until payments are on, this page is only the setup card. Balance, export,
    sales and cash out appear after that. Update bank brings the card back.
  */
  if (!paymentsReady) {
    return (
      <div aria-label={tt("Set up payouts")} data-payouts-setup="" className="mt-4 w-full">
        <StorelibPaymentsInline compact />
      </div>
    );
  }
  /*
    ONE NOTICE AT A TIME, the most pressing first: an open dispute, a
    balance below zero, a payout that failed, a Stripe setup left unfinished,
    Stripe asking for identity, Stripe reviewing, Cash out not turned on,
    a payout on its way, the first payout being slower. Only the first that
    applies is drawn, and only the ones with something to do have a button.
  */
  const notice = (() => {
    // 0a. Active dispute: highest priority
    if (activeDisputeCount > 0) {
      return (
        <Notice
          tone="critical"
          title={activeDisputeCount === 1 ? tt("A buyer disputed a payment") : tt("{activeDisputeCount} payments are disputed", { activeDisputeCount })}
          body={
            <>
              {tt("Your share of")} {fmt(totalDisputedAmount, salesCurrency)} {tt("in sales is held while the buyer's bank decides. Storelib answers the bank for you; add anything that proves the sale below.")}
              {negativeBalance > 0 ? (
                <span className="mt-1 block font-medium text-[#8a1c0f]">
                  {tt("Your balance is -")}{fmt(negativeBalance, walletCurrency)} {tt("because of it. New sales cover the difference.")}
                </span>
              ) : null}
            </>
          }
          action={{ label: tt("See disputes"), onClick: () => document.getElementById("disputes")?.scrollIntoView({ behavior: "smooth", block: "start" }) }}
        />
      );
    }

    // 0b. Negative balance (from disputes or refunds) with no active dispute
    if (negativeBalance > 0 && activeDisputeCount === 0) {
      return (
        <Notice
          tone="attention"
          title={tt("Your balance is below zero after a refund")}
          body={tt("{value} was taken back from your balance. New sales cover it first, with nothing for you to do, and Cash out comes back once your balance is above zero.", { value: fmt(negativeBalance, walletCurrency) })}
        />
      );
    }

    // 1. Payout failed: needs action
    if (latestPayoutStatus.hasFailed) {
      return (
        <Notice
          tone="critical"
          title={tt("Your last payout failed")}
          body={tt("The money is back in your available balance. Check your bank details, then cash out again.")}
          action={{ label: tt("Update bank"), onClick: openAccountPanel }}
        />
      );
    }

    /* 2 to 4b: while the account is not ready, the Storelib Payments card above says it, with its button. */
    if (paymentsReady) {
      /* 2 to 4: what Stripe needs, in Storelib's words, from the same status as the payments card. */
      if (paymentsStatus && paymentsStatus.status !== "ACTIVE" && paymentsStatus.status !== "NOT_STARTED") {
        const s = paymentsStatus;
        const by = s.deadline ? tt(" Needed by {date}.", { date: new Date(s.deadline).toLocaleDateString(appLocale(), zoned({ day: "numeric", month: "short", year: "numeric" })) }) : "";
        return (
          <Notice
            tone={s.action ? "attention" : "neutral"}
            title={s.title}
            body={`${s.line}${by}`}
            action={
              s.action === "support"
                ? { label: s.actionLabel ?? tt("Contact support"), onClick: () => { window.location.href = "mailto:support@storelib.com"; } }
                : s.action && s.actionLabel
                  ? { label: s.actionLabel, onClick: openAccountPanel }
                  : undefined
            }
          />
        );
      }

      // 4b. Cash out is not on for this account (what the old cash out panel said in its place)
      if (!payoutsEnabled) {
        return (
          <Notice
            tone="attention"
            title={tt("Finish setting up payments to cash out")}
            action={{ label: tt("Continue"), onClick: openAccountPanel }}
          />
        );
      }
    }

    // 5. Payout in transit: money is on the way
    if (latestPayoutStatus.hasInTransit) {
      return (
        <Notice
          tone="neutral"
          title={tt("A payout is on its way to your bank")}
          body={tt("It usually arrives in 1 to 3 business days.")}
        />
      );
    }

    // 6. First payout: the account is ready but has never cashed out.
    // Only once the payouts are read (payoutsRead), so the payout count is real
    if (payoutsRead && latestPayoutStatus.totalPayouts === 0 && (availableBalance > 0 || pendingBalance > 0)) {
      return (
        <Notice
          tone="neutral"
          title={tt("Your first payout can take a little longer")}
          body={tt("Stripe takes extra time with a new account. Later payouts are faster.")}
        />
      );
    }

    return null;
  })();

  const salesCounts: Record<SalesFilter, number> = {
    all: initialOrders.length,
    completed: initialOrders.filter((o) => o.status === "completed").length,
    refunded: initialOrders.filter((o) => o.status === "refunded").length,
    disputed: initialOrders.filter((o) => o.status === "disputed").length,
  };
  const filterItems: ActionMenuItem[] = (["all", "completed", "refunded", "disputed"] as const)
    .filter((f) => f === "all" || salesCounts[f] > 0 || salesFilter === f)
    .map((f) => ({
      label: `${FILTER_LABEL[f]} (${salesCounts[f]})`,
      icon: <Check className={salesFilter === f ? "opacity-100" : "opacity-0"} />,
      onClick: () => {
        if (salesFilter === f) return;
        smoothSwitch(() => { setSalesFilter(f); setRecentPage(0); });
      },
    }));

  const tabs = [
    { value: "sales" as const, label: tt("Sales") },
    { value: "payouts" as const, label: tt("Payouts") },
    ...(initialTips.length > 0 ? [{ value: "tips" as const, label: tt("Tips") }] : []),
  ];
  const tabIndex = Math.max(0, tabs.findIndex((t) => t.value === recentTab));
  const from = listLength === 0 ? 0 : recentPage * PAGE_SIZE + 1;
  const to = Math.min((recentPage + 1) * PAGE_SIZE, listLength);

  return (
    <PayoutsManage.Provider value={canManage}>
    <PullToRefresh onRefresh={onPullRefresh}>
    <div className="space-y-4 pt-2" data-payouts="">
      {/* Where the page has no bar to hold them, the actions lead the page. */}
      {slot === null && actions ? <div className="flex justify-end gap-2">{actions}</div> : null}
      {actionsInBar}

      {/* Update bank and the notices open the setup panel over the dashboard: no second card. */}
      {manageRequest > 0 ? <StorelibPaymentsInline panelOnly manageRequest={manageRequest} openAs={openAs} onPanelShown={() => setOpening(false)} /> : null}

      {notice}

      <DisputesCard />

      <BalanceCard
        available={available}
        pending={pending}
        inTransit={inTransit}
        negativeBalance={negativeBalance}
        balanceReady={balanceReady}
        balanceKnown={balanceKnown}
        payoutsRead={payoutsRead}
        currency={balanceCurrency}
        upcoming={upcoming}
        settleDays={settleDays}
        payoutsEnabled={payoutsEnabled}
        withdraw={withdraw}
        onDetails={openDetails}
      />

      <RevenueChart initialCurrency={salesCurrency} />

      {/*
        SALES AND PAYOUTS, ONE LIST CARD. The toolbar is the Products views'
        segmented control (a grey track and a white segment that slides) and,
        on Sales, a status filter that is a menu on a computer and a sheet
        on a phone. The rows are Orders' and Products': light, a hairline
        between them, a tint under the pointer, statuses as Orders' badges.
        A phone has rows of its own, 64px, the whole row the press.
      */}
      <section aria-label={tt("Sales and payouts")} data-activity="" className={cn(card, "overflow-hidden")}>
        <div className="flex h-14 items-center gap-2 border-b border-[#eef0f2] pl-2 pr-1.5 md:h-12 md:pl-3 md:pr-2">
          <div
            role="tablist"
            aria-label={tt("Show")}
            /* As wide as the longest name needs, the columns still equal so the white segment slides by whole
               steps, and never narrower than before. A fixed 176px cut "Auszahlungen" and "Transferencias" to
               "Auszahl..." (round 89). Past the row's width it shrinks and the names take an ellipsis again. */
            className={cn("relative grid h-11 w-max max-w-full shrink md:h-8", tabs.length === 3 ? "grid-cols-3 [min-width:min(252px,100%)] md:[min-width:min(240px,100%)]" : "grid-cols-2 [min-width:min(176px,100%)] md:[min-width:min(168px,100%)]")}
          >
            <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-[4px] top-[4px] rounded-[9px] bg-[#eceef1] md:inset-y-0" />
            <span
              aria-hidden
              data-segment=""
              className={cn("pointer-events-none absolute bottom-[6px] left-[2px] top-[6px] rounded-[7px]", tabs.length === 3 ? "w-[calc(33.333%-1.333px)]" : "w-[calc(50%-2px)]", "bg-white shadow-[0_1px_2px_rgba(17,24,39,0.08),0_0_0_0.5px_rgba(17,24,39,0.06)] transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none md:bottom-[2px] md:top-[2px]")}
              style={{ transform: `translateX(${tabIndex * 100}%)` }}
            />
            {tabs.map((t) => {
              const selected = recentTab === t.value;
              return (
                <button
                  key={t.value}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => {
                    if (selected) return;
                    smoothSwitch(() => { setRecentTab(t.value); setRecentPage(0); });
                  }}
                  className={cn(
                    "relative h-full min-w-0 cursor-pointer truncate rounded-[7px] px-2 text-[13px] font-medium outline-none transition-colors duration-100 focus-visible:shadow-[inset_0_0_0_2px_#1a1a2e] [-webkit-tap-highlight-color:transparent]",
                    selected ? "text-[#1a1a2e]" : "text-[#6b7280] hover:text-[#1a1a2e]",
                  )}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          {recentTab === "sales" && initialOrders.length > 0 ? (
            <div className="ml-auto">
              <ResponsiveActionMenu
                title={tt("Show sales")}
                align="end"
                menuWidth="w-52"
                trigger={
                  <Press
                    aria-label={tt("Showing {filter} sales. Change", { filter: FILTER_LABEL[salesFilter] })}
                    look={cn(LOOK_SECONDARY, salesFilter !== "all" && "bg-[#f1f2f4]")}
                    data-sales-filter=""
                  >
                    <ListFilter className="h-3.5 w-3.5 text-[#6b7280]" />
                    {FILTER_LABEL[salesFilter]}
                  </Press>
                }
                items={filterItems}
              />
            </div>
          ) : null}
        </div>

        <div
          style={{
            opacity: isPageLoading ? 0 : 1,
            transition: "opacity 150ms ease",
          }}
        >
          {recentTab === "tips" ? (
            <TipsList tips={initialTips} page={recentPage} pageSize={PAGE_SIZE} />
          ) : recentTab === "payouts" ? (
            <PayoutsHistoryList
              payouts={payoutRows}
              loadError={payoutsLoadError}
              stale={refreshStale}
              page={recentPage}
              pageSize={PAGE_SIZE}
            />
          ) : pagedOrders.length === 0 ? (
            <div data-empty="" className="flex flex-col items-center px-6 py-14 text-center">
              <p className="text-[15px] font-semibold text-[#1a1a2e]">{initialOrders.length === 0 ? tt("No sales yet") : tt("No sales match")}</p>
              <p className="mt-1 max-w-[340px] text-[13px] text-[#6b7280]">
                {initialOrders.length === 0
                  ? tt("Your sales show up here as soon as someone buys, with what they paid and what you keep.")
                  : tt("Nothing with this status. Show all sales to see the rest.")}
              </p>
              {initialOrders.length > 0 ? (
                <button
                  type="button"
                  className={cn(LOOK_SECONDARY, "mt-4 max-md:h-11 max-md:rounded-xl max-md:px-4 max-md:text-[14px]")}
                  onClick={() => smoothSwitch(() => { setSalesFilter("all"); setRecentPage(0); })}
                >
                  {tt("Show all sales")}
                </button>
              ) : null}
            </div>
          ) : (
            <>
              {/*
                A PHONE: one 64px row per sale. The picture, the buyer, and
                under them the product and the day in grey; the amount at the
                right, and a status under it only when the sale is not simply
                paid, so the list is quiet unless something needs a look.
              */}
              <ul aria-label={tt("Sales")} className="md:hidden">
                {pagedOrders.map((order) => {
                  const name = customerNameOf(order) || displayEmail(order.buyer?.email || order.buyer_email) || tt("Customer");
                  const day = new Date(order.created_at).toLocaleDateString(appLocale(), zoned({ month: "short", day: "numeric" }));
                  return (
                    <li key={order.id} className="relative [&+li]:before:absolute [&+li]:before:left-[68px] [&+li]:before:right-0 [&+li]:before:top-0 [&+li]:before:h-px [&+li]:before:bg-[#eceef1]">
                      <button
                        type="button"
                        onClick={() => openOrderDetails(order)}
                        data-sale-row={order.id}
                        className="flex h-16 w-full cursor-pointer items-center gap-3 px-3 text-left outline-none transition-colors duration-100 active:bg-[#eef0f2] focus-visible:shadow-[inset_0_0_0_2px_#1a1a2e] [-webkit-tap-highlight-color:transparent]"
                      >
                        <Thumb src={order.product?.thumbnail_url} size={44} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-medium leading-[18px] text-[#1a1a2e]">{name}</span>
                          <span className="mt-1 block truncate text-[12px] leading-4 text-[#6b7280]">
                            {day} · {order.product?.title || tt("Product")}
                          </span>
                        </span>
                        <span className="flex shrink-0 flex-col items-end gap-1">
                          <span className="text-[14px] font-medium tabular-nums text-[#1a1a2e]">{fmt(order.amount_cents, order.currency || salesCurrency)}</span>
                          {order.status !== "completed" ? <SaleBadge status={order.status} /> : null}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>

              {/*
                A COMPUTER: the same sales as a light table. 56px rows with a
                32px picture and 13px text, the buyer's name over their email,
                numbers right aligned in figures of one width, and the whole
                row opens the sale. The product joins from 1024px, where the
                sidebar leaves room for it. The more button's menu has View
                and, for a paid sale, Refund.
              */}
              <table className="hidden w-full table-fixed border-separate border-spacing-0 text-[13px] md:table">
                <thead>
                  <tr className="h-9 text-left text-[12px] text-[#6b7280]">
                    <th scope="col" className="border-b border-[#eef0f2] pl-4 pr-3 font-medium">{tt("Customer")}</th>
                    <th scope="col" className="hidden w-[34%] border-b border-[#eef0f2] px-3 font-medium lg:table-cell">{tt("Product")}</th>
                    <th scope="col" className="w-[120px] border-b border-[#eef0f2] px-3 font-medium">{tt("Date")}</th>
                    <th scope="col" className="w-[140px] border-b border-[#eef0f2] px-3 font-medium">{tt("Status")}</th>
                    <th scope="col" className="w-[110px] border-b border-[#eef0f2] px-3 text-right font-medium">{tt("Amount")}</th>
                    <th scope="col" className="w-[52px] border-b border-[#eef0f2]" aria-label={tt("Actions")} />
                  </tr>
                </thead>
                <tbody className="[&>tr+tr>td]:border-t [&>tr+tr>td]:border-[#f1f2f4]">
                  {pagedOrders.map((order) => {
                    const name = customerNameOf(order);
                    const email = displayEmail(order.buyer?.email || order.buyer_email) || "";
                    const rowItems: ActionMenuItem[] = [
                      { label: tt("View sale"), icon: <FileText />, onClick: () => openOrderDetails(order) },
                      ...(order.status === "completed"
                        ? [{ label: tt("Refund"), icon: <RotateCcw />, variant: "destructive" as const, separatorBefore: true, onClick: () => openOrderDetails(order, true) }]
                        : []),
                    ];
                    return (
                      <tr
                        key={order.id}
                        data-sale-row={order.id}
                        className="h-14 cursor-pointer hover:[&>td]:bg-[#fafafb]"
                        onClick={(e) => {
                          const target = e.target as HTMLElement;
                          if (!e.currentTarget.contains(target) || target.closest("a,button,input,label")) return;
                          openOrderDetails(order);
                        }}
                      >
                        <td className="bg-white pl-4 pr-3">
                          <button
                            type="button"
                            onClick={() => openOrderDetails(order)}
                            className="block max-w-full cursor-pointer truncate text-left font-medium text-[#1a1a2e] outline-none hover:underline focus-visible:underline"
                          >
                            {name || email || tt("Customer")}
                          </button>
                          {name && email ? <span className="block truncate text-[12px] text-[#6b7280]">{email}</span> : null}
                        </td>
                        <td className="hidden bg-white px-3 lg:table-cell">
                          <span className="flex min-w-0 items-center gap-2.5">
                            <Thumb src={order.product?.thumbnail_url} size={32} />
                            <span className="min-w-0 truncate text-[#303036]">{order.product?.title || tt("Product")}</span>
                          </span>
                        </td>
                        <td className="whitespace-nowrap bg-white px-3 text-[#4b5563]">{fmtDate(order.created_at)}</td>
                        <td className="bg-white px-3">
                          <SaleBadge status={order.status} />
                        </td>
                        <td className="whitespace-nowrap bg-white px-3 text-right font-medium tabular-nums text-[#1a1a2e]">{fmt(order.amount_cents, order.currency || salesCurrency)}</td>
                        <td className="bg-white pr-2.5">
                          <div className="flex justify-end">
                            <ResponsiveActionMenu
                              title={name || tt("Sale")}
                              align="end"
                              trigger={<RowMenuButton label={tt("Actions for this sale")} className="h-7 w-7" />}
                              items={rowItems}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          )}
        </div>

        {listLength > 0 ? (
          <div className="flex h-12 items-center justify-between gap-3 border-t border-[#eef0f2] bg-[#fafafb] pl-4 pr-1.5 md:h-11 md:pr-3">
            <span className="text-[12px] tabular-nums text-[#6b7280]">
              {tt("{from}–{to} of {value}", { from, to, value: `${listLength.toLocaleString(appLocale())}${morePage ? "+" : ""}` })}
            </span>
            <div className="flex items-center md:gap-1">
              <Press aria-label={tt("Previous page")} look={LOOK_ARROW} disabled={recentPage <= 0} onClick={() => changePage(Math.max(0, recentPage - 1))}>
                <ChevronLeft className="h-4 w-4" />
              </Press>
              <Press aria-label={tt("Next page")} look={LOOK_ARROW} disabled={recentPage >= pageCount - 1} onClick={() => changePage(Math.min(pageCount - 1, recentPage + 1))}>
                <ChevronRight className="h-4 w-4" />
              </Press>
            </div>
          </div>
        ) : null}
      </section>

      {/* The bank it all goes to */}
      <PayoutMethodCard onManage={openAccountPanel} opening={opening} onDisconnected={onDisconnected} currency={balanceCurrency} available={available} pending={pending} />

      <BalanceDetails
        open={detailsOpen}
        onClose={closeDetails}
        available={available}
        pending={pending}
        inTransit={inTransit}
        currency={balanceCurrency}
        upcoming={upcoming}
        upcomingLoading={!payoutsRead}
        settleDays={settleDays}
        bank={detailsBank}
        bankUnknown={detailsBankUnknown}
        bankLoading={detailsLoading}
        onUpdateBank={() => {
          closeDetails();
          openAccountPanel();
        }}
        payoutsEnabled={payoutsEnabled}
        canCashOut={canCashOut}
        cashingOut={withdraw.loading}
        onCashOut={onCashOut}
      />

      {/* An order, opened from the list */}
      <OrderDetailsModal
        order={selectedOrder}
        currency={selectedOrder?.currency || salesCurrency}
        refundOnOpen={refundOnOpen}
        onClose={() => setSelectedOrder(null)}
        onRefundSuccess={(refundedAmountCents, refundedOrder) => {
          /*
            The seller's share of what was refunded comes off at once, from where that sale's money is (Pending while
            it settles, else Available), without waiting for Stripe's API to catch up (lib/payments/refund-balance). It
            took the whole order amount off both figures (round 90). A sale in another currency moves nothing here.
          */
          const effect = refundBalanceEffect({
            refundedCents: refundedAmountCents,
            orderAmountCents: refundedOrder.amount_cents,
            feeCents: refundedOrder.fee_cents,
            orderCurrency: refundedOrder.currency || salesCurrency,
            balanceCurrency,
            createdAt: refundedOrder.created_at,
            settleDays,
            pending: pendingBalance,
            available: availableBalance,
          });
          if (effect) {
            setPendingBalance((prev) => Math.max(0, prev - effect.pending));
            setAvailableBalance((prev) => Math.max(0, prev - effect.available));
          }
          // Then re-read the real Stripe balances: now, and again after 3s
          // in case the transfer reversal takes a moment to show.
          refreshBalances({ fresh: true });
          setTimeout(() => refreshBalances({ fresh: true }), 3000);
        }}
      />
    </div>
    </PullToRefresh>
    </PayoutsManage.Provider>
  );
}
