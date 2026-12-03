/**
 * Round 80: a video whose browser declared no type is uploaded, not refused.
 *
 * Every upload path (a product's photos and videos, the Files library, a
 * website video setting) takes a file as a video by its name when the browser
 * gives no type (isVideoFile), and then refused that same file with
 * "only MP4, WebM and MOV videos" because the check read the blank type.
 * A creator holding an MP4 was told it was not one.
 */
import { readFileSync } from "node:fs"
import { videoTypeOf } from "@/lib/media/video"
import { isVideoFile, videoRefusal } from "@/lib/files/upload-video"
import { stripComments } from "./_source"

let failed = 0
let passed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    console.log(`  FAIL  ${name}${detail === undefined ? "" : ` ${JSON.stringify(detail)}`}`)
  }
}

const MB = 1024 * 1024
const blank = (name: string, size = 20 * MB) => ({ name, type: "", size })

console.log("\nA blank type is read from the name")
for (const [name, type] of [["clip.mp4", "video/mp4"], ["IMG_0042.MOV", "video/quicktime"], ["talk.webm", "video/webm"], ["trailer.m4v", "video/x-m4v"]] as const) {
  check(`${name} is a video`, isVideoFile(blank(name)))
  check(`${name} is not refused`, videoRefusal(blank(name)) === null, videoRefusal(blank(name)))
  check(`${name} goes up as ${type}`, videoTypeOf(blank(name)) === type, videoTypeOf(blank(name)))
}

console.log("\nEverything else is as it was")
check("a declared type is kept", videoTypeOf({ name: "x.bin", type: "video/mp4" }) === "video/mp4")
check("a declared type we do not take is refused, whatever the name says", videoRefusal({ name: "x.mp4", type: "video/x-msvideo", size: MB }) !== null)
check("a blank type with another name is refused", videoRefusal(blank("notes.avi")) !== null && videoTypeOf(blank("clip.mp4.exe")) === null)
check("too large is still refused", /over/.test(videoRefusal(blank("clip.mp4", 600 * MB)) ?? ""))
check("empty is still refused", /empty/.test(videoRefusal(blank("clip.mp4", 0)) ?? ""))

console.log("\nThe upload sends the resolved type, not the blank one")
{
  const src = stripComments(readFileSync("lib/files/upload-video.ts", "utf8"))
  const body = src.slice(src.indexOf("export async function uploadVideo"))
  check("the stored name's extension comes from the resolved type", /const type = videoTypeOf\(file\)!/.test(body) && /VIDEO_TYPES\[type\]/.test(body))
  check("the video is put with that type", /putObject\(VIDEO_BUCKET, finalPath, file, type, onProgress\)/.test(body))
  check("no file.type left in the upload", !/file\.type/.test(body))
  const picker = stripComments(readFileSync("components/website-builder/editor/controls/video-picker-control.tsx", "utf8"))
  check("the website video setting reads the type the same way", /if \(!videoTypeOf\(file\)\)/.test(picker) && !/VIDEO_TYPES\[file\.type\]/.test(picker))
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
