/**
 * ===========================================================================
 *  STORELIB'S FIXES IN AN IMPORTED THEME'S <head>, AS ONE RUN
 * ===========================================================================
 * What renderDocument (./theme.ts) puts at the end of every imported theme's
 * <head>, in this order, on the canvas and on a live page alike. Each part is
 * explained where it is written. Kept here as one string so a live page can
 * swap the run, exactly as drawn, for two cached files (./shared-head.ts,
 * round 76): it is the same on every page of every store of one deploy.
 */
import { MISSING_IMAGE_HEAD } from "@/lib/media/missing-image"
import { COVER_TRIM_HEAD } from "@/lib/images/cover-trim"
import { BUSY_BUTTON_FIX } from "./busy-buttons"
import { SHOP_CALM_HEAD } from "./shop-calm"
import { SHOP_ROWS_HEAD } from "./shop-rows"
import { THEME_MOTION_FIX_HEAD } from "./theme-motion-fix"
import { THEME_STABILITY_FIX_HEAD } from "./theme-stability-fix"
import { NAVIGATION_FIX_HEAD } from "./navigation-fix"
import { COLLECTION_FIX_HEAD } from "./collection-fix"
import { THEME_BLOCKS_FIX_HEAD } from "./theme-blocks-fix"
import { RAIL_TURN_FIX_HEAD } from "./rail-turn-fix"

/** See renderDocument: a container the page focused itself shows no focus ring. */
export const FOCUS_RING_FIX = `<style data-sl-focus>[tabindex="-1"]:focus,dialog:focus,[role="dialog"]:focus,[aria-modal="true"]:focus,details-modal:focus,modal-dialog:focus{outline:none!important}</style>`

/** The whole run, in the order renderDocument has always written it. */
export const STORELIB_FIX_HEAD =
  FOCUS_RING_FIX +
  BUSY_BUTTON_FIX +
  MISSING_IMAGE_HEAD +
  COVER_TRIM_HEAD +
  SHOP_CALM_HEAD +
  SHOP_ROWS_HEAD +
  THEME_MOTION_FIX_HEAD +
  THEME_STABILITY_FIX_HEAD +
  NAVIGATION_FIX_HEAD +
  COLLECTION_FIX_HEAD +
  THEME_BLOCKS_FIX_HEAD +
  RAIL_TURN_FIX_HEAD
