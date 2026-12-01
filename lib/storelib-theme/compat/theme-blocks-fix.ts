/**
 * ===========================================================================
 *  ROUND 75: SETTINGS THAT PUT A SECTION PAST THE WINDOW, FOR THE THEME
 *  FILES STORES ALREADY HAVE
 * ===========================================================================
 * scripts/check-blocks-r75.mjs adds every block every Materia section offers
 * and sets every one of its choices to each value, in the canvas, at 1440
 * and 390. What it found drawn past the window's sides, fixed here for every
 * store (written into the head of every page an installed theme draws,
 * theme.ts renderDocument) and in the theme files for new installs:
 *
 *  1. COLLECTION LIST AT FULL WIDTH, ON A PHONE. Its row that scrolls with a
 *     finger (.free-scroll) reaches out by the page's gutter on each side,
 *     to meet the screen's edges from inside a padded container. At Full
 *     width there is no padding to reach through, so it went 15px past
 *     each side and the page scrolled sideways (sections/collection-list).
 *  2. COLLECTION AND IMAGE LIST WITH THE PICTURE ON THE LEFT, ON A DESKTOP.
 *     List offset moves the list toward the picture (15% by default). With
 *     the picture on the left the list sits on the right and was still
 *     moved right, 80px past the window at 1440 (assets/section-
 *     collectionnlist.css): it now moves left, toward the picture.
 */
export const THEME_BLOCKS_FIX_CSS =
  "@media screen and (max-width:767.98px){.sec__collection-list[data-width='full_width'] .free-scroll{margin-left:0;margin-right:0}}" +
  "@media (min-width:768px){:is(.s-collectionnlist,#_) .cnl[data-image-left] .cnl__list{transform:translateX(calc(-1 * var(--cl-desktop_menu_offset, 0%)))}}"

export const THEME_BLOCKS_FIX_HEAD = `<style data-sl-theme-blocks>${THEME_BLOCKS_FIX_CSS}</style>`
