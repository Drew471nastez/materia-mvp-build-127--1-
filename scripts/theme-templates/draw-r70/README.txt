Round 70 drawings for three templates. Nothing here runs in the app or the tests.

authorbook (Say It Plainly)
  authorbook-cover.html, -spine.html: the cover and spine, typeset in Fraunces and Schibsted Grotesk,
    photographed in Chromium at 1400x2160 and 160x2160 (cover.png, spine.png).
  authorbook-scene.html: three.js (node_modules/three) in Chromium with SwiftShader WebGL: the paperback
    (cover, spine, page block with sheet lines) and an e-reader with the cover in muted e-ink colour, a
    spot light, soft shadows and a room environment. Rendered twice, with and without the floor, so the
    shadow can be faded out and the picture kept transparent (assets/authorbook-book.webp). Parameters:
    ry=0.32 cy=1.85 ty=1.0 cz=10.5 fov=17 reader=1 bx=-0.5 bz=-0.25 rx2=0.62 rz2=0.5 rry=0.22 lean=0.15
    kx=-1.6 ky=7 kz=4.2 key=95 w=2600 h=2200.
  authorbook-logo.html: the logo, "Say it plainly." in Fraunces with a red full stop.

challenge (Hold the Line)
  challenge-grade.py: crops and grades the Unsplash photographs (see CREDITS.md) nearly black and white.
  challenge-card.html: the product cards. challenge-logo.html: the name and the mark.
  challenge-copy.py: the copy rewrite, applied in place to the template's JSON.

lutshop (Coldframe)
  lutshop-grade.py: the hero pair from one Unsplash photograph: Teal Hour graded and log flattened.

Round 73: assets/authorbook-book.webp is gone. The hero shows assets/authorbook-cover.webp through Hero Product 2's
  3D book style (CSS); scripts/theme-templates/draw-r73/draw-authorbook.mjs draws the cover and the product picture.
