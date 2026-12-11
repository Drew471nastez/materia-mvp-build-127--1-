/**
 * ROUND 90: A BUYER COULD WRITE A LESSON'S LENGTH FOR EVERYONE.
 *
 * /api/courses/progress keeps the video's real length the first time anybody
 * plays a lesson that has none, from the length the player sends. Any buyer
 * could send any number up to a day, and every buyer's curriculum and the
 * course's total then showed it (a 3 minute lesson as 24 hours). Only the
 * course's own side (its creator, or staff working in the store) now fills
 * it in; a buyer's play keeps their place and nothing else.
 */
import assert from "node:assert/strict"
import { lessonLengthFromPlay } from "../lib/courses/access"

let passed = 0
const failures: string[] = []
function check(name: string, fn: () => void) {
  try { fn(); passed++; console.log(`  ok    ${name}`) } catch (e) { failures.push(name); console.log(`  FAIL  ${name}\n        ${e instanceof Error ? e.message : e}`) }
}

const empty = { duration_seconds: null, video_path: "c1/course-media/v.mp4" }

check("a buyer's play does not write the lesson's length", () => assert.equal(lessonLengthFromPlay("owner", 86_400, empty), null))
check("a free preview visitor's play does not either", () => assert.equal(lessonLengthFromPlay("preview", 86_400, empty), null))
check("the creator's play fills an empty length", () => assert.equal(lessonLengthFromPlay("creator", 183.4, empty), 183))
check("a length already kept is never replaced", () => assert.equal(lessonLengthFromPlay("creator", 200, { ...empty, duration_seconds: 183 }), null))
check("no video, nothing to measure", () => assert.equal(lessonLengthFromPlay("creator", 200, { duration_seconds: null, video_path: null }), null))

console.log(`\nlesson-length-r90: ${passed} passed, ${failures.length} failed`)
if (failures.length) process.exit(1)
