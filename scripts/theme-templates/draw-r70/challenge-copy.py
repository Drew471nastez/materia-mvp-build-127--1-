"""Round 70: the challenge template (was Letterday, a newsletter challenge) becomes Hold the Line, five days of Stoic
practice taught by Ravi Anand (a made up teacher): dark schemes, Instrument Serif and Geist, every string rewritten
in place so the sections, blocks and settings later rounds tuned stay as they are."""
import json, re, sys, os, glob
ROOT = "theme-packages/materia/templates/challenge/"  # run from the repository root

def load(p):
    t = open(ROOT + p).read(); i = t.index("{")
    return t[:i], json.loads(t[i:])
def save(p, head, d):
    open(ROOT + p, "w").write(head + json.dumps(d, indent=2, ensure_ascii=False) + "\n")
def setp(d, path, v):
    ks = path.split("."); o = d
    for k in ks[:-1]: o = o[k]
    assert ks[-1] in o, path
    o[ks[-1]] = v

P = "$29"
FAQ = [
 ("How much time does it take?", "<p>About fifteen minutes a day for five days: a short video in the morning and one written exercise. The evening review on day five takes five minutes, and you can keep doing it for years.</p>"),
 ("Do I need to have read the Stoics?", "<p>No. Every lesson starts from one short passage by Epictetus, Seneca or Marcus Aurelius, read aloud and explained in plain words. You need a notebook and a pen.</p>"),
 ("Is this religion or therapy?", "<p>Neither. It is a set of old, practical exercises for paying attention to what you can change and letting go of what you cannot. If you are going through something serious, please talk to a doctor or a counsellor as well.</p>"),
 ("When does it start?", "<p>Every month, on the first Monday. Join any time before then. If you join mid round, you start on the next Monday.</p>"),
 ("Is it live?", "<p>The lessons are recorded, so you watch them when it suits you. Ravi answers questions in the group every weekday during the round.</p>"),
 ("What if it is not for me?", "<p>Do the five days. If it was not worth the money, email within 14 days and you get a full refund.</p>"),
]
QUOTES = [
 ("<p>I did the evening review on day five and have not missed a night since. My temper has a lot less to say.</p>", "Priya Nair", "Runs a pottery studio"),
 ("<p>Day two sounded grim on paper. Rehearsing the bad meeting meant I walked into the real one calm.</p>", "Tom Becker", "Bike mechanic"),
 ("<p>Fifteen minutes a day was honest. I did every lesson on my lunch break and kept the notebook after.</p>", "Hannah Cole", ""),
 ("<p>I expected quotes on a sunset. It was five exercises and a deadline, which is what I needed.</p>", "Marcus Lee", "Personal trainer"),
 ("<p>Ravi answered my question about day four in the group within the hour. The difficult person was my brother.</p>", "Sofia Ruiz", "Bakery owner"),
 ("<p>Sorting things into mine and not mine sounds simple. It took me two days to stop arguing with the traffic.</p>", "Jonah Price", "Podcast host"),
]
FINAL = {"eyebrow": "The next round starts on the first Monday", "heading": "Start on Monday. Hold the line by Friday.", "sub": "Five days, fifteen minutes a day, and a refund if it was not worth it.", "button": f"Join Hold the Line for {P}"}
CHAPTER = {"btn_text": "Send me lesson one", "note": "One email a month at most. Leave whenever you like.", "success_text": "Done. Lesson one is on its way to your inbox.", "heading": "Get lesson one free", "sub": "<p>A twelve minute lesson on the one question the Stoics asked first: is this up to me? With a one page worksheet.</p>"}

def readers(d, sec):
    b = d["sections"][sec]["blocks"]
    b["eyebrow_1"]["settings"]["text"] = "Past rounds"
    b["heading_1"]["settings"]["text"] = "What past students say"
    b["subheading_1"]["settings"]["text"] = "<p>Sample quotes in the layout this section shows. Replace them with your own students' words.</p>"
    for i, (q, n, r) in enumerate(QUOTES, 1):
        s = b[f"testimonial_{i}"]["settings"]; s["quote"] = q; s["name"] = n
        if "role" in s or r: s["role"] = r
def final(d, sec="final"):
    b = d["sections"][sec]["blocks"]
    b["eyebrow"]["settings"]["text"] = FINAL["eyebrow"]; b["heading"]["settings"]["text"] = FINAL["heading"]
    b["subheading"]["settings"]["text"] = FINAL["sub"]; b["button"]["settings"]["label"] = FINAL["button"]
def chapter(d):
    if "chapter" not in d["sections"]: return
    s = d["sections"]["chapter"]; st = s["settings"]
    for k in ("btn_text", "note", "success_text"): st[k] = CHAPTER[k]
    s["blocks"]["heading_1"]["settings"]["text"] = CHAPTER["heading"]; s["blocks"]["subheading_2"]["settings"]["text"] = CHAPTER["sub"]
def faq(d, sec, items, prefix="faq_item_"):
    b = d["sections"][sec]["blocks"]
    for i, (q, a) in enumerate(items, 1):
        if f"{prefix}{i}" in b: b[f"{prefix}{i}"]["settings"]["question"] = q; b[f"{prefix}{i}"]["settings"]["answer"] = a

# ── index ─────────────────────────────────────────────────────────────────────
h, d = load("templates/index.json")
h = "/* Templates round 68: Letterday, a five day challenge funnel. Round 70: the same funnel becomes Hold the Line, five days of Stoic practice taught by Ravi Anand (a made up teacher), on four dark schemes in Instrument Serif and Geist, with Unsplash photographs of a man teaching on a dark stage, graded black and white: the video, the problem, what you learn, the five days, three bonuses, the teacher, past students, everything for one price, a refund and questions. */\n"
S = d["sections"]
hs = S["hero"]["settings"]
hs.update({"eyebrow": "Five days of Stoic practice, fifteen minutes a day",
 "heading": "Hold the line when the day does not go your way",
 "text": "<p>Five short lessons from Epictetus, Seneca and Marcus Aurelius, and one exercise a day to practise them. Watch the first six minutes: it is the question everything else rests on.</p>",
 "poster_alt": "Ravi Anand teaching on a dark stage, his hands open as he explains a point",
 "caption": "In the video: what the Stoics meant by up to us, why it is not about feeling nothing, and the exercise for Monday morning.",
 "button_label": f"Join Hold the Line for {P}", "button2_label": "Get lesson one free",
 "note": "Starts the first Monday, About fifteen minutes a day, 14 day refund"})
pb = S["problem"]["blocks"]
pb["heading"]["settings"]["text"] = "You already know what to do. Doing it on a bad day is the hard part."
pb["subheading"]["settings"]["text"] = "<p>Reading about Stoicism is easy. The practice is what changes how you meet a late train, a rude email or a lost deal, and it is learned like any other skill: a little, every day.</p>"
pb["us"]["settings"]["title"] = "Five days of practice"; pb["them"]["settings"]["title"] = "Reading about it"
for i, (a, b_) in enumerate([("One exercise a day, written down", "Quotes saved and never used"), ("A passage read aloud and explained", "Long books abandoned at chapter two"), ("A five minute review every evening", "The same argument replayed at night"), ("Calm you can use on Monday morning", "Calm that lasts until the first email")], 1):
    pb[f"r{i}"]["settings"]["label_us"] = a; pb[f"r{i}"]["settings"]["label_them"] = b_
lb = S["learn"]["blocks"]
lb["eyebrow"]["settings"]["text"] = "What you learn"
lb["heading"]["settings"]["text"] = "A practice you keep after Friday"
lb["text"]["settings"]["text"] = "<ul><li>How to sort any worry into what is up to you and what is not</li><li>How to rehearse a hard day so it does not surprise you</li><li>The view from above, for when a problem fills the whole room</li><li>What to do with people who make your day worse</li><li>A five minute evening review, the habit that holds the rest together</li></ul>"
lb["button"]["settings"]["label"] = f"Join for {P}"
db = S["days"]["blocks"]
db["eyebrow"]["settings"]["text"] = "Day by day"
db["heading"]["settings"]["text"] = "Five days, five exercises"
db["subheading"]["settings"]["text"] = "<p>Each day is a short lesson on one passage and one exercise you finish the same day. Monday to Friday, about fifteen minutes each.</p>"
DAYS = [("Sort what is yours", "<p>Epictetus opens the Handbook with it: some things are up to us and some are not. You list what is bothering you and sort every line into two columns.</p>"),
        ("Rehearse the hard day", "<p>Seneca rehearsed losses before they came. You picture tomorrow going wrong in three specific ways and write what you would do in each.</p>"),
        ("Take the view from above", "<p>Marcus Aurelius pictured the whole city from high up. You take the problem that fills your week and see it at the size it really is.</p>"),
        ("Meet the difficult person", "<p>Marcus began his day expecting to meet the rude and the ungrateful. You pick one person, write what you expect from them and how you will answer.</p>"),
        ("Review the day", "<p>Seneca asked himself three questions every night. You write them in five minutes before bed, and keep the notebook for the weeks after.</p>")]
for i, (t, x) in enumerate(DAYS, 1):
    s = db[f"day_{i}"]["settings"]; s["title"] = t; s["text"] = x
    for k, v in list(s.items()):
        if k.endswith("alt") and isinstance(v, str): s[k] = t
db["button"]["settings"]["label"] = f"Join Hold the Line for {P}"
bb = S["bonuses"]["blocks"]
bb["heading_1"]["settings"]["text"] = "Three bonuses for the weeks after"
bb["subheading_2"]["settings"]["text"] = "<p>They arrive with lesson one, so you have them when the round is over.</p>"
for i, (hd, tx) in enumerate([("Thirty passages, read aloud", "<p>The lines from the three Stoics the lessons come back to, each read in under two minutes, for the walk to work.</p>"),
                              ("The evening review card", "<p>Seneca's three questions on one card for your desk or your phone, with space to write.</p>"),
                              ("A month of mornings", "<p>Thirty short exercises, one for each morning after the round, so day six is not a blank page.</p>")], 1):
    bb[f"c{i}"]["settings"]["heading"] = hd; bb[f"c{i}"]["settings"]["text"] = tx
hb = S["host"]["blocks"]
hb["eyebrow"]["settings"]["text"] = "Your teacher"
hb["heading"]["settings"]["text"] = "I am Ravi. I teach the practice, not the quotes."
hb["text"]["settings"]["text"] = "<p>I have run a Stoic reading group every week for nine years, first in a library back room and now online. Most people who came had read the books. What they wanted was a way to use them on an ordinary Tuesday.</p><p>Hold the Line is the five days I start everyone on. I run it every month and I am in the group every weekday to answer questions.</p>"
hb["button"]["settings"]["label"] = "More about Ravi"
readers(d, "readers")
ob = S["offer"]["blocks"]
ob["intro"]["settings"]["heading"] = "Everything you get"
ob["intro"]["settings"]["content"] = "<p>Five lessons, the workbook, the group and three bonuses, for one price. Yours to keep after the round ends.</p>"
ob["included"]["settings"]["heading"] = "In Hold the Line"
ob["included"]["settings"]["items"] = "Five video lessons, about fifteen minutes each\nThe workbook: five exercises and the evening review\nThe group, with Ravi answering every weekday\nBonus: thirty passages, read aloud\nBonus: the evening review card\nBonus: a month of mornings\nLessons and workbook yours to keep"
ob["promise"]["settings"].update({"title_1": "Lesson one today", "text_1": "The moment you pay", "title_2": "14 day refund", "text_2": "If it was not worth it", "title_3": "Ravi in the group", "text_3": "Every weekday"})
gb = S["guarantee"]["blocks"]
gb["heading_1"]["settings"]["text"] = "Do the five days, or get your money back"
gb["subheading_2"]["settings"]["text"] = "<p>Do the exercises. If the week was not worth the money, email within 14 days and you get a full refund. No form, no questions about why.</p>"
gb["point_3"]["settings"]["text"] = "One email, no form"; gb["point_4"]["settings"]["text"] = "Refund within two working days"; gb["point_5"]["settings"]["text"] = "Keep the workbook"
S["faq"]["settings"]["heading"] = "Questions before you join"
faq(d, "faq", FAQ)
final(d)
S["offer"]["settings"]["product"] = "hold-the-line"
for b in S["offer"]["blocks"].values():
    if "addon_product" in b.get("settings", {}): b["settings"]["addon_product"] = "the-evening-review-journal"
save("templates/index.json", h, d)

# ── about ─────────────────────────────────────────────────────────────────────
h, d = load("templates/page.about.json")
S = d["sections"]; b = S["story"]["blocks"]
b["eyebrow"]["settings"]["text"] = "About Ravi"
b["heading"]["settings"]["text"] = "Nine years of Tuesday evenings"
b["text"]["settings"]["text"] = "<p>I am Ravi Anand. For nine years I have run a Stoic reading group every Tuesday evening, first in a library back room with six chairs and now online. We read one short passage, talk about where it shows up in our week, and try it.</p><p>The people who came were not looking for a philosophy degree. They wanted to be less rattled by their job, their family and the news. Hold the Line is the five exercises they found most useful, in the order that works.</p>"
b["button"]["settings"]["label"] = "Join the next round"
b = S["desk"]["blocks"]
b["eyebrow"]["settings"]["text"] = "How I teach it"
b["heading"]["settings"]["text"] = "Small rounds, real answers"
b["text"]["settings"]["text"] = "<p>Each round starts on the first Monday of the month. I am in the group every weekday to answer questions, and I read every evening review people choose to share.</p>"
b["button"]["settings"]["label"] = "Get lesson one free"
readers(d, "readers"); final(d)
save("templates/page.about.json", "/* Round 70: Ravi Anand, the teacher of Hold the Line (made up for this template): his Tuesday reading group, how a round runs, past students and the next round. */\n", d)

# ── faqs ──────────────────────────────────────────────────────────────────────
h, d = load("templates/page.faqs.json")
d["sections"]["heading"]["blocks"]["description_2"]["settings"]["description"] = "<p>About the five days, the reading, the group and refunds. Something else? Write from the contact page.</p>"
faq(d, "faq", FAQ + [("Can I do it with someone?", "<p>Yes. Each person needs a place, and the second place for someone in the same home is half price. Write from the contact page.</p>"), ("Do I keep the lessons?", "<p>Yes. The lessons, the workbook and the bonuses are yours to keep after the round ends.</p>")])
final(d)
save("templates/page.faqs.json", "/* Round 70: questions about Hold the Line, five days of Stoic practice. */\n", d)

# ── contact ───────────────────────────────────────────────────────────────────
h, d = load("templates/page.contact.json")
st = d["sections"]["form"]["settings"]
st["ph_website"] = "A question about the course, an order or a place for two"
st["success_text"] = "Thank you. Ravi reads every message and replies within two working days."
b = d["sections"]["form"]["blocks"]
b["description_2"]["settings"]["text"] = "<p>Questions about the course, an order, a refund or places for two. Every message is read by a person.</p>"
b = d["sections"]["faq"]["blocks"]
for k, (q, a) in {"faq_item_3": ("Who is it for?", "<p>Anyone who has read a little Stoicism and wants to practise it, or has read none and wants to start with something they can use.</p>"), "faq_item_4": ("When does the next round start?", "<p>On the first Monday of every month. Join any time before then.</p>"), "faq_item_5": ("What if I miss a day?", "<p>Catch up the next day. The lessons stay open after the round ends.</p>"), "faq_item_6": ("What if it is not for me?", "<p>Do the five days. If it was not worth it, email within 14 days for a full refund.</p>")}.items():
    b[k]["settings"]["question"] = q; b[k]["settings"]["answer"] = a
save("templates/page.contact.json", "/* Round 70: writing to Ravi about Hold the Line. */\n", d)

# ── free lesson ───────────────────────────────────────────────────────────────
h, d = load("templates/page.free-lesson.json")
st = d["sections"]["video"]["settings"]
st.update({"heading": "Get lesson one of Hold the Line, free", "text": "<p>A twelve minute lesson on the first question the Stoics asked: is this up to me? With a one page worksheet. Watch the start here, then get the whole lesson by email.</p>",
 "poster_alt": "Ravi Anand teaching on a dark stage", "caption": "You leave with a page sorted into two columns, and a lighter list of things to worry about.", "button_label": "Send me lesson one"})
st = d["sections"]["signup"]["settings"]
st.update({"note": "One email with the lesson, then a few about the course. Unsubscribe any time.", "success_text": "Done. Lesson one is on its way to your inbox."})
b = d["sections"]["signup"]["blocks"]
b["heading"]["settings"]["text"] = "Where should lesson one go?"
b["subheading"]["settings"]["text"] = "<p>Your email, and the lesson arrives in a minute with the worksheet attached.</p>"
b = d["sections"]["inside"]["blocks"]
b["heading_1"]["settings"]["text"] = "In lesson one"
for i, (hd, tx) in enumerate([("One passage", "<p>The first lines of the Handbook of Epictetus, read aloud and explained without the jargon.</p>"), ("Two columns", "<p>What is up to you and what is not. The worksheet walks you through your own list.</p>"), ("One habit", "<p>A thirty second check to use the next time something goes wrong, before you answer.</p>")], 1):
    b[f"c{i}"]["settings"]["heading"] = hd; b[f"c{i}"]["settings"]["text"] = tx
save("templates/page.free-lesson.json", "/* Round 70: the opt-in page of Hold the Line: the start of lesson one, the email form and what is in the lesson. */\n", d)

# ── one time offer ───────────────────────────────────────────────────────────
h, d = load("templates/page.one-time-offer.json")
st = d["sections"]["offer"]["settings"]
st.update({"heading": "Keep the practice going for a year", "text": "<p>The Stoic Year is fifty two weekly readings, each with one exercise, for after the five days. It is offered here, after you join, for $37.</p>",
 "poster_alt": "A teacher speaking to a full lecture hall, seen from behind", "caption": "Fifty two readings sorted by season, the exercises, and how to keep a practice going when the week is busy.",
 "button_label": "Yes, add The Stoic Year", "button2_label": "No thanks, take me to my order"})
b = d["sections"]["library_offer"]["blocks"]
b["intro"]["settings"]["heading"] = "Only after you join"
b["intro"]["settings"]["content"] = "<p>One press adds it to the course you just joined. Skip it and nothing changes.</p>"
b["included"]["settings"]["heading"] = "In The Stoic Year"
b["included"]["settings"]["items"] = "52 weekly readings from Epictetus, Seneca and Marcus Aurelius\nOne exercise for each week\nThe year on one planning sheet\nYours to keep"
d["sections"]["library_offer"]["settings"]["product"] = "the-stoic-year"
save("templates/page.one-time-offer.json", "/* Round 70: the one time offer after Hold the Line: The Stoic Year, with a no thanks link to the order. */\n", d)

# ── thank you ────────────────────────────────────────────────────────────────
h, d = load("templates/page.thank-you.json")
b = d["sections"]["heading"]["blocks"]
b["description_2"]["settings"]["description"] = "<p>Your order is confirmed and lesson one is on its way. Here is what happens next.</p>"
b = d["sections"]["next"]["blocks"]
b["heading"]["settings"]["text"] = "Three things to do today"
for i, (t, x) in enumerate([("Open the email from Ravi", "<p>It has your login, lesson one and the bonuses. Nothing there? Look in promotions or spam, then write to us.</p>"), ("Buy a notebook you like", "<p>Every exercise is written by hand. Any notebook works, as long as it stays by your bed for day five.</p>"), ("Say hello in the group", "<p>Reply to the welcome post with one thing that rattled you this week. Everyone starts there.</p>")], 1):
    b[f"s{i}"]["settings"]["title"] = t; b[f"s{i}"]["settings"]["description"] = x
b = d["sections"]["help"]["blocks"]
b["faq_item_2"]["settings"]["question"] = "Can I change the round I am in?"
b["faq_item_3"]["settings"]["question"] = "Where is The Stoic Year?"
b["faq_item_3"]["settings"]["answer"] = "<p>If you added it, it is in the same email as lesson one, as a download link.</p>"
save("templates/page.thank-you.json", "/* Round 70: the thank you page after Hold the Line: three next steps and help if something is missing. */\n", d)

# ── product (order step) ─────────────────────────────────────────────────────
h, d = load("templates/product.json")
b = d["sections"]["main"]["blocks"]
b["short"]["settings"]["content"] = "<p>Five lessons, the workbook, the group and three bonuses. The next round starts on the first Monday and lesson one arrives the moment you pay.</p>"
b["included"]["settings"]["items"] = "Five video lessons, about fifteen minutes each\nThe workbook: five exercises and the evening review\nThe group, with Ravi answering every weekday\nThree bonuses: passages, review card, mornings\nA refund within 14 days if it was not worth it"
b["guarantee"]["settings"].update({"text_2": "If it was not worth it", "title_3": "Ravi in the group"})
b["quote"]["settings"]["quote"] = "<p>I did the evening review on day five and have not missed a night since.</p>"
b["bump"]["settings"]["addon_product"] = "the-evening-review-journal"
faq(d, "faq", [FAQ[0], FAQ[1], FAQ[2], FAQ[3], FAQ[5]])
save("templates/product.json", "/* Round 70: the order step of Hold the Line, with The Evening Review Journal as the order bump. */\n", d)

# ── small pages ──────────────────────────────────────────────────────────────
for f in ("templates/article.json", "templates/blog.json", "templates/collection.json", "templates/page.json", "templates/search.json"):
    h, d = load(f); chapter(d)
    if f.endswith("blog.json"):
        d["sections"]["heading"]["blocks"]["description_YRWpkt"]["settings"]["description"] = "<p>Short notes on Stoic practice for ordinary weeks: the evening review, hard conversations and what is up to you.</p>"
    if f.endswith("search.json"):
        st = d["sections"]["main"]["settings"]; st["empty_text"] = "Nothing matched. Try course, lesson or evening review."
        st = d["sections"]["editions"]["settings"]; st["heading"] = "The course and the extras"; st["text"] = "<p>Hold the Line, The Evening Review Journal and The Stoic Year.</p>"
    save(f, h, d)
h, d = load("templates/404.json")
b = d["sections"]["main"]["blocks"]
b["subheading_3"]["settings"]["subheading"] = "The link may be old. The course and the free lesson are still here."
b["button_4"]["settings"]["first_button_label"] = "Back to the course"
b = d["sections"]["cta"]["blocks"]
b["eyebrow_1"]["settings"]["text"] = "Ravi Anand"; b["heading_2"]["settings"]["text"] = FINAL["heading"]
b["subheading_3"]["settings"]["text"] = FINAL["sub"]; b["button_4"]["settings"]["label"] = FINAL["button"]
save("templates/404.json", h, d)
h, d = load("templates/cart.json")
b = d["sections"]["cart-items"]["blocks"]
b["faq_2"]["settings"]["answer"] = "<p>Yes, within 14 days, if you did the five days and it was not worth it.</p>"
b["faq_3"]["settings"]["question"] = "Doing it with someone?"
b["faq_3"]["settings"]["answer"] = "<p>A second place for someone in the same home is half price. Write to us from the contact page.</p>"
save("templates/cart.json", h, d)
h, d = load("templates/list-collections.json")
b = d["sections"]["heading"]["blocks"]
b["heading_B3DXTc"]["settings"]["page_title"] = "The course and extras"
b["description_tLPCVn"]["settings"]["description"] = "<p>Hold the Line, The Evening Review Journal and The Stoic Year.</p>"
save("templates/list-collections.json", h, d)
h, d = load("templates/password.json")
b = d["sections"]["main"]["blocks"]
b["subheading_TcXfFA"]["settings"]["subheading"] = "<p>Leave your email and get lesson one free while you wait.</p>"
save("templates/password.json", h, d)

# ── header, footer, menus ────────────────────────────────────────────────────
h, d = load("sections/header-group.json")
d["sections"]["bar"]["blocks"]["message_1"]["settings"].update({"text": "Hold the Line runs every month. The next round starts on the first Monday.", "text_mobile": "Next round: the first Monday of the month"})
hs = d["sections"]["header"]["settings"]
hs.update({"menu_mobile_color": "#f1eee8", "menu_mobile_background": "#0c0c0b", "logo_width_desktop": 150, "logo_width_mobile": 124})
d["sections"]["header"]["blocks"]["header_button_1"]["settings"]["button_text"] = f"Join for {P}"
save("sections/header-group.json", "/* Templates round 68, round 70: Hold the Line's header: when the next round starts, then Ravi's name, four links and a Join button, on the darkest scheme. */\n", d)
h, d = load("sections/footer-group.json")
fs = d["sections"]["footer"]
fs["settings"]["copyright_text"] = "© {{ 'now' | date: '%Y' }} Ravi Anand"
fs["blocks"]["store_info_1"]["settings"].update({"store_description": "<p>Hold the Line is five days of Stoic practice, fifteen minutes a day, taught every month by Ravi Anand.</p>", "image_width": 130})
fs["blocks"]["link_list_2"]["settings"]["heading"] = "The course"
fs["blocks"]["link_list_3"]["settings"]["heading"] = "Ravi Anand"
fs["blocks"]["newsletter_1"]["settings"].update({"heading": "Lesson one, free", "description": "The first lesson and its worksheet by email."})
save("sections/footer-group.json", "/* Templates round 68, round 70: Hold the Line's footer: Ravi's name and a line about the course, two menus, the free lesson signup and payment badges. */\n", d)
menus = json.load(open(ROOT + "menus.json"))
menus["main-menu"]["links"][0]["title"] = "The five days"
menus["main-menu"]["links"][1]["title"] = "Your teacher"
menus["footer-challenge"]["title"] = "The course"
menus["footer-challenge"]["links"][0]["title"] = "Join Hold the Line"
menus["footer"]["title"] = "Ravi Anand"
menus["footer"]["links"][0]["title"] = "About Ravi"
open(ROOT + "menus.json", "w").write(json.dumps(menus, indent=2, ensure_ascii=False) + "\n")

# ── theme settings: four dark schemes, Instrument Serif and Geist ─────────────
h, d = load("config/settings_data.json")
cur = d["current"]
cur.update({"font_body_google_family": "Geist", "font_heading_google_family": "Instrument Serif", "heading_font_weight": 400, "heading_letter_spacing": "negative",
            "body_font_size": 17, "body_font_weight": 400, "btn_radius": 999, "btn_shape": "pill", "rounded_corner": 10, "btn_font_weight": "500",
            "desktop_logo_width": 150, "mobile_logo_width": 124})
def scheme(bg, text, heading, primary, border, btn_bg, btn_fg, btn_hover_bg, sec_border):
    return {"settings": {
        "background": bg, "background_gradient": "", "text_color": text, "heading_color": heading, "primary_color": primary, "border_color": border,
        "btn_primary_background": btn_bg, "btn_primary_color": btn_fg, "btn_primary_border_color": "rgba(0,0,0,0)", "btn_primary_gradient": "",
        "btn_primary_hover_background": btn_hover_bg, "btn_primary_hover_color": btn_fg, "btn_primary_hover_border_color": "rgba(0,0,0,0)", "btn_primary_hover_background_gradient": "",
        "btn_secondary_background": "rgba(0,0,0,0)", "btn_secondary_color": heading, "btn_secondary_border": sec_border,
        "btn_secondary_hover_background": heading, "btn_secondary_hover_color": bg, "btn_secondary_hover_border": "rgba(0,0,0,0)",
        "btn_outline_color": heading, "btn_outline_border_color": sec_border, "button_link_color": heading, "button_link_hover_color": primary}}
cs = cur["color_schemes"]; keys = list(cs.keys())
INK, BONE, STONE = "#0b0b0a", "#f1eee8", "#c9b48f"
new = {
 "default": scheme(INK, "#a9a59d", BONE, STONE, "#232220", BONE, INK, "#ffffff", "#3a3935"),
 "scheme-5e1b7c3a-2d84-4f60-9b17-c3a8e0d4f921": scheme("#121211", "#a9a59d", BONE, STONE, "#262523", BONE, INK, "#ffffff", "#3a3935"),
 "scheme-a7d03e5c-91b2-4c6e-8f45-0b2d6e9c1a73": scheme("#171715", "#b1ada5", BONE, STONE, "#2b2a27", BONE, INK, "#ffffff", "#403f3a"),
 "scheme-2c8f4a61-7e3d-4b09-a5c2-6d1e9f0b3a84": scheme("#1c1a16", "#bdb5a6", BONE, STONE, "#34302a", STONE, INK, "#ddc8a2", "#4a453c"),
}
assert set(new) == set(keys), keys
for k in keys: cs[k]["settings"].update(new[k]["settings"])
save("config/settings_data.json", h, d)
print("done")
