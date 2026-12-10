"use client"

/**
 * ===========================================================================
 *  A COLLECTION, OR SEVERAL, PICKED BY RECOGNISING THEM
 * ===========================================================================
 * The controls for `collection_picker` and `collection_list`. Both hold ids
 * and show collections: a picture, a name and how many products are in it,
 * the way Products › Collections lists them. The list opens under the field
 * with a search box, in the flow of the sidebar like the product list's
 * (field-popover.tsx), so the sheet it sits in cannot clip it.
 *
 * A collection that is hidden from visitors is offered and marked Hidden,
 * so the creator sees why the section is empty rather than wondering. One
 * that has been deleted, or is not theirs, stays in the setting named as
 * missing until somebody removes it: it is still in the section's settings.
 */
import { EmptyPicker } from "./empty-picker"
import * as React from "react"
import { ArrowDown, ArrowUp, Check, FolderOpen, GripVertical, Plus, Search, X } from "lucide-react"

import { FieldPopover, usePhoneLayout } from "@/components/website-builder/field-popover"
import { cn } from "@/lib/utils"
import { useEditorFieldEnv, type PickerCollection } from "./context"
import { ADD_BUTTON, ICON_BUTTON, INPUT, NOTE, PROBLEM, TEXT_BUTTON } from "./styles"
import { useReorder } from "./use-reorder"
import { tt } from "@/lib/i18n/text"

const DEFAULT_LIMIT = 12

function Thumb({ collection }: { collection?: PickerCollection }) {
  return collection?.image ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={collection.image} alt="" loading="lazy" decoding="async" width={36} height={36} className="h-9 w-9 shrink-0 rounded-md border border-border object-cover" />
  ) : (
    <span aria-hidden className="h-9 w-9 shrink-0 rounded-md border border-border bg-muted" />
  )
}

function countLabel(c: PickerCollection): string {
  const n = tt("{n, plural, one {# product} other {# products}}", { n: c.products_count })
  return c.published ? n : tt("Hidden · {n}", { n })
}

/** The whole shop, as Shopify's built in `all` collection names it. */
const ALL = "all"

/**
 * THE COLLECTION A STORED VALUE NAMES (round 88). The pickers save an id. A
 * Shopify theme, and so every Materia template, saves a handle ("outerwear")
 * or an address ("/collections/outerwear"), and the engine reads all three
 * alike (lib/storelib-theme/resolve.ts collectionById, compat/objects.ts
 * collectionByHandle). Matched by id only, the sidebar said "A collection
 * that is gone" beside a collection the canvas drew, and offered it again.
 * On an imported theme `all` is the whole shop, which is what it draws.
 *
 * A HANDLE THE SHOP HAS NOT GOT, on an imported theme, is drawn as the
 * shop's products under a title made from the handle, on the canvas and
 * the live site alike (compat/objects.ts collectionByHandle), rather than
 * the theme's grey placeholder cards; the picker said it was gone. It now
 * says what is drawn. A Storelib theme draws nothing for it, and a shop
 * with no products has nothing to draw, so there it is still missing.
 */
type FoundCollection = PickerCollection & { standIn?: "all" | "missing" }
type StandIn = "none" | "all" | "products"
function collectionFor(list: PickerCollection[], key: string, shopStandsIn: StandIn): FoundCollection | undefined {
  const k = key.trim().toLowerCase()
  if (!k) return undefined
  const byId = list.find((c) => c.id.toLowerCase() === k)
  if (byId) return byId
  let handle = k.replace(/^\/collections\//, "").replace(/[/?#].*$/, "")
  try { handle = decodeURIComponent(handle) } catch { /* as it is */ }
  const byHandle = list.find((c) => handleOf(c) === handle)
  if (byHandle) return byHandle
  if (shopStandsIn === "none") return undefined
  if (handle === ALL) return { id: ALL, title: tt("All products"), image: "", published: true, products_count: 0, standIn: "all" }
  if (shopStandsIn !== "products") return undefined
  /* The engine's own title for it: "home-and-life" is "Home and life". */
  return { id: `all-${handle}`, title: handle.replace(/[-_]+/g, " ").replace(/^./, (x) => x.toUpperCase()), image: "", published: true, products_count: 0, standIn: "missing" }
}
/** An imported theme always has `all` (Shopify's own, empty or not); on a shop with products a missing collection is drawn as those products. */
const standsIn = (env: { compat?: boolean; products?: unknown[] } | null | undefined): StandIn => (!env?.compat ? "none" : (env.products?.length ?? 0) > 0 ? "products" : "all")
function handleOf(c: PickerCollection): string {
  const m = (c.url ?? "").match(/^\/collections\/([^/?#]+)/)
  if (!m) return ""
  try { return decodeURIComponent(m[1]).toLowerCase() } catch { return m[1].toLowerCase() }
}

/** One chosen collection: its picture, name and count, and the buttons beside it. */
function Row({ c, children }: { c?: FoundCollection; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-border bg-background p-1.5 pr-1">
      <Thumb collection={c} />
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-[13px] max-sm:text-[15px] font-medium", !c && "text-muted-foreground")}>
          {c ? c.title : tt("A collection that is gone")}
        </span>
        {c && !c.standIn && <span className="block text-[11px] max-sm:text-[13px] text-muted-foreground tabular-nums">{countLabel(c)}</span>}
        {c?.standIn === "missing" && <span className="block text-[11px] max-sm:text-[13px] text-muted-foreground">{tt("Not in your shop, so all your products show")}</span>}
      </span>
      {children}
    </div>
  )
}

/**
 * ===========================================================================
 *  A NEW COLLECTION, MADE IN THE PICKER (round 12)
 * ===========================================================================
 * The owner: "If there's no collection, or in general, there should be a New
 * collection button, or if none, Add collection, in the modal." Under the
 * list, New collection; with none at all, Add collection. Either opens this,
 * in the same panel: a name, the products to put in it (ticked from the
 * shop's own, searchable), and Create, which saves it the way Products ›
 * Collections does (/api/website-builder/collections) and picks it. Escape or
 * Back returns to the list without making anything.
 */
function CollectionCreate({ onCreated, onBack, first }: { onCreated: (id: string) => void; onBack: () => void; first: boolean }) {
  const env = useEditorFieldEnv()
  const phone = usePhoneLayout()
  const products = env?.products ?? []
  const [title, setTitle] = React.useState("")
  const [picked, setPicked] = React.useState<string[]>([])
  const [query, setQuery] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [problem, setProblem] = React.useState<string | null>(null)
  const q = query.trim().toLowerCase()
  const shown = products.filter((p) => !q || p.title.toLowerCase().includes(q)).slice(0, 60)
  const toggle = (id: string) => setPicked((was) => (was.includes(id) ? was.filter((x) => x !== id) : [...was, id]))
  const create = async () => {
    const name = title.trim()
    if (!name) {
      setProblem(tt("Give the collection a name."))
      return
    }
    if (!env?.createCollection || busy) return
    setBusy(true)
    setProblem(null)
    const made = await env.createCollection({ title: name, productIds: picked })
    setBusy(false)
    if (made.ok) onCreated(made.id)
    else setProblem(made.error)
  }
  return (
    <div
      data-collection-create=""
      className="space-y-2.5 p-2.5"
      onKeyDown={(e) => {
        if (e.key !== "Escape") return
        e.preventDefault()
        e.stopPropagation()
        onBack()
      }}
    >
      <label className="block">
        <span className="mb-1 block text-[12px] font-medium text-[#374151]">{tt("Collection name")}</span>
        <input
          className={INPUT}
          autoFocus={!phone}
          value={title}
          maxLength={120}
          placeholder={tt("Best sellers")}
          onChange={(e) => {
            setTitle(e.target.value)
            if (problem) setProblem(null)
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return
            e.preventDefault()
            void create()
          }}
          data-collection-create-name=""
        />
      </label>
      {products.length > 0 ? (
        <div>
          <span className="mb-1 flex items-center justify-between text-[12px] font-medium text-[#374151]">
            {tt("Products in it")}
            {picked.length > 0 ? <span className="tabular-nums text-muted-foreground">{tt("{n} picked", { n: picked.length })}</span> : null}
          </span>
          {products.length > 6 ? (
            <label className="mb-1 flex items-center gap-2 rounded-md border border-border px-2">
              <Search aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <input type="search" className="h-7 w-full bg-transparent text-[13px] outline-none placeholder:text-muted-foreground" placeholder={tt("Search products")} value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
          ) : null}
          <ul role="listbox" aria-multiselectable aria-label={tt("Products in it")} className="max-h-44 overflow-y-auto wb-slim-scroll rounded-md border border-border py-1">
            {shown.map((p) => {
              const on = picked.includes(p.id)
              return (
                <li key={p.id} role="option" aria-selected={on}>
                  <button type="button" className="flex w-full items-center gap-2.5 px-2 py-1 max-sm:min-h-11 text-left transition-colors hover:bg-muted/60" onClick={() => toggle(p.id)} data-collection-create-product={p.id}>
                    <span aria-hidden className={cn("flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors", on ? "border-[#1a1a2e] bg-[#1a1a2e] text-white" : "border-[#d1d5db] bg-white")}>
                      {on ? <Check className="h-3 w-3" strokeWidth={3} /> : null}
                    </span>
                    {p.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.image} alt="" loading="lazy" decoding="async" width={28} height={28} className="h-7 w-7 shrink-0 rounded border border-border object-cover" />
                    ) : (
                      <span aria-hidden className="h-7 w-7 shrink-0 rounded border border-border bg-muted" />
                    )}
                    <span className="min-w-0 flex-1 truncate text-[13px] max-sm:text-[15px]">{p.title}</span>
                  </button>
                </li>
              )
            })}
            {shown.length === 0 ? <li className="px-2.5 py-2 text-[13px] text-muted-foreground">{tt("Nothing matches that.")}</li> : null}
          </ul>
        </div>
      ) : (
        <p className={NOTE}>{tt("You can add products to it later in Products › Collections.")}</p>
      )}
      {problem ? <p className={PROBLEM} role="alert">{problem}</p> : null}
      <div className="flex items-center justify-end gap-1.5 pt-0.5">
        {!first ? (
          <button type="button" className={TEXT_BUTTON} onClick={onBack}>
            {tt("Back")}
          </button>
        ) : null}
        <button
          type="button"
          disabled={busy}
          onClick={() => void create()}
          data-collection-create-submit=""
          className="inline-flex h-8 max-sm:h-11 items-center gap-1.5 rounded-md bg-[#1a1a2e] px-3 text-[13px] font-medium text-white transition-[background-color,opacity] hover:bg-black disabled:opacity-60"
        >
          {busy ? tt("Creating…") : tt("Create collection")}
        </button>
      </div>
    </div>
  )
}

/** The searchable list a choice is made from. */
function CollectionMenu({
  open,
  onOpenChange,
  trigger,
  offer,
  onPick,
  emptyText,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  trigger: React.ReactNode
  offer: PickerCollection[]
  onPick: (id: string) => void
  emptyText: string
}) {
  const phone = usePhoneLayout()
  const env = useEditorFieldEnv()
  const [query, setQuery] = React.useState("")
  const [making, setMaking] = React.useState(false)
  const q = query.trim().toLowerCase()
  const shown = offer.filter((c) => !q || c.title.toLowerCase().includes(q))
  const pick = (id: string) => {
    onPick(id)
    setQuery("")
  }
  if (making && open) {
    return (
      <FieldPopover open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) { setQuery(""); setMaking(false) } }} trigger={trigger}>
        <CollectionCreate first={false} onBack={() => setMaking(false)} onCreated={(id) => { setMaking(false); pick(id) }} />
      </FieldPopover>
    )
  }
  return (
    <FieldPopover open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) { setQuery(""); setMaking(false) } }} trigger={trigger}>
      <div className="border-b border-border px-2.5 py-2">
        <label className="flex items-center gap-2">
          <Search aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <input
            type="search"
            autoFocus={!phone}
            className="h-7 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            placeholder={tt("Search your collections")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && shown[0]) {
                e.preventDefault()
                pick(shown[0].id)
              }
            }}
          />
        </label>
      </div>
      <ul role="listbox" aria-label={tt("Your collections")} className="max-h-60 overflow-y-auto wb-slim-scroll py-1">
        {shown.length === 0 && <li className="px-3 py-2.5 text-[13px] text-muted-foreground">{q ? tt("Nothing matches that.") : emptyText}</li>}
        {shown.map((c) => (
          <li key={c.id} role="option" aria-selected={false}>
            <button type="button" className="flex w-full items-center gap-2.5 px-2.5 py-1.5 max-sm:min-h-12 text-left transition-colors hover:bg-muted/60" onClick={() => pick(c.id)}>
              <Thumb collection={c} />
              <span className="min-w-0 flex-1 truncate text-[13px] max-sm:text-[15px]">{c.title}</span>
              <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">{countLabel(c)}</span>
            </button>
          </li>
        ))}
      </ul>
      {/* Round 12: a collection that is not there yet is made here, and picked. */}
      {env?.createCollection ? (
        <div className="border-t border-border p-1">
          <button
            type="button"
            data-collection-new=""
            onClick={() => setMaking(true)}
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 max-sm:min-h-11 text-left text-[13px] max-sm:text-[15px] font-medium text-[#1a1a2e] transition-colors hover:bg-muted/60"
          >
            <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-dashed border-[#d1d5db] text-[#6b7280]">
              <Plus className="h-3.5 w-3.5" strokeWidth={2.25} />
            </span>
            {tt("New collection")}
          </button>
        </div>
      ) : null}
    </FieldPopover>
  )
}

/** Said in place of the control when there is nothing it could pick from. */
function Unavailable({ list, onCreated }: { list: PickerCollection[] | null | undefined; onCreated?: (id: string) => void }) {
  const env = useEditorFieldEnv()
  const [making, setMaking] = React.useState(false)
  /* Round 12: "No collections yet", and Add collection makes one here, picked as it is made. */
  if (list === null) return <p className={NOTE}>{tt("Your collections could not be loaded. Reload the builder to try again.")}</p>
  if (!env?.createCollection || !onCreated) return <EmptyPicker kind="collection" />
  if (making) {
    return (
      <div className="rounded-lg border border-border bg-background" data-collection-picker-empty="">
        <CollectionCreate first onBack={() => setMaking(false)} onCreated={(id) => { setMaking(false); onCreated(id) }} />
      </div>
    )
  }
  return (
    <div data-empty-picker="collection" className="rounded-lg border border-[#eceef1] bg-[#fafafb] p-3">
      {/* Laid out for a 280px sidebar: the words on their own lines, never cut, and the button on its own row. */}
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-white text-[#6b7280] shadow-[0_0_0_1px_rgba(0,0,0,0.05)]">
          <FolderOpen className="h-4 w-4" strokeWidth={1.75} />
        </span>
        <span className="min-w-0 flex-1 text-[12.5px] max-sm:text-[14px] font-medium leading-snug text-[#1a1a2e]">{tt("No collections yet")}</span>
      </div>
      <p className="mt-1.5 text-[11.5px] max-sm:text-[13px] leading-relaxed text-[#6b7280]">{tt("Group products, then pick one here.")}</p>
      <button
        type="button"
        data-collection-add=""
        onClick={() => setMaking(true)}
        className="mt-2.5 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md bg-[#1a1a2e] px-3 text-[12.5px] font-medium text-white transition-colors hover:bg-black max-sm:h-11 max-sm:text-[14px]"
      >
        <Plus className="h-3.5 w-3.5" strokeWidth={2.25} />
        {tt("Add collection")}
      </button>
    </div>
  )
}

export function CollectionPickerControl({ value, onChange, label }: { value: string; onChange: (v: string) => void; label?: string }) {
  const env = useEditorFieldEnv()
  const list = env?.collections
  const [open, setOpen] = React.useState(false)
  const current = typeof value === "string" ? value.trim().toLowerCase() : ""
  if (!list || list.length === 0) {
    return current ? (
      <div className="space-y-2" data-collection-picker="">
        <Row c={collectionFor([], current, standsIn(env))}><button type="button" className={ICON_BUTTON} aria-label={tt("Remove the collection")} onClick={() => onChange("")}><X className="h-3.5 w-3.5" /></button></Row>
        <Unavailable list={list} onCreated={onChange} />
      </div>
    ) : <div data-collection-picker=""><Unavailable list={list} onCreated={onChange} /></div>
  }
  const picked = collectionFor(list, current, standsIn(env))
  const trigger = (
    <button type="button" className={ADD_BUTTON} aria-expanded={open} aria-label={label ? tt("Choose {value}", { value: label.toLowerCase() }) : tt("Choose a collection")} onClick={() => setOpen((o) => !o)}>
      {current ? tt("Change") : <><Plus className="h-3.5 w-3.5" />{tt("Choose collection")}</>}
    </button>
  )
  return (
    <div className="space-y-2" data-collection-picker="">
      {current && (
        <Row c={picked}>
          <button type="button" className={ICON_BUTTON} aria-label={tt("Remove {value}", { value: picked?.title ?? tt("the collection") })} onClick={() => onChange("")}>
            <X className="h-3.5 w-3.5" />
          </button>
        </Row>
      )}
      <CollectionMenu
        open={open}
        onOpenChange={setOpen}
        trigger={trigger}
        offer={list.filter((c) => c.id !== picked?.id && c.id.toLowerCase() !== current)}
        onPick={(id) => { onChange(id); setOpen(false) }}
        emptyText={tt("This is your only collection.")}
      />
      {picked && !picked.published && <p className={NOTE}>{tt("Visitors see it once {title} is published in Products › Collections.", { title: picked.title })}</p>}
    </div>
  )
}

export function CollectionListControl({
  value,
  onChange,
  limit,
  label,
}: {
  value: unknown
  onChange: (ids: string[]) => void
  limit?: number
  label?: string
}) {
  const env = useEditorFieldEnv()
  const list = env?.collections
  const [open, setOpen] = React.useState(false)
  const chosen = Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : []
  const compat = standsIn(env)
  const find = (key: string) => collectionFor(list ?? [], key, compat)
  const max = typeof limit === "number" && limit > 0 ? Math.min(24, limit) : DEFAULT_LIMIT

  const move = (from: number, to: number) => {
    if (to < 0 || to >= chosen.length) return
    const next = [...chosen]
    const [item] = next.splice(from, 1)
    next.splice(to, 0, item)
    onChange(next)
  }
  const remove = (at: number) => onChange(chosen.filter((_, i) => i !== at))
  /* Drag a row by its grip, with a mouse or a finger (use-reorder.ts); Up and Down stay for a keyboard. */
  const { listRef, gripProps, rowStyle } = useReorder<HTMLUListElement>({ count: chosen.length, onMove: move })
  /* What is chosen, by the collection each value names: a handle and an id of the same collection are one. */
  const taken = new Set(chosen.map((k) => (find(k)?.id ?? k).toLowerCase()))
  const add = (id: string) => {
    if (taken.has(id.toLowerCase()) || chosen.length >= max) return
    onChange([...chosen, id])
    if (chosen.length + 1 >= max) setOpen(false)
  }

  return (
    <div className="space-y-2" data-collection-list="">
      {chosen.length > 0 && (
        <ul ref={listRef} className="space-y-1.5" aria-label={label ? tt("{label}, in order", { label }) : tt("Chosen collections, in order")}>
          {chosen.map((key, i) => {
            const c = find(key)
            const name = c?.title ?? "collection"
            return (
              <li key={`${key}-${i}`} data-reorder-row="" style={rowStyle(i)} className="flex items-center gap-1">
                <button type="button" aria-label={tt("Move {name}", { name })} title={tt("Drag to move")} className="flex h-9 w-5 shrink-0 cursor-grab items-center justify-center text-muted-foreground/70 hover:text-foreground active:cursor-grabbing" {...gripProps(i)}>
                  <GripVertical className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
                <div className="min-w-0 flex-1">
                <Row c={c}>
                  <button type="button" className={ICON_BUTTON} aria-label={tt("Move {name} up", { name })} disabled={i === 0} onClick={() => move(i, i - 1)}>
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" className={ICON_BUTTON} aria-label={tt("Move {name} down", { name })} disabled={i === chosen.length - 1} onClick={() => move(i, i + 1)}>
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" className={ICON_BUTTON} aria-label={tt("Remove {name}", { name })} onClick={() => remove(i)}>
                    <X className="h-3.5 w-3.5" />
                  </button>
                </Row>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {!list || list.length === 0 ? (
        <Unavailable list={list} onCreated={(id) => onChange([...chosen, id])} />
      ) : chosen.length >= max ? (
        <p className={NOTE}>{tt("This section shows {max} at most. Remove one to add another.", { max })}</p>
      ) : (
        <CollectionMenu
          open={open}
          onOpenChange={setOpen}
          trigger={
            <button type="button" className={ADD_BUTTON} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
              <Plus className="h-3.5 w-3.5" />
              {tt("Add collection")}
            </button>
          }
          offer={list.filter((c) => !taken.has(c.id.toLowerCase()))}
          onPick={add}
          emptyText={tt("Every collection is already in the list.")}
        />
      )}
    </div>
  )
}
