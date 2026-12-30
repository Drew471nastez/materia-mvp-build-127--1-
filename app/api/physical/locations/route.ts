import { NextResponse } from "next/server"
import { physicalCaller, physicalJson, readBody } from "@/lib/physical/auth"
import { readinessChanged } from "@/lib/physical/readiness-server"
import { loadLocations, locationFromRow, readLocation, saveLocationExtra, untakenDefaultName } from "@/lib/physical/config-server"
import { recordActivity } from "@/lib/activity/log-server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  const c = await physicalCaller("store", { read: true })
  if (c instanceof NextResponse) return c
  return physicalJson({ locations: await loadLocations(c.db, c.creatorId) })
}

export async function POST(request: Request) {
  const c = await physicalCaller()
  if (c instanceof NextResponse) return c
  const body = await readBody(request)
  if (!body) return physicalJson({ error: "Bad request." }, 400)
  const read = readLocation(body)
  if (read.ok === false) return physicalJson({ error: read.error }, 400)
  const { count } = await c.db.from("inventory_locations").select("id", { count: "exact", head: true }).eq("creator_id", c.creatorId)
  if ((count ?? 0) >= 50) return physicalJson({ error: "A shop can have up to 50 locations." }, 400)
  await untakenDefaultName(c.db, c.creatorId, body, read.row)
  const { data, error } = await c.db.from("inventory_locations").insert({ ...read.row, creator_id: c.creatorId }).select("*").single()
  if (error || !data) return physicalJson({ error: error?.code === "23505" ? "You already have a location with that name." : "The location could not be saved." }, error?.code === "23505" ? 400 : 500)
  /* Pickup hours and local delivery (part 154), apart: an older database still keeps the location. */
  const extra = await saveLocationExtra(c.db, c.creatorId, String(data.id), read.extra)
  await recordActivity(c.db, c, { action: "location.added", subjectType: "location", subjectId: String(data.id), subjectLabel: String(data.name ?? "") })
  readinessChanged(c)
  return physicalJson({ location: locationFromRow(extra.row ?? data), ...(extra.notice ? { message: extra.notice } : {}) })
}
