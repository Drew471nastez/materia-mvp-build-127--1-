/**
 * ONE BUYER'S PLACE IN ONE LESSON, WRITTEN (app/api/courses/progress).
 *
 * The row is one per buyer and lesson (a unique index on buyer_id,
 * lesson_id, run-now part 74). The route reads it and then inserts or
 * updates, and the player sends two beacons at a lesson's very start (opened,
 * then the first position), so both could read "no row", both insert, and
 * the second hit the index: a 500 and "Your place was not saved" on the
 * first seconds of every new lesson. (Round 81.) A first write that finds
 * the row already there updates it instead, which is what it would have done
 * had it read a moment later.
 */
type Db = { from: (table: string) => any }
type Written = { error: { code?: string; message?: string } | null }

export async function saveLessonProgress(
  db: Db,
  input: { userId: string; lessonId: string; existingId: string | null; row: Record<string, unknown> },
): Promise<Written> {
  const update = () => db.from("course_progress").update(input.row).eq("buyer_id", input.userId).eq("lesson_id", input.lessonId) as Promise<Written>
  if (input.existingId) return (await db.from("course_progress").update(input.row).eq("id", input.existingId)) as Written
  const inserted = (await db.from("course_progress").insert({ buyer_id: input.userId, lesson_id: input.lessonId, ...input.row })) as Written
  if (inserted.error?.code === "23505") return update()
  return inserted
}
