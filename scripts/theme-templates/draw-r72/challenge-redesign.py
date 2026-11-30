"""Round 72: the challenge funnel (Hold the Line) redesigned after the owner's note: no photographs of people, no green,
a different, quieter look. Plaster and ink with one oxblood accent, Cormorant Garamond over Instrument Sans, square
corners, a split opening with a photograph of a sculpture gallery, and every picture on one warm stone grade.
Applied in place to the template's JSON so the sections, blocks and settings earlier rounds tuned stay as they are.
Run from the repository root: python3 scripts/theme-templates/draw-r72/challenge-redesign.py"""
import json, copy

ROOT = "theme-packages/materia/templates/challenge/"
HEAD = {
    "templates/index.json": "/* Templates round 68: Letterday, a five day challenge funnel. Round 70: Hold the Line, five days of Stoic practice taught by Ravi Anand (a made up teacher). Round 72: redrawn in plaster and ink with an oxblood accent, Cormorant Garamond over Instrument Sans, square corners and no photographs of people: an opening split with a sculpture gallery, the first lesson's video, the problem, what you learn, the five days, three bonuses, the teacher's desk, past students in words only, everything for one price, a refund and questions. */\n",
    "templates/page.free-lesson.json": "/* Round 70, redrawn in round 72: the opt-in page of Hold the Line: the start of lesson one, the email form and what is in the lesson. */\n",
    "templates/page.one-time-offer.json": "/* Round 70, redrawn in round 72: the one time offer after Hold the Line: The Stoic Year, with a no thanks link to the order. */\n",
    "templates/page.thank-you.json": "/* Round 70, redrawn in round 72: the thank you page after Hold the Line: three next steps and help if something is missing. */\n",
    "templates/page.about.json": "/* Round 70, redrawn in round 72: Ravi Anand, the teacher of Hold the Line (made up for this template), told without his photograph: his Tuesday reading group, how a round runs, past students and the next round. */\n",
}

INK, PLASTER, STONE, PAPER, TEXT, MUTED, RULE, OX = "#1c1a17", "#f4f1ea", "#ebe6dc", "#fbfaf7", "#3a352f", "#6b645a", "#ddd6ca", "#8c3a2b"


def load(p):
    t = open(ROOT + p).read(); i = t.index("{")
    return t[:i], json.loads(t[i:])


def save(p, head, d):
    open(ROOT + p, "w").write(HEAD.get(p, head) + json.dumps(d, indent=2, ensure_ascii=False) + "\n")


def upd(d, **kw):
    for k, v in kw.items(): d[k] = v


def light(bg, border, text=TEXT):
    return {
        "background": bg, "background_gradient": "", "text_color": text, "heading_color": INK, "primary_color": OX, "border_color": border,
        "btn_primary_background": INK, "btn_primary_color": PLASTER, "btn_primary_border_color": "rgba(0,0,0,0)", "btn_primary_gradient": "",
        "btn_primary_hover_background": OX, "btn_primary_hover_color": "#ffffff", "btn_primary_hover_border_color": "rgba(0,0,0,0)", "btn_primary_hover_background_gradient": "",
        "btn_secondary_background": "rgba(0,0,0,0)", "btn_secondary_color": INK, "btn_secondary_border": INK,
        "btn_secondary_hover_background": INK, "btn_secondary_hover_color": bg, "btn_secondary_hover_border": INK,
        "btn_outline_color": INK, "btn_outline_border_color": INK, "button_link_color": INK, "button_link_hover_color": OX,
    }


# Theme settings: the four schemes keep their ids (every section points at them), with new colours.
head, st = load("config/settings_data.json")
cur = st["current"]
cs = cur["color_schemes"]
cs["default"]["settings"] = light(PLASTER, RULE)                                          # plaster, most of every page
cs["scheme-5e1b7c3a-2d84-4f60-9b17-c3a8e0d4f921"]["settings"] = light(PAPER, "#e4ded3")  # paper: the days, quotes, footer
cs["scheme-a7d03e5c-91b2-4c6e-8f45-0b2d6e9c1a73"]["settings"] = light(STONE, "#d6cfc2", "#332f29")  # stone: the problem, the teacher
cs["scheme-2c8f4a61-7e3d-4b09-a5c2-6d1e9f0b3a84"]["settings"] = {                         # ink: the bar and the last call
    "background": INK, "background_gradient": "", "text_color": "#cfc8bb", "heading_color": PLASTER, "primary_color": "#e0a593", "border_color": "#3a3631",
    "btn_primary_background": PLASTER, "btn_primary_color": INK, "btn_primary_border_color": "rgba(0,0,0,0)", "btn_primary_gradient": "",
    "btn_primary_hover_background": "#ffffff", "btn_primary_hover_color": INK, "btn_primary_hover_border_color": "rgba(0,0,0,0)", "btn_primary_hover_background_gradient": "",
    "btn_secondary_background": "rgba(0,0,0,0)", "btn_secondary_color": PLASTER, "btn_secondary_border": "#8a8378",
    "btn_secondary_hover_background": PLASTER, "btn_secondary_hover_color": INK, "btn_secondary_hover_border": "rgba(0,0,0,0)",
    "btn_outline_color": PLASTER, "btn_outline_border_color": "#8a8378", "button_link_color": PLASTER, "button_link_hover_color": "#e0a593",
}
upd(cur, font_body_google_family="Instrument Sans", font_heading_google_family="Cormorant Garamond", heading_font_weight=500, heading_font_scale=112,
    heading_letter_spacing="unset", body_font_size=17, btn_shape="square", btn_radius=0, rounded_corner=0, btn_font_weight="500",
    scroll_animation="fade_up", reveal_stagger=70, animation_duration=700, hover_effect="none", btn_hover_effect="fade")
save("config/settings_data.json", head, st)

BUY = "/#shopify-section-offer"

# The sales page.
head, d = load("templates/index.json")
S = d["sections"]
# Runs once on round 70's JSON (git checkout r72-base -- the template's folders first): the old opening video becomes the lesson.
assert S["hero"]["type"] == "vslfunnel-video", "already applied: check out the template's JSON from r72-base first"
S["lesson"] = copy.deepcopy(S["hero"])
upd(S["lesson"]["settings"], color_scheme="scheme-5e1b7c3a-2d84-4f60-9b17-c3a8e0d4f921", eyebrow="Lesson one, the first six minutes",
    heading="Is this up to me?", heading_size=48, heading_size_mobile=32,
    text="<p>The question every other lesson rests on. Watch the start of Monday's lesson before you decide.</p>",
    poster="shopify://shop_images/challenge-lesson-poster.webp", poster_alt="The Acropolis of Athens at sunset, seen across the city",
    shade=12, radius=0, button_label="Join Hold the Line for $29", button_link=BUY, button2_label="", button2_link="",
    padding_top=96, padding_bottom=96, padding_top_mobile=56, padding_bottom_mobile=56)
S["hero"] = {
    "type": "hero-split-media",
    "settings": {
        "color_scheme": "default", "section_width": "full_width", "reset_spacing": True, "image_position": "right", "media_width_desktop": 46,
        "content_align": "left", "vertical_align": "center", "content_max_width": 540, "content_gap": 22, "full_height": False, "min_height_desktop": 680,
        "image": "shopify://shop_images/challenge-hero.webp", "image_alt": "A long gallery of white plaster sculptures under a coffered vault",
        "image_position_x": 50, "image_position_y": 45, "image_radius": 0,
        "padding_top_desktop": 0, "padding_bottom_desktop": 0, "side_padding_desktop": 112,
        "mobile_image_first": False, "media_height_mobile": 380, "padding_top_mobile": 32, "padding_bottom_mobile": 0, "side_padding_mobile": 20,
    },
    "blocks": {
        "eyebrow": {"type": "eyebrow", "settings": {"text": "Five days of Stoic practice", "size_enable": True, "size": 14}},
        "heading": {"type": "heading", "settings": {"text": "Hold the line when the day does not go your way", "weight_enable": True, "weight": "500", "size_enable": True, "size_desktop": 76, "size_mobile": 46, "line_height": 1.0, "tracking": -1}},
        "text": {"type": "subheading", "settings": {"text": "<p>Five short lessons from Epictetus, Seneca and Marcus Aurelius, and one written exercise a day to practise them. Fifteen minutes each, Monday to Friday.</p>", "size_enable": True, "size": 18, "line_height": 1.6}},
        "join": {"type": "button", "settings": {"text": "Join for $29", "link": BUY, "button_style": "primary", "size": 16, "pad_x": 30, "pad_y": 16, "radius": 0}},
        "free": {"type": "button", "settings": {"text": "Get lesson one free", "link": "/pages/free-lesson", "button_style": "secondary", "size": 16, "pad_x": 30, "pad_y": 16, "radius": 0}},
        "note": {"type": "subheading", "settings": {"text": "<p>Next round: the first Monday. 14 day refund.</p>", "size_enable": True, "size": 14, "line_height": 1.5}},
    },
    "block_order": ["eyebrow", "heading", "text", "join", "free", "note"],
}
d["order"] = ["hero", "lesson", "problem", "learn", "days", "bonuses", "host", "readers", "offer", "guarantee", "faq", "final"]
upd(S["problem"]["settings"], card_radius=0, cards_gap_desktop=0)
upd(S["learn"]["settings"], image="shopify://shop_images/challenge-temple.webp", image_alt="The Parthenon on the Acropolis, a fallen block of marble in front", image_radius=0)
for k, v in {"day_1": "The Parthenon in Athens from below its west end", "day_2": "Open sea under a low sky", "day_3": "Mountain ridges fading into haze",
             "day_4": "The outer wall of the Colosseum in Rome", "day_5": "Three lit candles on a dark table"}.items():
    S["days"]["blocks"][k]["settings"]["image_alt"] = v
S["days"]["blocks"]["button"]["settings"]["radius"] = 0
upd(S["host"]["settings"], image="shopify://shop_images/challenge-desk.webp", image_alt="A fountain pen writing in a lined notebook", image_radius=0)
S["host"]["blocks"]["heading"]["settings"]["text"] = "Taught by Ravi Anand, who teaches the practice, not the quotes"
S["host"]["blocks"]["text"]["settings"]["text"] = "<p>Ravi has run a Stoic reading group every week for nine years, first in a library back room and now online. Most people who came had read the books. What they wanted was a way to use them on an ordinary Tuesday.</p><p>Hold the Line is the five days he starts everyone on. He runs it every month and is in the group every weekday to answer questions.</p>"
S["host"]["blocks"]["eyebrow"]["settings"]["text"] = "Your teacher"


def words_only(sec):
    upd(sec["settings"], display_mode="carousel", show_quote_mark=True, show_rating=False, card_style="outline", card_radius=0, card_padding=32, column_gap=0, header_alignment="left")
    for b in sec["blocks"].values():
        if b["type"] == "testimonial": b["settings"]["avatar"] = ""
        if b["type"] == "subheading": b["settings"]["text"] = "<p>Sample quotes. Replace them with your own students' words.</p>"


words_only(S["readers"])
bump = S["offer"]["blocks"]["bump"]["settings"]
upd(bump, bg_color=PAPER, border_color=RULE, active_border_color=OX, text_color=INK, price_color=OX, compare_color=MUTED, chk_bg=PAPER, chk_bg_checked=OX, chk_check_color="#ffffff")
upd(S["guarantee"]["settings"], frame="lines", icon="none")
upd(S["faq"]["settings"], item_radius=0, show_dividers=True, content_alignment="left", gap_between_items=0, question_size_desktop=22, question_size_mobile=20)
S["final"]["blocks"]["button"]["settings"]["radius"] = 0
save("templates/index.json", head, d)

# The order step.
head, d = load("templates/product.json")
m = d["sections"]["main"]["blocks"]
for b in m.values():
    if b["type"] == "product_addon": upd(b["settings"], bg_color=PAPER, border_color=RULE, active_border_color=OX, text_color=INK, price_color=OX, compare_color=MUTED, chk_bg=PAPER, chk_bg_checked=OX, chk_check_color="#ffffff")
    if b["type"] == "quote_card": upd(b["settings"], avatar="", stars=0, star_color=OX)  # no stars, like the quotes on the sales page
    if b["type"] == "payment_badges":
        for k in list(b["settings"]):
            pass
        b["settings"]["show_google_pay"] = False
if "faq" in d["sections"]: upd(d["sections"]["faq"]["settings"], item_radius=0, show_dividers=True, gap_between_items=0, question_size_desktop=22, question_size_mobile=20)
save("templates/product.json", head, d)

# The opt-in.
head, d = load("templates/page.free-lesson.json")
upd(d["sections"]["video"]["settings"], poster="shopify://shop_images/challenge-day-1.webp", poster_alt="The Parthenon in Athens from below its west end", radius=0,
    video_title="Lesson one: is this up to me?")
upd(d["sections"]["signup"]["settings"], image_alt="Mountain ridges fading into haze", button_radius=0)
save("templates/page.free-lesson.json", head, d)

# The one time offer.
head, d = load("templates/page.one-time-offer.json")
upd(d["sections"]["offer"]["settings"], poster="shopify://shop_images/challenge-library.webp", poster_alt="Tall shelves of old books with a library ladder", radius=0)
save("templates/page.one-time-offer.json", head, d)

# Thank you.
head, d = load("templates/page.thank-you.json")
upd(d["sections"]["next"]["settings"], image="shopify://shop_images/challenge-day-5.webp", image_alt="Three lit candles on a dark table", image_radius=0, button_radius=0)
d["sections"]["next"]["blocks"]["s1"]["settings"]["title"] = "Open the welcome email"
upd(d["sections"]["help"]["settings"], item_radius=0, show_dividers=True, gap_between_items=0, content_alignment="left", question_size_desktop=22, question_size_mobile=20)
save("templates/page.thank-you.json", head, d)

# About.
head, d = load("templates/page.about.json")
S = d["sections"]
upd(S["story"]["settings"], image="shopify://shop_images/challenge-desk.webp", image_alt="A fountain pen writing in a lined notebook", image_radius=0)
upd(S["desk"]["settings"], image="shopify://shop_images/challenge-hero.webp", image_alt="A long gallery of white plaster sculptures under a coffered vault", image_radius=0, aspect_w=4, aspect_h=5)
words_only(S["readers"])
S["final"]["blocks"]["button"]["settings"]["radius"] = 0
save("templates/page.about.json", head, d)

# Header: the course's name as the logo, a lighter phone menu.
head, d = load("sections/header-group.json")
h = d["sections"]["header"]["settings"]
upd(h, menu_mobile_color=INK, menu_mobile_background=PLASTER, logo_width_desktop=168, logo_width_mobile=138)
save("sections/header-group.json", head.replace("then Ravi's name", "then the course's name").replace("on the darkest scheme", "on the ink scheme (round 72: plaster and ink)"), d)

# Footer: no Google Pay mark (its logo is green); a store adds it back in the editor.
head, d = load("sections/footer-group.json")
d["sections"]["footer"]["blocks"]["payment_badges_1"]["settings"]["enable_google_pay"] = False
d["sections"]["footer"]["settings"]["footer_heading_size"] = 20
save("sections/footer-group.json", head, d)

# Back to top: ink, oxblood on hover and for the progress ring (it was orange).
head, d = load("sections/overlay-group.json")
upd(d["sections"]["back_to_top_pro"]["settings"], circle_bg_color=INK, arrow_color=PLASTER, arrow_hover_color="#ffffff", circle_bg_hover_color=OX, progress_color="#8a8378", progress_active_color=OX)
# The spin wheel (switched off) had one light green prize slice: stone instead, so switching it on brings no green.
for b in d["sections"]["spin_wheel_popup"]["blocks"].values():
    if b["settings"].get("color", "").lower() == "#e0ffd6": b["settings"]["color"] = "#e8e1d4"
save("sections/overlay-group.json", head, d)

# Blog and the questions page: square corners like the rest.
head, d = load("templates/blog.json")
upd(d["sections"]["main"]["settings"], image_radius=0, badge_border_radius=0)
save("templates/blog.json", head, d)
head, d = load("templates/page.faqs.json")
upd(d["sections"]["faq"]["settings"], item_radius=0, show_dividers=True, gap_between_items=0, question_size_desktop=22, question_size_mobile=20)
save("templates/page.faqs.json", head, d)

menus = json.load(open(ROOT + "menus.json"))
for l in menus["main-menu"]["links"]:
    if l["title"] == "Your teacher": l["title"] = "About"
open(ROOT + "menus.json", "w").write(json.dumps(menus, indent=2, ensure_ascii=False) + "\n")
print("done")
