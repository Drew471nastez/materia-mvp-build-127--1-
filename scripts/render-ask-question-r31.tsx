/**
 * THE RUN'S QUESTION, MOUNTED FOR scripts/check-ask-question-r31.mjs.
 *
 * The real QuestionChoices (components/website-builder/ask-parts.tsx) in a
 * column as wide as the thread, once per state:
 *
 *   #open      three of the store's products and "You decide"
 *   #long      answers long enough to wrap, at the narrowest phone
 *   #picked    answered with one of the choices
 *   #skipped   answered with "You decide"
 *   #typed     answered in the creator's own words
 *   #offer     an offer under a written section (no "You decide")
 *
 * `?phone` draws them as the phone's sheet does. window.__answers lists what
 * a press sent.
 */
import React from "react"
import { createRoot } from "react-dom/client"
import { QuestionChoices } from "@/components/website-builder/ask-parts"
import type { AskQuestion } from "@/lib/website-builder/ask-activity"

const w = window as Window & { __answers?: string[] }
w.__answers = []
const phone = new URLSearchParams(location.search).has("phone")

const PRODUCT: AskQuestion = { id: "q1", question: "Which product should the hero show?", why: "The hero sells one product.", options: ["808 Vault Vol. 2", "Dusty Breaks", "Everything Bundle"] }
const LONG: AskQuestion = {
  id: "q2",
  question: "Add the customer stories inside Frequently asked questions, or as a new section?",
  options: ["Inside Frequently asked questions, under the last answer", "As a new section between the hero and the pricing table"],
}
const OFFER: AskQuestion = { id: "q3", question: "Add the portrait for Meet the teacher.", options: ["Upload image", "Paste image URL"], target: { sectionId: "s", setting: "portrait" }, offer: true }

function Card({ id, question, answer }: { id: string; question: AskQuestion; answer?: string }) {
  const [sent, setSent] = React.useState<string | undefined>(answer)
  return (
    <div id={id} data-card="" className="rounded-2xl bg-white p-4">
      <QuestionChoices
        question={question}
        answer={sent}
        canAnswer
        phone={phone}
        onAnswer={(text) => {
          w.__answers?.push(text)
          setSent(text)
        }}
        onImage={() => {}}
        onUpload={async () => ""}
      />
    </div>
  )
}

createRoot(document.getElementById("root")!).render(
  <div className="flex flex-col gap-3 bg-[#f8f9fa] p-3" style={{ width: "100%" }}>
    <Card id="open" question={PRODUCT} />
    <Card id="long" question={LONG} />
    <Card id="picked" question={PRODUCT} answer="Dusty Breaks" />
    <Card id="skipped" question={PRODUCT} answer="You decide" />
    <Card id="typed" question={PRODUCT} answer="The one with the vinyl cover" />
    <Card id="offer" question={OFFER} />
  </div>,
)
