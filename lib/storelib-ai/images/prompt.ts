/**
 * ===========================================================================
 *  WHAT IS SENT TO AN IMAGE MODEL: THE DESCRIPTION, AND FACTS (round 84)
 * ===========================================================================
 * The site's model writes the description; it is sent as written. Nothing
 * about how the picture should look is added here: no style sentence, no
 * lens, no light, no palette, no mood, no list of things to avoid. Rounds P
 * to 82 added all of those to every request, which made every site's
 * pictures look alike whatever was asked for.
 *
 * What is added is technical or a fixed rule:
 *   - the frame (3:2 landscape, 2:3 portrait, 1:1 square), so the subject is
 *     composed for the shape the file is made in;
 *   - that words are laid over the picture on the page, when the caller says
 *     so (a fact about the slot, in the caller's own terms);
 *   - no lettering, logos or watermarks, and no real person's likeness: the
 *     same floor ./safety.ts keeps, said to the image model too.
 *
 * Also the plain words the progress view shows ("Making the hero photo").
 *
 * Pure.
 */
import { ASPECT_SIZE, type ImageAspect, type ImageDirection } from "./types"

/** The fixed rule every request carries. Not a look: what a picture on a website may not contain. */
export const IMAGE_RULES = "No text, letters, numbers, logos, brand marks or watermarks in the picture. No recognisable real person."

const clean = (s: string, max: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max)

/**
 * The full prompt sent to an image model: the description as written, the frame, and the fixed rule.
 * `style`, `purpose` and `direction` are accepted (older callers and stored origins carry them) and add nothing.
 */
export function shapeImagePrompt(input: { prompt: string; aspect: ImageAspect; textOver?: boolean; style?: string; purpose?: string; direction?: ImageDirection }): string {
  const parts = [
    `${clean(input.prompt, 1_200).replace(/\.$/, "")}.`,
    `Frame: ${ASPECT_SIZE[input.aspect].ratio} ${input.aspect}.`,
    input.textOver ? "Words are laid over this picture on the page." : "",
    IMAGE_RULES,
  ]
  return parts.filter(Boolean).join(" ").slice(0, 3_000)
}

/** Alt text from the prompt when the caller gave none: the subject, plainly, under 125 characters. */
export function altFromPrompt(prompt: string): string {
  const first = clean(prompt, 400).split(/[.;\n]/)[0] ?? ""
  const plain = first.replace(/^(a |an |the )?(photo|photograph|picture|image|shot) of /i, "").trim()
  const text = plain ? plain[0].toUpperCase() + plain.slice(1) : "Photograph"
  return text.length > 125 ? `${text.slice(0, 122).replace(/\s+\S*$/, "")}` : text
}

/** What the progress view says while a picture is being made: "Making the hero photo". */
export function makingWords(purpose: string | undefined, done?: boolean): string {
  const p = clean(String(purpose ?? ""), 40).toLowerCase().replace(/\b(photo|picture|image)\b/g, "").trim()
  const what = p ? `the ${p} photo` : "a photo"
  return `${done ? "Made" : "Making"} ${what}`
}
