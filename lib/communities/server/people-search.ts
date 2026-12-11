import "server-only"

/**
 * ===========================================================================
 *  PEOPLE BY NAME, WITHIN ONE LIST (round 89)
 * ===========================================================================
 * A name lives on profiles, which cannot be joined to a community's members
 * or an event's tickets in one read. Every search used to read the first
 * `cap` people on all of Storelib whose name held the words, and then keep
 * the ones in the list: once Storelib had more people by that name than one
 * read, the member called Anna was not among them and the search said
 * nobody. Now:
 *
 *   fewer than `cap` people by that name   they are all in hand, as before
 *   more                                   the ones among them in the list
 *                                          first, then the list itself is
 *                                          walked (`chunk` rows at a time, by
 *                                          its own id) and each chunk's people
 *                                          checked against the name, up to
 *                                          `maxWalk` rows
 *
 * So how many people Storelib has no longer decides who is found. `capped`
 * says the answer may still be short: `cap` people found, or the walk
 * stopped before the end of a list longer than `maxWalk`.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any }
type Answer = { data: unknown; error: unknown }

export interface PeopleSearch {
  /** The PostgREST `or` filter over profiles that says a person matches. */
  filter: string
  /** The most ids that come back (and the size of the first read). */
  cap: number
  /** Which of these people are in the list. */
  within: (userIds: string[]) => PromiseLike<Answer>
  /** One chunk of the list after `after` (its own id), ordered by that id, as { id, user_id } rows. */
  walk: (after: string | null, size: number) => PromiseLike<Answer>
  chunk?: number
  maxWalk?: number
}

export const PEOPLE_CHUNK = 200
export const PEOPLE_WALK_MAX = 2000

/** The matching people in the list; null when the first read failed. */
export async function peopleWithin(db: Db, s: PeopleSearch): Promise<{ ids: string[]; capped: boolean } | null> {
  const chunk = s.chunk ?? PEOPLE_CHUNK
  const maxWalk = s.maxWalk ?? PEOPLE_WALK_MAX
  const { data, error } = await db.from("profiles").select("id").or(s.filter).limit(s.cap)
  if (error) return null
  const people = ((data as { id: string }[] | null) ?? []).map((r) => r.id)
  if (people.length < s.cap) return { ids: people, capped: false }
  const found = new Set<string>()
  for (let i = 0; i < people.length; i += chunk) {
    const { data: inList } = await s.within(people.slice(i, i + chunk))
    for (const r of (inList as { user_id: string }[] | null) ?? []) if (r.user_id) found.add(r.user_id)
  }
  let after: string | null = null
  let walked = 0
  let ended = false
  while (walked < maxWalk && found.size < s.cap) {
    const { data: rows, error: rowsError } = await s.walk(after, chunk)
    if (rowsError) break
    const list = (rows as { id: string; user_id: string }[] | null) ?? []
    if (!list.length) {
      ended = true
      break
    }
    walked += list.length
    after = list[list.length - 1].id
    const users = [...new Set(list.map((r) => r.user_id).filter(Boolean))]
    if (users.length) {
      const { data: hits, error: hitError } = await db.from("profiles").select("id").in("id", users).or(s.filter)
      if (hitError) break
      for (const h of (hits as { id: string }[] | null) ?? []) if (found.size < s.cap) found.add(h.id)
    }
    if (list.length < chunk) {
      ended = true
      break
    }
  }
  return { ids: [...found], capped: found.size >= s.cap || !ended }
}
