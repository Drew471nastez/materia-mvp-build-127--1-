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
 *  3. MAIN PRODUCT'S GALLERY AS A GRID OR STACKED, ON A PHONE. It becomes a
 *     row that scrolls with a finger and reaches out by the row's gutter
 *     (1.5rem) from a column the container insets by 1rem: 5px past each
 *     side of the window (-5..380 of 375, Main product tb, Grid one column
 *     and Stack). It stays in its column (assets/main-product.css).
 */
export const THEME_BLOCKS_FIX_CSS =
  "@media screen and (max-width:767.98px){.sec__collection-list[data-width='full_width'] .free-scroll{margin-left:0;margin-right:0}}" +
  "@media (min-width:768px){:is(.s-collectionnlist,#_) .cnl[data-image-left] .cnl__list{transform:translateX(calc(-1 * var(--cl-desktop_menu_offset, 0%)))}}" +
  "@media (max-width:767.98px){.sec__featured-product media-gallery .grid_scroll{margin-left:0;margin-right:0;padding-left:0;padding-right:0;scroll-padding-inline:0}}"

export const THEME_BLOCKS_FIX_HEAD = `<style data-sl-theme-blocks>${THEME_BLOCKS_FIX_CSS}</style>`
