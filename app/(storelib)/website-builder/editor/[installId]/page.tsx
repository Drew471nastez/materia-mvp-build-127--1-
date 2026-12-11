"use client"

import { usePreviewErrorBridge } from "@/lib/ai-builder/use-preview-errors"
import { SectionTitleRename } from "@/components/website-builder/editor/section-title-rename"
import { explainSaveProblem, type SaveAction, type SaveProblem } from "@/lib/website-builder/save-problem"
import { SaveProblemBanner } from "@/components/website-builder/editor/save-problem-banner"
import { PhysicalReadinessNotice } from "@/components/website-builder/editor/physical-readiness-notice"
import { SyncNotice, useSyncStatus, type AgentNote, type SyncConflict } from "@/components/website-builder/github-sync-notice"
import type { ReportFile, SyncAction } from "@/lib/github-sync/editor-status"
import { isGitHubName } from "@/lib/agent-access/connection-mark"
import { putJsonWithRetry } from "@/lib/website-builder/save-request"
import { headerWithoutPage, menusWithoutPage } from "@/lib/website-builder/nav-links"
import { adoptSynced, conflictOf, conflictWhat, holdRead, keepMine, laidDown, newDraftVersions, openDraftChannel, peerAction, settleRead, type DraftConflict, type HeldRead } from "@/lib/website-builder/draft-versions-client"
import { fetchSignedIn } from "@/lib/website-builder/session-keep"
import { createSaveQueue, retryDelayMs } from "@/lib/website-builder/save-queue"
import { useEffect, useState, useLayoutEffect, useCallback, useDeferredValue, useMemo, useRef, use, memo, startTransition, type ReactNode } from "react"
import { flushSync } from "react-dom"
import { MENU_DRAWER_MAX_WIDTH } from "@/lib/website-builder/header-drawers"
import { perfFail, perfStep, sinceScreenStart } from "@/lib/perf/mark"
import { installSteadyFocus, rowIntoView } from "@/lib/website-builder/steady-focus"
import { ownOpen, useOwnMarker } from "@/lib/analytics/own-site"
import { liveSiteLink, openLiveSite } from "@/lib/website-builder/live-site-link"
import { openInstallPreview } from "@/lib/website-builder/open-preview"
import { externalHref } from "@/lib/website-builder/canvas-links"
import dynamic from "next/dynamic"
import { useRouter } from "next/navigation"
import {
  ArrowLeft, ArrowUpFromLine, KeyRound, Monitor, Smartphone, Loader2, Code2, ChevronDown, Plus, Eye, EyeOff, Trash2, Copy, Settings, Check, Layers, X, RotateCcw, Layout, AlignLeft, Image, MessageSquare, HelpCircle, Megaphone, BarChart2, Grid, Award, LayoutGrid, DollarSign, LayoutTemplate, Video, Users, MapPin, Mail, Clock, BookOpen, Shirt, Columns, Play, Star, Timer, Shield, Rss, SlidersHorizontal, Code, Bell, ChevronRight, Menu as MenuIcon, Package, Undo2, Redo2, ExternalLink, ClipboardPaste, Search, FileText, ArrowRight, FolderOpen, MoreHorizontal, Upload, Info, Crop, CheckCircle, Type, Square, Rows3, Grid3x3, MousePointerClick, MoveHorizontal, Hash, Columns2, LayoutDashboard, Badge as BadgeIcon, ArrowUp, ArrowDown, Maximize2, Minimize2,
  Palette, ShoppingBag, ShoppingCart, Share2, Cookie,
  Wand2,
} from "lucide-react"
import { componentEditPrompt, requestAgentEdit, browserFileVersion } from "@/lib/ai-builder/edit-request"
import { arrayMove } from "@dnd-kit/sortable"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import { MobileEditorSheet, sheetMoveMs } from "@/components/website-builder/mobile-editor-sheet"
import { SliderNumberControl } from "@/components/website-builder/editor/slider-number-control"
import { WbImagePicker } from "@/components/website-builder/editor/image-picker"
import { ImagePickerControl } from "@/components/website-builder/editor/controls/image-picker-control"
import { ChoiceControl } from "@/components/website-builder/editor/controls/choice-control"
import { SocialLinksEditor } from "@/components/website-builder/editor/social-links-editor"
import { SOCIAL_PLATFORMS } from "@/lib/website-builder/social-links"
import { isChromeType, withTabSwitchKey } from "@/lib/website-builder/section-anchors"
import { FontPreviewPicker } from "@/components/website-builder/editor/font-preview-picker"
import { DesignTokensPanel, showsDesignTokens } from "@/components/website-builder/editor/design-tokens-panel"
import { SiteSettingsGroupPanel } from "@/components/website-builder/editor/site-settings-panel"
import { FREE_SITE_HIDDEN_FIELDS, builtInSectionGroups, freeSitePlatformGroups, isFreeSite, readDesignSettings, type DesignGroup } from "@/lib/ai-builder/site-settings"
import { Collapse } from "@/components/website-builder/editor/collapse"
import { BlockTreeLevel, TreeAddBlock, TreeInsertBlock } from "@/components/website-builder/editor/block-tree-rows"
import { BlockPickerHandle, BlockPickerProvider, type BlockPickerRequest } from "@/components/website-builder/editor/block-picker"
import { CanvasBlockInserter, canvasAnchorAt, type CanvasBlockPlace } from "@/components/website-builder/editor/canvas-block-insert"
import { insertIndexFor } from "@/lib/website-builder/block-gaps"
import { ARRIVAL_MS, ARRIVAL_SCROLL_MS, afterAddSettles, arrivalPlaying, measureSectionTops, playArrival, sheetCoverAbovePeek } from "@/lib/website-builder/section-arrival"
import { SectionLibrary, afterCanvasPainted, deferPreviewsForChange, holdLibraryForCanvas, holdPreviewsForAi, noteCanvasPainted } from "@/components/website-builder/editor/section-library"
import { SectionsList } from "@/components/website-builder/editor/sections-list"
import { ResponsiveActionMenu, type ActionMenuItem } from "@/components/ui/responsive-action-menu"
import { hapticTap } from "@/lib/native-bridge"
import { BuilderLoader, useDelayedFlag, useLinger } from "@/components/website-builder/builder-loader"
import { SPINNER_WAIT_MS } from "@/components/ui/activity-spinner"
import { CanvasScrollbar } from "@/components/website-builder/canvas-scrollbar"
import { usePhoneChromeTone } from "@/components/website-builder/native-chrome"
import { LeaveConfirm, hasSomethingToLose, type LeaveReason } from "@/components/website-builder/leave-confirm"
import { CanvasHover } from "@/components/website-builder/canvas-hover"
import { backThen } from "@/lib/navigation/go-back"
import { canReturnTo } from "@/lib/navigation/in-app-history"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { PageList, PageSwitcher, type SwitcherPage } from "@/components/website-builder/page-switcher"
import { PublishPanel } from "@/components/website-builder/publish-panel"
import { PreviewModeSwitch, CodePane, type PreviewMode } from "@/components/website-builder/preview-mode-switch"
import { settingsSectionFrom, type ConnectVia, type SettingsSection } from "@/components/website-builder/website-settings/types"
import { ConnectionButton, LiveChangeNotice, addToBatch, useSiteActivity, type LiveBatch, type LiveChange } from "@/components/website-builder/site-connections"
import { ConnectionMarkIcon } from "@/components/website-builder/connection-marks"
import { PanelBack } from "@/components/website-builder/panel-back"
import { createBurstQueue } from "@/lib/website-builder/incoming"
import { describeChange, pageEventPlan, pickConnection, sectionTypeOf, type ActivityEvent } from "@/lib/agent-access/connection-mark"
import { createClient } from "@/lib/supabase/client"
import { setWebsiteUploadOwner } from "@/lib/website-builder/team-upload-owner"
import { GradientEditor } from "@/components/website-builder/editor/gradient-editor"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import type {
  ThemeInstall, SectionInstance, ThemeSettingsValues,
  PageKey, EditorPanel, SchemaField, SectionSchema, BlockInstance, BlockSchema, SectionPreset } from "@/lib/website-builder/types"
import { BUTTON_COLOR_GROUPS, ButtonColorGroup, ColorsPanel, SectionColorSetting, SectionDesignPanel, TypographyPanel } from "@/components/website-builder/editor/design-panels"
import { designSupport } from "@/lib/website-builder/design-support"
import { LEGACY_OVERRIDE_FIELDS } from "@/lib/website-builder/section-overrides"
import { remapScheme } from "@/lib/storelib-theme/color-schemes"
import { sameSettingValue } from "@/lib/website-builder/same-setting"
import { THEME_ROOT_ATTRIBUTE, themeVars } from "@/lib/website-builder/theme-css"
import { holdStill, STILL_THEME_ATTR } from "@/lib/website-builder/edit-still"
import { changedThemeKeys, drawnByVariablesAlone } from "@/lib/website-builder/theme-variables-only"
import { schemeColoursOnly, schemeVarWriter, type SchemeRoot } from "@/lib/website-builder/scheme-var-patch"
import { deferLive, echoBlockSetting, echoSectionSetting, echoThemeSetting, isLive, reconcileEchoes, reconcileThemeEcho, useLiveTheme, setLiveBlockSetting, setLiveSectionSetting, setLiveThemeSetting } from "@/lib/website-builder/live-settings"
import { useOnScreenSections } from "@/lib/website-builder/on-screen-sections"
import { createPickStore, ShownSection } from "@/lib/website-builder/pick-store"
import { createAddedSectionStore, neighboursOf, WithAddedSection } from "@/lib/website-builder/added-section-store"
import { useEchoedValue } from "@/components/website-builder/echo-field"
import { PAGE_META } from "@/lib/website-builder/types"
import { customPageSections, searchListsTheShop } from "@/lib/website-builder/shop-page"
import { storeLinkTargets } from "@/lib/website-builder/link-targets"
import { useBlogLinkInfo, useCanvasBlog } from "@/components/website-builder/use-canvas-blog"
import { pageWantsBlog } from "@/lib/website-builder/blog-page"
import { BUILT_IN_PAGE_KEYS, pageKeyFromSegment, pagePath, pageTitleFromKey, templateForPage } from "@/lib/website-builder/site-pages"
import { editorPageKeyOf, editorPagePath, resolveEditorHref } from "@/lib/website-builder/editor-navigation"
import { sectionLinkTargets } from "@/lib/website-builder/link-menu"
import { headerIconOn } from "@/lib/website-builder/header-icons"
import { headerGap, headerPad } from "@/lib/website-builder/header-spacing"
import { SHOP_PATH } from "@/lib/website-builder/live-links"
import { mainProductSection, withDeliveryBlock, withOffersBlock, withProductBlocks, withProductReviews } from "@/lib/website-builder/product-page"
import { productRating, type StorefrontReviews } from "@/lib/reviews/storefront"
import { CHROMELESS_PAGES, chromeOf, homeChromeOnly, homeOnlyChrome, withoutChrome, withUniversalChrome, type Chrome } from "@/lib/website-builder/universal-chrome"
import {
  groupOf,
  isKind,
  kindLookup,
  placeSection,
  repairChrome,
  sectionGroupsFor,
  splitGroups,
  toggleShown,
  visibleOfKind,
  type SectionGroup,
  type SectionKind,
} from "@/lib/storelib-theme/section-groups"
import { ReplaceChromeConfirm } from "@/components/website-builder/editor/replace-chrome-confirm"
import { PanelMenuButton, SectionActionConfirm } from "@/components/website-builder/editor/section-panel-menu"
import { RedesignFields } from "@/components/website-builder/editor/redesign-fields"
import { useSectionClipboard } from "@/components/website-builder/editor/use-section-clipboard"
import { blockFromClip, clipNoun, copyBlock, copySection, copySettings, decodeClip, encodeClip, pasteBlockCheck, pasteSectionCheck, pasteSettingsPlan, sectionFromClip, type Clip, type SectionClip } from "@/lib/website-builder/section-clipboard"
import { sectionCodeTarget } from "@/lib/website-builder/section-code-target"
import { makeCodedCopy } from "@/lib/website-builder/agent/coded-copy"
import { blockRoom } from "@/lib/website-builder/block-room"
import { AutoTextarea } from "@/components/website-builder/auto-textarea"
import { RichTextField } from "@/components/website-builder/rich-text-field"
import { toPageSlug } from "@/lib/sites/slug"
import { SECTION_SCHEMAS, ADDABLE_SECTIONS } from "@/lib/website-builder/section-schemas"
import { menuReaders, sameExceptMenus } from "@/lib/website-builder/menu-readers"
import { controlFor, resolveControlType } from "@/lib/storelib-theme/controls/registry"
import { fillResponsive } from "@/lib/storelib-theme/resolve"
import { MAX_CATALOG_PRODUCTS, toCard, type ProductCard } from "@/lib/website-builder/shop-products"
import { productRefsOf, refsMissingFrom, withPickedCards } from "@/lib/website-builder/picked-products"
import { createUndoRun } from "@/lib/website-builder/undo-run"
import { sectionDisplayName } from "@/lib/website-builder/section-name"
import { PIN_AFTER_SELECT_MS, PIN_WHILE_OPENING_MS, REVEAL_EVENT, glideWithin, pinScroll, releaseStrayDrawerHold, resetClippedAncestors, revealWithin, reviveScroller, clearOf, settledInView } from "@/lib/website-builder/canvas-scroll"
import { scrollToHash, themeRootOf } from "@/lib/website-builder/section-motion"
import { SITE_DRAWER_OPEN_ATTRIBUTE, lockHolders } from "@/components/website-builder/drawer-frame"
import { NAVIGATE_CEILING_MS, navigateWithCeiling } from "@/lib/website-builder/navigate-ceiling"
import { CANVAS_SWITCH_MS, holdOffscreenSections, holdView, releaseHeldSections, playCardMorph, playSidebarFold, readCardLook, readFoldLook, stopCanvasSwitch, type CardLook, type FoldLook } from "@/lib/website-builder/canvas-switch"
import { EXIT_MIN_MS, exitWatchdogMs } from "@/lib/website-builder/exit-hold"
import { overlayTypesOf, splitTypesKey } from "@/lib/website-builder/editor-perf"
import { fileLinkHref, isCanvasNavigationLink, isTypingTarget, leavesThePage, type ClickTargetLike } from "@/lib/website-builder/canvas-intercept"
import { FIELD_FLASH_MS, chainFrom, clickTarget, type ClickTarget, type ElementLike } from "@/lib/website-builder/click-to-edit"

import { watchKeyboard } from "@/lib/website-builder/keyboard-watch"
import { clearStaleDocumentLocks, watchForStuckLayer } from "@/lib/website-builder/stuck-layer"
import { FROZEN_ATTRIBUTE, healTouchLeftovers, watchTouchLeftovers } from "@/lib/website-builder/touch-heal"
import { addableBlocks, blockSchemaIn, customAddableSections, customSectionSchemas, lazyObject, mergeLazy, schemaFor, themeBlockCatalog } from "@/lib/website-builder/storelib-schemas"
import { blocksIntoDetails, staysInDetails, PRODUCT_DETAILS_BLOCK } from "@/lib/website-builder/product-details-rule"
import { blockAt, blockSteps, cloneTree, countAll, depthOf, freshBlocks, insertAt as insertBlockAt, parsePath, pathKey, removeAt, resolvePath, stepBlock, updateAt, withChildren } from "@/lib/website-builder/block-tree"
import { blockChoices, type BlockChoice } from "@/components/website-builder/editor/add-block-button"
import { isStorelibSection, newSectionSettings } from "@/lib/website-builder/storelib-runtime"
import { MAX_BLOCK_DEPTH } from "@/lib/storelib-theme/types"
import {
  WRITING_SECTION_ID,
  WRITING_SECTION_TYPE,
  gapWithoutPlaceholder,
  instanceFromSchema,
  placeWrittenSection,
  withWritingPlaceholder,
  writingAnchor,
  type WritingAnchor,
} from "@/lib/website-builder/ai-placement"
import { WritingSection } from "@/components/website-builder/editor/writing-section"
import { clearInlineBuild, clearStartPrompt, newStartKey, peekStartPrompt, readInlineBuild, readJobParam, readStartParam, recallJob, rememberJob, saveInlineBuild, startMessage } from "@/lib/website-builder/start-handoff"
import { useSiteGeneration, type GenerationSource } from "@/lib/website-builder/ai-site/use-generation"
import { opIsNew } from "@/lib/website-builder/ai-site/replay"
import { GenerationPanel, generationPhase } from "@/components/website-builder/ai-generation/generation-panel"
import { AgentProgressPanel } from "@/components/website-builder/ai-generation/agent-progress-panel"
import { BuildingCanvas } from "@/components/website-builder/ai-generation/building-canvas"
import { arrivedIds, currentStep, followPage, liveRefreshDelay, showBuilding } from "@/lib/website-builder/ai-site/live-build"
import type { AgentEvent } from "@/lib/ai-builder/types"
import { EditedBuiltInNote, isEditedBuiltIn } from "@/components/website-builder/editor/edited-built-in-note"
import { SignupDestinationNote } from "@/components/website-builder/editor/signup-destination-note"
import { ContactDestinationNote } from "@/components/website-builder/editor/contact-destination-note"
import { DEFAULT_THEME_SOURCES } from "../../../../../themes/default/sources.generated"
import { AiWorkingOverlay, SETTLE_MS } from "@/components/website-builder/editor/ai-working-overlay"
import { StorelibLiveProvider } from "@/components/website-builder/sections/storelib-live"
import { headerLogoOf, type HeaderLogo } from "@/lib/website-builder/chrome-logo"
import { bodyGapToListIndex, insertPlaceBetween } from "@/lib/website-builder/section-order"
import { IconPicker } from "@/components/website-builder/icon-picker"
import { LinkPicker, LinkTargetsProvider, useLinkTargets, type LinkTarget, type SectionLinkSource } from "@/components/website-builder/link-picker"
import { THEME_SETTINGS_GROUPS } from "@/lib/website-builder/theme-settings-schema"
import { THEME_DATA_FILE, clampTo, themeSettingsGroupsFor, withThemeDefaults } from "@/lib/storelib-theme/theme-config"
import { CollectionBoundField } from "@/components/website-builder/editor/controls/collection-bound-field"
import SectionRenderer from "@/components/website-builder/sections/SectionRenderer"
import { compatFilesChanged, forgetCompatFiles, loadCompatFiles, patchCompatFiles } from "@/components/website-builder/compat/compat-files"
import { MAX_PART_TYPES, sectionTypesOf, sourcesCover, withRest } from "@/lib/website-builder/source-parts"
import { useCustomSchemas } from "@/lib/website-builder/warm-schemas"
import { sameFiles } from "@/lib/website-builder/source-revisions"
import { noteCanvasScroll, shiftWithScroll, whenCanvasRests } from "@/lib/website-builder/scroll-rest"
import { shareSettings, shareUnchanged } from "@/lib/website-builder/incoming-diff"
import { useStableHandlers } from "@/lib/website-builder/stable-handlers"
import { editorSpares, prefetchPlan } from "@/lib/nav/prefetch-policy"
import { CompatThemeSettings } from "@/components/website-builder/compat/compat-theme-settings"
import { assetAddresses, compatOf, compatPageForHref } from "@/lib/storelib-theme/compat/install"
import { faviconFollows, faviconOf } from "@/lib/website-builder/favicon-sync"
import { themeSchemeList } from "@/lib/storelib-theme/compat/scheme-list"
import { compatMenus } from "@/lib/storelib-theme/compat/menus"
import { isCompatSource } from "@/lib/storelib-theme/compat/theme"
import { isTemplateSection, scopeSectionTypes, siteSectionScope } from "@/lib/storelib-theme/compat/template-sections"
import type { StoredSection } from "@/lib/storelib-theme/compat/page"
import { ThemePage } from "@/components/website-builder/theme/ThemePage"
import { scheduleCoverRefresh, flushCoverRefresh } from "@/lib/website-builder/cover-refresh"
import { FullScreenLock } from "@/components/website-builder/full-screen-lock"
import { CanvasTopLayerGuard } from "@/components/website-builder/canvas-top-layer"
import { StorelibLogo } from "@/components/brand/storelib-logo"
import { toast } from "sonner"
import { getWebsiteShareUrl, getWebsiteUrlDisplay } from "@/lib/url-helpers"
import { ColorField } from "@/components/storefront/color-field"
import { applyOp, type ThemeOp } from "@/lib/website-builder/agent/operations"
import { switchKnob, switchTrack } from "@/components/ui/switch-style"
import { planWidgetArrival, readWidgetArrival, type WidgetArrival } from "@/lib/reviews/widgets/arrival"
import { CountdownControl, DynamicSourceField, EditorFieldProvider, SiblingSettingsProvider, controlCarriesOwnLabel, renderRegisteredControl, type EditorFieldEnv } from "@/components/website-builder/editor/controls"
import { countdownGroup } from "@/lib/storelib-theme/countdown"
import { MenuPickerControl } from "@/components/website-builder/editor/controls/menu-picker-control"
import { dynamicContext, productFacts, siteMenus, storefrontData, withDynamicSources, type CreatorFacts } from "@/lib/website-builder/storefront-data"
import { useCanvasReviews } from "@/components/website-builder/use-canvas-reviews"
import { MAIN_MENU, adoptHeaderLinks, headerReadsMenu } from "@/lib/website-builder/main-menu"
import { MenusEditor } from "@/components/website-builder/editor/controls/menus-editor"
import { THEME_BREADCRUMBS_ID, withThemeBreadcrumbs } from "@/lib/website-builder/theme-breadcrumbs"
import { cleanMenus } from "@/lib/storelib-theme/values"
import { deadline, fetchWithin, hedged, reportLoadProblem, retrying, within } from "@/lib/website-builder/load-guard"
import { PUBLISH_TIMES, runPublish } from "@/lib/website-builder/publish-run"
import { LOAD_AUTO_RETRY_MS, explainLoadProblem, type LoadFailure } from "@/lib/website-builder/load-problem"
import { compatHintKey, knownCompatInstall, rememberCompatInstall } from "@/lib/website-builder/compat-hint"
import { CanvasProblem, CompatCanvasWaiting } from "@/components/website-builder/canvas-problem"
import { usePreviewLanguage } from "@/components/website-builder/use-preview-language"
import { usePreviewMarket } from "@/components/website-builder/use-preview-market"
import { tt } from "@/lib/i18n/text"
import { noteActivity } from "@/lib/activity/creator-activity-client"
import { PINNED_NOTE, isPinnedSection, missingPageSections } from "@/lib/website-builder/pinned-sections"
import { returnToRow } from "@/lib/website-builder/list-return"
import { SharedInAllLanguages, TranslatedFieldEditor, TranslationEditingProvider, TranslationScope, useTranslationEditing, useTranslationEditor, useTranslationScope } from "@/components/website-builder/editor/translation-editing"
import { PreviewLocaleButton, SidebarLanguageBar, type PreviewLocaleModel } from "@/components/website-builder/preview-locale-switch"
import { blockKey as translationBlockKey, isWordsField, sectionKey as translationSectionKey } from "@/lib/markets/translate"
import { ColorSchemeControl } from "@/components/website-builder/editor/controls/color-scheme-control"
import { localizeCards, localizeMenus, localizeOptions, localizeRecord, localizeSections, localizeTheme } from "@/lib/markets/translate"
import { pricesInMarket, storefrontDisplay, type StorefrontDisplay } from "@/lib/markets/pricing"
import { languageChoiceOf } from "@/lib/markets/choice"
import { chargeCurrencyFor } from "@/lib/markets/checkout-charge"
import { themeCountries } from "@/lib/markets/compat-prices"
import { DISPLAY_CURRENCY_KEY } from "@/lib/storelib-theme/resolve"
import type { LanguageSwitchPreview, SiteLanguageChoice } from "@/components/website-builder/theme/language-switch"
import type { CompatMarkets } from "@/components/website-builder/compat/compat-canvas"
import { CanvasStillHost, swapCanvasPage } from "@/lib/website-builder/canvas-still"
import type { StorefrontCollection, StorefrontCommunity, StorefrontForm } from "@/lib/storelib-theme/types"
import type { PickerCollection, PickerCommunity, PickerForm } from "@/components/website-builder/editor/controls"

/** What /api/website-builder/themes/[installId] says about the creator's communities. */
type BuilderCommunities = { choices: PickerCommunity[]; cards: Record<string, StorefrontCommunity> }
/** What the same route says about the store's published forms, for a form_picker (lib/forms/storefront-forms.ts). */
type BuilderForms = { choices: PickerForm[]; cards: Record<string, StorefrontForm> }
/** And about their collections: every one to pick, the published ones as a section reads them. */
type BuilderCollections = { choices: PickerCollection[]; cards: Record<string, StorefrontCollection> }
/** The theme settings schema's fields, so a setting never set (the cookie banner's sentence) is drawn translated, as on the website (lib/markets/live.ts). */
const THEME_TEXT_FIELDS = THEME_SETTINGS_GROUPS.flatMap((g) => g.fields ?? [])

/** `next`, or the object kept in `ref` when it says the same (its product the same object, the rest the same values). */
function keepSame<T extends { product?: unknown }>(ref: { current: T | null }, next: T): T {
  const was = ref.current
  if (was && was.product === next.product && JSON.stringify({ ...was, product: null }) === JSON.stringify({ ...next, product: null })) return was
  ref.current = next
  return next
}

/** An imported Shopify theme's pages, by the theme's own names for its templates, in the order a shop reads. */
const COMPAT_PAGE_NAMES: [string, string, string][] = [
  ["home", "Home", "/"],
  ["product", "Product", "/products"],
  ["collection", "Collection", "/collections/all"],
  ["collections", "Collections list", "/collections"],
  ["search", "Search", "/search"],
  ["cart", "Cart", "/cart"],
  ["page", "Page", "/pages/page"],
  ["contact", "Contact", "/pages/contact"],
  ["blog", "Blog", "/blogs/news"],
  ["article", "Blog post", "/blogs/news/post"],
  ["404", "Not found", "/404"],
  ["password", "Password", "/password"],
]
function compatPages(keys: string[], extra: string[]): SwitcherPage[] {
  const known = COMPAT_PAGE_NAMES.filter(([k]) => keys.includes(k)).map(([key, name, path]) => ({ key, name, path }))
  const rest = [...new Set([...keys.filter((k) => !COMPAT_PAGE_NAMES.some(([n]) => n === k)), ...extra])].sort().map((key) => ({ key, name: pageTitleFromKey(key), path: `/pages/${key}`, custom: true }))
  return [...known, ...rest]
}
/** The sections that show the creator's collections, offered only while collections are on. */
const COLLECTION_SECTIONS: ReadonlySet<string> = new Set(["collections_grid", "collection_featured"])
import { visibleFields } from "@/lib/storelib-theme/visible-if"

/** Ask Storelib on a phone: half, and the whole screen below the status bar. A constant so the sheet's memo holds. */
/* Its tallest is 80% of the screen (round 24, the owner: "reduce the sheet height a little bit more, like 20%"): the bar and the top of the canvas stay in sight above it. */
const AI_SHEET_DETENTS = [0.5, 0.8]

/*
  THE SHEET ANSWERS A PICK (round 24, the owner: "when I select the section with the inspector, it should bump very
  smoothly a little bit, just the mobile sheet sidebar"). The section sheet on screen lifts 8px and settles, 340ms, as
  an animation added on top of where it is (composite "add"), so its own place, drag and stops are never touched. An
  engine that cannot add one animation to another does nothing rather than move the sheet.
*/
function bumpSheet() {
  if (typeof document === "undefined" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return
  const canAdd = typeof KeyframeEffect !== "undefined" && "composite" in KeyframeEffect.prototype
  if (!canAdd) return
  const sheet = [...document.querySelectorAll<HTMLElement>("[data-mobile-bottom-sheet]")].find((el) => el.getClientRects().length && getComputedStyle(el).visibility !== "hidden" && !el.querySelector("[data-ask-view]"))
  if (!sheet || typeof sheet.animate !== "function") return
  sheet.animate([{ transform: "translateY(0)" }, { transform: "translateY(-8px)", offset: 0.35 }, { transform: "translateY(0)" }], { duration: 340, easing: "cubic-bezier(0.32, 0.72, 0, 1)", composite: "add" })
}
/** How long the editor's first open keeps its loader up at the least, from the mount (openHold). */
const OPEN_HOLD_MS = 2400

/**
 * ASK STORELIB'S PILL, CLOSED ON PURPOSE, is remembered per browser: the
 * pill is there by default on a computer, and somebody who closed it with
 * its X should not find it back on every load. The bar's Ask AI brings it
 * back and forgets this. Per viewer convenience only, so a blocked store
 * just means the default.
 */
const ASK_DOCK_CLOSED_KEY = "storelib.ask-dock.closed"
function askDockClosed(): boolean {
  try {
    return window.localStorage.getItem(ASK_DOCK_CLOSED_KEY) === "1"
  } catch {
    return false
  }
}
function rememberAskDockClosed(closed: boolean) {
  try {
    if (closed) window.localStorage.setItem(ASK_DOCK_CLOSED_KEY, "1")
    else window.localStorage.removeItem(ASK_DOCK_CLOSED_KEY)
  } catch {
    /* the default next time */
  }
}

// ── Custom back-with-bar icon (topbar) ──────────────────────
function BackWithBarIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 512 512"
      xmlns="http://www.w3.org/2000/svg"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <rect x="21.333" y="85.333" width="42.666" height="341.334" />
      <path d="M490.667 234.667 H185.333 L316 104 L286.083 74.083 L104.833 255.333 L286.083 436.583 L316 406.667 L185.333 277.333 H490.667 Z" />
    </svg>
  )
}

// ── Thin page-load progress bar (single A→B sweep) ──────────
// NProgress-style: while `active` is true, the bar creeps from 0 → ~90%
// on an ease-out curve (never looping). When `active` flips false, the
// bar snaps to 100% and fades out. There is NO repeating / double
// animation — one clean sweep per load.
/** How long a wait goes before the bar shows. */
const BAR_AFTER_MS = 220

function WbLoadProgressBar({ active }: { active: boolean }) {
  const [progress, setProgress] = useState(0)
  const [visible, setVisible] = useState(false)
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([])

  useEffect(() => {
    const clearTimers = () => {
      timersRef.current.forEach(t => clearTimeout(t))
      timersRef.current = []
    }

    if (active) {
      clearTimers()
      /* Only a wait worth seeing: a page that answers within a fifth of a second shows no bar at all, as on the rest of Storelib (components/navigation/route-loading-bar.tsx). */
      timersRef.current.push(setTimeout(() => setVisible(true), BAR_AFTER_MS))
      // Kick off the ease-out creep: 0 → 30 → 60 → 80 → 90.
      // We never touch 100 while active so the bar can't visually "restart".
      setProgress(0)
      /**
       * More steps, closer together. Four widely spaced ones meant each move
       * was a long eased run that had visibly FINISHED before the next began,
       * so the bar advanced and then sat still, which reads as stuck. With
       * the transition longer than the gap between steps, each one starts
       * before the last has settled and the sweep is continuous.
       */
      const creep: [number, number][] = [
        [18, 40], [34, 240], [48, 480], [60, 760],
        [70, 1080], [78, 1450], [84, 1900], [89, 2500], [93, 3400],
      ]
      for (const [to, at] of creep) {
        timersRef.current.push(setTimeout(() => setProgress(to), at))
      }
    } else if (visible) {
      // Finish the sweep: snap to 100, fade out, then reset.
      clearTimers()
      setProgress(100)
      timersRef.current.push(setTimeout(() => setVisible(false), 260))
      timersRef.current.push(setTimeout(() => setProgress(0), 560))
    } else {
      setProgress(0)
    }

    return clearTimers
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active])

  return (
    <div
      aria-hidden
      /**
       * OVER the bottom edge of the bar, not under it.
       *
       * In flow, this was a 1.5px strip between the dark bar and the canvas,
       * transparent when idle, showing whatever is behind it: the page root,
       * which is light. On a desktop the light canvas hid it. On a phone the
       * theme is edge-to-edge and dark, and the strip read as a white line
       * under the bar. Absolute, it takes no room, and idle it is nothing.
       */
      /**
       * 2px. A hairline at 0.9 opacity was invisible on the one screen it
       * exists for; 3px read as a chrome element. Two is a line you notice
       * moving without noticing the line. It still takes no room in the flow.
       */
      className="absolute inset-x-0 bottom-0 z-10 h-[2px] overflow-hidden bg-transparent pointer-events-none"
      style={{
        opacity: visible ? 1 : 0,
        transition: "opacity 220ms ease-out",
      }}
    >
      <div
        className="h-full w-full origin-left"
        style={{
          /**
           * ═══════════════════════════════════════════════════════════════
           *  scaleX, NOT width
           * ═══════════════════════════════════════════════════════════════
           * A width transition is laid out and painted on the main thread on
           * every frame, and the main thread during a page load is the one
           * doing the loading: the bar stuttered, stalled, and jumped the
           * moment the work it was reporting on got busy — which is exactly
           * when somebody is looking at it. A transform is composited off
           * the main thread, so it keeps moving at the display's own rate
           * however hard React is working beside it.
           *
           * `origin-left` so it grows from the left edge rather than the
           * middle, and the element is full width with nothing in it, so
           * there is no layout to redo at any point in the sweep.
           */
          transform: `scaleX(${progress / 100})`,
          transition: "transform 520ms cubic-bezier(0.22, 1, 0.36, 1)",
          willChange: "transform",
          /**
           * The product's own accent, not a generic blue: it is the colour
           * every other "something is happening" in this editor uses. A soft
           * leading edge rather than a glow, which at 2px was a purple haze
           * over the canvas rather than a line on the bar.
           */
          background: "linear-gradient(90deg, #8B56FA 0%, #8B56FA 88%, rgba(139,86,250,0.55) 100%)",
        }}
      />
    </div>
  )
}

// ── Logo sync maps (header section ↔ theme settings) ────────
const LOGO_SYNC_HEADER_TO_THEME: Record<string, string> = {
  logo_url: "logo_url",
  logo_height: "logo_width",
  mobile_logo_url: "mobile_logo_url",
  mobile_logo_height: "mobile_logo_width",
  use_mobile_logo: "use_mobile_logo",
}
const LOGO_SYNC_THEME_TO_HEADER: Record<string, string> = {
  logo_url: "logo_url",
  logo_width: "logo_height",
  mobile_logo_url: "mobile_logo_url",
  mobile_logo_width: "mobile_logo_height",
  use_mobile_logo: "use_mobile_logo",
}

// ── URL ⇄ editor-state mapping (Shopify-style `previewPath`) ─
// The canonical URL shape is
//   /store/{creatorSlug}/themes/{installId}/editor?previewPath={path}
// where `previewPath` is URL-encoded and mirrors the live-site path the
// user is currently previewing. We also accept the legacy `?page=X[&product=Y]`
// query string so existing deep-links keep working.
type ParsedPreview = {
  page: "home" | "product" | "about" | "contact" | "products" | "search" | "404"
  productSlug?: string
  productTitle?: string
}

function parsePreviewFromSearch(search: string): ParsedPreview {
  const params = new URLSearchParams(search)

  // Legacy format: ?page=home&product=My+Title
  const legacyPage = params.get("page")
  if (legacyPage) {
    const title = params.get("product") ?? undefined
    return { page: legacyPage as ParsedPreview["page"], productTitle: title }
  }

  // New format: ?previewPath=/products/my-slug  (URL-decoded by URLSearchParams)
  const preview = params.get("previewPath")
  if (!preview) return { page: "home" }
  const normalized = preview.startsWith("/") ? preview : `/${preview}`
  const pathOnly = normalized.split("?")[0].split("#")[0].replace(/\/$/, "") || "/"

  if (pathOnly === "/") return { page: "home" }
  if (pathOnly === "/about") return { page: "about" }
  if (pathOnly === "/contact") return { page: "contact" }
  if (pathOnly === SHOP_PATH) return { page: "products" }
  if (pathOnly === "/search") return { page: "search" }
  if (pathOnly === "/404") return { page: "404" }
  if (pathOnly.startsWith("/products/")) {
    const slug = pathOnly.slice("/products/".length).split("/")[0]
    return { page: "product", productSlug: slug || undefined }
  }
  return { page: "home" }
}

function previewPathForState(page: string, productSlug?: string): string {
  if (page === "about") return "/about"
  if (page === "contact") return "/contact"
  if (page === "products") return SHOP_PATH
  if (page === "search") return "/search"
  if (page === "404") return "/404"
  if (page === "product" && productSlug) return `/products/${productSlug}`
  return "/"
}

/** Reads the site's pages and products out of context and picks among them. */
function LinkFieldEditor({
  value,
  onChange,
  placeholder,
}: {
  value: string
  onChange: (v: unknown) => void
  placeholder?: string
}) {
  const targets = useLinkTargets()
  return <LinkPicker value={value} onChange={(href) => onChange(href)} targets={targets} placeholder={placeholder} />
}

/**
 * ===========================================================================
 *  ONE SETTING, THREE SCREENS
 * ===========================================================================
 * A section may say `"responsive": true` on a setting, and seven of the
 * shipped ones do. The engine honoured it and the templates read
 * `settings.columns.desktop`, but there was no control: the editor drew a
 * single input, so the only way to give a phone its own number was to open
 * the file and type JSON. Meanwhile every grid shipped with the desktop
 * number on a phone, which is how a product card ended up 93px wide.
 *
 * The switch picks which screen you are setting. The control underneath is
 * the ordinary one for the setting, so a range is still a range and an
 * alignment is still an alignment: this wraps controls, it does not replace
 * them.
 *
 * WHAT IT STORES. A scalar while all three agree, an object the moment they
 * do not. Collapsing keeps a section that never needed a phone number out of
 * the responsive shape entirely, and matches what `stripDefaults` does on
 * the way to disk, so the editor and the engine hold the same belief about
 * what "unset" looks like.
 *
 * WHAT IT SHOWS when a breakpoint has no value of its own: the one that
 * would apply, filled down from above by `fillResponsive`, which is the same
 * function the renderer uses. A control showing the default while the page
 * renders something else is worse than no control.
 */
const RESPONSIVE_SCREENS = [
  { id: "desktop", label: "Desktop" },
  { id: "tablet", label: "Tablet" },
  { id: "mobile", label: "Phone" },
] as const

function ResponsiveField({
  field,
  value,
  onChange,
}: {
  field: SchemaField
  value: unknown
  onChange: (v: unknown) => void
}) {
  const [screen, setScreen] = useState<(typeof RESPONSIVE_SCREENS)[number]["id"]>("desktop")
  const parts = fillResponsive(value, field.default)

  const set = (v: unknown) => {
    const next = { ...parts, [screen]: v }
    const same = next.desktop === next.tablet && next.tablet === next.mobile
    onChange(same ? next.desktop : next)
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-0.5 rounded-lg bg-muted/60 p-0.5">
        {RESPONSIVE_SCREENS.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setScreen(s.id)}
            className={cn(
              "flex-1 h-7 rounded-md text-[11px] font-medium transition-colors",
              screen === s.id ? "bg-background text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.06)]" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {s.label}
          </button>
        ))}
      </div>
      {/* `responsive: false` on the way down, or this recurses forever. */}
      <FieldEditor field={{ ...field, responsive: false }} value={parts[screen]} onChange={set} />
    </div>
  )
}

/**
 * WHICH CONTROLS NAME THEMSELVES.
 *
 * Most controls in this sidebar are a bare input and the panel puts a
 * `<label>` above them. Three do not: `header` and `paragraph` ARE text, and
 * a colour now opens as a ColorField, whose closed row already reads
 * "Background   #FFFFFF" with the swatch. Labelling those from outside
 * prints the name twice.
 *
 * This lives in one place because the panel renders fields from five
 * different call sites — section settings, block settings, the advanced
 * colours list, and two legacy paths — and a rule spelled out five times is
 * a rule that will be right in four of them. Spelling it once is what makes
 * "all of them are updated" checkable rather than hopeful.
 */
function fieldCarriesOwnLabel(field: SchemaField): boolean {
  return field.type === "color" || field.type === "header" || field.type === "paragraph" || controlCarriesOwnLabel(field.type)
}

/**
 * A one-line text setting. It shows what is typed at once and hands it to the
 * editor in a transition, so the whole editor re-rendering is no longer
 * between a key and its letter. See components/website-builder/echo-field.
 */
function EchoTextInput({ value, onChange, placeholder }: { value: string; onChange: (v: unknown) => void; placeholder: string }) {
  /*
    A box that wraps and grows, not an <input>: a long heading in a narrow
    sidebar scrolled sideways inside an input, out of view. Still one line
    by meaning (Enter refused), and 32px tall while it fits on one line.
  */
  return (
    <AutoTextarea
      singleLine
      maxRows={8}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      className="min-h-8 px-2.5 py-[6px] text-[13px] leading-[18px] rounded-md max-sm:min-h-11 max-sm:py-[10px] max-sm:text-[16px] max-sm:leading-[22px]"
    />
  )
}

/**
 * A select and a switch that move in their own frame, and tell the editor
 * in a transition (components/website-builder/echo-field.ts). A select of
 * one to three options is a segmented control, four or more the dropdown
 * (controls/choice-control.tsx, lib/website-builder/choice-shape.ts).
 */
function EchoSelect({ value, onChange, options, className, label }: { value: string; onChange: (v: string) => void; options: { label: string; value: string }[]; className?: string; label?: string }) {
  return <ChoiceControl value={value} onChange={onChange} options={options} label={label} className={className} />
}

function EchoSwitch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  const [on, set] = useEchoedValue(checked, onChange)
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={cn(switchTrack(on), "cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111113]/30 focus-visible:ring-offset-2")}
      onClick={e => { e.preventDefault(); set(!on) }}
    >
      <span className={switchKnob(on)} />
    </button>
  )
}

// ── Field editor ─────────────────────────────────────────────
/**
 * Every setting's label and control. The label row is drawn here, not by
 * the loops that list the fields, because a setting that can take a dynamic
 * source carries its Insert shop data button at the right end of that row
 * (components/website-builder/editor/controls/dynamic-source-field.tsx).
 * `label` is absent for a control that names itself: see
 * fieldCarriesOwnLabel.
 */
/** The per-platform fields the social links editor draws as one list. */
const SOCIAL_FIELD_IDS: ReadonlySet<string> = new Set(SOCIAL_PLATFORMS.map((p) => p.key))

/** Each General Settings group's mark, by the group's id. */
const THEME_GROUP_ICONS: Record<string, typeof Image> = {
  branding: Image,
  color_schemes: Palette,
  colors: Palette,
  typography: Type,
  buttons: MousePointerClick,
  layout: LayoutDashboard,
  product_cards: ShoppingBag,
  cart: ShoppingCart,
  social: Share2,
  cookies: Cookie,
  animations: Play,
  announcement: Megaphone,
  menus: MenuIcon,
  custom_css: Code,
  design_tokens: Layers,
}

/**
 * THEME SETTINGS › DESIGN TOKENS (round L): on a website the AI built, the
 * values its components are drawn from, on one panel
 * (components/website-builder/editor/design-tokens-panel.tsx). Not a group
 * of THEME_SETTINGS_GROUPS: it holds no fields of its own, it writes the
 * other groups' settings, and only an AI website shows it.
 */
/** A group of the site's own settings, marked by what it holds: colours, type, or anything else. */
function siteGroupIcon(group: DesignGroup): typeof Image {
  const types = new Set(group.settings.map((s) => s.type))
  return types.size === 1 && types.has("color") ? Palette : types.has("font") ? Type : SlidersHorizontal
}

const DESIGN_TOKENS_GROUP = { id: "design_tokens", label: "Design tokens", icon: "layers", fields: [] } as unknown as (typeof THEME_SETTINGS_GROUPS)[number]

/**
 * One group in General Settings: its mark, its name, and a chevron that
 * says it opens. Pressing it opens the group as its own panel.
 */
function ThemeGroupRow({ group, onOpen, icon }: { group: Pick<(typeof THEME_SETTINGS_GROUPS)[number], "id" | "label">; onOpen: () => void; icon?: typeof Image }) {
  /* A group the theme's own config/settings_schema.json added has the sliders mark. */
  const Icon = icon ?? THEME_GROUP_ICONS[group.id] ?? SlidersHorizontal
  return (
    <button
      type="button"
      data-theme-group-row={group.id}
      onClick={onOpen}
      className="group/row mb-0.5 flex h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-[13.5px] font-medium text-foreground transition-colors duration-100 hover:bg-muted/60 active:bg-muted max-sm:h-12 max-sm:text-[15px]"
    >
      {Icon ? (
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-muted/70 text-muted-foreground transition-colors group-hover/row:text-foreground">
          <Icon className="h-3.5 w-3.5" strokeWidth={1.9} />
        </span>
      ) : null}
      <span className="min-w-0 flex-1 truncate">{group.label}</span>
      <ChevronRight aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60 transition-transform duration-150 group-hover/row:translate-x-0.5 group-hover/row:text-foreground" />
    </button>
  )
}

/**
 * ===========================================================================
 *  A FIELD DRAWS AGAIN WHEN ITS FIELD, ITS VALUE OR ITS LABEL CHANGES
 * ===========================================================================
 * Every render of the editor drew every field of the open section again,
 * about 25 components each with their tooltips and popovers: 19 fields were
 * some 500 of the 530 components an agent's edit to another section cost, and
 * the same for each Ask Storelib line, each canvas click and each push
 * (scripts/check-editor-perf.mjs, TOP=1). The callers pass a new `onChange`
 * each time (`val => updateSectionSetting(section.id, field.id, val)`), so the
 * body is memoized on the rest and handed one stable function that calls the
 * newest `onChange`, which this thin wrapper keeps as each render passes it.
 * What a field reads from context (the language being edited, the sibling
 * settings, the collections) still reaches it through the context.
 */
function FieldEditor(props: Parameters<typeof FieldControl>[0] & { label?: string }) {
  const latest = useRef(props.onChange)
  latest.current = props.onChange
  const onChange = useCallback((v: unknown) => latest.current(v), [])
  return <FieldEditorBody label={props.label} field={props.field} value={props.value} onChange={onChange} />
}

/** One function per section or block for its texts' translation keys, so a field's context stays the same across renders. */
const textKeysFor = new Map<string, (fieldId: string) => string | null>()
function stableTextKey(scope: string, make: () => (fieldId: string) => string | null): (fieldId: string) => string | null {
  let keyFor = textKeysFor.get(scope)
  if (!keyFor) {
    keyFor = make()
    textKeysFor.set(scope, keyFor)
  }
  return keyFor
}

const FieldEditorBody = memo(function FieldEditorBody({ label, ...props }: Parameters<typeof FieldControl>[0] & { label?: string }) {
  /*
    ANOTHER LANGUAGE BEING EDITED (the language switch in the top bar or the
    sidebar): a text setting shows and writes that language's translation,
    everything else is the same in every language and changes for all of
    them from here (editor/translation-editing.tsx).
  */
  const translating = useTranslationEditing()
  const keyFor = useTranslationScope()
  if (translating) {
    return <TranslatedFieldEditor tr={translating} keyFor={keyFor} field={props.field} label={label} value={props.value} render={(v, change, f) => <FieldControl field={f} value={v} onChange={change} />} onSharedChange={props.onChange} />
  }
  return (
    <DynamicSourceField field={props.field} value={props.value ?? props.field.default} onChange={props.onChange} label={label}>
      {/* A setting that follows the picked collection says so, with Reset to collection once it has its own value. */}
      <CollectionBoundField field={props.field} value={props.value} onChange={props.onChange}>
        {(shown) => <FieldControl {...props} field={shown.field} value={shown.value} />}
      </CollectionBoundField>
    </DynamicSourceField>
  )
})

function FieldControl({
  field,
  value,
  onChange,
}: {
  field: SchemaField
  value: unknown
  onChange: (v: unknown) => void
}) {
  const raw = value ?? field.default
  /**
   * ONE NAME PER CONTROL. The JSON schemas said `link`, `image`, `icon`,
   * `video`, `font`; a .storelib schema says `url`, `image_picker`,
   * `icon_picker`, `video_picker`, `font_picker`. The registry
   * (lib/storelib-theme/controls) owns the names and the aliases, and this
   * function draws whatever it resolves to — so a control exists in exactly
   * one place, and a schema written for either spelling gets the same editor.
   */
  const kind = resolveControlType(field.type) ?? field.type
  const targets = useLinkTargets()

  /**
   * After the hooks, never before: an early return above `useLinkTargets`
   * would change the hook order between a responsive field and an ordinary
   * one. The registry decides which controls can hold a value per
   * breakpoint, so a schema cannot ask for a responsive image picker.
   */
  if (field.responsive && controlFor(field.type)?.responsive) {
    return <ResponsiveField field={field} value={value} onChange={onChange} />
  }

  /* The newer controls, each in its own file: components/website-builder/editor/controls. */
  const registered = renderRegisteredControl(kind, field, raw, onChange)
  if (registered) return <>{registered}</>

  /**
   * An icon field had NO editor at all — it fell through to the last branch
   * of this function — so changing a feature's icon meant knowing that the
   * value is a kebab-case lucide name and typing one.
   */
  if (kind === "icon_picker") {
    return <IconPicker value={typeof raw === "string" ? raw : ""} onChange={(name) => onChange(name)} />
  }

  /**
   * A link field was a bare text box, which meant knowing that your own shop
   * is the string "/shop" and that a product is "/products/" and then a slug.
   * The picker lists what the site actually has, and still takes anything
   * typed.
   */
  if (kind === "url") {
    return <LinkFieldEditor value={typeof raw === "string" ? raw : ""} onChange={onChange} placeholder={field.placeholder} />
  }

  /**
   * ═══════════════════════════════════════════════════════════════════════
   *  A GRADIENT IS NOT A STRING TO TYPE
   * ═══════════════════════════════════════════════════════════════════════
   * There is no `gradient` kind in the schema, so every gradient setting a
   * theme declares arrives here as text — and what a creator gets is
   *
   *     linear-gradient(135deg, #667eea 0%, #764ba…
   *
   * clipped by the width of the field, which is a thing you can only edit if
   * you already know the syntax. The editor for it has existed since the
   * colour schemes were built; it was only ever wired to the scheme panel.
   *
   * Matched on the field's own name rather than on its value, so an empty
   * gradient setting gets the editor too — otherwise the one case where it
   * is needed most, nothing set yet, is the one case that gets the box.
   */
  if (kind === "text" && /gradient/i.test(String(field.id ?? "") + " " + String(field.label ?? ""))) {
    return (
      <GradientEditor
        value={typeof raw === "string" ? raw : ""}
        onChange={(css) => onChange(css)}
      />
    )
  }

  if (kind === "text") {
    return <EchoTextInput value={typeof raw === "string" ? raw : ""} onChange={onChange} placeholder={field.placeholder ?? ""} />
  }

  /**
   * A RICHTEXT FIELD IS WRITTEN IN, NOT TYPED AS MARKUP.
   *
   * Both of these used to be the same fixed-height textarea, so the body of a
   * policy page read `<p><em>Last updated…</em></p>` in a box four lines
   * tall. Now the one that holds HTML gets an editor, and the one that holds
   * plain text gets a box the size of what is in it.
   */
  if (kind === "richtext") {
    return (
      <RichTextField
        value={typeof raw === "string" ? raw : ""}
        onChange={onChange}
        placeholder={field.placeholder ?? "Write something"}
      />
    )
  }

  if (kind === "textarea") {
    return (
      <AutoTextarea
        value={typeof raw === "string" ? raw : ""}
        onChange={onChange}
        placeholder={field.placeholder ?? ""}
      />
    )
  }

  if (kind === "color") {
    /*
      THE BUILDER'S OWN PICKER, NOT THE BROWSER'S.

      This was a native `<input type="color">` in a 36px box with the swatch
      blown up past its edges by `-inset-1`. Chrome draws that control as a
      colour band with white under it and macOS opens the system colour
      panel on top of the app — which is the "old school" strip in the
      report, and the one control in the whole config sidebar that did not
      look like the rest of it.

      ColorField is what every other colour in this product opens: the
      builder's saturation box, hue slider, hex field and the page's own
      colours, in the flow, under its own row. It carries its own label, so
      the call sites below do not add one for a colour.
    */
    return (
      <ColorField
        label={field.label}
        value={typeof raw === "string" ? raw : ""}
        fallback={typeof field.default === "string" ? field.default : "#000000"}
        onChange={onChange}
      />
    )
  }

  if (kind === "select") {
    return <EchoSelect value={typeof raw === "string" ? raw : String(field.default ?? "")} onChange={onChange} options={field.options ?? []} label={field.label} />
  }

  if (kind === "toggle" || kind === "checkbox") {
    return <EchoSwitch checked={typeof raw === "boolean" ? raw : !!field.default} onChange={onChange} />
  }

  if (kind === "range") {
    /* Shown inside the range the schema has now; the stored value is left until the slider is moved (lib/storelib-theme/theme-config.ts, shownValue). */
    const num = clampTo(typeof raw === "number" ? raw : Number(field.default ?? 0), field.min ?? 0, field.max ?? 100)
    return (
      <SliderNumberControl
        value={num}
        onChange={onChange}
        min={field.min ?? 0}
        max={field.max ?? 100}
        step={field.step ?? 1}
        unit={field.unit ?? ""}
      />
    )
  }

  if (kind === "number") {
    return (
      <input
        type="number"
        className="w-full h-8 px-2.5 text-[13px] border border-border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-neutral-900/10 focus:border-neutral-400 transition-colors"
        min={field.min}
        max={field.max}
        step={field.step ?? 1}
        value={typeof raw === "number" ? raw : Number(field.default ?? 0)}
        onChange={e => onChange(Number(e.target.value))}
      />
    )
  }

  if (kind === "image_picker") {
    return (
      <WbImagePicker
        value={typeof raw === "string" ? raw : undefined}
        onChange={url => onChange(url ?? "")}
        aspectRatio="video"
        folder="sections"
        layout="row"
      />
    )
  }

  if (kind === "header") {
    return (
      <div className="pt-3 pb-1 border-t border-border mt-2">
        <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest">{field.label}</span>
        {field.info && <p className="text-[11px] text-muted-foreground mt-0.5">{field.info}</p>}
      </div>
    )
  }

  if (kind === "paragraph") {
    return (
      <p className="text-xs text-muted-foreground leading-relaxed">{field.info ?? field.label}</p>
    )
  }

  if (kind === "font_picker") {
    return (
      <select
        className="w-full h-8 px-2.5 text-[13px] border border-border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-neutral-900/10 focus:border-neutral-400 appearance-none cursor-pointer transition-colors"
        value={typeof raw === "string" ? raw : String(field.default ?? "")}
        onChange={e => onChange(e.target.value)}
        style={{ fontFamily: typeof raw === "string" ? raw : String(field.default ?? "") }}
      >
        {(field.options ?? [
          { label: "Inter", value: "Inter" },
          { label: "Poppins", value: "Poppins" },
          { label: "Playfair Display", value: "Playfair Display" },
          { label: "Merriweather", value: "Merriweather" },
          { label: "Raleway", value: "Raleway" },
          { label: "Montserrat", value: "Montserrat" },
          { label: "Lora", value: "Lora" },
          { label: "DM Sans", value: "DM Sans" },
          { label: "Space Grotesk", value: "Space Grotesk" },
        ]).map(opt => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
    )
  }

  if (kind === "divider") {
    return <hr className="border-0 border-t border-border my-1" />
  }

  if (kind === "color_scheme") {
    /* The theme's own schemes by their names, with Edit beside them (controls/color-scheme-control.tsx). */
    return <ColorSchemeControl value={typeof raw === "string" ? raw : ""} onChange={(v) => onChange(v)} />
  }

  /* Left, centre, right: three choices, so the segmented control every short select is (controls/choice-control.tsx). */
  if (kind === "alignment") {
    const current = typeof raw === "string" ? raw : "left"
    const options = field.options?.length ? field.options : [{ label: tt("Left"), value: "left" }, { label: tt("Center"), value: "center" }, { label: tt("Right"), value: "right" }]
    return <EchoSelect value={current} onChange={onChange} options={options} label={field.label} />
  }


  if (kind === "image_gallery") {
    const list = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : []
    /* The registry's ceiling for a gallery (lib/storelib-theme/controls/registry.ts), or the setting's own `max` under it. */
    const cap = Math.min(typeof field.max === "number" && field.max > 0 ? field.max : 60, 60)
    return (
      <div className="space-y-2">
        {list.map((url, i) => (
          <WbImagePicker
            key={`${i}-${url}`}
            value={url}
            onChange={next => onChange(next ? list.map((u, j) => (j === i ? next : u)) : list.filter((_, j) => j !== i))}
            aspectRatio="video"
            folder="sections"
            layout="row"
          />
        ))}
        {/* The add field takes several at once: ticked in Your files, or chosen or dropped together, up to the setting's `max`. */}
        <WbImagePicker
          value={undefined}
          onChange={next => { if (next) onChange([...list, next].slice(0, cap)) }}
          onAddMany={urls => onChange([...list, ...urls].slice(0, cap))}
          max={Math.max(0, cap - list.length)}
          aspectRatio="video"
          folder="sections"
          layout="row"
        />
      </div>
    )
  }

  /* A product is chosen in ProductPickerControl (controls/product-list-control.tsx), registered above. */
  if (kind === "page_picker") {
    const want = "page"
    const options = targets.filter(t => t.kind === want)
    /* An imported theme saves a page by its handle ("about"): it is the page at /pages/about. */
    const saved = typeof raw === "string" ? raw : ""
    const current = saved && !saved.startsWith("/") && options.some(t => t.href === `/pages/${saved}`) ? `/pages/${saved}` : saved
    return (
      <div className="relative">
        <select
          className={cn("w-full h-8 px-2.5 text-[13px] border border-border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-neutral-900/10 focus:border-neutral-300", "appearance-none pr-8")}
          value={current}
          onChange={e => onChange(e.target.value)}
        >
          <option value="">{options.length ? `Choose a ${want}` : `No ${want}s yet`}</option>
          {options.map(t => <option key={t.href} value={t.href}>{t.label}</option>)}
          {current && !options.some(t => t.href === current) && <option value={current}>{current}</option>}
        </select>
        <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
      </div>
    )
  }

  /* A radio setting follows the select's rule: buttons for one to three options, the dropdown past that (controls/choice-control.tsx). */
  if (kind === "radio") {
    return <EchoSelect value={typeof raw === "string" ? raw : String(field.default ?? "")} onChange={onChange} options={field.options ?? []} label={field.label} />
  }


  // Fallback
  return (
    <input
      type="text"
      className="w-full h-8 px-2.5 text-[13px] border border-border rounded-md bg-background"
      value={String(raw ?? "")}
      onChange={e => onChange(e.target.value)}
    />
  )
}

// ── Section icon map ─────────────────────────────────────────
/*
 * The per-section icon map lived here and is gone with the icons themselves.
 *
 * Forty-nine section types were mapped onto a couple of dozen lucide glyphs,
 * so the same picture stood for several different sections and none of them
 * was the thing it named. An icon that does not identify anything is
 * decoration in the one place a list has to be scannable — people read the
 * name.
 */


// ── Section Preview — renders the real section scaled down ───
/**
 * Long enough that a drag or a burst of typing settles into one write, short
 * enough that closing the tab a second later has already saved.
 */
const AUTOSAVE_DELAY_MS = 1_500

/* How long Going back stays over the canvas before the page goes: EXIT_MIN_MS, lib/website-builder/exit-hold.ts. */

/**
 * ===========================================================================
 *  THE THREE DEVICES
 * ===========================================================================
 * These widths are what the preview card is actually set to, and — since every
 * section became a container query (components/website-builder/sections/
 * SectionRenderer.tsx) — they are also the widths the sections THEMSELVES
 * measure. Pressing the phone button used to change the size of the card and
 * nothing inside it, because a `md:` class asks about the browser window.
 *
 * Real hardware, not round numbers: 390 is an iPhone 14/15, 834 an iPad in
 * portrait. A tablet is where a two-column layout usually decides whether it
 * survives, which is exactly why guessing at it from desktop and phone alone
 * did not work.
 *
 * Desktop has no fixed width on purpose. It is however wide the canvas is, so
 * what you see is a real width rather than a made-up one — and it grows when
 * you close the AI panel or the sidebar.
 */
/**
 * TWO, NOT THREE. Tablet was a third preview whose width nobody designs to:
 * a layout that works at 390 and at 1280 works at 834, and a breakpoint that
 * only exists in a preview is a breakpoint nobody tests against. It was a
 * choice the builder asked for and did nothing with.
 */
export type DeviceMode = "desktop" | "mobile"

/**
 * 390px — iPhone 14/15/16 and the Pro, the single most common width in the
 * wild, and narrow enough that anything which survives it survives an older
 * 375px phone too. The preview is worth nothing if it is not a real phone's
 * width.
 */
/** Full screen preview, remembered for the tab's session (see `fullScreen` in the editor). */
const FULL_SCREEN_KEY = "wb:full-screen"
/** The sidebar folding for full screen takes as long as every other switch of the canvas. */
const FULL_SCREEN_MS = CANVAS_SWITCH_MS

const DEVICE_WIDTH: Record<Exclude<DeviceMode, "desktop">, number> = {
  mobile: 390,
}

/** A thumbnail draws the theme's own file, never a creator's edit of it. */
const EMPTY_SOURCES: Record<string, string> = {}

/*
  THE SECTION LIBRARY moved to components/website-builder/editor/
  section-library.tsx: its previews, its cards, and the sheet and the dialog
  it opens in. It is imported above as SectionLibrary.
*/

// ── Professional Image Picker ────────────────────────────────
/*
  WbImagePicker moved to components/website-builder/editor/image-picker.tsx.
  It is imported above. The move is so scripts/check-image-picker.mjs mounts
  the same component the editor renders rather than a copy of it.
*/

/** A theme setting's text in another language, by the key the website lays over (lib/markets/translate.ts localizeTheme); the store's name is never translated. */
const themeTextKey = (id: string) => (id === "brand_name" ? null : `theme:${id}`)

/** Theme settings that are the same in every language (a toggle, a size, a font, a picture): drawn dimmed while another language is edited. */
function ThemeFieldShell({ field, children }: { field: SchemaField; children: ReactNode }) {
  const shared = !isWordsField(field) && field.type !== "color" && field.type !== "header" && field.type !== "paragraph" && field.type !== "menus"
  return (
    <div>
      <SharedInAllLanguages when={shared}>{children}</SharedInAllLanguages>
    </div>
  )
}

/** Branding's fields the group's own list draws after BrandingTabPanel, so they are not drawn twice. */
const BRANDING_WORDS_ELSEWHERE = new Set(["brand_headline", "brand_description"])

/**
 * Branding's words (its tagline, and where the panel has no list of its own
 * its headline and description) while another language is edited:
 * BrandingTabPanel draws the website's own and is dimmed then.
 */
function BrandingWords({ fields, settings, skip }: { fields: SchemaField[]; settings: Record<string, unknown>; skip: Set<string> | null }) {
  const translating = useTranslationEditing()
  if (!translating) return null
  const words = fields.filter((f) => isWordsField(f) && f.id !== "brand_name" && !skip?.has(f.id))
  if (words.length === 0) return null
  return (
    <div className="space-y-4" data-branding-words="">
      {words.map((field) => (
        <FieldEditor key={field.id} label={fieldCarriesOwnLabel(field) ? undefined : field.label} field={field} value={settings[field.id] ?? field.default} onChange={() => undefined} />
      ))}
    </div>
  )
}

// ── Branding Tab Panel — logo/favicon/tagline with header sync ──
/** The branding group's fields BrandingTabPanel draws itself; the rest of the group is drawn as usual. */
const BRANDING_PANEL_FIELDS = new Set(["brand_name", "logo_url", "logo_width", "favicon_url", "tagline"])
function BrandingTabPanel({
  settingsDraft,
  updateSetting,
}: {
  settingsDraft: ThemeSettingsValues
  updateSetting: (key: string, value: unknown) => void
}) {
  const hasLogo = typeof settingsDraft.logo_url === "string" && settingsDraft.logo_url
  const hasMobileLogo = typeof settingsDraft.mobile_logo_url === "string" && !!settingsDraft.mobile_logo_url
  const useMobileLogo = !!settingsDraft.use_mobile_logo
  return (
    <div className="space-y-5">
      {/* Store name */}
      <div>
        <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest mb-1.5 block">Store name</label>
        <input
          type="text"
          className="w-full h-8 px-2.5 text-[13px] border border-border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-neutral-900/10 focus:border-neutral-400 transition-colors"
          placeholder="My Store"
          value={typeof settingsDraft.brand_name === "string" ? settingsDraft.brand_name : ""}
          onChange={e => updateSetting("brand_name", e.target.value)}
        />
      </div>

      {/* Logo image — synced with header section */}
      <WbImagePicker
        label="LOGO IMAGE"
        value={typeof settingsDraft.logo_url === "string" ? settingsDraft.logo_url as string : undefined}
        onChange={url => updateSetting("logo_url", url ?? "")}
        aspectRatio="logo"
        folder="logos"
      />
      {hasLogo && (
        <WbSlider
          label="Logo height"
          value={settingsDraft.logo_width}
          onChange={v => updateSetting("logo_width", v)}
          min={24}
          max={120}
          step={2}
          unit="px"
          defaultValue={40}
        />
      )}

      {/* Mobile logo toggle */}
      <WbToggle
        label="Use different logo for mobile"
        value={useMobileLogo}
        onChange={v => updateSetting("use_mobile_logo", v)}
        info="Enable to show a smaller logo on phones."
      />
      {useMobileLogo && (
        <>
          <WbImagePicker
            label="MOBILE LOGO"
            value={typeof settingsDraft.mobile_logo_url === "string" ? settingsDraft.mobile_logo_url as string : undefined}
            onChange={url => updateSetting("mobile_logo_url", url ?? "")}
            aspectRatio="logo"
            folder="logos"
          />
          {hasMobileLogo && (
            <WbSlider
              label="Mobile logo height"
              value={settingsDraft.mobile_logo_width}
              onChange={v => updateSetting("mobile_logo_width", v)}
              min={20}
              max={80}
              step={2}
              unit="px"
              defaultValue={32}
            />
          )}
        </>
      )}

      {/* The favicon: the one value Website settings › General shows, read the same way (lib/website-builder/favicon-sync.ts). */}
      <WbImagePicker
        label="FAVICON"
        value={faviconOf(settingsDraft as Record<string, unknown>) || undefined}
        onChange={url => updateSetting("favicon_url", url ?? "")}
        aspectRatio="favicon"
        folder="logos"
      />
      <p className="text-[11px] text-muted-foreground flex items-start gap-1.5 -mt-2">
        <Info className="h-3 w-3 shrink-0 mt-0.5" />
        The favicon is the tiny icon shown in browser tabs. Use a square image (ideally 64×64 or larger).
      </p>

      {/* Tagline */}
      <div>
        <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest mb-1.5 block">Tagline</label>
        <input
          type="text"
          className="w-full h-8 px-2.5 text-[13px] border border-border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-neutral-900/10 focus:border-neutral-400 transition-colors"
          placeholder="Your trusted digital store"
          value={typeof settingsDraft.tagline === "string" ? settingsDraft.tagline : ""}
          onChange={e => updateSetting("tagline", e.target.value)}
        />
      </div>

      <p className="text-[11px] text-muted-foreground flex items-start gap-1.5">
        <Info className="h-3 w-3 shrink-0 mt-0.5" />
        Logo, mobile logo and heights are synced with the Header section. Changes here update the header everywhere.
      </p>
    </div>
  )
}

/*
  THE SECOND COLOUR PICKER IS GONE.

  `WbColorPicker` sat here with its own swatch row and a native
  `<input type="color">` behind a 40px chip. It had no call sites — nothing
  in the product rendered it — but it was the thing anyone grepping this
  file for a colour control would find first, and it hid a real one: the
  native input that hands the user to the operating system's colour panel.

  One colour control now, ColorField, reached through FieldEditor, the same
  picker the storefront dialogs open.
*/

// ── Professional Slider with value display ───────────────────
function WbSlider({
  label,
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  unit = "px",
  defaultValue = 0,
}: {
  label: string
  value: unknown
  onChange: (v: number) => void
  min?: number
  max?: number
  step?: number
  unit?: string
  defaultValue?: number
}) {
  /* A value from before the range moved is shown at its nearest end; what is stored stays until the slider is moved. */
  const num = clampTo(typeof value === "number" ? value : defaultValue, min, max)
  return (
    <div className="space-y-2">
      <p className="text-[13px] font-medium text-foreground">{label}</p>
      <SliderNumberControl
        value={num}
        onChange={onChange}
        min={min}
        max={max}
        step={step}
        unit={unit}
      />
    </div>
  )
}

// ── Professional Toggle Row ──────────────────────────────────
function WbToggle({
  label,
  value,
  onChange,
  info,
}: {
  label: string
  value: unknown
  onChange: (v: boolean) => void
  info?: string
}) {
  const checked = typeof value === "boolean" ? value : false
  return (
    <label className="flex items-center justify-between py-1.5 cursor-pointer select-none group">
      <div className="flex-1 min-w-0 pr-3">
        <p className="text-[13px] font-medium text-foreground transition-colors">{label}</p>
        {info && <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">{info}</p>}
      </div>
      <EchoSwitch checked={checked} onChange={onChange} />
    </label>
  )
}

// ── Professional Select dropdown ─────────────────────────────
function WbSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: unknown
  onChange: (v: string) => void
  options: { label: string; value: string }[]
}) {
  const selected = typeof value === "string" ? value : String(options[0]?.value ?? "")
  return (
    <div className="space-y-1.5">
      <p className="text-[13px] font-medium text-foreground">{label}</p>
      <EchoSelect value={selected} onChange={onChange} options={options} label={label} />
    </div>
  )
}

// ── Professional Radio Segment Control ───────────────────────
function WbRadioSegment({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: unknown
  onChange: (v: string) => void
  options: { label: string; value: string }[]
}) {
  /* The same control as every select: buttons for one to three options, the dropdown past that (controls/choice-control.tsx). */
  return (
    <div className="space-y-1.5">
      <p className="text-[13px] font-medium text-foreground">{label}</p>
      <EchoSelect value={typeof value === "string" ? value : String(options[0]?.value ?? "")} onChange={onChange} options={options} label={label} />
    </div>
  )
}

// ── Mobile header layout preview thumbnails (shared) ────────
const MOBILE_LAYOUT_PREVIEW_NODE = (id: string): React.ReactNode => {
  const burger = (
    <div className="flex flex-col gap-[2px]">
      <div className="h-[2px] w-3 bg-gray-800 rounded-full" />
      <div className="h-[2px] w-3 bg-gray-800 rounded-full" />
      <div className="h-[2px] w-3 bg-gray-800 rounded-full" />
    </div>
  )
  const logo = <div className="h-3 w-8 bg-gray-800 rounded-sm" />
  const dot = <div className="h-2 w-2 bg-gray-800 rounded-full" />
  if (id === "logo_left_hamburger_right") {
    return (
      <div className="flex items-center justify-between w-full h-full px-4">
        {logo}
        <div className="flex items-center gap-2">{dot}{burger}</div>
      </div>
    )
  }
  if (id === "hamburger_left_logo_left") {
    return (
      <div className="flex items-center w-full h-full px-4 gap-2">
        {burger}
        {logo}
        <div className="flex-1" />
        {dot}
      </div>
    )
  }
  // logo_center_hamburger_left (default)
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center w-full h-full px-4">
      <div className="flex items-center justify-start">{burger}</div>
      <div className="flex items-center justify-center">{logo}</div>
      <div className="flex items-center justify-end">{dot}</div>
    </div>
  )
}

// ── Header Section Settings Panel ────────────────────────────
function HeaderSectionSettings({
  section,
  schema,
  onBack,
  onUpdateSetting,
  onPickMenu,
  theme,
  onEditScheme,
}: {
  section: SectionInstance
  schema: any
  onBack: () => void
  onUpdateSetting: (key: string, value: unknown) => void
  /** Which menu the header shows; picking the Main menu moves the header's links into it (main-menu.ts). */
  onPickMenu: (handle: string) => void
  theme: ThemeSettingsValues
  onEditScheme: (schemeKey?: string) => void
}) {
  const [activeTab, setActiveTab] = useState<string | null>(null)
  const s = section.settings

  const tabs = [
    { id: "logo", label: "Store Logo" },
    { id: "nav", label: "Menu" },
    { id: "header", label: "Header Settings" },
  ]

  const [layoutPickerOpen, setLayoutPickerOpen] = useState(false)
  const [mobileLayoutPickerOpen, setMobileLayoutPickerOpen] = useState(false)

  // ── Sub-panel content ──────────────────────────────────────
  const renderSubPanel = (tabId: string) => {
    switch (tabId) {
      case "logo":
        return (
          <div className="space-y-5">
            {/* Logo image picker */}
            <WbImagePicker
              label="LOGO IMAGE"
              value={typeof s.logo_url === "string" ? s.logo_url : undefined}
              onChange={url => onUpdateSetting("logo_url", url ?? "")}
              aspectRatio="logo"
              folder="logos"
            />

            {/* Logo shows: lib/website-builder/header-settings.ts (logoParts). */}
            <WbSelect
              label="Logo shows"
              value={typeof s.logo_mode === "string" ? s.logo_mode : (typeof s.logo_url === "string" && s.logo_url ? "image" : "text")}
              onChange={v => onUpdateSetting("logo_mode", v)}
              options={[
                { label: "Image", value: "image" },
                { label: "Text", value: "text" },
                { label: "Image and text", value: "image_text" },
              ]}
            />
            {(s.logo_mode === "text" || s.logo_mode === "image_text" || !(typeof s.logo_url === "string" && s.logo_url)) && (
              <div className="space-y-1.5">
                <p className="text-[13px] font-medium text-foreground">Name</p>
                <input
                  type="text"
                  className="w-full h-8 px-2.5 text-[13px] border border-border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-neutral-900/10 focus:border-neutral-400 transition-colors"
                  placeholder={typeof theme.brand_name === "string" && theme.brand_name ? theme.brand_name : "My Store"}
                  value={typeof s.logo_text === "string" ? s.logo_text : ""}
                  onChange={e => onUpdateSetting("logo_text", e.target.value)}
                />
              </div>
            )}

            {/* Logo height slider */}
            {typeof s.logo_url === "string" && s.logo_url && (
              <WbSlider
                label="Logo height"
                value={s.logo_height}
                onChange={v => onUpdateSetting("logo_height", v)}
                min={24}
                max={120}
                step={2}
                unit="px"
                /* What the header draws when none is set (HeaderSection),
                   so the slider never shows one height while the logo is
                   another. It said 40 over a 64px logo. */
                defaultValue={64}
              />
            )}

            {/* Custom logo horizontal position — desktop (clean inline) */}
            <WbToggle
              label="Custom logo horizontal position"
              value={s.logo_horizontal_offset_enabled}
              onChange={v => onUpdateSetting("logo_horizontal_offset_enabled", v)}
              info="Nudge the logo left or right inside the header."
            />
            {!!s.logo_horizontal_offset_enabled && (
              <WbSlider
                label="Horizontal offset"
                value={s.logo_horizontal_offset_px}
                onChange={v => onUpdateSetting("logo_horizontal_offset_px", v)}
                min={-120}
                max={120}
                step={1}
                unit="px"
                defaultValue={0}
              />
            )}

            {/* Mobile logo — always visible picker (no toggle). If the user
                uploads an image here it's automatically used for mobile
                devices; if left empty the main LOGO IMAGE is reused. */}
            <WbImagePicker
              label="MOBILE LOGO IMAGE"
              value={typeof s.mobile_logo_url === "string" ? s.mobile_logo_url : undefined}
              onChange={url => {
                onUpdateSetting("mobile_logo_url", url ?? "")
                // Auto-flip the legacy flag so the renderer picks up the
                // new image without requiring an explicit toggle.
                onUpdateSetting("use_mobile_logo", !!url)
              }}
              aspectRatio="logo"
              folder="logos"
            />
            {/* The phone's own logo height, for whichever logo it is: see HeaderSection. */}
            {((typeof s.mobile_logo_url === "string" && s.mobile_logo_url) || (typeof s.logo_url === "string" && s.logo_url)) && (
              <WbSlider
                label="Logo height on phones"
                value={s.mobile_logo_height}
                onChange={v => onUpdateSetting("mobile_logo_height", v)}
                min={20}
                max={80}
                step={2}
                unit="px"
                defaultValue={typeof s.mobile_logo_url === "string" && s.mobile_logo_url ? 32 : Math.min(80, Math.max(20, Number(s.logo_height) || 64))}
              />
            )}

            {/* Custom logo horizontal position — mobile (clean inline) */}
            <WbToggle
              label="Custom mobile logo horizontal position"
              value={s.mobile_logo_horizontal_offset_enabled}
              onChange={v => onUpdateSetting("mobile_logo_horizontal_offset_enabled", v)}
              info="Nudge the mobile logo left or right inside the header."
            />
            {!!s.mobile_logo_horizontal_offset_enabled && (
              <WbSlider
                label="Mobile horizontal offset"
                value={s.mobile_logo_horizontal_offset_px}
                onChange={v => onUpdateSetting("mobile_logo_horizontal_offset_px", v)}
                min={-80}
                max={80}
                step={1}
                unit="px"
                defaultValue={0}
              />
            )}
          </div>
        )

      case "nav": {
        /* Shopify's header: it shows a menu, and the menu is edited in Menus (lib/website-builder/main-menu.ts). */
        return (
          <div className="space-y-1.5" data-header-menu="">
            <span className="block text-xs font-medium text-muted-foreground">Menu</span>
            <MenuPickerControl
              label="Menu"
              value={typeof s.menu === "string" ? s.menu : ""}
              noneLabel={null}
              onChange={v => onPickMenu(v)}
            />
          </div>
        )
      }

      case "header": {
        const currentLayout = (typeof s.header_layout === "string" ? s.header_layout : "logo_left_nav_right")
        const colorSchemes: { id: string; label: string; bg: string; text: string }[] = [
          { id: "white",     label: "White",     bg: "#ffffff", text: "#0f172a" },
          { id: "light",     label: "Light",     bg: "#f1f5f9", text: "#0f172a" },
          { id: "dark",      label: "Dark",      bg: "#1f2937", text: "#ffffff" },
          { id: "black",     label: "Black",     bg: "#000000", text: "#ffffff" },
          { id: "highlight", label: "Highlight", bg: "#6366f1", text: "#ffffff" },
        ]
        const layoutOptions: { id: string; label: string; preview: React.ReactNode }[] = [
          {
            id: "logo_left_nav_right",
            label: "Logo left · Nav + icons right",
            preview: (
              <div className="flex items-center justify-between w-full h-full px-3">
                <div className="h-3 w-10 bg-gray-700 rounded-sm" />
                <div className="flex items-center gap-1.5">
                  <div className="h-1.5 w-4 bg-gray-500 rounded-full" />
                  <div className="h-1.5 w-4 bg-gray-500 rounded-full" />
                  <div className="h-1.5 w-4 bg-gray-500 rounded-full" />
                  <div className="h-2 w-2 bg-gray-700 rounded-full ml-1" />
                </div>
              </div>
            ),
          },
          {
            id: "logo_left_nav_inline",
            label: "Logo left · Nav inline · Icons right",
            preview: (
              <div className="flex items-center w-full h-full px-3 gap-3">
                <div className="h-3 w-8 bg-gray-700 rounded-sm" />
                <div className="h-1.5 w-4 bg-gray-500 rounded-full" />
                <div className="h-1.5 w-4 bg-gray-500 rounded-full" />
                <div className="h-1.5 w-4 bg-gray-500 rounded-full" />
                <div className="flex-1" />
                <div className="h-2 w-2 bg-gray-700 rounded-full" />
              </div>
            ),
          },
          {
            id: "logo_left_nav_center",
            label: "Logo left · Nav centered · Icons right",
            preview: (
              <div className="flex items-center justify-between w-full h-full px-3">
                <div className="h-3 w-8 bg-gray-700 rounded-sm" />
                <div className="flex items-center gap-1.5">
                  <div className="h-1.5 w-4 bg-gray-500 rounded-full" />
                  <div className="h-1.5 w-4 bg-gray-500 rounded-full" />
                  <div className="h-1.5 w-4 bg-gray-500 rounded-full" />
                </div>
                <div className="h-2 w-2 bg-gray-700 rounded-full" />
              </div>
            ),
          },
          {
            id: "nav_left_logo_center",
            label: "Nav left · Logo centered · Icons right",
            preview: (
              <div className="flex items-center justify-between w-full h-full px-3">
                <div className="flex items-center gap-1.5">
                  <div className="h-1.5 w-4 bg-gray-500 rounded-full" />
                  <div className="h-1.5 w-4 bg-gray-500 rounded-full" />
                </div>
                <div className="h-3 w-8 bg-gray-700 rounded-sm" />
                <div className="h-2 w-2 bg-gray-700 rounded-full" />
              </div>
            ),
          },
          {
            id: "logo_center_nav_below",
            label: "Logo centered · Nav below",
            preview: (
              <div className="flex flex-col items-center justify-center gap-1 w-full h-full px-3">
                <div className="h-3 w-10 bg-gray-700 rounded-sm" />
                <div className="flex items-center gap-1.5">
                  <div className="h-1.5 w-4 bg-gray-500 rounded-full" />
                  <div className="h-1.5 w-4 bg-gray-500 rounded-full" />
                  <div className="h-1.5 w-4 bg-gray-500 rounded-full" />
                </div>
              </div>
            ),
          },
        ]
        const currentLayoutMeta = layoutOptions.find(l => l.id === currentLayout) ?? layoutOptions[0]

        const currentMobileLayout = (typeof s.mobile_header_layout === "string" ? s.mobile_header_layout : "logo_center_hamburger_left")
        const currentMobileLayoutLabel =
          currentMobileLayout === "hamburger_left_logo_left" ? "Hamburger left · Logo left"
          : "Logo centered · Hamburger left"
        const mobilePreviewSummary = MOBILE_LAYOUT_PREVIEW_NODE(currentMobileLayout)
        const showCta = s.show_cta_button !== false
        // Border & shadow — preserve legacy `show_border` default (true) so a
        // pre-existing store that never saved `show_bottom_border` keeps
        // showing its border after the upgrade.
        const bottomBorderEnabled = typeof s.show_bottom_border === "boolean"
          ? s.show_bottom_border
          : (typeof s.show_border === "boolean" ? s.show_border : true)
        const borderStyleValue = typeof s.border_style === "string" ? s.border_style : "solid"
        const borderVisibilityValue = typeof s.border_visibility === "string" ? s.border_visibility : "all"
        const depthShadowEnabled = s.header_depth_shadow !== false
        /* The placeholder and the behaviour describe the search icon, so
           they are not offered while it is off. */
        const showSearchIcon = headerIconOn(s.show_search_icon, s.show_search)
        return (
          <div className="space-y-6">
            {/* ── 1. Header layout (desktop) ── */}
            <div className="space-y-2">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest">Header layout (desktop)</p>
              <button
                type="button"
                onClick={() => setLayoutPickerOpen(true)}
                className="w-full group border border-border rounded-xl bg-background hover:border-foreground/30 transition-colors overflow-hidden"
              >
                <div className="h-14 bg-muted/30 border-b border-border">
                  {currentLayoutMeta.preview}
                </div>
                <div className="flex items-center justify-between px-3 py-2.5 text-left">
                  <span className="text-xs font-medium text-foreground">{currentLayoutMeta.label}</span>
                  <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                </div>
              </button>
              {/* Links in the row, or a menu button and a drawer: lib/website-builder/header-settings.ts. */}
              <WbSelect
                label="Menu on larger screens"
                value={typeof s.desktop_menu === "string" ? s.desktop_menu : "inline"}
                onChange={v => onUpdateSetting("desktop_menu", v)}
                options={[
                  { label: "Links in the header", value: "inline" },
                  { label: "Menu button, drawer from the left", value: "drawer_left" },
                  { label: "Menu button, drawer from the right", value: "drawer_right" },
                  { label: "Menu button, drops down from the top", value: "drawer_top" },
                ]}
              />
            </div>

            {/* ── 2. Header layout (mobile) ── */}
            <div className="space-y-2">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest">Header layout (mobile)</p>
              <button
                type="button"
                onClick={() => setMobileLayoutPickerOpen(true)}
                className="w-full group border border-border rounded-xl bg-background hover:border-foreground/30 transition-colors overflow-hidden"
              >
                <div className="h-14 bg-muted/30 border-b border-border">
                  {mobilePreviewSummary}
                </div>
                <div className="flex items-center justify-between px-3 py-2.5 text-left">
                  <span className="text-xs font-medium text-foreground">{currentMobileLayoutLabel}</span>
                  <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                </div>
              </button>
              {/* Where the phone's menu comes from: lib/website-builder/header-settings.ts. */}
              <WbSelect
                label="Menu on phones"
                value={typeof s.mobile_menu_style === "string" ? s.mobile_menu_style : "left"}
                onChange={v => onUpdateSetting("mobile_menu_style", v)}
                options={[
                  { label: "Slides in from the left", value: "left" },
                  { label: "Slides in from the right", value: "right" },
                  { label: "Drops down from the top", value: "top" },
                  { label: "Covers the screen", value: "full" },
                ]}
              />
            </div>

            <div className="h-px bg-border" />

            {/* ── 3. Colors ──
                Moved above Width & spacing so the section that "sets the
                tone" of the header (scheme + hover style) sits right next to
                the layout pickers — matches the visual priority ordering the
                user asked for in the sidebar. */}
            <div className="space-y-3">
              <SectionDesignPanel
                compact
                section={section}
                schema={{ ...(schema ?? {}), supports_typography_overrides: false }}
                theme={theme}
                onUpdateSetting={onUpdateSetting}
                onEditScheme={onEditScheme}
              />
              <div className="space-y-1.5">
                <label className="text-[13px] font-medium text-foreground block">Menu link hover style</label>
                <div className="relative">
                  <select
                    className="w-full h-8 px-2.5 pr-8 text-[13px] border border-border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-neutral-900/10 focus:border-neutral-400 appearance-none cursor-pointer transition-colors"
                    value={typeof s.menu_link_hover_style === "string" ? s.menu_link_hover_style : "inherit"}
                    onChange={e => onUpdateSetting("menu_link_hover_style", e.target.value)}
                  >
                    <option value="inherit">Inherit (theme default)</option>
                    <option value="none">None</option>
                    <option value="underline">Underline</option>
                    <option value="underline_reverse">Underline (reverse)</option>
                    <option value="fade_siblings">Fade siblings</option>
                  </select>
                  <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                </div>
                <p className="text-[11px] text-muted-foreground leading-snug">
                  Controls how desktop menu links react when hovered.
                </p>
              </div>
            </div>

            <div className="h-px bg-border" />

            {/* ── 4. Width & spacing ── */}
            <div className="space-y-4">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest">Width &amp; spacing</p>
              {/* Header width — controls the maximum width of the header
                  content on desktop / large screens. Narrow/Medium/Wide map
                  to 960/1140/1280px caps; Full is edge-to-edge. */}
              <div className="space-y-1.5">
                <label className="text-[13px] font-medium text-foreground block">Header width</label>
                <div className="relative">
                  <select
                    className="w-full h-8 px-2.5 pr-8 text-[13px] border border-border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-neutral-900/10 focus:border-neutral-400 appearance-none cursor-pointer transition-colors"
                    value={typeof s.header_width === "string" ? s.header_width : "wide"}
                    onChange={e => onUpdateSetting("header_width", e.target.value)}
                  >
                    <option value="narrow">Narrow (960px)</option>
                    <option value="medium">Medium (1140px)</option>
                    <option value="wide">Wide (1280px)</option>
                    <option value="full">Full width</option>
                  </select>
                  <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                </div>
                <p className="text-[11px] text-muted-foreground leading-snug">
                  Controls the maximum width of the header on desktop (large) screens.
                </p>
              </div>
              {/*
                PIXELS, ONE NUMBER PER DEVICE. These were `vw`, which is a
                different amount on every screen and, inside the editor, is
                measured against the browser rather than the canvas — so the
                slider was never what the phone preview showed, and the phone
                preview was never what the phone showed. See
                lib/website-builder/header-spacing.ts.
              */}
              <WbSlider
                label="Vertical padding, desktop"
                value={headerPad(s.vertical_padding, s.vertical_padding_vw, "desktop")}
                onChange={v => onUpdateSetting("vertical_padding", {
                  desktop: v,
                  tablet: headerPad(s.vertical_padding, s.vertical_padding_vw, "tablet"),
                  mobile: headerPad(s.vertical_padding, s.vertical_padding_vw, "mobile"),
                })}
                min={0}
                max={64}
                step={1}
                unit="px"
                defaultValue={16}
              />
              <WbSlider
                label="Vertical padding, phone"
                value={headerPad(s.vertical_padding, s.vertical_padding_vw, "mobile")}
                onChange={v => onUpdateSetting("vertical_padding", {
                  desktop: headerPad(s.vertical_padding, s.vertical_padding_vw, "desktop"),
                  tablet: headerPad(s.vertical_padding, s.vertical_padding_vw, "tablet"),
                  mobile: v,
                })}
                min={0}
                max={64}
                step={1}
                unit="px"
                defaultValue={12}
              />
              <WbSlider
                label="Space between menu links"
                value={headerGap(s.link_spacing, s.link_spacing_vw)}
                onChange={v => onUpdateSetting("link_spacing", v)}
                min={4}
                max={64}
                step={1}
                unit="px"
                defaultValue={18}
              />
            </div>

            <div className="h-px bg-border" />

            {/* ── 4. Sticky behaviour ── */}
            <div className="space-y-3">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest">Sticky behaviour</p>
              <WbToggle
                label="Enable sticky header"
                value={!!s.header_sticky_enabled && !s.header_sticky_on_scroll_up}
                onChange={v => {
                  if (v) {
                    onUpdateSetting("header_sticky_enabled", true)
                    onUpdateSetting("header_sticky_on_scroll_up", false)
                  } else {
                    onUpdateSetting("header_sticky_enabled", false)
                  }
                }}
                info="Keep the header pinned to the top as the visitor scrolls."
              />
              <WbToggle
                label="Sticky header on scroll up"
                value={!!s.header_sticky_on_scroll_up}
                onChange={v => {
                  if (v) {
                    onUpdateSetting("header_sticky_enabled", true)
                    onUpdateSetting("header_sticky_on_scroll_up", true)
                  } else {
                    onUpdateSetting("header_sticky_on_scroll_up", false)
                  }
                }}
                info="Only reveal the header when scrolling up. Hides on scroll down."
              />
              <WbToggle
                label="Make header transparent"
                value={s.header_transparent}
                onChange={v => onUpdateSetting("header_transparent", v)}
              />
              {!!s.header_transparent && (
                <WbSelect
                  label="Transparent on"
                  value={typeof s.header_transparent_scope === "string" ? s.header_transparent_scope : "all"}
                  onChange={v => onUpdateSetting("header_transparent_scope", v)}
                  options={[
                    { label: "Every page", value: "all" },
                    { label: "The home page only", value: "home" },
                  ]}
                />
              )}
            </div>

            <div className="h-px bg-border" />

            {/* ── 5. Border & shadow ──
                Three controls for the bottom edge of the header:
                  • toggle: is a bottom border drawn at all?
                  • radio:  solid (uses inset_border) vs subtle (50% alpha)
                  • select: where does it show (all / home only / inner only / none)
                Plus a separate toggle for the smooth depth shadow under the
                header (default ON — matches the "lifted off the page" feel). */}
            <div className="space-y-3">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest">Border &amp; shadow</p>
              <WbToggle
                label="Show bottom border"
                value={bottomBorderEnabled}
                onChange={v => onUpdateSetting("show_bottom_border", v)}
                info="Shows a 1px line at the bottom of the header to visually separate it from the page content."
              />
              {bottomBorderEnabled && (
                <>
                  <WbRadioSegment
                    label="Border style"
                    value={borderStyleValue}
                    onChange={v => onUpdateSetting("border_style", v)}
                    options={[
                      { label: "Solid",  value: "solid" },
                      { label: "Subtle", value: "subtle" },
                    ]}
                  />
                  <div className="space-y-1.5">
                    <label className="text-[13px] font-medium text-foreground block">Show border on</label>
                    <div className="relative">
                      <select
                        className="w-full h-8 px-2.5 pr-8 text-[13px] border border-border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-neutral-900/10 focus:border-neutral-400 appearance-none cursor-pointer transition-colors"
                        value={borderVisibilityValue}
                        onChange={e => onUpdateSetting("border_visibility", e.target.value)}
                      >
                        <option value="all">All pages</option>
                        <option value="home_only">Homepage only</option>
                        <option value="inner_only">Inner pages only</option>
                        <option value="none">None</option>
                      </select>
                      <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                    </div>
                  </div>
                </>
              )}
              <WbToggle
                label="Subtle depth shadow"
                value={depthShadowEnabled}
                onChange={v => onUpdateSetting("header_depth_shadow", v)}
                info="Adds a soft shadow underneath the header so it feels gently lifted off the page."
              />
            </div>

            <div className="h-px bg-border" />

            {/* ── 7. Header elements ── */}
            <div className="space-y-3">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest">Header elements</p>
              {/*
                ═══════════════════════════════════════════════════════════
                 THESE WROTE KEYS THE HEADER DOES NOT READ
                ═══════════════════════════════════════════════════════════
                Search wrote `show_search` and the cart wrote `show_cart`;
                the header reads `show_search_icon` and `show_cart_icon`,
                which is what the section's schema declares. So turning
                either off changed a setting nothing looks at, and the icon
                stayed in the header. Two of the four toggles in this group
                did nothing at all.

                And all four SHOWED the wrong state. `value={s.show_x}` is
                undefined on a header that has never been touched, which a
                toggle draws as off, while the icon it describes was on:
                every one of them started by contradicting the header beside
                it. The default is on, so that is what they read now.

                `headerIconOn` keeps the old key as the fallback, so a
                creator who turned search off under the name that used to be
                written finds it still off rather than back.
              */}
              {/* The two below belong to the icon, so they go when it does. */}
              <WbToggle
                label="Show search icon"
                value={headerIconOn(s.show_search_icon, s.show_search)}
                onChange={v => onUpdateSetting("show_search_icon", v)}
                info="On a phone it sits in the header beside the cart, and as a row in the menu."
              />
              {showSearchIcon && (
                <>
                  {/* Three choices: buttons when their words fit, the dropdown when they do not (controls/choice-control.tsx). */}
                  <WbSelect
                    label="When search is clicked"
                    value={typeof s.search_behaviour === "string" ? s.search_behaviour : "header"}
                    onChange={v => onUpdateSetting("search_behaviour", v)}
                    options={[
                      { label: "Open it in the header", value: "header" },
                      { label: "Open a search window", value: "modal" },
                      { label: "Go to the search page", value: "page" },
                    ]}
                  />
                  <div className="space-y-1.5">
                    <p className="text-sm font-medium text-foreground">Search placeholder</p>
                    <input
                      type="text"
                      className="w-full h-8 px-2.5 text-[13px] border border-border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-neutral-900/10 focus:border-neutral-400 transition-colors"
                      placeholder="Search"
                      value={typeof s.search_placeholder === "string" ? s.search_placeholder : ""}
                      onChange={e => onUpdateSetting("search_placeholder", e.target.value)}
                    />
                  </div>
                </>
              )}
              <WbToggle
                label="Show account icon"
                value={headerIconOn(s.show_account_icon)}
                onChange={v => onUpdateSetting("show_account_icon", v)}
                info="Desktop header icon, and Account and Create account in the menu on mobile."
              />
              <WbToggle
                label="Show wishlist icon"
                value={headerIconOn(s.show_wishlist_icon)}
                onChange={v => onUpdateSetting("show_wishlist_icon", v)}
                info="Desktop header only. Also appears in the mobile sidebar footer."
              />
              <WbToggle
                label="Show cart icon"
                value={headerIconOn(s.show_cart_icon, s.show_cart)}
                onChange={v => onUpdateSetting("show_cart_icon", v)}
                info="The bag and its drawer, on a phone as well as a desktop."
              />
            </div>

            <div className="h-px bg-border" />

            {/* ── 8. Call to action button (consolidated from former Button tab) ──
                Toggle gates the button visibility on the live header. The URL
                picker is the same component used by nav links, so users get
                the same Pages/Products/Categories dropdown experience. */}
            <div className="space-y-3">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest">Call to action button</p>
              <WbToggle
                label="Show call to action button"
                value={s.show_cta_button !== false}
                onChange={v => onUpdateSetting("show_cta_button", v)}
              />
              {showCta && (
                <>
                  <div className="space-y-1.5">
                    <p className="text-sm font-medium text-foreground">Button text</p>
                    <input
                      type="text"
                      className="w-full h-8 px-2.5 text-[13px] border border-border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-neutral-900/10 focus:border-neutral-400 transition-colors"
                      placeholder="Shop Now"
                      value={typeof s.cta_text === "string" ? s.cta_text : ""}
                      onChange={e => onUpdateSetting("cta_text", e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <p className="text-sm font-medium text-foreground">Button URL</p>
                    <LinkFieldEditor
                      value={typeof s.cta_url === "string" ? s.cta_url : ""}
                      onChange={val => onUpdateSetting("cta_url", val)}
                    />
                  </div>
                  {/*
                    THE BUTTON'S COLOURS, HERE, WHERE THE BUTTON IS. This said
                    the colours were "inherited from your theme's global button
                    settings", which was not true, and the only place they could
                    be changed was two unlabelled dots under Advanced colors.
                    These are the same colours, the header's own overrides of
                    its scheme, written through the same setOverride.
                  */}
                  <div className="rounded-lg border border-border px-3 pt-2.5 pb-1">
                    <ButtonColorGroup
                      group={BUTTON_COLOR_GROUPS[0]}
                      settings={s}
                      theme={theme}
                      onApply={(next) => {
                        for (const key of new Set([...Object.keys(s), ...Object.keys(next)])) {
                          if (JSON.stringify(s[key]) !== JSON.stringify(next[key])) onUpdateSetting(key, next[key])
                        }
                      }}
                    />
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-snug">
                    Shape and corners are set in Theme settings, Buttons.
                  </p>
                </>
              )}
            </div>

          </div>
        )
      }

      default:
        return null
    }
  }

  // ── Mobile layout picker sub-panel ─────────────────────────
  if (mobileLayoutPickerOpen) {
    const mobileLayoutOptions: { id: string; label: string }[] = [
      { id: "logo_center_hamburger_left", label: "Logo centered · Hamburger left" },
      { id: "hamburger_left_logo_left",   label: "Hamburger left · Logo left" },
    ]
    const currentMobileLayout = (typeof s.mobile_header_layout === "string" ? s.mobile_header_layout : "logo_center_hamburger_left")
    return (
      <div className="flex flex-col h-full">
        <PanelBack onBack={() => setMobileLayoutPickerOpen(false)}>
          <span className="text-[15px] font-semibold md:text-sm">Choose mobile header layout</span>
        </PanelBack>
        <div className="flex-1 overflow-y-auto wb-slim-scroll px-5 py-4 space-y-3">
          {mobileLayoutOptions.map(opt => {
            const active = currentMobileLayout === opt.id
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  onUpdateSetting("mobile_header_layout", opt.id)
                  setMobileLayoutPickerOpen(false)
                }}
                className={cn(
                  "w-full text-left border rounded-xl overflow-hidden bg-white transition-all",
                  active ? "border-neutral-900 ring-1 ring-neutral-900" : "border-border hover:border-neutral-300",
                )}
              >
                <div className="h-20 bg-gray-50 border-b border-border flex items-center">
                  {MOBILE_LAYOUT_PREVIEW_NODE(opt.id)}
                </div>
                <div className="px-3 py-2.5 flex items-center justify-between">
                  <span className="text-xs font-medium">{opt.label}</span>
                  {active && (
                    <span className="text-[10px] font-semibold text-[#7c3aed] uppercase tracking-wider">Selected</span>
                  )}
                </div>
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  // ── Layout picker sub-panel (inline, not modal) ────────────
  if (layoutPickerOpen) {
    // Re-use the same layoutOptions the "header" tab builds. We build
    // a minimal local set so this branch is independent — keeps the
    // rendering stable even if the "header" case wasn't mounted yet.
    const layoutOptions: { id: string; label: string }[] = [
      { id: "logo_left_nav_right",   label: "Logo left · Nav + icons right" },
      { id: "logo_left_nav_inline",  label: "Logo left · Nav inline · Icons right" },
      { id: "logo_left_nav_center",  label: "Logo left · Nav centered · Icons right" },
      { id: "nav_left_logo_center",  label: "Nav left · Logo centered · Icons right" },
      /* The header has always drawn this one; the picker never offered it. */
      { id: "logo_center_nav_below", label: "Logo centered · Nav below" },
    ]
    const currentLayout = (typeof s.header_layout === "string" ? s.header_layout : "logo_left_nav_right")
    const renderPreview = (id: string) => {
      switch (id) {
        case "logo_left_nav_right":
          return (
            <div className="flex items-center justify-between w-full h-full px-4">
              <div className="h-3 w-12 bg-gray-800 rounded-sm" />
              <div className="flex items-center gap-2">
                <div className="h-1.5 w-5 bg-gray-500 rounded-full" />
                <div className="h-1.5 w-5 bg-gray-500 rounded-full" />
                <div className="h-1.5 w-5 bg-gray-500 rounded-full" />
                <div className="h-2 w-2 bg-gray-800 rounded-full ml-1.5" />
                <div className="h-2 w-2 bg-gray-800 rounded-full" />
              </div>
            </div>
          )
        case "logo_left_nav_inline":
          return (
            <div className="flex items-center w-full h-full px-4 gap-3">
              <div className="h-3 w-10 bg-gray-800 rounded-sm" />
              <div className="h-1.5 w-5 bg-gray-500 rounded-full" />
              <div className="h-1.5 w-5 bg-gray-500 rounded-full" />
              <div className="h-1.5 w-5 bg-gray-500 rounded-full" />
              <div className="flex-1" />
              <div className="h-2 w-2 bg-gray-800 rounded-full" />
              <div className="h-2 w-2 bg-gray-800 rounded-full" />
            </div>
          )
        case "logo_left_nav_center":
          return (
            <div className="flex items-center justify-between w-full h-full px-4">
              <div className="h-3 w-10 bg-gray-800 rounded-sm" />
              <div className="flex items-center gap-2">
                <div className="h-1.5 w-5 bg-gray-500 rounded-full" />
                <div className="h-1.5 w-5 bg-gray-500 rounded-full" />
                <div className="h-1.5 w-5 bg-gray-500 rounded-full" />
              </div>
              <div className="h-2 w-2 bg-gray-800 rounded-full" />
            </div>
          )
        case "nav_left_logo_center":
          return (
            <div className="flex items-center justify-between w-full h-full px-4">
              <div className="flex items-center gap-2">
                <div className="h-1.5 w-5 bg-gray-500 rounded-full" />
                <div className="h-1.5 w-5 bg-gray-500 rounded-full" />
              </div>
              <div className="h-3 w-10 bg-gray-800 rounded-sm" />
              <div className="h-2 w-2 bg-gray-800 rounded-full" />
            </div>
          )
        case "logo_center_nav_below":
          return (
            <div className="flex flex-col items-center justify-center gap-1.5 w-full h-full px-4">
              <div className="h-3 w-12 bg-gray-800 rounded-sm" />
              <div className="flex items-center gap-2">
                <div className="h-1.5 w-5 bg-gray-500 rounded-full" />
                <div className="h-1.5 w-5 bg-gray-500 rounded-full" />
                <div className="h-1.5 w-5 bg-gray-500 rounded-full" />
              </div>
            </div>
          )
      }
      return null
    }

    return (
      <div className="flex flex-col h-full">
        <PanelBack onBack={() => setLayoutPickerOpen(false)}>
          <span className="text-[15px] font-semibold md:text-sm">Choose header layout</span>
        </PanelBack>
        <div className="flex-1 overflow-y-auto wb-slim-scroll px-5 py-4 space-y-3">
          {layoutOptions.map(opt => {
            const active = currentLayout === opt.id
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  onUpdateSetting("header_layout", opt.id)
                  setLayoutPickerOpen(false)
                }}
                className={cn(
                  "w-full text-left border rounded-xl overflow-hidden bg-white transition-all",
                  active ? "border-neutral-900 ring-1 ring-neutral-900" : "border-border hover:border-neutral-300",
                )}
              >
                <div className="h-20 bg-gray-50 border-b border-border flex items-center">
                  {renderPreview(opt.id)}
                </div>
                <div className="px-3 py-2.5 flex items-center justify-between">
                  <span className="text-xs font-medium">{opt.label}</span>
                  {active && (
                    <span className="text-[10px] font-semibold text-[#7c3aed] uppercase tracking-wider">Selected</span>
                  )}
                </div>
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  // ── Sub-panel view ─────────────────────────────────────────
  if (activeTab) {
    const tab = tabs.find(t => t.id === activeTab)
    if (!tab) return null

    return (
      <div
        key={`sub-${activeTab}`}
        className="flex flex-col h-full"
      >
        <PanelBack onBack={() => setActiveTab(null)}>
          <span className="text-[15px] font-semibold md:text-sm">{tab.label}</span>
        </PanelBack>
        <div className="flex-1 overflow-y-auto wb-slim-scroll px-5 py-4">
          {renderSubPanel(activeTab)}
        </div>
      </div>
    )
  }

  // ── Main tab list ──────────────────────────────────────────
  return (
    <div className="flex flex-col h-full">
      <PanelBack onBack={onBack}>
        <span className="text-[15px] font-semibold md:text-sm">Header Settings</span>
      </PanelBack>

      <div className="flex-1 overflow-y-auto wb-slim-scroll">
        {tabs.map(tab => (
          <button
            key={tab.id}
            className="w-full flex items-center justify-between px-5 py-4 border-b border-border text-left hover:bg-muted/30 transition-colors"
            onClick={() => setActiveTab(tab.id)}
          >
            <span className="text-sm font-medium">{tab.label}</span>
            <ChevronRight className="h-4 w-4 text-muted-foreground" />
          </button>
        ))}
      </div>
    </div>
  )
}

// ── Types ────────────────────────────────────────────────────
type Panel = EditorPanel

// ── Main editor ──────────────────────────────────────────────
/**
 * ===========================================================================
 *  WHAT A BLOCK IS WHEN IT ARRIVES, AND WHETHER THERE IS ROOM FOR IT
 * ===========================================================================
 * Two limits, and they mean different things. `max_blocks` is how many blocks
 * a section will hold at all; `limit` on a block type is how many of THAT
 * kind it will hold. A slideshow that takes eight slides and one caption
 * needs both. Neither was enforced: the schema declared them, the sidebar hid
 * the Add button on one of them, and nothing checked either when a block was
 * actually added, so a section could be pushed past what its own template was
 * written for.
 */
function blockDefaults(def: BlockSchema | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const f of def?.fields ?? []) if (f.default !== undefined) out[f.id] = f.default
  return out
}

/* Room for one more block, by the four rules: lib/website-builder/block-room.ts (Add block, Duplicate and Paste block). */

/**
 * ===========================================================================
 *  ONE LEVEL OF A SECTION'S BLOCKS, AND EVERY LEVEL INSIDE IT
 * ===========================================================================
 * The section's blocks are one list; a block that holds blocks (a Group)
 * draws its own list inside its open row, with this same component, so the
 * sidebar is the tree the page is. Static blocks (placed by the template)
 * come first and cannot be moved or deleted; every other row drags, copies
 * and deletes at its own level. Add block under each list offers what that
 * level accepts: the section's own block types, or the theme blocks named
 * in `accepts`, each preset as its own entry.
 */
interface BlockOps {
  update: (key: string, field: string, value: unknown, staticType?: string) => void
  add: (choice: BlockChoice, parentKey: string | null, index?: number) => void
  duplicate: (key: string) => void
  remove: (key: string) => void
  reorder: (next: BlockInstance[], parentKey: string | null) => void
  toggleHidden: (key: string, staticType?: string) => void
  /** Into another level: under `parentKey` (null for the section's own), at `index` or last. */
  moveTo: (key: string, parentKey: string | null, index?: number) => void
}

/** A word or two after a block's name: what it says, so twelve rows that are all "Heading" can be told apart. */
function blockDetail(settings: Record<string, unknown>): string | undefined {
  for (const id of ["author", "heading", "title", "question", "label", "text", "caption"]) {
    const v = settings[id]
    if (typeof v !== "string") continue
    const plain = v.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()
    if (plain) return plain.length > 40 ? `${plain.slice(0, 39)}…` : plain
  }
  return undefined
}

/**
 * ===========================================================================
 *  A SECTION'S BLOCKS, AS ROWS OF THE SIDEBAR'S TREE
 * ===========================================================================
 * One level of the tree under a section (or under a block that holds
 * blocks), and every level inside it: the rows, and the Add block line at
 * the end of each level. Opening a block is selecting it: the sidebar then
 * shows that block's own settings panel (BlockSettings below). The rules
 * for what may be added where are the ones the panel's list used, through
 * the same `ops`.
 */
function BlockTreeFor({
  section,
  schema,
  catalog,
  parent,
  siblings,
  owner,
  statics,
  selectedKey,
  onSelect,
  canHide,
  ops,
  outer,
}: {
  section: SectionInstance
  schema: SectionSchema
  catalog: Record<string, BlockSchema>
  parent: string[]
  siblings: BlockInstance[]
  owner: { blocks?: BlockSchema[]; accepts?: string[]; max_blocks?: number }
  /** The level this one's parent sits in, so a block can be dragged out to it. Absent at the section's own level. */
  outer?: { owner: { blocks?: BlockSchema[]; accepts?: string[]; max_blocks?: number }; siblings: BlockInstance[] }
  statics: { type: string; id: string }[]
  selectedKey: string | null
  onSelect: (key: string) => void
  canHide: boolean
  ops: Pick<BlockOps, "add" | "reorder" | "toggleHidden" | "remove" | "moveTo">
}) {
  const parentKey = parent.length ? pathKey(parent) : null
  const defOf = (type: string) => (parent.length === 0 ? blockSchemaIn(schema, catalog, type) : catalog[type])
  const keyOf = (b: BlockInstance) => pathKey([...parent, b.id])
  const dynamic = siblings.filter((b) => !b.static)
  const fixed: BlockInstance[] = statics.map((st) => siblings.find((b) => b.static && b.id === st.id) ?? { id: st.id, type: st.type, settings: blockDefaults(catalog[st.type]), static: true })
  const stored = (b: BlockInstance) => siblings.some((x) => x.id === b.id)
  const options = addableBlocks(parent.length === 0 ? owner : { accepts: owner.accepts }, catalog)
  const full = !!owner.max_blocks && dynamic.length >= owner.max_blocks
  /* The block picker's reason a kind cannot be added here (its own limit reached), by the same rules addBlock keeps. */
  const roomFor = (choice: BlockChoice): string | null => {
    const room = blockRoom({ name: parent.length ? (catalog[blockAt(section.blocks, parent)?.block.type ?? ""]?.name ?? schema.name) : schema.name, max_blocks: owner.max_blocks }, siblings, defOf(choice.type), choice.type, section, { depth: parent.length + 1, size: 1 + countAll(choice.preset?.blocks), height: 1 + depthOf(choice.preset?.blocks) })
    return room.ok ? null : room.reason
  }
  const holds = (b: BlockInstance) => {
    const def = defOf(b.type)
    return !!(def?.accepts?.length || def?.statics?.length) && stored(b)
  }
  /** Whether a level (by its owner and where it is) takes a block of this type, with room for it. */
  const levelTakes = (levelOwner: { blocks?: BlockSchema[]; accepts?: string[]; max_blocks?: number } | undefined, atRoot: boolean, held: BlockInstance[], b: BlockInstance, levelDepth: number) => {
    if (!levelOwner) return false
    const kinds = addableBlocks(atRoot ? levelOwner : { accepts: levelOwner.accepts }, catalog)
    if (!kinds.some((k) => k.type === b.type)) return false
    if (levelOwner.max_blocks && held.filter((x) => !x.static).length >= levelOwner.max_blocks) return false
    return levelDepth + depthOf([b]) <= MAX_BLOCK_DEPTH
  }
  /* Right: into the block above, when it holds blocks and takes this one. Left: out to the level outside, just after its parent. */
  const canNest = (i: number, dir: 1 | -1) => {
    const b = dynamic[i]
    if (!b) return false
    if (dir === 1) {
      const above = dynamic[i - 1]
      if (!above || !holds(above)) return false
      const def = defOf(above.type)
      return levelTakes(def ? { accepts: def.accepts, max_blocks: def.max_blocks } : undefined, false, above.blocks ?? [], b, parent.length + 1)
    }
    /* Out of a product's Details block to under the product: not offered (lib/website-builder/product-details-rule.ts). */
    if (parent.length === 1 && staysInDetails(section.type, section.blocks, outer?.siblings.find((x) => x.id === parent[0])?.type, schema.statics ?? [])) return false
    return parent.length > 0 && levelTakes(outer?.owner, parent.length === 1, outer?.siblings ?? [], b, parent.length - 1)
  }
  const onNest = (i: number, dir: 1 | -1) => {
    const b = dynamic[i]
    if (!b) return
    if (dir === 1) {
      const above = dynamic[i - 1]
      if (above) ops.moveTo(keyOf(b), keyOf(above))
      return
    }
    const outerKey = parent.length > 1 ? pathKey(parent.slice(0, -1)) : null
    const at = (outer?.siblings ?? []).findIndex((x) => x.id === parent[parent.length - 1])
    ops.moveTo(keyOf(b), outerKey, at < 0 ? undefined : at + 1)
  }
  return (
    <BlockTreeLevel<BlockInstance>
      blocks={dynamic}
      fixed={fixed}
      depth={parent.length + 1}
      canNest={canNest}
      onNest={onNest}
      rowKey={keyOf}
      title={(block) => ({ name: defOf(block.type)?.name ?? block.type, detail: blockDetail(block.settings) })}
      selectedKey={selectedKey}
      onSelect={onSelect}
      onReorder={(next) => ops.reorder(next, parentKey)}
      onToggleHidden={canHide ? (key, b) => ops.toggleHidden(key, b.static && !stored(b) ? b.type : undefined) : undefined}
      onRemove={(key) => ops.remove(key)}
      hasChildren={holds}
      children={(block) => {
        const def = defOf(block.type)
        if (!def) return null
        return (
          <BlockTreeFor
            section={section}
            schema={schema}
            catalog={catalog}
            parent={[...parent, block.id]}
            siblings={block.blocks ?? []}
            owner={{ accepts: def.accepts, max_blocks: def.max_blocks }}
            statics={def.statics ?? []}
            selectedKey={selectedKey}
            onSelect={onSelect}
            canHide={canHide}
            ops={ops}
            outer={{ owner, siblings }}
          />
        )
      }}
      add={
        !full && parent.length < MAX_BLOCK_DEPTH ? (
          <TreeAddBlock options={options} depth={parent.length + 1} onAdd={(choice) => ops.add(choice, parentKey)} target={{ section, parent, reasonFor: roomFor }} />
        ) : null
      }
      insertLine={
        !full && parent.length < MAX_BLOCK_DEPTH
          ? (i) => {
              /* Before the i-th movable block: its place among all the level's blocks, static ones included. */
              const at = siblings.findIndex((x) => x.id === dynamic[i]?.id)
              return <TreeInsertBlock options={options} depth={parent.length + 1} onAdd={(choice) => ops.add(choice, parentKey, at < 0 ? undefined : at)} target={{ section, parent, index: at < 0 ? undefined : at, reasonFor: roomFor }} />
            }
          : undefined
      }
    />
  )
}

/**
 * The block a sidebar selection names, found level by level: a stored
 * block, or a static one the template places that nobody has edited yet,
 * drawn from its defaults (`virtual`, created the first time it changes).
 */
function resolveBlock(
  section: SectionInstance,
  schema: SectionSchema,
  catalog: Record<string, BlockSchema>,
  key: string,
): { block: BlockInstance; def: BlockSchema | undefined; virtual: string | undefined; stored: boolean } | null {
  const path = parsePath(key)
  if (!path.length) return null
  let siblings: BlockInstance[] = section.blocks ?? []
  let statics: { type: string; id: string }[] = schema.statics ?? []
  for (let i = 0; i < path.length; i++) {
    const id = path[i]
    let block = siblings.find((b) => b.id === id)
    let virtual = false
    if (!block) {
      const st = statics.find((x) => x.id === id)
      if (!st) return null
      block = { id, type: st.type, settings: blockDefaults(catalog[st.type]), static: true }
      virtual = true
    }
    const def = i === 0 ? blockSchemaIn(schema, catalog, block.type) : catalog[block.type]
    if (i === path.length - 1) return { block, def, virtual: virtual ? block.type : undefined, stored: !virtual }
    if (virtual) return null
    siblings = block.blocks ?? []
    statics = def?.statics ?? []
  }
  return null
}

/** One block's own settings, as its panel shows them. */
function BlockFields({
  section,
  schema,
  block,
  def,
  blockKey,
  virtual,
  theme,
  onUpdate,
}: {
  section: SectionInstance
  schema: SectionSchema
  block: BlockInstance
  def: BlockSchema | undefined
  blockKey: string
  virtual: string | undefined
  theme: ThemeSettingsValues
  onUpdate: (key: string, field: string, value: unknown, staticType?: string) => void
}) {
  const fields = visibleFields(def?.fields ?? [], block.settings, { fields: schema.fields ?? [], saved: section.settings })
  if (fields.length === 0) {
    return <p className="text-[12.5px] leading-5 text-muted-foreground">This block has no settings of its own.</p>
  }
  /* Its texts in another language, by the key the website lays over; a block the section places but has not saved yet has none until it is. */
  const keyFor = virtual ? null : stableTextKey(`block\u0000${section.id}\u0000${block.id}`, () => (id: string) => translationBlockKey(section.id, block.id, id))
  /* An imported theme's countdown: its date, hour, minute and offset settings as one control (lib/storelib-theme/countdown.ts). */
  const countdown = countdownGroup(fields)
  return (
    <TranslationScope keyFor={keyFor}>
    <SiblingSettingsProvider settings={block.settings}>
      {fields.map((field) => countdown?.absorbed.includes(field.id) ? null : (
        <div key={field.id} data-block-field={field.id}>
          {countdown?.lead === field.id ? (
            <SharedInAllLanguages>
            <label className="text-xs font-medium text-muted-foreground mb-1.5 block">{field.label}</label>
            <CountdownControl
              group={countdown}
              fields={fields}
              settings={block.settings}
              label={field.label}
              onPatch={(patch) => { for (const [k, v] of Object.entries(patch)) onUpdate(blockKey, k, v, virtual) }}
            />
            </SharedInAllLanguages>
          ) : field.type === "color" ? (
            <SharedInAllLanguages>
            <SectionColorSetting
              field={field}
              value={block.settings[field.id]}
              settings={section.settings}
              theme={theme}
              onChange={(val) => onUpdate(blockKey, field.id, val, virtual)}
            />
            </SharedInAllLanguages>
          ) : (
            <FieldEditor
              label={fieldCarriesOwnLabel(field) ? undefined : field.label}
              field={field}
              value={block.settings[field.id]}
              onChange={(val) => onUpdate(blockKey, field.id, val, virtual)}
            />
          )}
          {field.type !== "header" && field.type !== "paragraph" && field.info && (
            <p className="text-[11px] text-muted-foreground mt-1">{field.info}</p>
          )}
        </div>
      ))}
    </SiblingSettingsProvider>
    </TranslationScope>
  )
}

/**
 * Unique for the life of the page, and unique against a block copied from
 * another section: two blocks with one id are two rows the canvas, the
 * sidebar and every remove and reorder cannot tell apart.
 */
let blockSeq = 0
function newBlockId(): string {
  blockSeq += 1
  return `block-${Date.now().toString(36)}-${blockSeq}-${Math.random().toString(36).slice(2, 7)}`
}

/** How long the inspector's rings take to fade, either way. globals.css fades `.wb-ring` over the same. */
const INSPECT_FADE_MS = 200
/** The longest the editor's loader waits for an imported theme's first page to paint. */
const COMPAT_PAINT_CAP_MS = 8000
/**
 * The longest one request for the website or a page's sections is waited for before it counts as failed.
 * Round 50: 45s, was 20s. One of these requests is several database round trips one after another (who is
 * asking, whose store, the site, then its pages), each allowed 20s on the server (lib/net/deadline.ts), so 20s
 * here gave up on a slow database that was about to answer, and said so as "didn't load".
 */
const SECTIONS_WAIT_MS = 45_000

/**
 * A read of a page's sections, as the canvas waits for it (round 12). Asked
 * again after 0.6s and 1.5s on a 5xx or a request that never answered,
 * before anything is said ("took longer than 20s" and the schema cache's
 * 503 were the production logs' two), and a 401 is asked about before it is
 * a sign out (lib/website-builder/session-keep.ts). The page on screen stays
 * all the while. A 5xx after the last try is handed back for the caller.
 */
async function readSections(url: string): Promise<Response> {
  let last: Response | null = null
  try {
    return await retrying(async () => {
      /* A try with no answer after HEDGE_MS is sent again beside itself (round 51, load-guard.ts hedged): one hung request is not 45s of loader. */
      const r = await hedged(() => fetchSignedIn(() => fetchWithin(url, {}, SECTIONS_WAIT_MS)), HEDGE_MS)
      /* A 429 too (round 50): it was read as a page with no sections, which the next autosave would have written over the real one. */
      if (r.status >= 500 || r.status === 429) {
        last = r
        throw new Error(`${url.split("?")[0]} answered ${r.status}`)
      }
      return r
    }, SECTIONS_RETRY_MS)
  } catch (e) {
    if (last) return last
    throw e
  }
}
const SECTIONS_RETRY_MS = [600, 1500]
/** How long a read of the website or a page waits for an answer before the same read is sent again beside it (round 51). The editor's reads answer in well under a second; one that has not in 6s is most often one that never will. */
const HEDGE_MS = 6_000
/** How long a body may take to arrive once its headers have. */
const BODY_MS = 15_000
/**
 * How long the editor's first open may take before Try again is offered over the loader (round 51). The read goes
 * on underneath, and the editor opens the moment it answers; Try again starts it afresh. Never a loader with nothing
 * to press for longer than this.
 */
const OPEN_SLOW_MS = 15_000
/** Round 73: how long after the canvas paints the + between its blocks is worked out (canvasBlockLevels). */
const BLOCK_LEVELS_AFTER_PAINT_MS = 600
/**
 * How long the save in front of a publish may take before the press stops and says so (round 51). The publish
 * itself is a job the editor asks after (lib/website-builder/publish-run.ts PUBLISH_TIMES), never a wait with no end.
 */
const PUBLISH_SAVE_MS = 30_000
/** A job id where crypto.randomUUID is missing (an old WebView): random enough for one press. */
function fallbackUuid(): string {
  const hex = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16))
  hex[12] = "4"
  hex[16] = "89ab"[Math.floor(Math.random() * 4)]
  const h = hex.join("")
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}
/** The longest the canvas is held for a product opened from the address. */
const CANVAS_HOLD_CAP_MS = 6000
/** The longest the sections panel keeps the page being left's list while an imported theme's canvas draws the next page. */
const LIST_HOLD_MS = 15_000
/** How long a page's sections, once read, open the page without asking again (handlePageChange). Only this editor, an agent or a push changes them, and the last two forget them. */
const PAGE_AHEAD_MS = 10 * 60_000
/** The same for a page the server builds from home and the settings (the shop, search, account pages): those follow a change to either. */
const GENERATED_AHEAD_MS = 15_000
/** How many of the site's other pages are read once the editor is idle, in the order the page list shows them. */
const READ_AHEAD_PAGES = 6

/*
  OUT OF THE FIRST PAINT. The AI conversation is drawn only once it has been
  opened, and Website settings only while it is open, so neither has to arrive
  before the editor can be used: each is its own chunk, fetched while the
  browser is idle after the editor is up (warmPanels), so the first open is
  not a wait. Together they are over 100 KB of the editor's code.
*/
const loadThemeChat = () => import("@/components/website-builder/theme-chat")
const loadProjectSettings = () => import("@/components/website-builder/project-settings")
/* An imported Shopify theme's canvas: only such a site needs it, and its code is asked for with the theme's files (warmCompat). */
const loadCompatCanvas = () => import("@/components/website-builder/compat/compat-canvas")
/* Until its code is in: the outline the canvas itself starts with, never a white page (canvas-problem.tsx). */
const CompatCanvas = dynamic(() => loadCompatCanvas().then((m) => m.CompatCanvas), { ssr: false, loading: () => <CompatCanvasWaiting /> })
function warmCompat(installId: string) {
  void loadCompatFiles(installId)
  void loadCompatCanvas().catch(() => {})
}
/*
  THE EDITOR'S OWN READ FIRST, THE THEME'S FILES RIGHT AFTER (round 65). The
  install and its page are a few hundred kilobytes; an imported theme's files
  and sources are about 30 MB read from the same database (a Materia
  template's 989 files). Asked for together, the small read waited behind the
  large ones whenever the database was busy (a theme just added, a publish's
  release and backup), and the editor sat on "Still opening your website".
  Only the canvas's code, a script from the CDN, is asked for at once; the
  files go out the moment the first read has answered, which is when the
  canvas mounts and would ask anyway.
*/
function warmCompatCode() {
  void loadCompatCanvas().catch(() => {})
}

/** What a read of the install's section sources answers. */
type SourcesAnswer = { files?: Record<string, string>; settings_schema?: string | null }
/** The longest one read of the sources is waited on as the editor opens: as long as the theme's files (compat-files.ts). */
const SOURCES_OPEN_MS = 45_000
/** The rest of an imported theme's sections are asked at least this long after the page's, and once the browser is idle (at most SOURCES_REST_IDLE_MS more). */
const SOURCES_REST_AFTER_MS = 400
const SOURCES_REST_IDLE_MS = 2_000
/** The open's read of the sources, asked again by itself after a failure: at once, then after these waits. */
const SOURCES_AGAIN_MS = [0, 4_000, 12_000, 30_000]
/**
 * One part of the sources as the editor opens (`&types=`, `&rest=`, or "" for all of them), headers and body
 * together within SOURCES_OPEN_MS, asked again after a failure or a 5xx (round 68). Null for an answer that says
 * there is nothing to read (4xx): the caller reads them whole.
 */
async function readSourcesPart(installId: string, part: string, signal?: AbortSignal): Promise<SourcesAnswer | null> {
  return retrying(
    () =>
      deadline(
        (async () => {
          if (signal?.aborted) throw new Error("the sources read was let go")
          const r = await fetchSignedIn(() => fetchWithin(`/api/website-builder/themes/${installId}/files?sources=1${part}`, { cache: "no-cache", signal }, SOURCES_OPEN_MS))
          if (r.status >= 500 || r.status === 429) throw new Error(`the sources answered ${r.status}`)
          if (!r.ok) return null
          return (await r.json()) as SourcesAnswer
        })(),
        SOURCES_OPEN_MS,
        "the theme's sources",
      ),
    [800, 2500],
  )
}

/** The text of these theme files, for a push that changed a few of them. Null when none of them could be read. */
/** The longest one read of the theme's files is waited on while a push lands. */
const PUSH_READ_MS = 15_000
async function readThemeTexts(installId: string, paths: string[]): Promise<Record<string, string> | null> {
  const unique = [...new Set(paths)]
  if (unique.length === 0) return {}
  const out: Record<string, string> = {}
  const take = async (path: string) => {
    /* Every read here has an end: one held by a suspended web view kept the push from landing, and the editor from hearing the next. */
    const r = await fetch(`/api/website-builder/themes/${encodeURIComponent(installId)}/files?path=${encodeURIComponent(path)}`, { cache: "no-store", signal: AbortSignal.timeout(PUSH_READ_MS) })
    if (!r.ok) return
    const d = (await r.json()) as { content?: unknown }
    if (typeof d.content === "string") out[path] = d.content
  }
  if (unique.length > 6 && unique.every((p) => p.startsWith("shopify/"))) {
    try {
      const r = await fetch(`/api/website-builder/themes/${encodeURIComponent(installId)}/files?compat=1`, { cache: "no-store", signal: AbortSignal.timeout(PUSH_READ_MS) })
      if (!r.ok) return null
      const d = (await r.json()) as { files?: Record<string, string> }
      const files = d.files ?? {}
      for (const p of unique) if (typeof files[p] === "string") out[p] = files[p]
      return unique.every((path) => typeof out[path] === "string") ? out : null
    } catch {
      return null
    }
  }
  try {
    await Promise.all(unique.map((p) => take(p).catch(() => {})))
  } catch {
    return null
  }
  return unique.every((path) => typeof out[path] === "string") ? out : null
}
const ThemeChat = dynamic(() => loadThemeChat().then((m) => m.ThemeChat), { ssr: false })
const ProjectSettings = dynamic(() => loadProjectSettings().then((m) => m.ProjectSettings), { ssr: false })
function warmPanels(): () => void {
  const w = window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void }
  const warm = () => {
    void loadThemeChat().catch(() => {})
    void loadProjectSettings().catch(() => {})
  }
  if (w.requestIdleCallback) {
    const id = w.requestIdleCallback(warm, { timeout: 4000 })
    return () => w.cancelIdleCallback?.(id)
  }
  const t = window.setTimeout(warm, 1500)
  return () => window.clearTimeout(t)
}

/** Round N: where the build's progress card sits. A phone: the width of the screen under the editor's bar. A computer: the canvas's top right corner, clear of its scrollbar. */
const GENERATION_DOCK = "pointer-events-none fixed inset-x-3 top-[calc(env(safe-area-inset-top)+64px)] z-[70] flex justify-end md:left-auto md:right-5 md:w-[360px]"

/** Round N: what a classic build is on, as the building canvas says it. */
function classicStepWords(step: string): string {
  switch (step) {
    case "plan":
    case "build":
      return tt("Planning the design")
    case "code":
      return tt("Coding the sections")
    case "write":
      return tt("Writing the pages")
    case "photos":
      return tt("Adding photos")
    case "check":
      return tt("Checking the pages")
    default:
      return tt("Finishing up")
  }
}

export default function StoreEditorPage({ params }: { params: Promise<{ installId: string }> }) {
  useEffect(() => warmPanels(), [])
  const { installId } = use(params)
  const router = useRouter()

  const [install, setInstall] = useState<ThemeInstall | null>(null)
  const [sections, setSections] = useState<SectionInstance[]>([])
  const [settingsDraft, setSettingsDraft] = useState<ThemeSettingsValues>({})
  /**
   * THE MENUS ARE THE STORE'S (lib/website-builder/store-menus-server.ts).
   * `available` once the store keeps menus of its own; `synced` is the menus
   * as last saved there, so only a real change is sent.
   */
  const storeMenusRef = useRef<{ available: boolean; synced: string }>({ available: false, synced: "" })
  const [currentPage, setCurrentPage] = useState<PageKey>(() => {
    if (typeof window !== "undefined") {
      return parsePreviewFromSearch(window.location.search).page as PageKey
    }
    return "home"
  })
  const [selectedPanel, setSelectedPanel] = useState<Panel>({ type: "pages" })
  /**
   * WHICH BLOCK IS BEING EDITED. A section with twelve FAQ entries is twelve
   * near-identical rows in the sidebar and twelve near-identical rows on the
   * canvas, and until now nothing connected the two: clicking the third
   * question on the page selected the section, and finding that question
   * again in the sidebar meant counting. Clicking a block on the canvas now
   * selects the block, and the sidebar brings it into view and rings it.
   */
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null)
  /**
   * WHICH SECTIONS ARE OPEN IN THE TREE, showing their blocks under them.
   * The one being edited is opened for you (the effect below), the way
   * Shopify's tree follows a selection; anything else stays as the person
   * left it.
   */
  const [treeOpen, setTreeOpen] = useState<ReadonlySet<string>>(() => new Set())
  /** The field a click on the canvas asked for: the sidebar scrolls to it and rings it. `n` makes a second click on the same thing count. */
  const [fieldFocus, setFieldFocus] = useState<{ sectionId: string; block: string | null; setting: string; n: number } | null>(null)
  const fieldFocusSeq = useRef(0)
  const [device, setDevice] = useState<DeviceMode>("desktop")
  // Inspector mode — when ON, hovering/clicking a section shows the blue
  // selection rectangle and opens its settings panel. When OFF the canvas
  // behaves like a plain preview (no outlines, no section-click interception).
  // Defaults to ON so first-time users see the editing affordances.
  const [inspectorEnabled, setInspectorEnabled] = useState<boolean>(true)
  /**
   * What the canvas draws, which trails the switch by one fade. The switch
   * (`inspectorEnabled`) answers at once: the button, the haptic, whether a
   * tap selects. The canvas's rings and toolbar fade out first and are taken
   * away after (`toggleInspector`), and on the way back they are put in and
   * fade up, so neither direction is a pop.
   */
  const [canvasInspecting, setCanvasInspecting] = useState<boolean>(true)
  const [loading, setLoading] = useState(true)
  /* The editor's first read has answered, either way: the theme's files are asked for from here (warmCompatCode). */
  const [openSettled, setOpenSettled] = useState(false)
  /* The editor's first load ended without the website (a request that failed or never answered): said over the canvas, with Try again. */
  const [loadFailed, setLoadFailed] = useState(false)
  /* Round 50: how it failed (lib/website-builder/load-problem.ts), so the words are true and a passing failure is tried again by itself. */
  const [loadFailure, setLoadFailure] = useState<LoadFailure | null>(null)
  const [loadAutoTries, setLoadAutoTries] = useState(0)
  /** The open has taken longer than OPEN_SLOW_MS: Try again is shown over the loader (loadData). */
  const [loadSlow, setLoadSlow] = useState(false)
  /** Which open is the newest: an older one's answer changes nothing (loadData). */
  const openEpoch = useRef(0)
  const [saving, setSaving] = useState(false)
  const [publishing, setPublishing] = useState(false)
  /** A publish still going after PUBLISH_TIMES.slowMs: the button says so (publishChanges). */
  const [publishSlow, setPublishSlow] = useState(false)
  /** A publish is on its way: a second press waits for it rather than starting another. */
  const publishingRef = useRef(false)
  const [publishOpen, setPublishOpen] = useState(false)
  /** The store's website live now when it is another one (what Publish replaces); null when none is; undefined until read (round 67). */
  const [liveElsewhere, setLiveElsewhere] = useState<string | null | undefined>(undefined)
  /** This website went live from here a moment ago: the publish panel says so, with the link (round 67). */
  const [wentLive, setWentLive] = useState(false)
  /* Said while the panel is open; closed, it is said no more. */
  useEffect(() => {
    if (!publishOpen) setWentLive(false)
  }, [publishOpen])
  /** Set the instant Exit is pressed. Going back can take a second or more
   *  on a phone, and a button that does nothing for that second is a button
   *  somebody presses again. */
  const [leaving, setLeaving] = useState(false)
  const leavingRef = useRef(false)
  leavingRef.current = leaving

  /**
   * =========================================================================
   *  LEAVING, WHEN THERE IS SOMETHING TO LOSE
   * =========================================================================
   * `window.confirm` used to ask this, and the browser's dialog is the one
   * part of a product nobody can design: the OS's font, "storelib.com says",
   * and no way to name what is unsaved. It is asked properly now, and only
   * when there is an actual answer — a draft still saving, a code file with
   * edits, or a save in flight.
   */
  const [pendingExit, setPendingExit] = useState<string | null>(null)
  /** Where this page is on its way to, read by the watchdog that finishes the job. */
  const leavingHref = useRef<string | null>(null)
  /** The push out has gone: a second press of Back while the Going back screen is up is the same exit, not a second navigation. */
  const exitPushed = useRef(false)
  /** The leave dialog was answered (Save or Discard), so the browser's own question is not asked as well. */
  const leaveAnswered = useRef(false)
  /** A restore is running in Website Settings: autosave waits, so it cannot write the old draft over the restored one. */
  const restoreHold = useRef(false)
  /** Reported by the code editor in its frame; see its postMessage. */
  const [codeDirty, setCodeDirty] = useState(false)
  /**
   * THE SECTIONS THIS PERSON SAVED IN THE CODE EDITOR, path to source. The
   * canvas renders a .storelib section from these before the bundled
   * default, and the sidebar draws that section's panel from the saved
   * schema. Loaded once, and again whenever the code editor's frame says a
   * file was saved, reverted, renamed or deleted — the compile cache is
   * keyed by source text, so a changed file compiles once and an unchanged
   * one is a hit.
   */
  const [storelibSources, setStorelibSources] = useState<Record<string, string>>({})
  const storelibSourcesRef = useRef(storelibSources)
  storelibSourcesRef.current = storelibSources
  /** The settings schema that came back with the last sources read, applied with those sources. */
  const heldSchema = useRef<string | null>(null)
  /* The first read of them has answered (or failed): an imported theme's canvas draws from them, so it waits for this (CompatCanvas sourcesReady). */
  const [storelibSourcesRead, setStorelibSourcesRead] = useState(false)
  /** Raised when an imported theme's files changed elsewhere (a push to GitHub), so its canvas reads them again. */
  const [compatFilesVersion, setCompatFilesVersion] = useState(0)
  /**
   * A push or an agent rewrote what an imported theme is drawing. The canvas
   * draws that page once behind the one on screen (CompatCanvas replaceDocument).
   */
  const [replaceDocument, setReplaceDocument] = useState(0)
  /**
   * Raised when an imported theme's Theme settings panel may have been made
   * again on the server: its settings_schema.json changed, or its values did
   * (a colour scheme added), by a push or by Storelib AI. The panel reads its
   * one file again (CompatThemeSettings panelVersion).
   */
  const [compatPanelVersion, setCompatPanelVersion] = useState(0)
  /**
   * THE THEME'S OWN config/settings_schema.json, when it has one: Theme
   * settings are its groups laid over Storelib's (lib/storelib-theme/
   * theme-config.ts). Read with the sources, so a schema changed by the code
   * editor, Storelib AI, an agent or a push redraws the panel in place.
   */
  const [themeSchemaText, setThemeSchemaText] = useState<string | null>(null)
  const themeGroups = useMemo(() => themeSettingsGroupsFor(themeSchemaText), [themeSchemaText])
  /** Raised when config/settings_data.json was saved in the code editor: the values are read again. */
  const [settingsFileVersion, setSettingsFileVersion] = useState(0)
  /** Also hands back what it loaded, for a caller that needs it this tick: see handleWriteDone. */
  const loadStorelibSources = useCallback(async (opts?: { hold?: boolean; first?: boolean; signal?: AbortSignal; keepTrying?: boolean }): Promise<Record<string, string> | null> => {
    /* keepTrying: a failure is not yet "read" (firstSources asks again). */
    let readOk = false
    try {
      /* Round 27: asked every time, but what the browser already has comes back as a 304 with no body (the route's ETag, lib/website-builder/revalidated-json.ts): 21 MB on a Materia theme. */
      /*
        Round 68: the open's own read is waited on for as long as the theme's files are, and asked again when it
        fails: given up on at 15s, the canvas drew the page without its sections' sources (right after a Publish,
        tests/editor-open-r68.test.ts measured 19.7s for this read at 3 MB/s).
      */
      const d = opts?.first
        ? await readSourcesPart(installId, "", opts.signal)
        : await (async () => {
          const res = await fetch(`/api/website-builder/themes/${installId}/files?sources=1`, { cache: "no-cache", signal: AbortSignal.timeout(PUSH_READ_MS) })
          return res.ok ? ((await res.json()) as SourcesAnswer) : null
        })()
      if (!d) return null
      readOk = true
      const files = d.files ?? {}
      const schema = typeof d.settings_schema === "string" ? d.settings_schema : null
      heldSchema.current = schema
      /* A push applies this with the rest of what arrived, in one render (hold). */
      if (!opts?.hold) {
        setStorelibSources((prev) => (sameFiles(prev, files) ? prev : files))
        setThemeSchemaText((prev) => (prev === schema ? prev : schema))
      }
      return files
    } catch {
      /* the bundled sources still render; the next save reloads */
      return null
    } finally {
      /* Let go for the page's part (loadSourcesInParts): that read says when the sources are in. */
      if (!opts?.signal?.aborted && !(opts?.keepTrying && !readOk)) setStorelibSourcesRead(true)
    }
  }, [installId])
  /*
    THE OPEN'S READ OF THE SOURCES NEVER ENDS IN A CANVAS WITHOUT THEM (round 68). A read that failed every try was
    taken as "no sources", and an imported theme's canvas drew its page without its sections' files until the
    editor was reloaded. Now it is asked again by itself, later each time (SOURCES_AGAIN_MS), and only the last
    failure is taken as it was before.
  */
  const firstSources = useCallback(async (signal?: AbortSignal): Promise<Record<string, string> | null> => {
    for (const wait of SOURCES_AGAIN_MS) {
      if (wait) await new Promise((r) => window.setTimeout(r, wait))
      if (signal?.aborted) return null
      const last = wait === SOURCES_AGAIN_MS[SOURCES_AGAIN_MS.length - 1]
      const files = await loadStorelibSources({ first: true, signal, keepTrying: !last })
      if (files) return files
    }
    return null
  }, [loadStorelibSources])
  /*
    AN IMPORTED THEME'S SOURCES, THE PAGE'S FIRST (round 68, lib/website-builder/source-parts.ts). The first open
    asks for what the page on screen draws from (7.8 MB of Materia's 22.8), and the canvas draws from that; the
    other sections follow once the browser is idle, laid under what is held. A part that cannot be had is the whole
    read, as before.
  */
  /** The page's part is in: the canvas may draw a page whose sections it covers (sourcesCover). */
  const [storelibPageRead, setStorelibPageRead] = useState(false)
  /*
    The canvas draws once the page's part covers every section the page shows (sourcesCover). A page opened, or a
    section added, before the rest is in that needs a file the part does not have: the page on screen stays (the
    canvas keeps what it drew while it waits) and the new one is drawn once the rest arrives, or once its read has
    ended either way (storelibSourcesRead).
  */
  const canvasSourcesReady = storelibSourcesRead || (storelibPageRead && sourcesCover(sections, storelibSources))
  const loadSourcesInParts = useCallback(async (types: string[]) => {
    const page = await readSourcesPart(installId, `&types=${types.join(",")}`).catch(() => null)
    if (!page || !page.files) {
      await firstSources()
      return
    }
    const files = page.files
    const schema = typeof page.settings_schema === "string" ? page.settings_schema : null
    heldSchema.current = schema
    setStorelibSources((prev) => withRest(files, prev))
    setThemeSchemaText((prev) => (prev === schema ? prev : schema))
    setStorelibPageRead(true)
    /* The rest once the page is drawn and the browser has a moment: Add section's library and the other pages. */
    await new Promise<void>((resolve) => {
      const w = window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }
      window.setTimeout(() => (w.requestIdleCallback ? w.requestIdleCallback(() => resolve(), { timeout: SOURCES_REST_IDLE_MS }) : resolve()), SOURCES_REST_AFTER_MS)
    })
    const rest = await readSourcesPart(installId, `&rest=${types.join(",")}`).catch(() => null)
    if (!rest || !rest.files) {
      await firstSources()
      return
    }
    const restFiles = rest.files
    /* What the editor holds wins: the page's part, and anything saved since. */
    startTransition(() => {
      setStorelibSources((prev) => withRest(prev, restFiles))
      setStorelibSourcesRead(true)
    })
  }, [installId, firstSources])
  /*
    ═══════════════════════════════════════════════════════════════════════
     A PAGE OPENED BEFORE THE REST OF THE SECTIONS HAVE COME IN (round 74)
    ═══════════════════════════════════════════════════════════════════════
    The open reads the first page's sections, then the other ~350 (14.7 MB on
    Materia, several seconds at a phone's speed). A page picked in between
    whose sections were not in the first part waited for all of them: Product
    picked as the canvas came up was shown 11.1 s later at CPU 4x and 3 MB/s
    (scripts/check-editor-page-switch-r74.mjs EARLY=1), with the sections list
    already on Product beside Home on the canvas. Its own sections are read
    now, by themselves (the files route's `sections=`), beside the rest.
  */
  const partsAsked = useRef(new Set<string>())
  useEffect(() => {
    if (!storelibPageRead || storelibSourcesRead) return
    const missing = sectionTypesOf(sections).filter((t) => storelibSources[`sections/${t}.storelib`] === undefined && storelibSources[`sections/${t}.liquid`] === undefined && !partsAsked.current.has(t))
    if (missing.length === 0 || missing.length > MAX_PART_TYPES) return
    for (const t of missing) partsAsked.current.add(t)
    const forget = () => { for (const t of missing) partsAsked.current.delete(t) }
    void readSourcesPart(installId, `&sections=${missing.join(",")}`).then((part) => {
      if (!part?.files) return forget()
      const files = part.files
      /* Under what is held: the rest's own answer, or a file saved since, is kept as it is. */
      setStorelibSources((prev) => withRest(prev, files))
    }, forget)
  }, [storelibPageRead, storelibSourcesRead, sections, storelibSources, installId])
  /*
    AN IMPORTED THEME, KNOWN FROM THE FIRST FRAME. Which installs are imported
    is remembered in this browser, from the marketplace's add as well as from
    an earlier open (lib/website-builder/compat-hint.ts; a convenience only:
    a wrong or missing answer just means the install says so, in loadData).
    Its canvas code is asked for at once; its sources and files, about 30 MB
    of the database's reading, the moment the editor's first read has
    answered (round 65, warmCompatCode above). Any other theme's sources are
    a few small files and are asked for at once, as before.
  */
  const sourcesAsked = useRef(false)
  /** The whole read asked at once for a website not yet known to be imported: let go once it is known to be (round 68). */
  const wholeRead = useRef<AbortController | null>(null)
  useEffect(() => {
    if (knownCompatInstall(installId)) {
      warmCompatCode()
      return
    }
    sourcesAsked.current = true
    /* Not known to be imported yet: read whole, and let go if the first read says it is (the effect below). */
    const ctl = new AbortController()
    wholeRead.current = ctl
    void firstSources(ctl.signal).finally(() => {
      if (wholeRead.current === ctl) wholeRead.current = null
    })
  }, [installId, firstSources])
  useEffect(() => {
    if (!openSettled) return
    const imported = importedTheme.current || knownCompatInstall(installId)
    if (imported) warmCompat(installId)
    /* Round 68: an imported theme found by the first read, with its whole read still on its way: the page's part instead. */
    const whole = wholeRead.current
    if (imported && whole && !whole.signal.aborted) {
      whole.abort()
      wholeRead.current = null
      sourcesAsked.current = false
    }
    if (sourcesAsked.current) return
    sourcesAsked.current = true
    /* Round 68: an imported theme's page first, then the rest (loadSourcesInParts). */
    const types = sectionTypesOf(sectionsRef.current)
    if (imported && types.length > 0 && types.length <= MAX_PART_TYPES) void loadSourcesInParts(types)
    else void firstSources()
  }, [openSettled, installId, firstSources, loadSourcesInParts])

  /**
   * THE LIBRARY THIS INSTALL CAN ADD FROM: the theme's ten categories, plus
   * whatever this creator wrote themselves in the code editor. A section they
   * saved is a section like any other — it is in the sidebar, in Add Section
   * under "Created by you", and on the page — as soon as its file compiles
   * and declares a preset.
   */
  /* The creator's own communities, for a community_picker and the Community card (null while communities are off). */
  const [builderCommunities, setBuilderCommunities] = useState<BuilderCommunities | null>(null)
  /* The store's published forms, for a form_picker (null when they could not be read). */
  const [builderForms, setBuilderForms] = useState<BuilderForms | null>(null)
  /* The creator's collections, for a collection_picker, a collection_list and the collections page (null while physical commerce is off). */
  const [builderCollections, setBuilderCollections] = useState<BuilderCollections | null>(null)
  /* Round 68: a theme's worth of new section files is read a few at a time between frames (warm-schemas.ts), not in the render that brings them. */
  const { schemas: customSchemas, warm: schemasWarm } = useCustomSchemas(storelibSources)
  /** The theme's blocks (blocks/*.storelib), this install's own files over them: what Add block can offer. */
  /* Round 73: read the first time something asks (Add block, a block's panel), not in the render that brings the sources (storelib-schemas.ts lazyObject). */
  const blockCatalog = useMemo(() => lazyObject(() => themeBlockCatalog(storelibSources, { builtIn: !isCompatSource(storelibSources["layout/theme.storelib"]) })), [storelibSources])
  /* Each built-in schema read the first time something asks for it: spread, every one of them was read as the editor opened (storelib-schemas.ts, READ WHEN ASKED FOR). */
  const librarySchemas = useMemo(() => mergeLazy(SECTION_SCHEMAS, customSchemas), [customSchemas])
  const ownSectionTypes = useMemo(() => customAddableSections(customSchemas), [customSchemas])
  /* The Community card is offered only while communities are on, and the collection sections only while
     collections are (physical commerce): off, they would draw nothing on the site. */
  /** Which types are a header or a footer: the built-in two, and any section file that is one (lib/storelib-theme/section-groups.ts). */
  const kindOfType = useMemo(() => kindLookup(storelibSources, SECTION_SCHEMAS as never), [storelibSources])
  /**
   * WHERE "ADD SECTION" WAS PRESSED: the Header group, the page, or the
   * Footer group. Each offers what may go there, the way Shopify's section
   * groups do: the Header group its announcement bars and headers, the page
   * everything that goes on a page (an announcement bar too, which is then
   * put in the Header group, above the header).
   */
  const [addGroup, setAddGroup] = useState<SectionGroup>("template")
  /* Every section this creator wrote, a header of their own included, is filed under Created in the library. */
  const libraryOwnTypes = useMemo(() => Object.keys(customSchemas), [customSchemas])
  /* An imported Shopify theme draws only its own sections: Storelib's would have nothing to draw them with there. */
  const compatInstall = useMemo(() => isCompatSource(storelibSources["layout/theme.storelib"]), [storelibSources])
  /**
   * AN IMPORTED THEME'S PAGES ARE ITS OWN. Known from the install's settings
   * (`compat`) as soon as they load, which is before the first page's
   * sections, and from its files once those are in: a page with no sections
   * is then a page the theme draws from its Liquid template (Shopify's
   * Skeleton, an older theme), never one to be given Storelib's header,
   * footer and product section.
   */
  const importedTheme = useRef(false)
  if (compatInstall) importedTheme.current = true
  /*
    THE TYPES IN THE OVERLAY GROUP, AS ONE STRING. libraryAddable read the
    page's sections for them and so depended on `sections`: every key typed
    in a heading built a new list, and every library card (51 of them)
    rendered again behind the closed library. Measured with
    scripts/check-editor-perf.mjs.
  */
  const overlayTypesKey = overlayTypesOf(sections)
  /*
    ROUND BC: A PAGE'S OWN SECTION THAT WAS DELETED IS OFFERED AGAIN. Its main
    section, header and footer are hide only now (pinned-sections.ts), but an
    install where one was deleted before that has no other way to get it
    back: Add section lists it for this page while it is missing. One string,
    for the reason above.
  */
  const missingOwnKey = storelibSourcesRead
    ? [
        ...missingPageSections(currentPage, sections, { compat: compatInstall, types: compatInstall ? Object.keys(customSchemas) : Object.keys(SECTION_SCHEMAS) }),
        ...(compatInstall
          ? (["header", "footer"] as const).filter((k) => !sections.some((x) => groupOf(x) === k && isKind(x, k, kindOfType))).flatMap((k) => Object.keys(customSchemas).filter((t) => kindOfType(t) === k).map((t) => `${k}:${t}`))
          : []),
      ].join("|")
    : ""
  /*
    ROUND 71: A TEMPLATE'S OWN SECTIONS ONLY ON ITS OWN WEBSITES (lib/storelib-theme/compat/template-sections.ts).
    Which template this website came from is read once from what the editor loaded (its settings' note, else what
    its pages place); a template section already on any page, or on this one since, is still offered here. Retired
    sections (Discount price) are offered nowhere. One string for this page's, for the reason overlayTypesKey gives.
  */
  const loadedScope = useMemo(() => siteSectionScope({ settings: install?.settings?.draft_settings ?? install?.settings?.settings, pages: install?.pages }), [install])
  const placedHereKey = [...new Set(sections.map((x) => x.type).filter(isTemplateSection))].sort().join("|")
  const libraryScope = useMemo(() => ({ template: loadedScope.template, placed: new Set([...loadedScope.placed, ...(placedHereKey ? placedHereKey.split("|") : [])]) }), [loadedScope, placedHereKey])
  const libraryAddable = useMemo(() => {
    /*
      Not before the install's files are read (round 1023): until then it is
      not known whether this is an imported theme, whose library is its own
      sections, and listing the built-in ones read every built-in schema as
      the editor opened (scripts/check-canvas-load.mjs PROFILE=1, 47ms of the
      first canvas's task on an imported theme). The library is closed then.
    */
    if (!storelibSourcesRead) return [] as string[]
    const all = scopeSectionTypes(compatInstall ? ownSectionTypes : [
      ...ADDABLE_SECTIONS.filter((t) => (t !== "community_card" || builderCommunities !== null) && (!COLLECTION_SECTIONS.has(t) || builderCollections !== null)),
      ...ownSectionTypes,
    ], libraryScope)
    const groupsOf = (t: string) => sectionGroupsFor(librarySchemas[t] as never, { type: t, kind: kindOfType(t) })
    const missingOwn = missingOwnKey ? missingOwnKey.split("|") : []
    if (addGroup === "template") {
      const offered = all.filter((t) => {
        const g = groupsOf(t)
        return g.includes("template") || (g.includes("header") && !kindOfType(t))
      })
      return [...new Set([...offered, ...missingOwn.filter((t) => !t.includes(":"))])]
    }
    /*
      The built-in header (or footer) first, offered whether or not one is
      drawn: picking it where one is drawn replaces it, after asking. Then the
      creator's own header files, which Add section never offers for a page
      (customAddableSections leaves them out), and what else fits the group.
    */
    /* The Overlay group: what floats over the page, and nothing that is a header or a footer. */
    if (addGroup === "overlay") {
      const floats = all.filter((t) => groupsOf(t).includes("overlay") && !kindOfType(t))
      /* Only what may float over the page: what its schema says (enabled_on custom.overlay), and a type already in the site's Overlay group. */
      const placed = splitTypesKey(overlayTypesKey).filter((t) => all.includes(t))
      return [...new Set([...floats, ...placed])]
    }
    const own = addGroup as "header" | "footer"
    const ownKinds = scopeSectionTypes(Object.keys(customSchemas).filter((t) => (customSchemas[t].presets?.length ?? 0) > 0 && kindOfType(t) === own).sort(), libraryScope)
    const fits = all.filter((t) => groupsOf(t).includes(own))
    const ownBack = missingOwn.filter((t) => t.startsWith(`${own}:`)).map((t) => t.slice(own.length + 1))
    return [...new Set([...(compatInstall ? [] : [own]), ...ownBack, ...ownKinds, ...fits])]
  }, [ownSectionTypes, builderCommunities, builderCollections, addGroup, librarySchemas, kindOfType, customSchemas, compatInstall, overlayTypesKey, storelibSourcesRead, missingOwnKey, libraryScope])
  /** Whether anything this site can add floats over the page: the Overlay group is shown when it does. */
  const overlayAddable = useMemo(() => {
    /* An imported theme always has the Overlay group: a phone tab bar, a popup or back to top can be added there. */
    /* While its schemas are being read (schemasWarm), it is taken to have one: the group does not appear a moment after the rest. */
    if (compatInstall) return ownSectionTypes.length > 0 || !schemasWarm
    /* Known once the install's files are read (libraryAddable, above). */
    if (!storelibSourcesRead) return false
    const all = [...ADDABLE_SECTIONS, ...ownSectionTypes]
    return all.some((t) => sectionGroupsFor(librarySchemas[t] as never, { type: t, kind: kindOfType(t) }).includes("overlay"))
  }, [compatInstall, ownSectionTypes, librarySchemas, kindOfType, storelibSourcesRead, schemasWarm])
  /** A header (or footer) chosen while another is drawn: it replaces that one once the creator says so. */
  const [pendingReplace, setPendingReplace] = useState<{ type: string; presetIndex: number; kind: SectionKind; current: string; next: string } | null>(null)
  /**
   * Set when the creator deletes the header or the footer, so the next save
   * takes it off every other page too. Without it, a page with no header is
   * a page whose header has not been synced yet, and is left alone.
   */
  const chromeRemoved = useRef<{ header?: boolean; footer?: boolean; overlay?: boolean }>({})
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      // Same-origin only: the frame is our own page and nothing else may
      // tell the builder what its unsaved state is.
      if (e.origin !== window.location.origin) return
      const data = e.data as { type?: string; dirty?: boolean; path?: string } | null
      if (data?.type === "storelib:code-dirty") setCodeDirty(Boolean(data.dirty))
      /* A file saved in the code editor is a draft: the site has something to publish, whichever page is open. */
      if (data?.type === "storelib:file-saved") {
        void loadStorelibSources()
        setUnpublished(true)
        /* The values file is the theme settings themselves: read them again, as after a push. */
        if (data.path === THEME_DATA_FILE) setSettingsFileVersion((n) => n + 1)
        /* An imported theme's own file (its settings_schema.json, a stylesheet): its canvas and Theme settings read them again. */
        if (typeof data.path === "string" && data.path.startsWith("shopify/")) {
          setCompatFilesVersion((n) => n + 1)
          setCompatPanelVersion((n) => n + 1)
        }
      }
    }
    window.addEventListener("message", onMessage)
    return () => window.removeEventListener("message", onMessage)
  }, [loadStorelibSources])
  const publishBtnRef = useRef<HTMLDivElement | null>(null)
  const [previewMode, setPreviewMode] = useState<PreviewMode>("preview")
  useEffect(() => {
    // `?view=code` / `?view=settings` — the website page's "Edit code" and
    // "Website settings" open the editor straight onto that pane. Preview
    // stays the default; the pane is switched once, on arrival.
    const url = new URL(window.location.href)
    const v = url.searchParams.get("view")
    if (v === "code" || v === "settings") setPreviewMode(v)
    /* The switch alone drew the Settings segment as selected over a canvas
       with no settings on it: the page itself has to be opened too. */
    if (v === "settings") {
      setProjectSettingsOpen(true)
      setSettingsFromWebsite(canReturnTo("/app/website-builder"))
    }
    /* Once, on arrival: left on the address, every reload (the one after a
       backup is restored among them) would open the pane again. */
    if (v !== null) {
      url.searchParams.delete("view")
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash)
    }
  }, [])
  const [projectSettingsOpen, setProjectSettingsOpen] = useState(false)
  /**
   * WEBSITE SETTINGS WAS THE REASON FOR COMING. The Website page's Settings
   * (and its tabs) open the editor straight onto Website settings. Its way
   * out said Back to editor and dropped the creator into a builder they had
   * not asked for, whose own Back then held "Going back" for three seconds
   * before the Website page came. Arrived that way, with the Website page
   * the page behind, the way out says Back and goes back to it, the way the
   * system's back already did: one traversal to a page the app keeps. Once
   * settings hands over to the builder (a page to edit, the menu), it is the
   * builder's own Back to editor again.
   */
  const [settingsFromWebsite, setSettingsFromWebsite] = useState(false)
  /** Website settings opened on one subject (a tab on the website page, or
      GitHub sending a creator back), and what GitHub said. */
  const [settingsSection, setSettingsSection] = useState<SettingsSection | null>(null)
  const [githubReturned, setGithubReturned] = useState<string | null>(null)
  /**
   * STRAIGHT TO ONE PAGE OF WEBSITE SETTINGS. `?settings=<page>` is how the
   * tabs above the cover on /app/website-builder land on Domains, SEO and
   * the rest, and how /api/github/setup sends a creator back
   * (?settings=connections&github=<result>, which opens Advanced, where
   * Connections lives now). The words are taken off the address so a reload
   * does not open it again.
   */
  useEffect(() => {
    const url = new URL(window.location.href)
    const wanted = settingsSectionFrom(url.searchParams.get("settings"))
    if (!wanted) return
    setGithubReturned(url.searchParams.get("github"))
    setSettingsSection(wanted)
    setPreviewMode("settings")
    setProjectSettingsOpen(true)
    /* GitHub sending a creator back is not the Website page behind. */
    if (!url.searchParams.get("github")) setSettingsFromWebsite(canReturnTo("/app/website-builder"))
    url.searchParams.delete("settings")
    url.searchParams.delete("github")
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  /** Which path Connections opens on: GitHub from the GitHub button, else the default. */
  const [connectVia, setConnectVia] = useState<ConnectVia | null>(null)
  const openGitHub = () => {
    /* Connections are the store owner's (round 42): nothing opens for a team member. */
    if (teamMember) return
    openConnections()
    setConnectVia("github")
  }
  /* Website settings on Domains: where Publish's "Add domain" and its domain row take a creator (publish-panel.tsx onDomains). */
  const openDomainSettings = () => {
    setSettingsSection("domains")
    setPreviewMode("settings")
    setProjectSettingsOpen(true)
    setMobileSidebarOpen(false)
    if (isMobileView) setAiOpen(false)
  }
  const openConnections = () => {
    if (teamMember) return
    setConnectVia(null)
    setSettingsSection("connections")
    setPreviewMode("settings")
    setProjectSettingsOpen(true)
    setMobileSidebarOpen(false)
    // The phone's sheet makes way; the computer's pill folds away by itself while settings show.
    if (isMobileView) setAiOpen(false)
  }

  /**
   * A backup after every task Storelib AI completes, labelled with what was
   * asked. It waits for the draft to be written first (autosave is debounced),
   * because a backup of the state BEFORE the change is not a backup of the
   * task. Fire and forget: a backup that fails must never interrupt editing.
   */
  const backupAfterTask = useCallback(
    (prompt: string) => {
      window.setTimeout(() => {
        void fetch(`/api/website-builder/themes/${installId}/backups`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ source: "ai", label: prompt }),
        }).catch(() => {})
      }, 2500)
    },
    [installId],
  )
  const [isDirty, setIsDirtyState] = useState(false)
  /**
   * EVERY EDIT IS COUNTED. A save that lands says Saved only when nothing
   * was edited after what it wrote was taken: the count it started with is
   * still the count (saveDraft). Before this, the first of two saves landing
   * put the button to Saved and switched autosave off over an edit made
   * while it was on its way, and leaving gave no warning for it.
   */
  const editRev = useRef(0)
  /*
    Unsaved as of the last call, not the last render (round 85): a field's
    edit reaches the editor in a transition, and a tab closed or reloaded in
    the moment before it commits was let go without the browser's question,
    and the edit with it (reload-mid-edit, linkbio at 1280: asked at 300 ms
    after the last key, not at 0).
  */
  const dirtyNow = useRef(false)
  const setIsDirty = useCallback((dirty: boolean) => {
    if (dirty) editRev.current++
    dirtyNow.current = dirty
    setIsDirtyState(dirty)
  }, [])

  /**
   * THE DRAFT IS AHEAD OF WHAT IS LIVE.
   *
   * `isDirty` used to serve both questions — "is there anything unsaved" and
   * "is the live site behind" — and one flag could, right up until autosave.
   * With autosave writing drafts every couple of seconds, `isDirty` is false
   * almost always, and a button reading its value would have said "Saved" on a
   * published theme whose visitors were still seeing last week's page. Somebody
   * would believe they had published when they had not.
   *
   * So: `isDirty` means "not written to the draft yet" and is cleared by
   * autosave. This means "the draft has changes the public site has not seen"
   * and is cleared only by publishing.
   *
   * Seeded from the server's own answer — `has_draft` is `draft_sections IS NOT
   * NULL`, and publishing nulls it — so it survives a reload rather than
   * resetting to a comfortable false.
   */
  const [unpublished, setUnpublished] = useState(false)

  /**
   * ANYTHING TO PUBLISH, ANYWHERE, AND WHAT THE LAST GITHUB SYNC DID.
   * `has_draft` above is the open page's alone, so a push or an agent that
   * changed a section file, a snippet or the settings left Publish reading
   * "Published" with the change sitting in the draft. The server's answer
   * covers every page, the settings and every file (the same drafts Publish
   * promotes), and holds after a reload: components/website-builder/
   * github-sync-notice.tsx, lib/github-sync/editor-status.ts.
   */
  const { status: syncStatus, refresh: refreshSync } = useSyncStatus(installId)
  useEffect(() => {
    if (syncStatus.pending?.any) setUnpublished(true)
  }, [syncStatus.pending])
  /** GitHub rewrote what is open here while it had an edit not saved yet: nothing autosaves until one is picked. */
  const [syncConflict, setSyncConflict] = useState<SyncConflict | null>(null)
  const syncConflictRef = useRef<SyncConflict | null>(null)
  syncConflictRef.current = syncConflict
  /*
    WHICH DRAFT THIS EDITOR LOADED (round 81, lib/website-builder/draft-
    versions-client.ts). Each page's version and the settings' version, as
    the server last gave them; a save sends them back and is refused with
    409 when another tab or device saved since. The refusal is the conflict
    line above (kind "draft"): nothing autosaves until the creator picks.
  */
  const draftVersions = useRef(newDraftVersions())
  /* A quiet read's versions, until what it read is on screen (round 82): settled after each render below. */
  const heldRead = useRef<HeldRead | null>(null)
  useLayoutEffect(() => {
    const held = heldRead.current
    if (held && settleRead(draftVersions.current, held, { sections, settings: settingsDraft })) heldRead.current = null
  }, [sections, settingsDraft])
  /** The refusal the conflict line is about: what "Keep mine" saves over. */
  const draftConflict = useRef<DraftConflict | null>(null)
  /** This tab, to the editor's other tabs of the same site (BroadcastChannel). */
  const [tabId] = useState(() => Math.random().toString(36).slice(2))
  const draftChannel = useRef<ReturnType<typeof openDraftChannel>>(null)
  /** Changes a connected agent (not GitHub) made in this visit, for "3 changes from Claude Code. Publish to make them live." */
  const [agentNote, setAgentNote] = useState<AgentNote | null>(null)
  /** An imported theme's own files changed underneath the canvas (a push or an agent): it reads them again. */

  /**
   * A PAGE SWITCH IS IN FLIGHT.
   *
   * `handlePageChange` sets `currentPage` to the new page and only then awaits
   * that page's sections, so for a few hundred milliseconds `currentPage` says
   * "about" while `sections` still holds home's. An autosave firing in that
   * window writes HOME'S SECTIONS UNDER THE ABOUT PAGE KEY — real corruption,
   * and one that autosave created: before it, nothing wrote on a timer.
   *
   * A ref rather than state: it is read inside a timeout that must see the
   * value as of when it FIRES, not as of the render that scheduled it.
   */
  const switchingPage = useRef(false)
  const [expandedSettings, setExpandedSettings] = useState<string | null>(null)
  const [editSchemeKey, setEditSchemeKey] = useState<string | null>(null)
  /* An imported theme's scheme to open in its Theme settings (the Edit beside a section's scheme). */
  const [compatSchemeFocus, setCompatSchemeFocus] = useState<{ id: string; n: number } | null>(null)
  const [addSectionOpen, setAddSectionOpen] = useState(false)
  /*
    THE LIBRARY CLOSED ON ITS OWN ELEMENT, THE EDITOR NOT TOLD YET. A pick
    closes the dialog's element at once and the editor hears of it with the
    add, a frame or more later (section-library.tsx handleAdd). Opened again
    before then (a gap pressed straight after), the editor's open state never
    left true, so nothing redrew the element and it stayed closed. Opening
    first puts the close in, then the open, so the element is drawn open.
  */
  const libraryClosedByHand = useRef(false)
  useLayoutEffect(() => {
    if (!addSectionOpen) libraryClosedByHand.current = false
  }, [addSectionOpen])
  /** A section just added, and where the page's sections were before it: see addSection. */
  const arrivalRef = useRef<{ id: string; before: Map<string, number>; bottomInset?: number } | null>(null)
  /*
    A section the canvas is drawing and the editor has not taken in yet, and
    what the canvas draws it from: see addSection, A SECTION JUST ADDED,
    CANVAS FIRST.
  */
  const [addedStore] = useState(() => createAddedSectionStore<SectionInstance>())
  const drawForCanvas = useRef<(list: SectionInstance[]) => SectionInstance[]>((list) => list)
  const pendingAdd = useRef<{ commit: () => void; raf: number; timer: ReturnType<typeof setTimeout> | 0 } | null>(null)
  /**
   * Puts that add into the editor now, rendered before this returns, for
   * anything that needs the page as it really is (Undo, Redo, another add).
   * True when there was one: what the caller read before is out of date.
   */
  const flushPendingAdd = useCallback(() => {
    const pending = pendingAdd.current
    if (!pending) return false
    pendingAdd.current = null
    cancelAnimationFrame(pending.raf)
    if (pending.timer) clearTimeout(pending.timer)
    flushSync(pending.commit)
    return true
  }, [])
  /*
    Opens Add a section, with the gap set by `place`. An add still on its way
    in goes in first, so its close and its clearing of the gap are not taken
    for this opening's.
  */
  const openLibrary = useCallback((place: () => void) => {
    flushPendingAdd()
    if (libraryClosedByHand.current) flushSync(() => setAddSectionOpen(false))
    place()
    setAddSectionOpen(true)
  }, [flushPendingAdd])
  /*
    An add the editor is taking in, in a transition so the frames of the
    arrival keep coming while it renders: Undo, Redo and another add wait for
    it to land (afterAddLands), and run in a task once it has.
  */
  const landingAdd = useRef<{ id: string; then: (() => void)[]; timer: ReturnType<typeof setTimeout> } | null>(null)
  const landAdd = useCallback(() => {
    const landing = landingAdd.current
    if (!landing) return
    landingAdd.current = null
    clearTimeout(landing.timer)
    if (landing.then.length) setTimeout(() => { for (const fn of landing.then) fn() }, 0)
  }, [])
  /** Runs `fn` once the add being taken in has landed. True when it waits for one. */
  const afterAddLands = useCallback((fn: () => void) => {
    const landing = landingAdd.current
    if (!landing) return false
    landing.then.push(fn)
    return true
  }, [])
  useLayoutEffect(() => {
    const landing = landingAdd.current
    if (landing && sections.some((s) => s.id === landing.id)) landAdd()
  }, [sections, landAdd])
  /* A press or a key while an add is on its way in: the editor takes it in first, so what is pressed acts on the page as it is drawn. */
  useEffect(() => {
    const now = () => { flushPendingAdd() }
    window.addEventListener("pointerdown", now, true)
    window.addEventListener("keydown", now, true)
    return () => {
      window.removeEventListener("pointerdown", now, true)
      window.removeEventListener("keydown", now, true)
    }
  }, [flushPendingAdd])
  useEffect(() => () => {
    const pending = pendingAdd.current
    if (pending) {
      cancelAnimationFrame(pending.raf)
      if (pending.timer) clearTimeout(pending.timer)
    }
    if (landingAdd.current) clearTimeout(landingAdd.current.timer)
  }, [])
  /** Changed to send the phone's sections sheet back to its middle stop: see riseOnAdded. */
  const [sheetRestKey, setSheetRestKey] = useState(0)
  /** The sheet panel a section just added opens in, which arrives without its slide: see panelMove. */
  const quietPanel = useRef<string | null>(null)
  // Absolute index in `sections` where a new section should be inserted.
  // Set when the user clicks an "insert between" divider in the sidebar.
  // null = append before the footer (default).
  const [pendingInsertIndex, setPendingInsertIndex] = useState<number | null>(null)
  /** A gap in the CANVAS, counted in body sections rather than in the list. */
  const [canvasInsertAt, setCanvasInsertAt] = useState<number | null>(null)
  /* A place inside the header or footer group an imported theme's canvas pointed at (insertPlaceBetween): counted in that group. */
  const [groupInsertAt, setGroupInsertAt] = useState<number | null>(null)
  /**
   * ASK STORELIB IS SHOWING. On a phone, its sheet is open; closed until
   * asked for. On a computer, its pill is on the canvas; there by default,
   * unless it was closed with its X (see ASK_DOCK_CLOSED_KEY).
   */
  const [aiOpen, setAiOpen] = useState(false)
  /**
   * ROUND 42: A TEAM MEMBER WITH WEBSITE, working in the store (the install's
   * read names the store owner for them, `storeOwner`). What stays the
   * owner's (lib/team/website) is not offered at all: Ask Storelib and the
   * section's Ask AI (they spend the owner's plan), GitHub, an AI key and the
   * rest of Connections. The routes refuse them anyway.
   */
  const [teamMember, setTeamMember] = useState(false)
  /*
    THE AGENT ENGINE FOR THIS ACCOUNT (round M): on for everyone or only for the accounts the platform lists
    (lib/website-builder/ai-site/agent-access.ts). The editor learns it from the server (GET .../redesign), never from an
    env variable of its own: it decides whether Redesign with AI is offered and whether Edit with AI asks the agent.
  */
  const [agentOn, setAgentOn] = useState(false)
  useEffect(() => {
    let gone = false
    void fetch(`/api/website-builder/themes/${installId}/redesign`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((d: { agent?: unknown } | null) => {
        if (!gone) setAgentOn(d?.agent === true)
      })
    /* What an Undo this AI job did before the reload that picked up the restored draft. */
    try {
      const flash = window.sessionStorage.getItem(`storelib:ai-undone:${installId}`)
      if (flash) {
        window.sessionStorage.removeItem(`storelib:ai-undone:${installId}`)
        toast.success(flash)
      }
    } catch {
      /* storage refused: nothing to say */
    }
    return () => {
      gone = true
    }
  }, [installId])
  /**
   * Bumped to ask the computer's dock to open its conversation and put the
   * cursor in it: the Ask AI button on a section, or an answer to read.
   */
  const [aiAsk, setAiAsk] = useState(0)
  /**
   * A SECTION ASK AI IS WRITING, and the spot on this page it will land in.
   * The canvas draws a placeholder there until the file compiles, then the
   * section itself. `placedId` is set the moment it is placed and the
   * placeholder stays until the canvas is drawing that section, so there is
   * no frame with neither. See lib/website-builder/ai-placement.ts.
   */
  const [aiWriting, setAiWriting] = useState<
    { anchor: WritingAnchor; prompt: string; page: PageKey; placedId?: string } | null
  >(null)
  const aiWritingRef = useRef(aiWriting)
  /** The section that has just arrived, for the one animation it gets. */
  const [arrivedId, setArrivedId] = useState<string | null>(null)
  /** A file to open the code editor onto, set when the assistant writes one. */
  const [codeFilePath, setCodeFilePath] = useState<string | null>(null)
  /** Where in it (the template's top or the schema), and a count so the same file asked for twice is opened twice. */
  const [codeFileAt, setCodeFileAt] = useState<{ at: "top" | "schema"; n: number }>({ at: "top", n: 0 })
  /**
   * Mounted on first open and kept: the phone's AI sheet used to unmount the
   * instant it closed, which is a sheet that vanishes rather than one that
   * goes down. Kept mounted, it animates out like every other sheet and the
   * conversation survives being closed.
   */
  const [aiMounted, setAiMounted] = useState(false)
  useEffect(() => {
    if (aiOpen && !teamMember) setAiMounted(true)
  }, [aiOpen, teamMember])
  useEffect(() => {
    if (teamMember) setAiOpen(false)
  }, [teamMember])
  /**
   * START WITH AI. The Website page made this website for a description and
   * opened it with `?start=ai` (lib/website-builder/start-handoff.ts). On
   * arrival the word comes off the address and the description out of this
   * tab's storage, both at once, so a reload never sends it again; the Ask
   * panel opens, and once the website has loaded it sends the description
   * through its own submit, as if typed there. No description (expired, or
   * another tab) opens the panel empty.
   */
  const [startAsk, setStartAsk] = useState<string | null>(null)
  /* Which ask this is: a second one (Edit with AI again, Ask AI to fix) is a new id, so the chat sends it too. */
  const [startAskSeq, setStartAskSeq] = useState(1)
  const [startOpen, setStartOpen] = useState(false)
  /*
    THE BUILD ITSELF RUNS ON THE SERVER NOW (lib/website-builder/ai-site). The Website page started a job and sent its id
    as `job=`; the editor follows it (useSiteGeneration below) instead of asking the chat agent. Without a job (SQL part
    380 not run yet) the description still comes through this tab's storage and the editor builds the site in its own
    request ("inline"). A reload while the job runs finds it again in this tab's storage.
  */
  const [genSource, setGenSource] = useState<GenerationSource | null>(null)
  /*
    ROUND N (N1): THE CANVAS FOLLOWS THE PAGE THE AGENT IS ON, until the person picks a page themselves (any page change
    that is not the follow turns it off for the rest of the build). `followingNow` marks the switch the follow makes.
  */
  const followAgent = useRef(true)
  const followingNow = useRef(false)
  const handlePageChangeRef = useRef<(page: PageKey) => Promise<void>>(async () => {})
  /* When the editor opened on a build: a reveal of a new section never scrolls a canvas the person scrolled since. */
  const buildOpenedAt = useRef(Date.now())
  /* A section script that throws in the canvas while an AI job builds this site goes back to the job (lib/ai-builder/preview-errors.ts). */
  usePreviewErrorBridge({
    jobId: genSource?.kind === "job" ? genSource.jobId : null,
    installId,
    page: currentPage,
    typeOf: (id) => sectionsRef.current.find((s) => s.id === id)?.type ?? null,
  })
  /* Before the first paint (round N): an editor opened on a build shows the building canvas from its first frame, never "Loading the editor" first. */
  useLayoutEffect(() => {
    let stored: Storage | null = null
    try {
      stored = window.sessionStorage
    } catch {
      /* storage refused: the progress view shows until a reload */
    }
    const job = readJobParam(window.location.href)
    if (job.cleaned !== null) window.history.replaceState(window.history.state, "", job.cleaned)
    const read = readStartParam(window.location.href)
    if (read.cleaned !== null) window.history.replaceState(window.history.state, "", read.cleaned)
    if (job.jobId) {
      rememberJob(stored, installId, job.jobId)
      clearStartPrompt(stored, installId)
      setGenSource({ kind: "job", jobId: job.jobId })
      return
    }
    const running = recallJob(stored, installId)
    if (running) {
      setGenSource({ kind: "job", jobId: running })
      return
    }
    /* Without the jobs table: the description this tab keeps, left there until the build starts (onStart below). */
    const waiting = read.wanted || read.cleaned === null ? peekStartPrompt(stored, installId) : null
    /*
      ROUND AQ: a build in this request that a reload cut short. This tab kept its description and latest checkpoint
      (saveInlineBuild, below and in onCheckpoint); the build carries on from there instead of being lost.
    */
    const carried = readInlineBuild(stored, installId)
    if (carried && (carried.checkpoint || !waiting)) {
      setGenSource({ kind: "inline", prompt: carried.prompt, checkpoint: carried.checkpoint })
      return
    }
    if (waiting) {
      saveInlineBuild(stored, installId, { prompt: waiting.prompt, checkpoint: null })
      setGenSource({ kind: "inline", prompt: waiting.prompt })
      return
    }
    /*
      ROUND L: neither the address nor this tab knows the job (a reload in another tab, a web view that dropped its
      storage). The server's record says whether this website is being made: a job still queued or running is followed;
      on the way in from Start with AI (`start=ai`) any job is shown. Nothing found: the Ask panel opens, empty, as before.
    */
    let gone = false
    void fetch(`/api/website-builder/themes/${installId}/ai-start`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((d: { job?: { id?: unknown; status?: unknown } | null } | null) => {
        if (gone) return
        const found = d?.job && typeof d.job.id === "string" ? { id: d.job.id, status: String(d.job.status ?? "") } : null
        if (found && (read.wanted || found.status === "queued" || found.status === "running")) {
          rememberJob(stored, installId, found.id)
          setGenSource({ kind: "job", jobId: found.id })
          return
        }
        if (read.wanted) setStartOpen(true)
      })
    return () => {
      gone = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  /* Opened once the website is up: before that the phone's own first layout closes the sheet again. */
  useEffect(() => {
    if (!startOpen || loading || teamMember) return
    setStartOpen(false)
    setAiOpen(true)
    if (window.innerWidth >= 768) {
      rememberAskDockClosed(false)
      setAiAsk((n) => n + 1)
    }
  }, [startOpen, loading, teamMember])
  /* Sent once, when the website is on the canvas: the agent reads the page it is handed. */
  const startSend = useMemo(() => (startAsk && !loading && !loadFailed && !teamMember ? { id: startAskSeq, text: startAsk } : null), [startAsk, startAskSeq, loading, loadFailed, teamMember])
  /* Taken by the panel that sends it: let go, so the other panel (a window resized across the phone width) never sends it again. */
  const startTaken = useCallback(() => setStartAsk(null), [])
  /**
   * A REQUEST TO THE AI IS NOT STOPPED BY CLOSING ITS PANEL. On a desktop the
   * panel was drawn only while open, so closing it unmounted the chat and the
   * request went with it, half done. It stays mounted once opened, like the
   * phone's sheet, and hidden when closed; the button says it is still at
   * work, and the changes land on the canvas as they come.
   */
  const [aiBusy, setAiBusy] = useState(false)

  /**
   * ONE OPERATION FROM THE AI, APPLIED TO THE STATE THE PANELS ALREADY EDIT.
   *
   * `applyOp` is the SAME function the server used to produce this operation —
   * see lib/website-builder/agent/operations.ts for why there is exactly one
   * of it. What lands here is therefore what the model was working against.
   *
   * Split by kind because the editor keeps sections and theme settings in two
   * pieces of state, and no operation reads across them: `update_theme`
   * touches only settings, everything else touches only sections. Passing the
   * half it does not read keeps the shared applier's signature honest without
   * needing a joint updater React does not offer.
   *
   * Ordinary setState, so the preview repaints, `isDirty` flips, and Save
   * behaves exactly as it does for a change made by hand.
   */
  /**
   * The undo helpers are defined further down, after the state they close
   * over. This is how the handlers above them reach one, and it is the same
   * shape as `sectionsRef` and `undoRef` below.
   */
  const pushUndoRef = useRef<() => void>(() => {})
  /** The assistant's edits ask through this one: held while its run's single step stands (undo-run.ts, aiStep). */
  const aiPushUndoRef = useRef<() => void>(() => {})

  const applyAiOp = useCallback((op: ThemeOp) => {
    /**
     * MARKED DIRTY, LIKE EVERY OTHER EDIT.
     *
     * `isDirty` is a manual flag: every hand-edit handler in this file sets it,
     * and this one did not. So the AI changed the page, the preview updated,
     * and Save stayed greyed out reading "Saved" — the work could not be saved,
     * and leaving the tab gave no warning either. The whole AI edit was lost on
     * reload while looking, on screen, like it had worked.
     *
     * (The comment here used to claim isDirty flipped. It did not. A comment
     * asserting the property that is missing is worse than no comment.)
     */
    setIsDirty(true)
    /**
     * AND UNDOABLE, LIKE EVERY OTHER EDIT.
     *
     * Eleven hand-edit handlers push an undo step. This one did not, so the
     * one kind of change a person did not make by hand was the one kind they
     * could not take back: an AI edit that rewrote a section left Undo
     * pointing at whatever they had done before it, and pressing it threw
     * away their own work instead of the model's.
     *
     * Debounced, because a single instruction arrives as a run of operations
     * and thirty of them should not fill a thirty-step history. And held for
     * a whole assistant run, whose operations arrive seconds apart: the run
     * took its one step when it started (startAiRun), so Undo takes back the
     * whole run at once (lib/website-builder/undo-run.ts).
     */
    aiPushUndoRef.current()

    if (op.kind === "update_theme") {
      /* What the sidebar's own write carries along (updateSetting): the favicon in both places it lives, and the logo into the header section. */
      let follows: Record<string, unknown> = {}
      for (const [key, value] of Object.entries(op.settings)) follows = { ...follows, ...faviconFollows({ ...(settingsRef.current as Record<string, unknown>), ...follows }, key, value) }
      setSettingsDraft(previous => ({ ...(applyOp({ sections: [], settings: previous }, op).settings as ThemeSettingsValues), ...follows }))
      const logo = Object.entries(op.settings).filter(([key]) => key in LOGO_SYNC_THEME_TO_HEADER)
      if (logo.length) {
        setSections(prev => prev.map(s =>
          s.type === "header" ? { ...s, settings: { ...s.settings, ...Object.fromEntries(logo.map(([key, value]) => [LOGO_SYNC_THEME_TO_HEADER[key], value])) } } : s
        ))
      }
      return
    }

    /**
     * THE LOGO LIVES IN TWO PLACES and the hand-edit path keeps them together.
     *
     * `updateSectionSetting` mirrors the header's logo fields into the theme
     * settings, because the header section and the theme both hold one. An AI
     * edit that skipped the mirror would leave the two disagreeing — the header
     * showing a new logo and the theme still holding the old one, which
     * surfaces later as the logo reverting on another page.
     */
    if (op.kind === "update_section") {
      /* The page as it stands after the run's earlier lines, not as it stood when this function was made. */
      const target = sectionsRef.current.find(s => s.id === op.id)
      if (target?.type === "header") {
        const mirrored: Record<string, unknown> = {}
        for (const [key, value] of Object.entries(op.settings)) {
          const themeKey = LOGO_SYNC_HEADER_TO_THEME[key]
          if (themeKey) mirrored[themeKey] = value
        }
        if (Object.keys(mirrored).length > 0) {
          setSettingsDraft(previous => ({ ...previous, ...mirrored }) as ThemeSettingsValues)
        }
      }
    }

    /**
     * A SECTION THE AI DELETES CANNOT STAY SELECTED.
     *
     * `removeSection` clears the selection when it deletes the open one, and
     * this did not — so the inspector was left pointing at a section that no
     * longer exists. It degrades to a blank panel rather than crashing, but a
     * blank settings panel beside a page that just changed reads as the editor
     * having broken.
     */
    if (op.kind === "remove_section") {
      // Read from the panel state directly: `selectedSectionId` is derived
      // further down the component and is not in scope here.
      setSelectedPanel(previous =>
        previous.type === "section" && previous.sectionId === op.id ? { type: "pages" } : previous,
      )
    }

    /**
     * WITH THE LOOKUP. Without it an `add_section` of a type the creator
     * wrote found no schema and did nothing, while the chat reported it
     * added: the assistant could see their sections and not place one.
     */
    /* An operation the page already has (Start with AI replaying a job onto a page that loaded part of it) is not applied twice (lib/website-builder/ai-site/replay.ts). */
    setSections(previous => (opIsNew(previous, op) ? applyOp({ sections: previous, settings: {} }, op, librarySchemas).sections : previous))
  }, [librarySchemas])
  /*
    A RUN'S OPERATIONS, TAKEN IN A FEW AT A TIME (round 14,
    lib/website-builder/incoming.ts createBurstQueue). Each one applied as
    it streamed in was a render of this editor and, on an imported theme, a
    section swapped in the canvas with the theme's scripts started again for
    it: forty in three seconds held the editor for most of them, and keys
    typed in the sidebar meanwhile waited. They are queued and taken in
    together, the first at once and then every 250ms or more, behind
    anything the person does (a transition), each by the same applier, in
    order; only for the page the run is on. The run's end takes in what is
    left at once (aiRunFinished), and so does Undo.
  */
  const applyAiOpRef = useRef(applyAiOp)
  applyAiOpRef.current = applyAiOp
  const aiOps = useMemo(
    () =>
      createBurstQueue<{ op: ThemeOp; page: string }>({
        apply: (batch, flushed) => {
          const run = () => {
            for (const { op, page } of batch) if (page === currentPageRef.current) applyAiOpRef.current(op)
          }
          if (flushed) run()
          else startTransition(run)
        },
      }),
    [],
  )
  useEffect(() => () => aiOps.drop(), [aiOps])
  const queueAiOp = useCallback((op: ThemeOp) => aiOps.push({ op, page: currentPageRef.current }), [aiOps])

  /**
   * =========================================================================
   *  THE SIDEBAR IS AS WIDE AS YOU LEFT IT
   * =========================================================================
   * Dragged from its right edge, clamped so it can neither vanish nor eat
   * the canvas, written straight to the element while the pointer moves
   * (a React render per pointer event is a sidebar that lags its handle)
   * and committed to state and storage on release.
   *
   * ONE WRITE A FRAME (round Z1, the owner: "even the dragging, adjusting
   * the sidebar, make sure it's more smooth and clean"). A mouse reports
   * more often than the screen draws, and each report was a new width for
   * the sidebar and the canvas beside it, so a frame could lay the page out
   * two or three times for one picture. The latest width is kept and written
   * once in the next animation frame, the pointer is captured so a fast drag
   * off the edge keeps its hold, and the panel is its own width (`flex-none`)
   * so only the canvas reflows, the way a window being resized does.
   */
  const [sidebarWidth, setSidebarWidth] = useState(288)
  const sidebarRef = useRef<HTMLDivElement | null>(null)
  const sidebarFoldRef = useRef<HTMLDivElement | null>(null)
  const SIDEBAR_MIN = 240
  const SIDEBAR_MAX = 560
  useEffect(() => {
    try {
      const saved = Number(window.localStorage.getItem("wb:sidebar-width"))
      if (Number.isFinite(saved) && saved >= SIDEBAR_MIN && saved <= SIDEBAR_MAX) setSidebarWidth(saved)
    } catch {
      /* storage blocked: the default is fine */
    }
  }, [])
  const startSidebarResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    const startX = e.clientX
    const startW = sidebarRef.current?.getBoundingClientRect().width ?? sidebarWidth
    const handle = e.currentTarget
    handle.setPointerCapture(e.pointerId)
    document.body.style.cursor = "col-resize"
    document.body.style.userSelect = "none"
    let latest = startW
    let written = startW
    let frame = 0
    const write = () => {
      frame = 0
      if (latest === written) return
      written = latest
      if (sidebarRef.current) sidebarRef.current.style.width = `${latest}px`
      /* The fold around it (full screen) is capped at the width, so it moves with it. */
      if (sidebarFoldRef.current) sidebarFoldRef.current.style.maxWidth = `${latest}px`
    }
    const onMove = (ev: PointerEvent) => {
      latest = Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, startW + (ev.clientX - startX)))
      if (!frame) frame = requestAnimationFrame(write)
    }
    const onUp = () => {
      if (frame) cancelAnimationFrame(frame)
      write()
      handle.removeEventListener("pointermove", onMove)
      handle.removeEventListener("pointerup", onUp)
      handle.removeEventListener("pointercancel", onUp)
      document.body.style.cursor = ""
      document.body.style.userSelect = ""
      setSidebarWidth(latest)
      try {
        window.localStorage.setItem("wb:sidebar-width", String(Math.round(latest)))
      } catch {
        /* storage blocked */
      }
    }
    handle.addEventListener("pointermove", onMove)
    handle.addEventListener("pointerup", onUp)
    handle.addEventListener("pointercancel", onUp)
  }
  const [isMobileView, setIsMobileView] = useState(false)
  /**
   * ===========================================================================
   *  FULL SCREEN: THE SITE AND NOTHING ELSE
   * ===========================================================================
   * The third way of looking at the page, beside desktop and phone: the
   * sidebar folds away, the section toolbar, the rings and Ask Storelib's pill
   * with it, and the site fills everything under the bar at desktop width.
   * The bar stays, so the switch that turned it on is where it was, and Escape
   * turns it off. Remembered for the tab's session, like the sidebar's width
   * is remembered. A computer's idea: on a phone the canvas already fills the
   * screen, so it is not offered there and a remembered one waits.
   *
   * The sidebar goes by its own width to nothing (and its opacity with it),
   * not by unmounting: the canvas grows into the room continuously instead of
   * jumping, and the panel underneath keeps its scroll and its open rows for
   * when it comes back. FULL_SCREEN_MS in the check (scripts/check-full-screen.mjs).
   */
  const [fullScreen, setFullScreenState] = useState(false)
  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(FULL_SCREEN_KEY) === "1") setFullScreenState(true)
    } catch {
      /* no storage: it starts off, which is the ordinary editor */
    }
  }, [])
  const setFullScreen = useCallback((on: boolean) => {
    setFullScreenState(on)
    if (on) setDevice("desktop")
    try {
      if (on) window.sessionStorage.setItem(FULL_SCREEN_KEY, "1")
      else window.sessionStorage.removeItem(FULL_SCREEN_KEY)
    } catch {
      /* not remembered, still applied */
    }
  }, [])
  /** Full screen as it applies right now: a computer, looking at the preview. */
  const fullView = fullScreen && !isMobileView && previewMode === "preview"
  /*
    THE CARD CHANGES SHAPE AS ONE THING, the way it did before round AJ.
    Desktop, phone and full screen move the card's real box, a frame at a
    time, and the page inside flows to each width on the way: the card's
    size, corners and lift from the old look to the new one, and for full
    screen the sidebar's fold closing by its own width with the panel slid
    out along it, while the card grows into the room by flex. Each starts
    from what is on screen at the press, read once before the change; the
    end is read once after it (lib/website-builder/canvas-switch.ts,
    scripts/check-view-switch.mjs).
  */
  const canvasFrameRef = useRef<HTMLDivElement | null>(null)
  /*
    ONE OBJECT CHANGING SHAPE, LIKE A WINDOW BEING RESIZED (the owner, after
    the fade and the picture morph: "it flashes, it fades, it bumps... it
    should be flexible"). Nothing is faded, pictured or swapped:
    the card's real box moves and the page flows with it, live, every frame.
    What made that 20 fps was laying out the whole site at every frame; now
    only the sections on screen flow with it, the ones above and below wait
    at their size until the card lands (holdOffscreenSections), so a frame
    costs what is visible, not the whole page.
  */
  const switchFrom = useRef<{ card: CardLook | null; fold: FoldLook | null } | null>(null)
  const switchSeen = useRef(true)
  const switchCanvas = useCallback((apply: () => void) => {
    const card = canvasFrameRef.current
    const fold = sidebarFoldRef.current
    const panel = sidebarRef.current
    switchFrom.current = { card: card ? readCardLook(card) : null, fold: fold && panel ? readFoldLook(fold, panel) : null }
    /* Before the change: what is under the eye stays there, and only what is on screen will flow with the card. */
    if (card) {
      holdView(card)
      holdOffscreenSections(card)
    }
    switchSeen.current = false
    apply()
    /* A press that changed nothing (no switch played) hands them straight back. */
    requestAnimationFrame(() => { if (!switchSeen.current) releaseHeldSections() })
  }, [])
  const lastView = useRef<{ device: string; full: boolean } | null>(null)
  /* The device the site's header is drawn for: the canvas's, from the moment the card crosses the header's breakpoint (below). */
  const [headerDevice, setHeaderDevice] = useState<DeviceMode>(device)
  const headerRun = useRef(0)
  useLayoutEffect(() => {
    const prev = lastView.current
    lastView.current = { device, full: fullView }
    const from = switchFrom.current
    switchFrom.current = null
    switchSeen.current = true
    if (!prev) return
    const fold = sidebarFoldRef.current
    const panel = sidebarRef.current
    const card = canvasFrameRef.current
    const folding = prev.full !== fullView && !!fold && !!panel
    const resizing = !!from?.card && !!card && prev.device !== device
    const run = ++headerRun.current
    if (!folding && !resizing) {
      setHeaderDevice(device)
      releaseHeldSections()
      return
    }
    stopCanvasSwitch(card, fold, panel)
    /*
      Its new look is the stylesheet's, read with nothing moving it: before
      the fold starts, so going from the phone into full screen the card ends
      at the width it has once the sidebar is gone, not at the width it has
      beside it (filmed: it landed 148px short and snapped).
    */
    /*
      THE SCROLL STAYS WHERE IT WAS THROUGH THAT READ. Reading the new look
      lays the page out once at the new width, a layout nobody sees (the card
      is put back at its old size before the frame is drawn), and the
      browser's scroll anchoring moved the scroll for it: filmed scrolled to
      the middle of a long page, the page jumped 394px at the press before
      the card had moved. Anchoring is off for the read and the scroll is put
      back once the card is at its starting size again.
    */
    const scroller = card?.querySelector<HTMLElement>("#wb-preview-root") ?? null
    const keepTop = scroller ? scroller.scrollTop : 0
    const keepAnchor = scroller ? scroller.style.overflowAnchor : ""
    if (resizing && scroller) scroller.style.overflowAnchor = "none"
    const to = resizing && card ? readCardLook(card) : null
    const moving: Animation[] = []
    if (folding && fold && panel) {
      const at = from?.fold ?? { width: fullView ? sidebarWidth : 0, opacity: fullView ? 1 : 0 }
      moving.push(...playSidebarFold(fold, panel, at, fullView ? 0 : sidebarWidth, fullView ? 0 : 1, sidebarWidth))
    }
    let morph: Animation | null = null
    if (resizing && card && from?.card && to) {
      morph = playCardMorph(card, from.card, to)
      if (morph) moving.push(morph)
    }
    if (resizing && scroller) {
      if (Math.abs(scroller.scrollTop - keepTop) >= 1) scroller.scrollTop = keepTop
      scroller.style.overflowAnchor = keepAnchor
    }
    /*
      THE HEADER CHANGES ITS LAYOUT WHERE A WINDOW WOULD: when the card's
      width crosses the header's breakpoint on the way, not at the press. At
      the press it put the phone's menu button across a desktop wide card
      (and the desktop's links in a phone) for the frames before the card
      moved. Only the header reads the device; nothing else is drawn again.
    */
    if (!morph || !card) setHeaderDevice(device)
    else {
      const wide = device !== "mobile"
      const cross = () => {
        if (run !== headerRun.current) return
        const w = card.getBoundingClientRect().width
        if (morph!.playState === "finished" || morph!.playState === "idle" || (wide ? w > MENU_DRAWER_MAX_WIDTH : w <= MENU_DRAWER_MAX_WIDTH)) {
          flushSync(() => setHeaderDevice(device))
          return
        }
        requestAnimationFrame(cross)
      }
      requestAnimationFrame(cross)
    }
    /* Landed (or turned round by another press, which cancels these): the paused sections come back, a few a frame. */
    let done = false
    const land = () => {
      if (done) return
      done = true
      window.clearTimeout(t)
      if (moving.some((a) => a.playState === "idle")) return
      releaseHeldSections()
    }
    /* A fallback for a promise that never settles: past the wait for the first frame (startOnceDrawn) and the move. */
    const t = window.setTimeout(land, CANVAS_SWITCH_MS * 2 + 600)
    Promise.all(moving.map((a) => a.finished)).then(land, () => {})
  }, [device, fullView]) // eslint-disable-line react-hooks/exhaustive-deps
  /*
    The button beside the size: the canvas only (the owner: "it should not make
    the whole browser full screen, only the editor canvas"). The sidebar folds
    away on its own width and opacity (FULL_SCREEN_MS), the canvas grows into
    the room, and again or Escape brings it back the same way.
  */
  const toggleCanvasFullScreen = useCallback((on: boolean) => {
    if (on) setPreviewMode("preview")
    setFullScreen(on)
  }, [setFullScreen])
  /**
   * THE SECTIONS FOLLOW ONE FOLD LATER. Turning the canvas's inspector off
   * redraws every section, and doing that in the frame the fold starts made
   * that frame long: the first step of the fold was a third of it at once
   * (scripts/check-full-screen.mjs, 105px of 294). So the rings and the
   * toolbar are hidden at once by the stylesheet (`data-wb-full`), and the
   * sections are told only after the fold has finished, either way.
   */
  const [fullSettled, setFullSettled] = useState(false)
  useEffect(() => {
    const id = window.setTimeout(() => setFullSettled(fullView), FULL_SCREEN_MS + 160)
    return () => window.clearTimeout(id)
  }, [fullView])

  /* Escape leaves it, unless the key belongs to something open on top (a dialog, a menu) or to a field. */
  useEffect(() => {
    if (!fullView) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return
      const t = e.target as HTMLElement | null
      if (t?.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="alertdialog"], [role="menu"]')) return
      switchCanvas(() => setFullScreen(false))
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [fullView, setFullScreen, switchCanvas])
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  /* Read by the canvas's tap, which is made once (selectSectionFromCanvas). */
  const mobileSidebarOpenRef = useRef(false)
  mobileSidebarOpenRef.current = mobileSidebarOpen
  const [username, setUsername] = useState("")
  /* The creator's four public facts, for `{{ creator.name }}` on the canvas. See the install route. */
  const [creatorFacts, setCreatorFacts] = useState<CreatorFacts | null>(null)
  /** The website's own name on Storelib, when it has one apart from the username. */
  const [siteHandle, setSiteHandle] = useState<string | null>(null)
  const [hasPublished, setHasPublished] = useState(false)
  /* Leaving the editor: a save still waiting on its cover asks for it now
     rather than never. See lib/website-builder/cover-refresh.ts. */
  useEffect(() => () => flushCoverRefresh(), [])

  // ── New: Sidebar mode, page browser, product/collection pages ──
  const [sidebarMode, setSidebarMode] = useState<"sections" | "settings">("sections")
  const [pageBrowserOpen, setPageBrowserOpen] = useState(false)
  const [products, setProducts] = useState<{ id: string; title: string; slug: string; thumbnail_url: string; price_cents: number; compare_at_cents: number | null; description: string; whats_included: string[]; gallery_urls: string[]; faqs?: unknown }[]>([])
  const [productsLoading, setProductsLoading] = useState(false)
  const [selectedProductPage, setSelectedProductPage] = useState<string | null>(null)
  /** The id of the product the product page is showing: an imported theme's canvas draws exactly this one, not the shop's first. */
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null)
  const [editAllProductPages, setEditAllProductPages] = useState(false)
  const [editAllConfirmOpen, setEditAllConfirmOpen] = useState(false)
  const [sectionsLoading, setSectionsLoading] = useState(false)
  /*
    ═══════════════════════════════════════════════════════════════════════
     THE SECTIONS PANEL CHANGES PAGE WHEN THE CANVAS DOES
    ═══════════════════════════════════════════════════════════════════════
    A page switch emptied the panel the moment it was asked for (grey bars
    while the next page's sections were fetched), then showed the next
    page's list while an imported theme's canvas was still drawing that page
    behind the one on screen: About's page beside Home's list for a second.
    The panel now keeps the list it has, untouchable, until the canvas has
    the next page in front (CompatCanvas onPageShown), and both change in
    the same frame. A Storelib theme's canvas draws the new sections in the
    same render, so for it this is only the fetch. Never longer than
    LIST_HOLD_MS, whatever the canvas says.

    Round 74: LIST_HOLD_MS was 3 s, and a Materia page takes longer than
    that to come in on a phone, or while the rest of the theme's sections are
    still on their way: the list showed Product's sections beside Home on the
    canvas for 4 s at CPU 4x (scripts/check-editor-page-switch-r74.mjs), and
    a row pressed then selected a section that was not on the canvas. The
    hold now lasts as long as the canvas can take to bring a page forward
    (its sections read, BEHIND_CAP_MS) and ends at once when the canvas says
    it could not draw the page (onPageFailed, below).
  */
  const [compatShownPage, setCompatShownPage] = useState<string | null>(null)
  const panelPage = `${currentPage}|${currentPage === "product" ? selectedProductId ?? "" : ""}`
  const panelHeldForCanvas = importedTheme.current && compatShownPage !== null && compatShownPage !== panelPage
  const panelHeld = sectionsLoading || panelHeldForCanvas
  const panelSections = useRef(sections)
  if (!panelHeld) panelSections.current = sections
  useEffect(() => {
    if (!panelHeldForCanvas) return
    const t = window.setTimeout(() => setCompatShownPage(panelPage), LIST_HOLD_MS)
    return () => window.clearTimeout(t)
  }, [panelHeldForCanvas, panelPage])
  /*
    THE CANVAS COULD NOT DRAW THE PAGE PICKED (round 74). The page on screen
    stays (compat-canvas.tsx keeps it, and reports the failure), so the editor
    goes back to it rather than naming a page the canvas is not showing, and
    says so once. Never a reload: what is unsaved stays where it is.
  */
  const compatPageFailed = useCallback((failed: string) => {
    const shown = compatShownPageRef.current
    toast.error("Couldn't show that page. Try again.", { id: "wb-page-open" })
    if (!shown || shown === failed) return
    const [key, product] = shown.split("|")
    if (!product) void handlePageChangeRef.current(key as PageKey)
    else setCompatShownPage(failed)
  }, [])
  const compatShownPageRef = useRef(compatShownPage)
  compatShownPageRef.current = compatShownPage
  /**
   * The address of a link that points at no page of this site, so the canvas
   * can say so instead of appearing to ignore the click. Cleared by any
   * successful page change, because arriving somewhere answers it.
   */
  const [missingPath, setMissingPath] = useState<string | null>(null)
  /** Counts page and product switches, so only the last one asked for is drawn (a slower answer to an earlier one is dropped). */
  const pageNav = useRef(0)
  // If the editor is opened directly on a product deep-link, keep the canvas
  // in "loading" state from the very first render until the deep-link effect
  // has injected `_product_data` — otherwise the canvas would briefly render
  // the bare product template (placeholder "Product Title / $29.99 / Product
  // image") between `loadData` finishing and `handleSelectProductPage` being
  // called.
  const [canvasLoading, setCanvasLoading] = useState(() => {
    if (typeof window === "undefined") return false
    const parsed = parsePreviewFromSearch(window.location.search)
    return parsed.page === "product" && (!!parsed.productSlug || !!parsed.productTitle)
  })
  const [notification, setNotification] = useState<{ message: string; type: "success" | "error" } | null>(null)
  const notificationTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  /* A save that did not go through: the banner at the top of the canvas until the next one does (lib/website-builder/save-problem.ts). */
  const [saveProblem, setSaveProblem] = useState<SaveProblem | null>(null)
  /*
    WHERE THE NOTICE STANDS ON A COMPUTER (round 51): over the canvas, not the
    window, and above Ask Storelib's dock at its foot. Read once, when a notice
    opens, from the card and the dock themselves, so the notice and the dock
    share one number rather than two guesses (CLAUDE.md, measure once).
  */
  const [noticeBox, setNoticeBox] = useState<{ left: number; width: number; bottom: number } | null>(null)
  const showNotification = useCallback((message: string, type: "success" | "error" = "success") => {
    if (notificationTimer.current) clearTimeout(notificationTimer.current)
    const card = typeof document !== "undefined" ? document.getElementById("wb-preview-root")?.getBoundingClientRect() : null
    if (card && card.width > 0) {
      /* The dock is laid over the whole canvas; what shows at its foot is its pill. */
      const dock = document.querySelector("[data-ask-dock][data-state='pill'] [data-ask-pill]")?.getBoundingClientRect()
      const clear = dock && dock.height > 0 && dock.bottom > card.bottom - 160 ? window.innerHeight - dock.top + 12 : window.innerHeight - card.bottom + 24
      setNoticeBox({ left: Math.round(card.left), width: Math.round(card.width), bottom: Math.round(Math.max(24, clear)) })
    } else setNoticeBox(null)
    setNotification({ message, type })
    notificationTimer.current = setTimeout(() => setNotification(null), 4000)
  }, [])
  const [customPages, setCustomPages] = useState<{ id: string; name: string; key: PageKey }[]>([])
  /* Every page the install has a row for: an imported theme's switcher lists exactly these (compatPages). */
  const [rowPageKeys, setRowPageKeys] = useState<string[]>([])
  /**
   * Which of the builder's migrations have been run. Only used to SAY what
   * is missing where it costs something — the publish panel warns when a
   * publish will not be backed up — so a failure to ask leaves the editor
   * exactly as it was.
   */
  const [backupsReady, setBackupsReady] = useState<boolean | null>(null)
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const res = await fetch("/api/website-builder/setup")
        if (!res.ok) return
        const d = (await res.json()) as { setup?: { backups?: boolean } }
        if (alive && typeof d.setup?.backups === "boolean") setBackupsReady(d.setup.backups)
      } catch {
        /* the editor works the same either way; this only adds a sentence */
      }
    })()
    return () => { alive = false }
  }, [])
  const [addPageOpen, setAddPageOpen] = useState(false)
  const [newPageTitle, setNewPageTitle] = useState("")
  const [addingPage, setAddingPage] = useState(false)

  /**
   * ===========================================================================
   *  UNDO AND REDO, TAKEN FROM REFS SO THEY ARE NEVER STALE
   * ===========================================================================
   * `pushUndo` used to close over `sections` and `settingsDraft`, so it was a
   * new function on every keystroke — and any handler that wanted to call it
   * had to list it as a dependency or capture an old one that would snapshot
   * an old page. Several handlers did neither: they simply did not call it,
   * which is why hiding a section, dragging one, or nudging one up or down
   * could not be undone at all. Undo went back past them to whatever edit had
   * last bothered to record itself, which is worse than not offering it.
   *
   * Reading the latest values out of refs makes all three stable, so a
   * mutation can record itself without dragging a dependency chain behind it,
   * and every mutation below does.
   */
  const [undoStack, setUndoStack] = useState<{ sections: SectionInstance[]; settings: ThemeSettingsValues }[]>([])
  const [redoStack, setRedoStack] = useState<{ sections: SectionInstance[]; settings: ThemeSettingsValues }[]>([])

  const sectionsRef = useRef(sections)
  sectionsRef.current = sections
  /* A change drawn ahead of the deferred canvas is only ever what the editor holds now (lib/website-builder/live-settings.ts, echoes). */
  useLayoutEffect(() => {
    reconcileEchoes((id) => sectionsRef.current.find((s) => s.id === id))
    reconcileThemeEcho(settingsRef.current as Record<string, unknown>)
  })
  const settingsRef = useRef(settingsDraft)
  settingsRef.current = settingsDraft
  const undoRef = useRef(undoStack)
  undoRef.current = undoStack
  const redoRef = useRef(redoStack)
  redoRef.current = redoStack

  /**
   * The page as it is right now, BY REFERENCE (round 34). Every edit in this
   * file makes new objects for what it changes and keeps the rest (the
   * canvas's memo depends on exactly that), so a step can hold the page
   * itself: nothing later reaches it.
   *
   * It was a deep copy (JSON round trip of every section), and an Undo then
   * put back forty new section objects for one changed: every section on
   * the page drew again, the canvas's memo missed on all of them, and each
   * step of the history held a full copy of the page. Measured on 44
   * sections (scripts/check-editor-sections.mjs), eight Undos drew 100
   * sections; by reference, only the ones the step changes.
   */
  const snapshotNow = useCallback(
    () => ({
      sections: sectionsRef.current,
      settings: settingsRef.current,
    }),
    [],
  )

  /** Ends the run of edits now (lib/website-builder/undo-run.ts cut): set once the run exists, below. */
  const cutUndoRun = useRef<() => void>(() => {})

  /** Thirty steps. Anything a person can remember doing, they can undo. */
  const pushUndo = useCallback(() => {
    setUndoStack(prev => [...prev.slice(-30), snapshotNow()])
    setRedoStack([])
    /*
      A step of its own (a delete, a move) ends the run of typing before it,
      so typing again after it is a step of its own too. It used to join the
      run that was still open: Undo then took back the typing after the
      delete together with the delete.
    */
    cutUndoRun.current()
  }, [snapshotNow])

  /**
   * One step for a run of edits, and the step is what came BEFORE the run
   * (lib/website-builder/undo-run.ts): taken half a second after the typing
   * stopped, it was the page after the edit, and Undo did nothing.
   *
   * Declared here, beside `pushUndo`, because callers above it in the file
   * need it in their dependency list and a `const` cannot be named before it
   * exists.
   */
  const pushUndoLatest = useRef(pushUndo)
  pushUndoLatest.current = pushUndo
  const [undoRun] = useState(() => createUndoRun(() => pushUndoLatest.current()))
  cutUndoRun.current = undoRun.cut
  const endUndoRun = undoRun.end
  const debouncedPushUndo = undoRun.step

  /**
   * THE STACK BELONGS TO THE PAGE IT WAS RECORDED ON.
   *
   * A snapshot is the whole page: `sections` and the theme settings. Switch
   * page and `sections` is replaced wholesale, but the stack was never
   * cleared — so the next Undo wrote the PREVIOUS page's sections onto the
   * page now open, marked it dirty, and autosave persisted that a second and
   * a half later. Silent, and it destroys a page somebody was not even
   * looking at.
   *
   * Cleared on every page change, so Undo either undoes something you did on
   * this page or does nothing at all.
   */
  pushUndoRef.current = debouncedPushUndo
  aiPushUndoRef.current = undoRun.aiStep

  const clearHistory = useCallback(() => {
    endUndoRun()
    setUndoStack([])
    setRedoStack([])
  }, [endUndoRun])

  const handleUndo = useCallback(() => {
    /* What a run streamed and is still waiting to be taken in is in first: Undo takes back the run as the person saw it. */
    aiOps.flush()
    /* And a section the canvas already shows: Undo takes back the add the person saw (A SECTION JUST ADDED, CANVAS FIRST). */
    if (afterAddLands(() => handleUndo())) return
    flushPendingAdd()
    const stack = undoRef.current
    if (stack.length === 0) return
    /* An edit after an Undo is a step of its own, not the end of the run before it. */
    endUndoRun()
    const last = stack[stack.length - 1]
    setRedoStack(prev => [...prev, snapshotNow()])
    setSections(last.sections)
    setSettingsDraft(last.settings)
    setUndoStack(prev => prev.slice(0, -1))
    setIsDirty(true)
  }, [snapshotNow, endUndoRun, aiOps, flushPendingAdd, afterAddLands])

  const handleRedo = useCallback(() => {
    if (afterAddLands(() => handleRedo())) return
    flushPendingAdd()
    const stack = redoRef.current
    if (stack.length === 0) return
    endUndoRun()
    const last = stack[stack.length - 1]
    setUndoStack(prev => [...prev, snapshotNow()])
    setSections(last.sections)
    setSettingsDraft(last.settings)
    setRedoStack(prev => prev.slice(0, -1))
    setIsDirty(true)
  }, [snapshotNow, endUndoRun, flushPendingAdd, afterAddLands])

  /**
   * Bring a section into the CANVAS, and only when none of it is on screen.
   *
   * `scrollIntoView` was the call here once, and it scrolls every ancestor
   * it needs to: the clipped wrapper around the card and, on iOS, the window
   * itself. One container, scrolled by hand (see revealWithin).
   *
   * And it used to bring the section to the top EVERY time, which is the
   * "I click something and it scrolls to it" in the report: a row picked in
   * the layer list, a section just added at a gap you were looking at, a
   * duplicate, each slid the page up under the eye to put a section that was
   * already showing at the top. Now a section any part of which is on
   * screen stays exactly where it is.
   */
  /* Round AH: `glide` for a section just made (added, pasted, duplicated, written by the AI): brought smoothly near the top, in an imported theme's frame too. */
  /* `afterMs`: how long to wait first, for something still moving over the canvas (the Ask sheet going down). */
  /* `since` (Date.now()): only if the person has not moved the canvas themselves since then (the end of an AI run they scrolled away during). */
  const canvasScrolledAt = useRef(0)
  /* `unlessSeen` (round 84): not when most of it is already showing (the end of an AI run on the section being looked at). It is still marked. */
  const revealSection = useCallback((sectionId: string, glide = false, afterMs?: number, since?: number, unlessSeen = false) => {
    setTimeout(() => {
      const el = document.getElementById(`wb-section-${sectionId}`)
      const scroller = document.getElementById("wb-preview-root")
      /* What is over the canvas (the open Ask card on a computer; the dock itself is a layer the size of the canvas), measured here once: "in view" means clear of it. */
      const cover = unlessSeen ? document.querySelector('[data-ask-dock][data-state="open"] [data-ask-card]')?.getBoundingClientRect() : null
      const seen = unlessSeen && !!el && !!scroller && settledInView(clearOf(scroller.getBoundingClientRect(), cover && cover.height > 0 ? cover : null), el.getBoundingClientRect())
      if (el && scroller && !seen && !(since !== undefined && canvasScrolledAt.current >= since)) {
        if (glide) glideWithin(scroller, el)
        else revealWithin(scroller, el)
      }
      if (glide && typeof window !== "undefined") window.dispatchEvent(new CustomEvent(REVEAL_EVENT, { detail: { id: sectionId, ...(since !== undefined ? { since } : {}) } }))
    }, afterMs ?? (glide ? 120 : 80))
  }, [])
  /* The person's own wheel or finger over a Storelib theme's canvas (an imported theme's frame keeps its own: canvas-bridge.ts). */
  useEffect(() => {
    const mark = (e: Event) => { if ((e.target as Element | null)?.closest?.("#wb-preview-root")) canvasScrolledAt.current = Date.now() }
    window.addEventListener("wheel", mark, { passive: true, capture: true })
    window.addEventListener("touchmove", mark, { passive: true, capture: true })
    return () => {
      window.removeEventListener("wheel", mark, { capture: true })
      window.removeEventListener("touchmove", mark, { capture: true })
    }
  }, [])

  /**
   * A page section dragged onto another's place (sections-list.tsx, through
   * controls/use-reorder.ts, which also gives the taps: medium on pick up, a
   * light one each time the slot changes, medium on the drop).
   */
  const reorderSection = useCallback((fromId: string, toId: string) => {
    if (fromId === toId) return
    // After the no-op check, so a drag that lands back where it started is
    // not an undo step that undoes nothing.
    pushUndo()
    setSections(prev => {
      /* The page's own sections move; the Header and Footer groups keep their places around them. */
      const g = splitGroups(prev)
      const oldIdx = g.template.findIndex(s => s.id === fromId)
      const newIdx = g.template.findIndex(s => s.id === toId)
      if (oldIdx === -1 || newIdx === -1) return prev
      return [...g.header, ...arrayMove(g.template, oldIdx, newIdx), ...g.footer, ...g.overlay]
    })
    setIsDirty(true)
  }, [pushUndo])

  /**
   * Move a body section one place. The header and the footer are chrome and
   * do not take part; a step past either end is a no-op rather than an error,
   * because the buttons that call this are disabled at the ends and a guard
   * that throws would be a guard for a case that cannot happen.
   */
  const moveSectionBy = useCallback((sectionId: string, step: -1 | 1) => {
    /**
     * Recorded BEFORE the move, and only when there is a move to record: the
     * buttons are disabled at the ends, but a keyboard or a stale render can
     * still ask for a step past one, and an undo entry for a no-op is an undo
     * press that appears to do nothing.
     */
    /* Inside its own group: a page section among the page's, an announcement bar inside the Header group. */
    const own = sectionsRef.current.find((x) => x.id === sectionId)
    if (!own) return
    const group = groupOf(own)
    const body = splitGroups(sectionsRef.current)[group]
    const from = body.findIndex((x) => x.id === sectionId)
    const to = from + step
    if (from === -1 || to < 0 || to >= body.length) return
    pushUndo()
    hapticTap("light")
    setSections((prev) => {
      const g = splitGroups(prev)
      const list = g[group]
      const from = list.findIndex((x) => x.id === sectionId)
      const to = from + step
      if (from === -1 || to < 0 || to >= list.length) return prev
      const next = { ...g, [group]: arrayMove(list, from, to) }
      return [...next.header, ...next.template, ...next.footer, ...next.overlay]
    })
    setIsDirty(true)
  }, [pushUndo])

  // Returns sections array — callers can inject product data before setting state
  // Home is the source of truth for header/footer across the entire site.
  // Every non-home page in the editor (and on the live site) renders using
  // home's header/footer rather than its own persisted copy, so custom/about/
  // contact/product pages can never drift visually from home.
  const fetchHomeHeaderFooter = useCallback(async (): Promise<Chrome> => {
    /* Every wait here ends (lib/website-builder/load-guard.ts): a request that never answers is an error, not a canvas that never draws. */
    /*
      Asked again, quietly, on a 5xx or a request that never answered, and a
      401 asked about first (lib/website-builder/session-keep.ts). A 5xx was
      read as "home has no header": the page was drawn without its chrome.
    */
    const res = await readSections(`/api/website-builder/themes/${installId}/sections?page=home`)
    if (!res.ok) return {}
    const data = await deadline(res.json(), BODY_MS, "the home page's sections")
    const loaded: SectionInstance[] = data.sections ?? []
    /* The whole Header and Footer groups: an announcement bar above the header is on every page too. */
    return chromeOf(loaded)
  }, [installId])

  /**
   * The same rule the published site uses, imported rather than written
   * twice. It was two copies, and they had drifted: the editor merged home's
   * chrome and the live site rendered each page's own, so a stale footer was
   * invisible in the one place somebody would check it.
   */
  /*
    A SITE WHOSE CHROME IS HOME'S ONLY (an AI blank start, theme setting
    site_chrome "home", lib/website-builder/universal-chrome.ts): a page's
    own stored header is never drawn in place of home having none, here as on
    the live site. Read from a ref, so the function stays the same one.
  */
  const homeChromeOnlyRef = useRef(false)
  homeChromeOnlyRef.current = homeChromeOnly(settingsDraft as Record<string, unknown>)
  const mergeWithHomeHeaderFooter = useCallback(
    (page: SectionInstance[] | null | undefined, chrome: Chrome) => withUniversalChrome(page, homeChromeOnlyRef.current ? homeOnlyChrome(chrome) : chrome),
    [],
  )

  /** Which pages the server answered with sections it built rather than stored (fetchPageSections). */
  const generatedPages = useRef(new Set<string>())
  /* `held`: a quiet read's version is kept there, not taken, until its sections are on screen (round 82, draft-versions-client.ts holdRead). */
  const fetchPageSections = useCallback(async (page: PageKey, held?: { version?: string }): Promise<SectionInstance[]> => {
    /* Asked again quietly first (readSections): a server that blinked is not a page that could not be opened. */
    const res = await readSections(`/api/website-builder/themes/${installId}/sections?page=${page}`)
    /* A server error is not an empty page: drawn as one, the next autosave would have written it over the real one. */
    if (res.status >= 500 || res.status === 429) throw new Error(`the ${page} page answered ${res.status}`)
    if (!res.ok) return []
    const data = await deadline(res.json(), BODY_MS, `the ${page} page's sections`)
    // The server's own answer to "is the draft ahead of live". See `unpublished`.
    if (data.has_draft) setUnpublished(true)
    /* The version a save of this page is made from (round 81). */
    if (typeof data.version === "string") {
      if (held) held.version = data.version
      else draftVersions.current.pages.set(page, data.version)
    }
    /* Built from home and the settings, not stored: kept for a moment only (pageCache, below). */
    if (data.generated === true) generatedPages.current.add(page)
    else generatedPages.current.delete(page)
    let loaded: SectionInstance[] = data.sections ?? []

    // `_product_data` is a runtime-only injection used by the preview; it
    // must never be trusted from storage (legacy installs persisted it). If
    // we leave stale data in, switching between product pages shows the
    // previous product because the injection only overwrites when the new
    // productData resolves — a transient API failure would otherwise reveal
    // the wrong product.
    loaded = loaded.map(sec => {
      /* A tabs section saved before `tab_animation` (lib/website-builder/section-anchors withTabSwitchKey). */
      sec = withTabSwitchKey(sec)
      if (!sec.settings || !("_product_data" in sec.settings)) return sec
      const { _product_data: _omit, ...rest } = sec.settings as Record<string, unknown>
      return { ...sec, settings: rest }
    })

    /**
     * A HEADER AND A FOOTER ON A PAGE THAT HAS NOTHING, not on every page.
     * A brand new page is given the theme's two. A page with sections and no
     * header is a site whose header was deleted, or one whose header is a
     * section file of its own (its Header group says which), and putting the
     * built-in back on it every time it opened was the second header.
     */
    const empty = loaded.length === 0 && !importedTheme.current
    if (empty) {
      const hs = SECTION_SCHEMAS["header"]
      if (hs) loaded = [{ id: `header-${Date.now()}`, type: "header", name: hs.name, settings: hs.presets?.[0]?.settings ?? {}, blocks: hs.presets?.[0]?.blocks ?? [], hidden: false }, ...loaded]
    } else {
      // Backfill default nav links for legacy headers that were seeded with empty blocks
      const hs = SECTION_SCHEMAS["header"]
      const preset = hs?.presets?.[0]
      loaded = loaded.map(sec => {
        if (sec.type !== "header" || importedTheme.current) return sec
        const needsNav = !sec.blocks || sec.blocks.length === 0
        if (!needsNav || !preset?.blocks?.length) return sec
        return {
          ...sec,
          blocks: preset.blocks.map(b => ({
            id: `${b.id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            type: b.type,
            settings: { ...b.settings },
          })),
        }
      })
    }
    if (empty) {
      const fs = SECTION_SCHEMAS["footer"]
      if (fs) loaded = [...loaded, { id: `footer-${Date.now()}`, type: "footer", name: fs.name, settings: fs.presets?.[0]?.settings ?? {}, blocks: fs.presets?.[0]?.blocks ?? [], hidden: false }]
    }

    // Auto-add Product section on product pages if missing
    if (page === "product" && !importedTheme.current && !loaded.some(s => s.type === "product")) {
      const ps = SECTION_SCHEMAS["product"]
      if (ps) {
        const headerIdx = loaded.findIndex(s => s.type === "header")
        const newSection: SectionInstance = { ...mainProductSection(`product-${Date.now()}`), name: ps.name }
        if (headerIdx !== -1) loaded.splice(headerIdx + 1, 0, newSection)
        else loaded.unshift(newSection)
      }
    }

    /* A product section saved before it had blocks: the blocks its old
       switches describe, in the sidebar where the creator can change them,
       the same ones the live page draws (lib/website-builder/product-page.ts). */
    loaded = loaded.map((s) => withProductBlocks(s))
    /* Delivery and pickup on a product section saved before the block existed, in the sidebar as on the live page; removed by the creator, it stays removed (lib/website-builder/product-page.ts withDeliveryBlock). */
    loaded = loaded.map((s) => withDeliveryBlock(s))
    /* Bundles and upsells the same way, so the sidebar has the block the live page draws (withOffersBlock). */
    loaded = loaded.map((s) => withOffersBlock(s))
    /* Storelib Reviews on, with "Add to product pages": the stars under the title and the reviews under the product, as the live page draws them, here to move or remove (lib/website-builder/product-page.ts withProductReviews). */
    if (page === "product" && !importedTheme.current) loaded = withProductReviews(loaded, data.reviews_on === true)

    return loaded
  }, [installId])

  /*
    ═══════════════════════════════════════════════════════════════════════
     A PAGE ALREADY READ OPENS FROM WHAT WAS READ (round 25)
    ═══════════════════════════════════════════════════════════════════════
    "Navigating between pages in the editor takes too long." Every switch
    asked the server for the page's sections after the press, and a page
    opened a minute ago was asked for again. Read ahead only on a link's
    hover in an imported theme's canvas, kept 15 seconds, and thrown away at
    the next edit anywhere, so almost every switch began with a round trip.

    Each page is now kept once read, for PAGE_AHEAD_MS:
      read ahead on a link's hover in an imported theme's canvas (the
      bridge's "intent", canvas-bridge.ts), on a row's hover in the page
      list, and the site's other pages once the editor is idle (THE SITE'S
      OTHER PAGES, READ ONCE THE EDITOR IS IDLE, below);
      the page being left, as it stands once its save has landed, or with
      nothing unsaved: what a read of it would answer (handlePageChange).
    What a page holds changes only here, from an agent, or from a push: an
    agent's or a push's change forgets them all (handleAgentEvents), a page
    written from here other than by its own save (the assistant building it,
    a policy written into it, made, deleted) is forgotten (forgetPage), the
    reload button reads afresh, and a page the server builds from home and
    the settings (`generated`: the shop, search, account pages) is kept
    GENERATED_AHEAD_MS. An edit on one page changes no other page's own
    sections, and what every page shares, the header and footer, is never
    taken from what was read but from the page on screen (handlePageChange),
    so an edit to the header is on the next page at once, saved or not.
  */
  /* Whether something here is unsaved, or being saved, read by what runs later than a render (handleAgentEvents). */
  const isDirtyRef = useRef(isDirty)
  isDirtyRef.current = isDirty
  const savingRef = useRef(saving)
  savingRef.current = saving
  /** Run inside a quiet load's one render, so a push's files and its page land together. */
  const afterQuietLoad = useRef<(() => void) | null>(null)
  const pageCache = useRef(new Map<string, { at: number; ttl: number; read: Promise<SectionInstance[]> }>())
  /** A page written other than by its own save (or all of them): read afresh when it is next opened. */
  const forgetPage = useCallback((page?: string) => {
    if (page === undefined) pageCache.current.clear()
    else pageCache.current.delete(page)
  }, [])
  const cachedPage = useCallback((page: string): Promise<SectionInstance[]> | null => {
    const had = pageCache.current.get(page)
    if (had && Date.now() - had.at < had.ttl) return had.read
    if (had) pageCache.current.delete(page)
    return null
  }, [])
  const prefetchPageSections = useCallback((page: PageKey) => {
    if (page === "product" || page === currentPageRef.current || cachedPage(page)) return
    const read = fetchPageSections(page)
    const entry = { at: Date.now(), ttl: PAGE_AHEAD_MS, read }
    read.then(
      () => { if (generatedPages.current.has(page)) entry.ttl = GENERATED_AHEAD_MS },
      () => { if (pageCache.current.get(page) === entry) pageCache.current.delete(page) },
    )
    pageCache.current.set(page, entry)
  }, [fetchPageSections, cachedPage])
  /** A page's sections: what was read of it, a copy (the editor's state is never the copy kept), or asked for now. */
  const pageSectionsNow = (page: PageKey, fresh = false): Promise<SectionInstance[]> => {
    const had = fresh || page === "product" ? null : cachedPage(page)
    if (!had) {
      pageCache.current.delete(page)
      return fetchPageSections(page)
    }
    return had.then((list) => structuredClone(list), () => fetchPageSections(page))
  }
  /*
    THE HEADER AND FOOTER EVERY PAGE WEARS, FROM THE PAGE ON SCREEN. Every
    page in the editor is drawn in home's chrome (mergeWithHomeHeaderFooter),
    so the page on screen already wears the site's: as it stands, edits and
    all, which a read of home would only have once a save had landed. A
    group deleted here is an empty group, not one taken from the next page.
    Null on the password page, which wears none.
  */
  const siteChromeOf = (page: PageKey, list: SectionInstance[]): Chrome | null => {
    if (CHROMELESS_PAGES.has(page)) return null
    const c = chromeOf(list)
    const gone = chromeRemoved.current
    return {
      ...c,
      ...(gone.header && !c.headerGroup ? { headerGroup: [] } : {}),
      ...(gone.footer && !c.footerGroup ? { footerGroup: [] } : {}),
      ...(gone.overlay && !c.overlayGroup ? { overlayGroup: [] } : {}),
    }
  }
  /** The page being left, kept as a read of it would now answer: only once its save has landed (or with nothing to save). */
  const keepPageLeft = (page: PageKey, list: SectionInstance[], saved: boolean, wasDirty: boolean) => {
    if (page === "product") return
    if (!saved) { pageCache.current.delete(page); return }
    if (wasDirty) generatedPages.current.delete(page)
    const ttl = generatedPages.current.has(page) ? GENERATED_AHEAD_MS : PAGE_AHEAD_MS
    pageCache.current.set(page, { at: Date.now(), ttl, read: Promise.resolve(structuredClone(sectionsForSave(list))) })
  }
  /*
    WHAT WAS DONE ON THE PAGE BEING LEFT WHILE THE NEXT ONE CAME (round 87).
    A switch saves the page it leaves as it was at the press, and that page
    stays on screen, and editable, until the next one is in hand. On a slow
    network that is seconds: words typed then were drawn, the button said
    Save, and the next page replaced them without their being written
    anywhere. Asked once the next page is in hand and before it is shown:
    what changed since the press is saved to the page it was made on, by
    the latest saveDraft, whose page is still the one being left.
  */
  const saveLateEdits = async (leavingSections: SectionInstance[], leavingDirty: boolean): Promise<{ list: SectionInstance[]; saved: boolean } | null> => {
    const list = sectionsRef.current
    if (list === leavingSections && !(isDirtyRef.current && !leavingDirty)) return null
    return { list, saved: await saveDraftLatest.current({ quiet: true }) }
  }

  /*
    AN IMPORTED THEME'S PAGE, DRAWN BEFORE THE PRESS (round 25). The pointer
    resting on a page's link (in the canvas, or a row of the page list) reads
    its sections, and once they are in, the canvas draws that page out of
    sight with exactly the sections a press would open it with (compat-
    canvas.tsx, KEPT PAGES), so the press shows a page already loaded. At a
    computer only: a finger has no resting.
  */
  const [compatWarm, setCompatWarm] = useState<{ pageKey: string; sections: StoredSection[] } | null>(null)
  const warmAsked = useRef(0)
  const warmCompatPage = useCallback((page: PageKey) => {
    if (!importedTheme.current || page === "product" || page === currentPageRef.current) return
    if (typeof window !== "undefined" && window.innerWidth < 768) return
    /* A whole theme page drawn out of sight is the canvas's own work. A small device waits until the page is opened. */
    if (editorSpares()) return
    const read = cachedPage(page)
    if (!read) return
    const asked = ++warmAsked.current
    read.then((list) => {
      if (asked !== warmAsked.current || page === currentPageRef.current) return
      const chrome = siteChromeOf(currentPageRef.current, sectionsRef.current)
      if (!chrome) return
      const copy = structuredClone(list)
      setCompatWarm({ pageKey: page, sections: (CHROMELESS_PAGES.has(page) ? withoutChrome(copy) : mergeWithHomeHeaderFooter(copy, chrome)) as unknown as StoredSection[] })
    }, () => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cachedPage])
  const loadSections = useCallback(async (page: PageKey) => {
    const loaded = await fetchPageSections(page)
    setSections(loaded)
    setUndoStack([])
    setRedoStack([])
  }, [fetchPageSections])

  // Load install data.
  // Wrapped in try / finally so `loading` is ALWAYS cleared — even if the
  // fetch throws on a network error, a 5xx, or if the response JSON is
  // malformed. Without this the page would sit on the auth/loader spinner
  // forever, which is exactly what the user reported.
  /*
    `quiet`: read again under an editor that is already open (a push to the
    linked GitHub repository rewrote this page or the settings). The sidebar
    and the canvas keep what they show until the new draft is here and then
    take it in place, the open section stays open, and a read that fails
    leaves the editor as it was rather than covering it with Try again.
  */
  /* `peer`: read again because another tab of this site saved (peerHeard, round 81). */
  const loadData = useCallback(async (opts: { quiet?: boolean; peer?: boolean } = {}) => {
    const quiet = opts.quiet === true
    /*
      THE NEWEST OPEN WINS (round 51). Try again, an automatic retry and the
      first read could all be on their way at once, and whichever answered
      last was what the editor showed, an older failure over a newer success
      included. Each open is numbered; one that is no longer the newest
      changes nothing when it answers.
    */
    const epoch = quiet ? openEpoch.current : ++openEpoch.current
    const stale = () => !quiet && epoch !== openEpoch.current
    if (!quiet) {
      setLoading(true)
      setLoadSlow(false)
    }
    setLoadFailed(false)
    /*
      ALL AT ONCE, NOT ONE AFTER ANOTHER. The page's sections waited for the
      install to come back before they were even asked for, which put two
      signed-in round trips end to end in front of every opening of the
      editor (the "Fetching your sections" that stayed up). Neither needs the
      other, so both are asked for now. Caught here and read below, so an
      install that fails leaves nothing unhandled.
    */
    /* A quiet read's versions wait for what it read to be on screen (heldRead, below). */
    const pageRead: { version?: string } | undefined = quiet ? {} : undefined
    let settingsRead: { version: string | undefined } | undefined
    if (!quiet) heldRead.current = null
    const sectionsAsked = Promise.all([
      fetchPageSections(currentPage, pageRead),
      currentPage !== "home" ? fetchHomeHeaderFooter() : Promise.resolve<Chrome>({}),
    ]).then((v) => ({ ok: true as const, v }), (e: unknown) => ({ ok: false as const, e }))
    try {
    /* Asked again on a dropped connection or a 5xx, and never waited on forever; one that cannot be had is said over the canvas. */
    const res = await retrying(async () => {
      /* Sent again beside itself when it has not answered in HEDGE_MS (load-guard.ts hedged). */
      const r = await hedged(() => fetchSignedIn(() => fetchWithin(`/api/website-builder/themes/${installId}`, {}, SECTIONS_WAIT_MS)), HEDGE_MS)
      if (r.status >= 500 || r.status === 429) throw new Error(`the website answered ${r.status}`)
      return r
    }, [700, 2000])
    if (stale()) return false
    if (!res.ok) {
      reportLoadProblem("editor", `the website answered ${res.status}`)
      if (!quiet) {
        setLoadFailure({ status: res.status, online: typeof navigator === "undefined" || navigator.onLine !== false })
        setLoadFailed(true)
      }
      setLoading(false)
      /* A push waiting on this read still lands its files and its lines. Dropped here, it showed only after a reload. */
      const alongside = afterQuietLoad.current
      afterQuietLoad.current = null
      if (alongside) startTransition(alongside)
      return false
    }
    const data = await deadline(res.json(), BODY_MS, "the website")
    if (stale()) return false
    const inst: ThemeInstall = data.install
    /* A team member's pictures go into the store owner's folder (lib/website-builder/team-upload-owner). */
    setWebsiteUploadOwner(typeof data.storeOwner === "string" ? data.storeOwner : null)
    setTeamMember(typeof data.storeOwner === "string")
    setInstall(inst)
    if (data.username) setUsername(data.username)
    if (data.creatorFacts && typeof data.creatorFacts === "object") setCreatorFacts(data.creatorFacts as CreatorFacts)
    setBuilderCommunities(data.communities && typeof data.communities === "object" ? (data.communities as BuilderCommunities) : null)
    setBuilderForms(data.forms && typeof data.forms === "object" ? (data.forms as BuilderForms) : null)
    setBuilderCollections(data.collections && typeof data.collections === "object" ? (data.collections as BuilderCollections) : null)
    setSiteHandle(typeof data.siteHandle === "string" && data.siteHandle ? data.siteHandle : null)
    setLiveElsewhere(typeof data.liveName === "string" ? data.liveName : data.liveName === null ? null : undefined)

    /**
     * ═════════════════════════════════════════════════════════════════════
     *  THE PAGES A CREATOR MADE THEMSELVES
     * ═════════════════════════════════════════════════════════════════════
     * `customPages` was React state and nothing else: a page made in this
     * session showed up in the switcher, and on the next reload it was gone
     * from the list while its sections sat in the database, reachable by
     * nothing. The rows were always here in the response, and ignored.
     *
     * The four keys below are the theme's own. Everything else in the table
     * is a page a person made, and its name comes from its key because that
     * is what a key is: "size-guide" was typed as "Size guide".
     */
    const restored = (inst.pages ?? [])
      .map((pg) => String(pg.page_key))
      .filter((key) => key && !BUILT_IN_PAGE_KEYS.has(key))
      .sort((a, b) => a.localeCompare(b))
      .map((key) => ({ id: key, name: pageTitleFromKey(key), key: key as PageKey }))
    setCustomPages(restored)
    setRowPageKeys((inst.pages ?? []).map((pg) => String(pg.page_key)).filter(Boolean))

    // Load settings
    const settings = inst.settings
    const loadedSettings = settings?.draft_settings ?? settings?.settings ?? {}
    /* The version a save of the settings is made from (round 81); an older server sends none and is saved as before. */
    const settingsVersionRead = typeof data.settingsVersion === "string" ? data.settingsVersion : undefined
    if (quiet) settingsRead = { version: settingsVersionRead }
    else draftVersions.current.settings = settingsVersionRead
    if (compatOf(loadedSettings)) {
      importedTheme.current = true
      /* An imported theme's canvas code is asked for now; its files once this read has answered (round 65, warmCompatCode). */
      warmCompatCode()
      rememberCompatInstall(installId)
    } else {
      try { window.localStorage.removeItem(compatHintKey(installId)) } catch { /* see the prefetch above */ }
    }
    /* Every theme shows the store's menus. Until the store has any, the live theme's are offered, or this theme's own when nothing is live yet. */
    const offered = data.storeMenus as { available?: boolean; stored?: boolean; menus?: unknown } | undefined
    if (offered?.available) {
      const menus = offered.menus && typeof offered.menus === "object" && !Array.isArray(offered.menus) ? (offered.menus as Record<string, unknown>) : {}
      if (offered.stored || Object.keys(menus).length > 0) (loadedSettings as Record<string, unknown>).menus = menus
      storeMenusRef.current = { available: true, synced: JSON.stringify(cleanMenus((loadedSettings as Record<string, unknown>).menus)) }
    }

    /*
      NO MADE UP SITE TITLE. This filled an empty one with "{username} |
      Storelib", so a new site's tab and search result named Storelib and a
      handle rather than the store. An empty site title now means the
      store's name, on the live page and in SEO & Social's preview alike
      (lib/website-builder/tab-title.ts). Two titles this used to write
      before that, which nobody typed, are cleared to the same; whatever a
      creator saved is left as they saved it.
    */
    {
      const current = typeof loadedSettings.seo_title === "string" ? loadedSettings.seo_title.trim() : ""
      /* "{username} | Storelib" (and the site's own handle) is the one this wrote most: the same old default, cleared too. */
      const madeUp = [inst.name, data.username, data.siteHandle].filter((v): v is string => typeof v === "string" && !!v).map((v) => `${v} | Storelib`.toLowerCase())
      if (current === "My Store | Storelib" || madeUp.includes(current.toLowerCase())) loadedSettings.seo_title = ""
    }

    // Load sections for current page. If not on home, fetch home's
    // header/footer in parallel and splice them in — home is the universal
    // source of truth for header/footer.
    const asked = await sectionsAsked
    if (stale()) return false
    if (!asked.ok) throw asked.e
    const [loadedRaw, homeHF] = asked.v
    /* Before the page is dressed in home's chrome below: whether home's is the only chrome (settingsDraft is set after). */
    homeChromeOnlyRef.current = homeChromeOnly(loadedSettings as Record<string, unknown>)
    /**
     * HOME GETS THE RULE TOO, and that is not a no-op.
     *
     * This read `currentPage !== "home" ? merge : loadedRaw`, so every page
     * on the site had its header put first and its footer put last except
     * the one page the chrome is copied FROM. A header dragged into the
     * middle of home therefore rendered in the middle on home and at the top
     * everywhere else — which is the header that "is not universal". Home's
     * own chrome is the source, so it is what home is dressed in.
     */
    /* The password page wears no chrome, on the live site or here (lib/website-builder/universal-chrome). */
    const loaded = CHROMELESS_PAGES.has(currentPage) ? withoutChrome(loadedRaw) : mergeWithHomeHeaderFooter(loadedRaw, currentPage !== "home" ? homeHF : chromeOf(loadedRaw))

    // Sync logo between header section and theme settings on initial load
    const header = loaded.find(s => s.type === "header")
    if (header) {
      // Settings bag values are typed loosely (unknown | Record<string, unknown>);
      // coerce via string() to keep downstream types happy.
      const headerLogo = typeof header.settings.logo_url === "string" ? header.settings.logo_url : ""
      const themeLogo = loadedSettings.logo_url
      // If header has a logo but theme settings doesn't, populate theme settings
      if (headerLogo && !themeLogo) {
        loadedSettings.logo_url = headerLogo
        if (header.settings.logo_height) loadedSettings.logo_width = header.settings.logo_height
      }
      // If theme settings has a logo but header doesn't, populate header
      else if (themeLogo && !headerLogo) {
        header.settings.logo_url = themeLogo
        if (loadedSettings.logo_width) header.settings.logo_height = loadedSettings.logo_width
      }

      // Mobile logo sync (header ↔ theme)
      const headerMobileLogo = header.settings.mobile_logo_url
      const themeMobileLogo = loadedSettings.mobile_logo_url
      if (headerMobileLogo && !themeMobileLogo) {
        loadedSettings.mobile_logo_url = headerMobileLogo as string
        if (header.settings.mobile_logo_height) loadedSettings.mobile_logo_width = header.settings.mobile_logo_height as number
      } else if (themeMobileLogo && !headerMobileLogo) {
        header.settings.mobile_logo_url = themeMobileLogo
        if (loadedSettings.mobile_logo_width) header.settings.mobile_logo_height = loadedSettings.mobile_logo_width
      }
      // use_mobile_logo flag sync — header is source of truth when set
      if (typeof header.settings.use_mobile_logo === "boolean") {
        loadedSettings.use_mobile_logo = header.settings.use_mobile_logo
      } else if (typeof loadedSettings.use_mobile_logo === "boolean") {
        header.settings.use_mobile_logo = loadedSettings.use_mobile_logo
      }
    }

    /* Read under an open editor: an edit made while it was on its way is not written over (the conflict line asks which to keep). */
    const alongside = afterQuietLoad.current
    afterQuietLoad.current = null
    /* A push that arrived while the canvas was moving waits until the gesture rests, then lands. */
    if (quiet) await whenCanvasRests()
    // A push may finish loading after the creator opened another page.
    // Its shared files still land, but its old sections must not replace that page.
    if (quiet && currentPage !== currentPageRef.current) { alongside?.(); return }
    if (quiet && (isDirtyRef.current || savingRef.current)) {
      /*
        Another tab's save, read under an edit made while the read was on its way (round 82): the same choice its
        conflict line offers (keep mine, or theirs), said as another tab's, with the version Keep mine saves over.
      */
      if (opts.peer) {
        draftConflict.current = { target: "page", page: currentPage, version: pageRead?.version }
        setSyncConflict((c) => c ?? { what: "this page", by: "another tab or device", kind: "draft" })
      } else setSyncConflict((c) => c ?? { what: "this page", by: "GitHub" })
      if (alongside) startTransition(alongside)
      return
    }
    /* One render, and a low priority one: the page stays usable while it takes the draft. */
    if (quiet) {
      /* Taken when what this read laid down is what is on screen, and not if an edit drawn from the older copy got there first (round 82). */
      const read = holdRead(currentPage, pageRead?.version, settingsRead)
      heldRead.current = read
      /*
        ANOTHER TAB'S SAVE ENDS THIS TAB'S HISTORY (round 91, scripts/check-editor-hunt-r91.mjs
        peer-save-then-undo). Each step is the whole page as this tab had it, before the other tab's
        work: Undo put that back, autosave wrote it at the version just read, and the other tab's
        saved section was gone from the server without a word. Undo starts again from what is read here.
      */
      if (opts.peer) clearHistory()
      startTransition(() => {
        /* Laid over what is on screen: only the sections and values that differ are new objects, so only they draw again (incoming-diff.ts). */
        setSettingsDraft((prev) => { const next = shareSettings(prev, loadedSettings); laidDown(draftVersions.current, read, "settings", prev, next); return next })
        setSections((prev) => { const next = shareUnchanged(prev, loaded); laidDown(draftVersions.current, read, "sections", prev, next); return next })
        alongside?.()
      })
    } else {
      setSettingsDraft(loadedSettings)
      setSections(loaded)
      setLoadFailure(null)
      setLoadAutoTries(0)
    }
    return true
    } catch (err) {
      if (stale()) return false
      console.error("[editor] loadData failed:", err)
      reportLoadProblem("editor", err)
      if (!quiet) {
        setLoadFailure({ error: err, online: typeof navigator === "undefined" || navigator.onLine !== false })
        setLoadFailed(true)
      }
      const alongside = afterQuietLoad.current
      afterQuietLoad.current = null
      if (alongside) startTransition(alongside)
      return false
    } finally {
      if (!stale()) {
        setLoading(false)
        if (!quiet) setOpenSettled(true)
      }
    }
  }, [installId, currentPage, fetchPageSections, fetchHomeHeaderFooter, clearHistory])

  /*
    NEVER A LOADER WITH NOTHING TO PRESS FOR LONG (round 51). An open still
    on its way after OPEN_SLOW_MS says so over the loader, with Try again:
    the read keeps going underneath and opens the editor if it answers, and
    Try again starts a new one, which wins over the old (openEpoch).
  */
  useEffect(() => {
    if (!loading || loadFailed) return
    const t = window.setTimeout(() => {
      setLoadSlow(true)
      reportLoadProblem("editor", `the editor was still opening after ${OPEN_SLOW_MS / 1000}s`)
    }, OPEN_SLOW_MS)
    return () => window.clearTimeout(t)
  }, [loading, loadFailed])

  /* config/settings_data.json saved in the code editor wrote the values themselves: read in place, the way a push is, so the next autosave does not put the older copy back. */
  useEffect(() => {
    if (settingsFileVersion > 0) void loadData({ quiet: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsFileVersion])

  // `loadData` is intentionally fired exactly ONCE on mount. Re-running it
  // whenever its dep identity changes (which happens every time
  // `setCurrentPage` flips to a new page key) would refetch the bare page
  // template and overwrite the `_product_data` that `handleSelectProductPage`
  // just injected — producing the random "Product Title / $29.99 / Product
  // image" placeholder flash when switching to a product page. Page
  // navigation is already handled by `handlePageChange` /
  // `handleSelectProductPage`, so we do not need an automatic refetch here.
  const initialLoadRef = useRef(false)
  useEffect(() => {
    if (initialLoadRef.current) return
    initialLoadRef.current = true
    loadData()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /*
    A FIRST READ THAT FAILED FOR A REASON THAT PASSES IS TRIED AGAIN BY
    ITSELF (round 50): Storelib slow (a timeout, a 502, 503, 504 or 429), no
    answer at all, or a 500, a few more times over about a minute
    (LOAD_AUTO_RETRY_MS, with jitter), and at once when an offline browser
    is back online. Signed out, no access and not found are not: the same
    read would be refused the same way. Try again stays there throughout.
  */
  useEffect(() => {
    if (!loadFailed || !loadFailure) return
    const problem = explainLoadProblem(loadFailure, false)
    if (!problem.autoRetry) return
    if (problem.kind === "offline") {
      const back = () => void loadData()
      window.addEventListener("online", back, { once: true })
      return () => window.removeEventListener("online", back)
    }
    if (loadAutoTries >= LOAD_AUTO_RETRY_MS.length) return
    const wait = Math.round(LOAD_AUTO_RETRY_MS[loadAutoTries] * (1 + 0.25 * Math.random()))
    const t = window.setTimeout(() => {
      setLoadAutoTries((n) => n + 1)
      void loadData()
    }, wait)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadFailed, loadFailure])

  // Username is loaded from API in loadData

  // Check mobile view. When the editor itself is being opened on a phone,
  // force the preview into "mobile" device mode — otherwise we'd render the
  // 1200-wide desktop layout inside a 390px viewport and every header row
  // turns into a squished mess.
  useEffect(() => {
    /**
     * Crossing the line between a phone and a computer changes what
     * `aiOpen` means (a sheet, or the pill), so it is set for the side it
     * lands on: the pill shown on a computer unless it was closed, and the
     * sheet closed on a phone. Only on a crossing, never on an ordinary
     * resize, which must not reopen something somebody closed.
     */
    let wasMobile: boolean | null = null
    /*
      The size the canvas was showing before a window narrowed past the
      phone line, given back when it widens again: a window dragged narrow
      and back (or out of a computer's full screen) came back as a phone
      card in the desktop editor.
    */
    let shownBefore: DeviceMode | null = null
    const checkMobile = () => {
      const mobile = window.innerWidth < 768
      setIsMobileView(mobile)
      if (mobile) {
        const crossing = wasMobile !== true
        setDevice((d) => {
          if (crossing && shownBefore === null) shownBefore = d
          return "mobile"
        })
      } else if (wasMobile === true && shownBefore !== null) {
        const back = shownBefore
        shownBefore = null
        setDevice(back)
      }
      if (mobile !== wasMobile) setAiOpen(!mobile && !askDockClosed())
      wasMobile = mobile
    }
    checkMobile()
    window.addEventListener("resize", checkMobile)
    return () => window.removeEventListener("resize", checkMobile)
  }, [])

  /**
   * The editor's idle motions (the AI button's ring, the connection dot)
   * stop while the tab is hidden. An attribute on <html>, written straight
   * to the DOM: a state here would render all of the editor on every tab
   * switch to change one CSS rule.
   */
  useEffect(() => {
    const root = document.documentElement
    const sync = () => root.toggleAttribute("data-tab-hidden", document.visibilityState === "hidden")
    sync()
    document.addEventListener("visibilitychange", sync)
    return () => {
      document.removeEventListener("visibilitychange", sync)
      root.removeAttribute("data-tab-hidden")
    }
  }, [])

  /**
   * CLOSING THE TAB, RELOADING, TYPING ANOTHER ADDRESS. The browser's own
   * question is the only one a closing tab can ask, so it is asked for the
   * same three things the builder's dialog asks about: edits not saved yet,
   * a code file with changes, a save still going. Not after somebody has
   * already answered Discard or Save in that dialog (`leaveAnswered`).
   */
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (leaveAnswered.current) return
      if (isDirty || dirtyNow.current || codeDirty || saving || publishing) { e.preventDefault(); e.returnValue = "" }
    }
    window.addEventListener("beforeunload", handler)
    return () => window.removeEventListener("beforeunload", handler)
  }, [isDirty, codeDirty, saving, publishing])

  /**
   * THE SAME CARDS THE PUBLISHED PAGE IS GIVEN. The canvas draws a section
   * that reads `products`, a product picker, a product list or a collection
   * from these, and they come from the functions the live site calls
   * (`shopProducts` and `catalogCards` in lib/website-builder/shop-products.ts,
   * through /api/website-builder/products?cards=1). They were mapped here from
   * the page browser's list, which has no kind, no options, no gallery beyond
   * the first picture and no community filter, so the canvas drew cards the
   * site does not: an add button that read no kind, a second picture that was
   * never there, a count of products the shop does not list.
   *
   * Until they arrive the page browser's list stands in, through the same
   * `toCard`, so a product grid is never empty for the length of a request.
   * They are read again when the builder's tab comes back into view, because
   * a price or a photo is usually changed in another tab, and kept as the
   * same objects when nothing changed, so a section does not draw again for a
   * read that found what it already had.
   */
  const [liveCards, setLiveCards] = useState<{ shop: ProductCard[]; catalog: ProductCard[] } | null>(null)
  /* The first read of them has answered (or failed): an imported theme's first page waits for it (CompatCanvas dataReady). */
  const [liveCardsRead, setLiveCardsRead] = useState(false)
  const liveCardsKey = useRef("")
  const loadCards = useCallback(async () => {
    try {
      const res = await fetch("/api/website-builder/products?cards=1", { cache: "no-store" })
      if (!res.ok) return
      const data = await res.json()
      const shop = Array.isArray(data?.shop) ? (data.shop as ProductCard[]) : []
      const catalog = Array.isArray(data?.catalog) ? (data.catalog as ProductCard[]) : shop
      const key = JSON.stringify([shop, catalog])
      if (key === liveCardsKey.current) return
      liveCardsKey.current = key
      setLiveCards({ shop, catalog })
    } catch {
    } finally {
      setLiveCardsRead(true)
    }
  }, [])
  useEffect(() => {
    void loadCards()
    let last = Date.now()
    const again = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 15_000) return
      last = Date.now()
      void loadCards()
    }
    document.addEventListener("visibilitychange", again)
    window.addEventListener("focus", again)
    return () => {
      document.removeEventListener("visibilitychange", again)
      window.removeEventListener("focus", again)
    }
  }, [loadCards])
  const standIn = useMemo(
    () => products.map((p) => toCard({
      id: p.id,
      title: p.title,
      slug: p.slug,
      price_cents: p.price_cents,
      compare_at_cents: p.compare_at_cents,
      thumbnail_url: p.thumbnail_url,
      gallery_urls: p.gallery_urls,
      status: "published",
    })),
    [products],
  )
  /* What a section reads as `products`, and what a picker may name. */
  const shopCards = liveCards?.shop ?? standIn
  /*
    BEYOND THE NEWEST (round 86). The catalogue holds the shop's newest
    MAX_CATALOG_PRODUCTS. In a shop with more, a product a section names
    and the catalogue does not hold is read by itself (`picked`), and a
    picker's search asks the whole shop (`q`); both join the catalogue
    here, so the canvas draws that product and the picker shows and finds
    it. Each address is asked for once.
  */
  const [extraCards, setExtraCards] = useState<ProductCard[]>([])
  const askedRefs = useRef(new Set<string>())
  const addExtraCards = useCallback((cards: unknown) => {
    if (!Array.isArray(cards) || cards.length === 0) return
    setExtraCards((was) => withPickedCards(was, cards as ProductCard[]))
  }, [])
  const catalogFull = (liveCards?.catalog.length ?? 0) >= MAX_CATALOG_PRODUCTS
  const catalogCardsForCanvas = useMemo(() => withPickedCards(liveCards?.catalog ?? standIn, extraCards), [liveCards, standIn, extraCards])
  const pickedAsk = useMemo(() => {
    if (!catalogFull) return ""
    const missing = refsMissingFrom(productRefsOf(sections, settingsDraft), catalogCardsForCanvas)
    const asks = [...missing.ids, ...missing.slugs.map((s) => `/products/${encodeURIComponent(s)}`)].filter((x) => !askedRefs.current.has(x))
    return asks.join(",")
  }, [catalogFull, sections, settingsDraft, catalogCardsForCanvas])
  useEffect(() => {
    if (!pickedAsk) return
    for (const x of pickedAsk.split(",")) askedRefs.current.add(x)
    const t = setTimeout(() => {
      void fetch(`/api/website-builder/products?cards=1&picked=${encodeURIComponent(pickedAsk)}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => addExtraCards(d?.catalog))
        .catch(() => {})
    }, 300)
    return () => clearTimeout(t)
  }, [pickedAsk, addExtraCards])
  const searchProducts = useCallback((query: string) => {
    const q = query.trim().toLowerCase()
    if (q.length < 2 || askedRefs.current.has(`q:${q}`)) return
    askedRefs.current.add(`q:${q}`)
    void fetch(`/api/website-builder/products?cards=1&q=${encodeURIComponent(q)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => addExtraCards(d?.catalog))
      .catch(() => {})
  }, [addExtraCards])

  // Fetch products and collections for page browser
  const loadProducts = useCallback(async () => {
    setProductsLoading(true)
    try {
      const res = await fetch("/api/website-builder/products?limit=100")
      if (res.ok) {
        const data = await res.json()
        setProducts((data.products ?? []).map((p: any) => ({
          id: p.id,
          title: p.title || "Untitled Product",
          slug: p.slug || p.id,
          thumbnail_url: p.thumbnail_url || "",
          price_cents: p.price_cents ?? 0,
          compare_at_cents: p.compare_at_cents ?? null,
          description: p.description || "",
          whats_included: p.whats_included ?? [],
          gallery_urls: p.gallery_urls ?? [],
          faqs: p.faqs ?? null,
        })))
      }
    } catch {}
    setProductsLoading(false)
  }, [])

  useEffect(() => { loadProducts() }, [loadProducts])

  // Deep-link handler: when the editor is opened directly at
  // `?page=product&product=<title>` (refresh, reopened tab, or shared link),
  // the initial load path only fetches the generic product template — it
  // never reads the `product=` param, so the canvas shows "Product Title /
  // $29.99 / Product image" placeholders. Once the products list and the
  // initial data have loaded, look up the product from the URL and run the
  // same injection flow the sidebar click uses.
  const deepLinkHandledRef = useRef(false)
  useEffect(() => {
    if (deepLinkHandledRef.current) return
    if (loading) return
    if (products.length === 0) return
    if (currentPage !== "product") return
    if (typeof window === "undefined") return
    const parsed = parsePreviewFromSearch(window.location.search)
    // New format supplies a product slug; legacy format supplies a title.
    const match =
      (parsed.productSlug && products.find(p => p.slug === parsed.productSlug)) ||
      (parsed.productTitle && products.find(p => p.title === parsed.productTitle)) ||
      null
    if (!match) return
    deepLinkHandledRef.current = true
    handleSelectProductPage(match.id, match.title)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, products, currentPage])

  // Update browser URL to reflect current page.
  // Writes the canonical `?previewPath=…` format. We also clear the legacy
  // `?page=` / `?product=` params so the URL bar doesn't grow stale junk.
  const updatePageUrl = useCallback((page: string, productSlug?: string) => {
    const url = new URL(window.location.href)
    url.searchParams.set("previewPath", previewPathForState(page, productSlug))
    url.searchParams.delete("page")
    url.searchParams.delete("product")
    /* Without the router's own mark, so the router takes the new address in; with the leave guard's (below), so the entry is still known as one. */
    const guard = (window.history.state as { wbLeaveGuard?: boolean } | null)?.wbLeaveGuard
    window.history.replaceState(guard ? { wbLeaveGuard: true } : {}, "", url.toString())
  }, [])

  const handlePageChange = async (page: PageKey) => {
    /* Round N: the person picked a page; the canvas stops following the AI's. */
    if (!followingNow.current) followAgent.current = false
    /**
     * WHAT YOU WERE WORKING ON IS SAVED BEFORE YOU LEAVE IT.
     *
     * This function replaces `sections` with the new page's, so anything not
     * yet written was simply gone — no warning, no save. Autosave narrowed the
     * window to a second and a half; it did not close it, and a second and a
     * half is exactly long enough to change a heading and click another page.
     *
     * Awaited, not fired and forgotten: the write is started while
     * `currentPage` and `sections` still agree about which page they describe
     * (saveDraft reads them as it starts), and the next page is not put in
     * until it has landed. The next page's sections are read AT THE SAME
     * TIME (round 25): they are another page's row, which this save does not
     * touch, so the switch costs the longer of the two, not both.
     */
    /* An edit here and GitHub's version of the same page: switching would save one over the other unasked. */
    if (syncConflictRef.current) {
      showNotification("Pick which version to keep first", "error")
      return
    }
    const leaving = currentPage
    const leavingSections = sections
    const leavingDirty = isDirty && !saving && !publishing
    const saved: Promise<boolean> = leavingDirty ? saveDraft({ quiet: true }) : Promise.resolve(true)
    switchingPage.current = true
    // The history describes the page being left. See `clearHistory`.
    clearHistory()
    /** Arriving somewhere answers "that page does not exist". */
    setMissingPath(null)
    /**
     * try/finally, because the fetches below can reject — a dropped
     * connection, a 500 — and a flag left true would switch autosave off for
     * the rest of the session. Every change after that would sit unsaved
     * behind a guard nobody could see.
     */
    try {

      // IMPORTANT: do NOT flip `canvasLoading` on for simple page switches —
      // the skeleton should only appear on the very first editor mount
      // (handled by the `loading` state) or on a direct product deep-link
      // (handled by the `canvasLoading` useState initializer). Leave the
      // previously-rendered sections on screen until the new page is ready
      // so the editor feels instant instead of flashing a spinner every
      // time the user clicks a different page.
      setSectionsLoading(true)

      /*
        The header and footer from the page being left (siteChromeOf): home
        was read again for them on every switch that did not start at home.
        From the password page, which wears none, home is read.
      */
      const siteChrome = siteChromeOf(leaving, leavingSections)

      /**
       * The sidebar's half of the switch happens now, because it is what the
       * click was aimed at: the menu shuts, the panel goes back to the list.
       * None of it touches the canvas.
       */
      setSelectedPanel({ type: "pages" })
      setPageBrowserOpen(false)

      // Load new page sections, then — if not home — splice in home's
      // header/footer so every page renders identically to home.
      const nav = ++pageNav.current
      const [loaded, homeHF, savedOk] = await Promise.all([
        /* The reload button (the same page again) reads afresh. */
        pageSectionsNow(page, page === leaving),
        siteChrome
          ? Promise.resolve(siteChrome)
          : page !== "home" ? fetchHomeHeaderFooter() : Promise.resolve<Chrome>({}),
        saved,
      ])
      /* An edit made here while the next page came is saved here before it goes (saveLateEdits). */
      const late = page !== leaving && nav === pageNav.current ? await saveLateEdits(leavingSections, leavingDirty) : null
      if (page !== leaving) keepPageLeft(leaving, late?.list ?? leavingSections, late ? late.saved : savedOk, leavingDirty || !!late)
      /* Another page or product was picked while this one loaded: that one draws, this one never does. */
      if (nav !== pageNav.current) return
      const chromeNow = late ? siteChromeOf(leaving, late.list) : siteChrome
      /* Home included, for the reason on the initial load above. */
      const merged = CHROMELESS_PAGES.has(page) ? withoutChrome(loaded) : mergeWithHomeHeaderFooter(loaded, chromeNow ?? (page !== "home" ? homeHF : chromeOf(loaded)))

      /**
       * ═══════════════════════════════════════════════════════════════════
       *  THE PAGE AND ITS SECTIONS CHANGE IN ONE RENDER
       * ═══════════════════════════════════════════════════════════════════
       * THIS IS THE BUMP. `setCurrentPage` used to run BEFORE the fetch, so
       * for one render — plus however long the network took — the canvas
       * drew the OLD page's sections under the NEW page's template. That is
       * a real visual change: `page.template` decides what a theme-language
       * section renders, the header's active link moves to the page you
       * have not arrived at yet, and a product page stops being one. Then
       * the sections landed and everything changed a second time.
       *
       * Two changes where the eye expects none reads as a flash, and the
       * middle one is of a page that never existed: this page's name over
       * that page's content.
       *
       * So nothing that describes WHICH PAGE IS SHOWN moves until the
       * content for it is in hand. React batches these into one commit, so
       * the canvas goes from the old page straight to the new one with no
       * frame in between.
       *
       * And the old one stays on screen, whole, until this one is drawn with
       * its first pictures in, and then this one replaces it in one frame
       * (lib/website-builder/canvas-still.ts). The same cut the live site
       * makes. Not over an imported theme's canvas, whose frames hand over
       * on their own (compat-canvas.tsx).
       */
      const show = () => {
        setCurrentPage(page)
        setSelectedProductPage(null)
        setSelectedProductId(null)
        setEditAllProductPages(false)
        setSections(merged)
        updatePageUrl(page)
        setSectionsLoading(false)
        setCanvasLoading(false)
      }
      if (!importedTheme.current) swapCanvasPage(show)
      else show()
    } catch (err) {
      /* The page you were on stays, and says why it is still there; the sidebar's skeleton and the canvas's hold go. */
      pageOpenFailed(err)
    } finally {
      switchingPage.current = false
    }
  }

  /** A page or product that could not be opened: nothing is left waiting on it, and it is said once. */
  function pageOpenFailed(err: unknown) {
    console.error("[editor] a page could not be opened:", err)
    reportLoadProblem("editor", err)
    setSectionsLoading(false)
    setCanvasLoading(false)
    openingPage.current = false
    toast.error("Couldn't open that page. Try again.", { id: "wb-page-open" })
  }

  /**
   * ═══════════════════════════════════════════════════════════════════════
   *  YOU ARRIVE AT THE TOP OF A PAGE YOU OPENED
   * ═══════════════════════════════════════════════════════════════════════
   * Opening a page kept the scroll position of the one before it, so a
   * footer link followed from halfway down a long home page landed halfway
   * down the privacy policy with its heading above the fold. Nothing about
   * that says a page changed; it reads as the canvas having glitched.
   *
   * A LAYOUT EFFECT ON THE PAGE, not a requestAnimationFrame after the
   * setState that changed it. rAF runs before the next paint but React's
   * commit is scheduled separately, so the callback could land either side
   * of the new sections being in the DOM: scroll the old content and the
   * new page arrives already scrolled, scroll after and the content moves
   * under the eye. An effect keyed on the page runs after the commit that
   * changed it, every time, which is the one moment this is correct.
   *
   * `useLayoutEffect`, so it is done before the browser paints: a scroll
   * corrected after a paint is a scroll somebody saw.
   */
  /** A section to scroll to on the page being opened, from a link like `/about#section-x`. */
  const pendingAnchor = useRef<string | null>(null)
  useLayoutEffect(() => {
    /* The page is here, so the hold that kept the canvas still while it was
       being fetched ends now, before the one move it was protecting. */
    openingPage.current = false
    document.getElementById("wb-preview-root")?.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior })
  }, [currentPage, selectedProductPage])
  /* Opened by a link to one of its sections (`/about#section-x`): from the
     top down to it, once the canvas has drawn it. The canvas draws a
     deferred copy, so it is looked for over a few frames. */
  useEffect(() => {
    const scroller = document.getElementById("wb-preview-root")
    const anchor = pendingAnchor.current
    pendingAnchor.current = null
    if (!anchor || !scroller) return
    let tries = 0
    let frame = 0
    const look = () => {
      const root = themeRootOf(scroller.querySelector("[data-storelib-theme]"))
      if (root && scrollToHash(root, anchor, { scroller })) return
      if (++tries < 30) frame = requestAnimationFrame(look)
    }
    frame = requestAnimationFrame(look)
    return () => cancelAnimationFrame(frame)
  }, [currentPage, selectedProductPage])

  /*
    A PRODUCT PAGE IS LEFT FOR AS ANY PAGE IS (round 87). This switch did not
    save the page it left: an edit made in the second and a half before a
    product was picked was replaced by the product page, and autosave then
    found the product page on screen. As handlePageChange: saved at the
    press, at the same time as the product page is read, autosave held off
    meanwhile, and what was done while it came saved too (saveLateEdits).
  */
  const handleSelectProductPage = async (productId: string, productTitle: string) => {
    const leaving = currentPage
    const leavingSections = sections
    const leavingDirty = isDirty && !saving && !publishing
    const saved: Promise<boolean> = leavingDirty ? saveDraft({ quiet: true }) : Promise.resolve(true)
    switchingPage.current = true
    try {
      await openProductPage(productId, productTitle, { leaving, leavingSections, leavingDirty, saved })
    } finally {
      switchingPage.current = false
    }
  }
  const openProductPage = async (productId: string, productTitle: string, left: { leaving: PageKey; leavingSections: SectionInstance[]; leavingDirty: boolean; saved: Promise<boolean> }) => {
    /* The latest click wins: a slower answer for a product picked before it never draws over it. */
    const nav = ++pageNav.current
    setSectionsLoading(true)
    // A product page is another page: the history describes the one being
    // left. See `clearHistory`.
    clearHistory()
    // Only flip `canvasLoading` on when the user is landing here via a
    // product deep-link (URL already has product=...) — otherwise keep the
    // previous page visible so switching to a product page feels instant.
    // The deep-link case is already covered by the `canvasLoading` useState
    // initializer, so we don't need to set it here.

    // Product pages always use home's header/footer. If leaving home, grab
    // them from in-memory state; otherwise refetch from the API.
    const leavingHomeHF = currentPage === "home" ? chromeOf(sections) : null

    /**
     * The sidebar's half, which the click was aimed at and which does not
     * touch the canvas. Everything that says WHICH PAGE IS SHOWN waits for
     * the content: see the same note in handlePageChange. Without it the
     * canvas drew the page you were leaving under the product page's
     * template, and then changed again when the sections landed.
     */
    setSelectedPanel({ type: "pages" })
    setPageBrowserOpen(false)
    // Prefer slug for the previewPath so the URL matches the live site's
    // /products/{slug} shape; fall back to id if the product wasn't found
    // in the in-memory list yet.
    const slugForUrl =
      products.find(p => p.id === productId)?.slug ?? productId

    // Build fallback product data from the products list immediately. We
    // include id + slug so the Buy Now / Add to Cart buttons remain wired
    // up even when the dedicated product API call momentarily fails.
    const listProduct = products.find(p => p.id === productId)
    const fallbackData = listProduct ? {
      id: listProduct.id,
      slug: listProduct.slug,
      title: listProduct.title,
      description: listProduct.description,
      price_cents: listProduct.price_cents,
      compare_at_cents: listProduct.compare_at_cents,
      thumbnail_url: listProduct.thumbnail_url,
      gallery_urls: listProduct.gallery_urls,
      whats_included: listProduct.whats_included,
      files: [],
    } : null

    // Fetch sections, product data, and home's header/footer in parallel.
    // The product fetch retries once on a transient failure so a single flaky
    // request doesn't strand the canvas on placeholder content.
    const fetchProductWithRetry = async (): Promise<{ product?: unknown } | null> => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const r = await fetchWithin(`/api/website-builder/products?id=${productId}`, { cache: "no-store" }, SECTIONS_WAIT_MS)
          if (r.ok) return await r.json()
        } catch {}
      }
      return null
    }

    let pageSections: SectionInstance[], productRes: { product?: unknown } | null, homeHF: Chrome, savedOk: boolean
    try {
      ;[pageSections, productRes, homeHF, savedOk] = await Promise.all([
        fetchPageSections("product"),
        fetchProductWithRetry(),
        leavingHomeHF ? Promise.resolve(leavingHomeHF) : fetchHomeHeaderFooter(),
        left.saved,
      ])
    } catch (err) {
      if (nav === pageNav.current) pageOpenFailed(err)
      return
    }
    /* What was done on the page left while this one came, saved there; the copy held of it renewed (handlePageChange). */
    const late = nav === pageNav.current ? await saveLateEdits(left.leavingSections, left.leavingDirty) : null
    keepPageLeft(left.leaving, late?.list ?? left.leavingSections, late ? late.saved : savedOk, left.leavingDirty || !!late)
    if (late && left.leaving === "home") homeHF = chromeOf(late.list)
    if (nav !== pageNav.current) return

    // Use API response first, fall back to list data
    const productData = productRes?.product ?? fallbackData

    // Always clear any stale _product_data from the fetched template, then
    // inject the new product. Without the clear step, switching products
    // would show the prior product whenever the new product's API call
    // fails — the screenshot bug where selecting "Deep House..." still
    // rendered "Free Ambience Sample Pack Vol I".
    for (let i = 0; i < pageSections.length; i++) {
      if (pageSections[i].type !== "product") continue
      const { _product_data: _omit, ...restSettings } = (pageSections[i].settings ?? {}) as Record<string, unknown>
      pageSections[i] = {
        ...pageSections[i],
        settings: productData
          ? { ...restSettings, _product_data: productData }
          : restSettings,
      }
    }

    // Splice home's header/footer around this product template
    const merged = mergeWithHomeHeaderFooter(pageSections, homeHF)

    /** One commit: the page, the product it is showing, and its sections. The page being left stays until this one is drawn, then this one replaces it in one frame (see handlePageChange). */
    const show = () => {
      setSelectedProductPage(productTitle)
      setSelectedProductId(productId)
      setCurrentPage("product")
      setSections(merged)
      updatePageUrl("product", slugForUrl)
      setSectionsLoading(false)
      setCanvasLoading(false)
    }
    if (!importedTheme.current) swapCanvasPage(show)
    else show()
  }

  // ── Editor-internal navigation ─────────────────────────────
  // Clicking a nav link / CTA inside a section while editing should NEVER
  // perform a full browser navigation (that would blow the user out of the
  // editor). Instead, map the href to the appropriate editor page/action.
  // External URLs and `#` anchors are simply ignored in edit mode.
  /**
   * ═══════════════════════════════════════════════════════════════════════
   *  READ AT THE MOMENT OF THE CLICK, NOT AT THE RENDER THAT BUILT THIS
   * ═══════════════════════════════════════════════════════════════════════
   * `handleEditorNavigate` has to stay stable: it is handed to every section
   * and SectionRenderer is memoized on it, so a new identity per render
   * re-renders the whole canvas on every keystroke. It was kept stable by
   * leaving things out of its dependency list, and the things left out went
   * stale.
   *
   * THAT IS WHAT BROKE THE LOGO. The decision reads which page is open, the
   * dependency list did not mention it, so the callback kept the page from
   * the editor's first render, which is home. Every link to "/" was then
   * answered "you are already there", from every page, for the rest of the
   * session: the logo did nothing, Home in the menu did nothing, Home in the
   * mobile drawer did nothing, while /about and /products worked, because no
   * other address reads the page.
   *
   * The two page handlers were left out for the same reason and were stale in
   * the same way — `handlePageChange` saves the page being left before it
   * leaves it, and a stale one saves whatever was open when the editor
   * started. The same refs the undo stack uses, assigned in render, so the
   * callback stays stable and still reads what is true now.
   */
  const currentPageRef = useRef(currentPage)
  currentPageRef.current = currentPage

  /**
   * ASK STORELIB'S UNDO, FOR ONE RUN. A run pushes one undo step before its
   * first change, as every AI edit always has, and that snapshot is also kept
   * here under the run's id with the page it was made on. The chat's Undo
   * puts it back: through the editor's own Undo when nothing has happened
   * since, and otherwise by restoring it with the page as it is now kept on
   * the redo stack, so Redo brings the run back. Only on the page the run
   * was made on; anywhere else it answers false and the chat stops offering.
   */
  /*
    ROUND 69: AND THE FILES IT WROTE. A run that changed the open section's code (or wrote a new section) kept the
    file's text from before its first write here, so Discard puts the code back too, through the same save the code
    editor uses. A file the run created has nothing to go back to (null): its section leaves the page with the
    snapshot, and the file stays under Created by you, never deleted.
  */
  const aiRuns = useRef(new Map<string, { page: string; before: { sections: SectionInstance[]; settings: ThemeSettingsValues }; files: Record<string, string | null> }>())
  /** The run whose writes are being recorded now. */
  const aiRunNow = useRef<string | null>(null)
  /* When the latest run started (Date.now()): its end brings what it changed into view only if the canvas was left where it was. */
  const aiRunStartedAt = useRef(0)
  const startAiRun = useCallback(
    (runId?: string) => {
      aiRunStartedAt.current = Date.now()
      const before = snapshotNow()
      setUndoStack(prev => [...prev.slice(-30), before])
      setRedoStack([])
      if (runId) aiRuns.current.set(runId, { page: currentPageRef.current, before, files: {} })
      aiRunNow.current = runId ?? null
      /* That snapshot is the run's one step: its operations, however far apart, add none (undo-run.ts, hold). */
      undoRun.hold()
    },
    [snapshotNow, undoRun],
  )
  const undoAiRun = useCallback(
    (runId: string) => {
      const run = aiRuns.current.get(runId)
      if (!run || run.page !== currentPageRef.current) return false
      aiRuns.current.delete(runId)
      if (aiRunNow.current === runId) aiRunNow.current = null
      const putBack = Object.entries(run.files).filter((entry): entry is [string, string] => typeof entry[1] === "string")
      if (putBack.length) {
        setStorelibSources((previous) => ({ ...previous, ...Object.fromEntries(putBack) }))
        for (const [path, content] of putBack) {
          void fetch(`/api/website-builder/themes/${installId}/files`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path, content }) })
            .then((res) => { if (!res.ok) toast.error(`${path.replace(/^sections\//, "")} could not be put back`) })
            .catch(() => toast.error(`${path.replace(/^sections\//, "")} could not be put back`))
        }
      }
      const stack = undoRef.current
      if (stack[stack.length - 1] === run.before) {
        handleUndo()
        return true
      }
      setRedoStack(prev => [...prev, snapshotNow()])
      setSections(run.before.sections)
      setSettingsDraft(run.before.settings)
      setIsDirty(true)
      return true
    },
    [handleUndo, snapshotNow, installId],
  )

  const pageChangeRef = useRef(handlePageChange)
  pageChangeRef.current = handlePageChange
  const selectedProductIdRef = useRef(selectedProductId)
  selectedProductIdRef.current = selectedProductId
  const selectProductRef = useRef(handleSelectProductPage)
  selectProductRef.current = handleSelectProductPage
  const productsRef = useRef(products)
  productsRef.current = products

  /**
   * THE PRODUCT THE PRODUCT PAGE SHOWS, READ AGAIN WHEN THE BUILDER COMES
   * BACK INTO VIEW. Stock, a price or an option is usually changed in
   * Products in another tab; the cards are read again then (loadCards), and
   * so is this product, so the canvas says what a visitor sees now: the
   * price, the options, Sold out, Only 3 left, delivery and pickup. Only its
   * `_product_data` is replaced, which is never saved (sectionsForSave), so
   * nothing becomes unsaved and nothing goes on the undo stack.
   */
  useEffect(() => {
    let last = Date.now()
    const again = async () => {
      const id = selectedProductIdRef.current
      if (document.visibilityState !== "visible" || Date.now() - last < 15_000 || !id || currentPageRef.current !== "product") return
      last = Date.now()
      try {
        const r = await fetch(`/api/website-builder/products?id=${encodeURIComponent(id)}`, { cache: "no-store" })
        if (!r.ok) return
        const fresh = ((await r.json()) as { product?: unknown } | null)?.product
        if (!fresh || selectedProductIdRef.current !== id || currentPageRef.current !== "product") return
        const key = JSON.stringify(fresh)
        setSections((prev) => {
          let changed = false
          const next = prev.map((sec) => {
            if (sec.type !== "product") return sec
            const s = (sec.settings ?? {}) as Record<string, unknown>
            if (JSON.stringify(s._product_data) === key) return sec
            changed = true
            return { ...sec, settings: { ...s, _product_data: fresh } }
          })
          return changed ? next : prev
        })
      } catch {}
    }
    const onBack = () => void again()
    document.addEventListener("visibilitychange", onBack)
    window.addEventListener("focus", onBack)
    return () => {
      document.removeEventListener("visibilitychange", onBack)
      window.removeEventListener("focus", onBack)
    }
  }, [])
  const customPagesRef = useRef(customPages)
  customPagesRef.current = customPages
  const inspectorRef = useRef(inspectorEnabled)
  inspectorRef.current = inspectorEnabled

  /**
   * ===========================================================================
   *  THE INSPECTOR, ON AND OFF, WITHOUT A POP
   * ===========================================================================
   * "When I click the inspector it should feel smooth; when I unclick it,
   * smooth." It flipped every section's outline, its Selected badge and the
   * section toolbar on the same frame as the press, and the frame carried a
   * render of the whole canvas.
   *
   * Now the press is felt and seen first: a tick under the finger and the
   * button's own change, which is CSS (`.wb-inspector` in globals.css). The
   * canvas follows through `data-wb-inspect` on the canvas's <main>:
   *
   *   off   the rings fade to nothing where they are ("leaving"), and only
   *         when they are invisible is the canvas drawn without them, as a
   *         transition so it never holds up a frame;
   *   on    the canvas is drawn with them as a transition, and they fade up
   *         once they are there ("entering").
   *
   * The attribute is written straight to the element: it is a styling hook,
   * and a render of this editor to change one attribute is the cost this is
   * getting rid of. INSPECT_FADE_MS is the one number the CSS fades over.
   */
  const canvasMainRef = useRef<HTMLElement | null>(null)
  const inspectTimer = useRef(0)
  const setInspectPhase = (phase: "on" | "off" | "entering" | "leaving") => {
    canvasMainRef.current?.setAttribute("data-wb-inspect", phase)
  }
  const toggleInspector = useCallback((e?: React.MouseEvent<HTMLElement>) => {
    const next = !inspectorRef.current
    hapticTap("soft")
    /* From now on the icon answers each change (`.wb-inspector[data-toggled]`). */
    e?.currentTarget.setAttribute("data-toggled", "")
    window.clearTimeout(inspectTimer.current)
    setInspectorEnabled(next)
    const still = typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    if (next) {
      setInspectPhase("entering")
      startTransition(() => setCanvasInspecting(true))
      inspectTimer.current = window.setTimeout(() => setInspectPhase("on"), still ? 0 : INSPECT_FADE_MS + 80)
    } else {
      setInspectPhase(still ? "off" : "leaving")
      inspectTimer.current = window.setTimeout(() => {
        setInspectPhase("off")
        startTransition(() => setCanvasInspecting(false))
      }, still ? 0 : INSPECT_FADE_MS)
    }
  }, [])
  useEffect(() => () => window.clearTimeout(inspectTimer.current), [])

  /**
   * A finger on the canvas releases either of the two pins below: the one
   * taken when a section is selected, and the one taken while a page is
   * opening. A hold that fights a deliberate scroll is worse than whatever
   * it was absorbing. Declared here because both of them read it.
   */
  const touchingCanvas = useRef(false)

  /**
   * ═══════════════════════════════════════════════════════════════════════
   *  THE CANVAS STANDS STILL WHILE A PAGE IS ON ITS WAY
   * ═══════════════════════════════════════════════════════════════════════
   * A page is fetched, so there are a few hundred milliseconds between the
   * link being followed and the new page being on screen. Nothing is
   * supposed to move in them, and the report says something does: the scroll
   * jumps a little, and then the page changes.
   *
   * Selecting a section already holds the canvas for exactly this reason —
   * the page moving under somebody who asked for something that is not a
   * scroll. Following a link is the same ask and had no hold, so it gets the
   * same one, for longer, because this one waits for the network rather than
   * for a tap to settle.
   *
   * RELEASED WHEN THE PAGE ARRIVES, not when the timer ends: the effect that
   * puts the new page at the top clears this first, so the hold stops on the
   * same frame and the jump to the top is the one movement anybody sees. A
   * finger on the canvas releases it too, because a hold that fights a
   * deliberate scroll is worse than the nudge it was there to absorb.
   */
  const openingPage = useRef(false)
  const holdCanvasWhileOpening = useCallback(() => {
    const el = document.getElementById("wb-preview-root")
    if (!el) return
    openingPage.current = true
    touchingCanvas.current = false
    pinScroll(
      el,
      PIN_WHILE_OPENING_MS,
      (cb) => window.requestAnimationFrame(cb),
      () => Date.now(),
      () => touchingCanvas.current || !openingPage.current,
    )
  }, [])

  const handleEditorNavigate = useCallback((href: string, fromNav = false) => {
    /* WHERE it goes is decided by a pure function, so it can be asked the
       question without an editor around it: lib/website-builder/editor-navigation.
       Everything below is the doing. */
    const decision = resolveEditorHref(href, {
      currentPage: currentPageRef.current,
      inspectorEnabled: inspectorRef.current,
      fromNav,
      shopPath: SHOP_PATH,
      customPageKeys: customPagesRef.current.map((p) => p.key),
    })

    switch (decision.kind) {
      case "ignore":
        return

      /* A section of this page: the same scroll, curve and landing the live
         site has (lib/website-builder/section-motion), inside the canvas. */
      case "anchor": {
        const scroller = document.getElementById("wb-preview-root")
        const root = scroller ? themeRootOf(scroller.querySelector("[data-storelib-theme]")) : null
        if (scroller && root) scrollToHash(root, decision.id, { scroller })
        return
      }

      /* Home, while home is open. Nothing to load, so this is the one thing
         a browser does on a same page navigation: go to the top. Doing
         nothing at all is what read as a logo that does not work. */
      case "top": {
        const scroller = document.getElementById("wb-preview-root")
        scroller?.scrollTo({ top: 0, behavior: "smooth" })
        return
      }

      case "product": {
        const match = productsRef.current.find(
          (p) => p.slug === decision.slug || p.id === decision.slug,
        )
        if (match) {
          holdCanvasWhileOpening()
          selectProductRef.current(match.id, match.title)
        }
        return
      }

      case "page":
        /* The page that is already open, with no section named: what a browser
           does on a same page link, which is go to the top, as "top" does for
           home. Opening it again would only throw the scroll away. */
        if (decision.key === currentPageRef.current && !decision.anchor) {
          document.getElementById("wb-preview-root")?.scrollTo({ top: 0, behavior: "smooth" })
          return
        }
        /* Opened at its top as always, then taken to the section the hash
           names once it is drawn: see the effect after "you arrive at the top". */
        pendingAnchor.current = decision.anchor ?? null
        holdCanvasWhileOpening()
        pageChangeRef.current(decision.key as PageKey)
        return

      case "missing":
        setMissingPath(decision.path)
        return

      /* A button to one product's checkout: that product's real checkout, beside the editor, so the creator sees exactly where the buyer lands. */
      case "checkout":
        window.open(decision.href, "_blank", "noopener")
        return
    }
    /* Every branch returns, and the switch is exhaustive over the decision's
       kinds, so a kind added later is a type error here rather than a link
       that silently does nothing. */
  }, [])

  // ── Memoized section buckets ─────────────────────────────────
  /**
   * How many sections are neither chrome — for the empty-page prompt below.
   *
   * The editor used to split `sections` into header/body/footer here and lay
   * the three out itself, which meant it decided where a header went. It does
   * not any more: ThemePage owns that, and owns it for the published page
   * too, so the two cannot disagree about a header dragged into the middle.
   */
  const bodyCount = useMemo(
    () => sections.filter((s) => groupOf(s) === "template").length,
    [sections],
  )

  /**
   * ═════════════════════════════════════════════════════════════════════════
   *  A SITE SAVED WITH TWO HEADERS IS OPENED WITH ONE
   * ═════════════════════════════════════════════════════════════════════════
   * An imported theme, or a site saved before section groups, can hold the
   * built-in header and a header written as a section file sitting on the
   * page under it, both drawn. When the page is open and its files are known
   * (a section file says it is a header by its kind, its name or its
   * markup), the header goes into the Header group and one header is drawn:
   * the creator's own when it has their work in it, otherwise the built-in.
   * The other is hidden, never removed, and its eye brings it back. The same
   * for footers. Saved with the next save, which copies the groups to every
   * page. Not an undo step: it is how the site was always meant to read.
   */
  useEffect(() => {
    if (loading || sectionsLoading || switchingPage.current) return
    /* An imported Shopify theme says where each section goes in its own group files: nothing here is a duplicate to hide. */
    if (compatInstall) return
    const fixed = repairChrome(sections, kindOfType)
    if (!fixed.changed) return
    setSections(fixed.sections)
    setIsDirty(true)
    const names = (ids: string[]) => ids.map((id) => {
      const s = fixed.sections.find((x) => x.id === id)
      return s ? sectionDisplayName(s, librarySchemas) : id
    })
    if (fixed.hidden.length > 0) {
      showNotification(`Hid ${names(fixed.hidden).join(" and ")}, a duplicate`)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sections, kindOfType, loading, sectionsLoading, compatInstall])

  /*
    A SETTING SET TO WHAT IT ALREADY IS CHANGES NOTHING. Clicking the option
    that is already chosen, or leaving a number box without typing, used to
    make a new section (or a new theme, for every section on the page) with
    the same values in it: an undo step for nothing, the page marked unsaved,
    and the canvas drawing again. Now it is dropped here.
  */
  const updateSetting = (key: string, value: unknown) => {
    /* A finger still on a slider or a colour: drawn now, committed once when it lifts (lib/website-builder/live-settings.ts). */
    if (isLive()) {
      setLiveThemeSetting(key, value)
      deferLive(`theme:${key}`, () => updateSettingRef.current(key, value))
      return
    }
    /* The favicon is one value in Website settings and in an imported theme's own settings (lib/website-builder/favicon-sync.ts): a write of one carries the other. */
    const follows = faviconFollows(settingsRef.current as Record<string, unknown>, key, value)
    if (sameSettingValue(settingsRef.current[key], value) && !follows) return
    /* Drawn on the sections on screen now, ahead of the deferred canvas (live-settings.ts, echoThemeSetting). An imported theme's canvas draws its page whole either way. */
    if (!compatInstall) echoThemeSetting(key, value)
    debouncedPushUndo(`theme:${key}`)
    setSettingsDraft(prev => ({ ...prev, [key]: value, ...faviconFollows(prev as Record<string, unknown>, key, value) }))

    // If updating logo in theme settings, also sync to header section
    if (key in LOGO_SYNC_THEME_TO_HEADER) {
      const sectionKey = LOGO_SYNC_THEME_TO_HEADER[key]
      setSections(prev => prev.map(s =>
        s.type === "header" ? { ...s, settings: { ...s.settings, [sectionKey]: value } } : s
      ))
    }

    setIsDirty(true)
  }
  const updateSettingRef = useRef(updateSetting)
  updateSettingRef.current = updateSetting

  /* One function for the life of the editor, so the memoised canvas is not
     drawn again by every change anywhere else in the editor. */
  /** Sections, Pages and Theme: one segmented control, for the desktop sidebar and the phone sheet. */
  /**
   * ═════════════════════════════════════════════════════════════════════════
   *  A TAB ANSWERS ON THE PRESS; ITS PANEL FOLLOWS WHEN IT IS READY
   * ═════════════════════════════════════════════════════════════════════════
   * Switching between Sections, Pages and Theme re-rendered this whole editor
   * in the click's own frame, and the Theme panel is a heavy form: the press
   * waited for it, which is the lag the owner felt. Now the tab you pressed
   * answers at once (`tabIntent`, an urgent update: the white indicator
   * slides under it) and the panel it asks for is a transition, so React draws
   * it in the background and the one you are leaving stays until the new one
   * is ready. No blank frame, no held click.
   *
   * The indicator moves on the CSS `translate` property, not `transform`:
   * globals.css flattens transforms inside a `.group` on touch screens, and
   * this control sits in the phone sheet too.
   *
   * Pages also puts the sidebar back in Sections mode. It left the mode
   * alone, so Theme, then Pages, then a page, landed on the global Theme
   * settings with the Theme tab lit, rather than on the page you picked.
   */
  const committedTab: "sections" | "pages" | "settings" = pageBrowserOpen ? "pages" : sidebarMode
  const [tabIntent, setTabIntent] = useState<"sections" | "pages" | "settings" | null>(null)
  /* Once the panel has caught up (or anything else moved the tab), the committed tab is the truth again. */
  useEffect(() => setTabIntent(null), [committedTab])
  const shownTab = tabIntent ?? committedTab

  const renderSidebarTabs = (after?: () => void) => {
    const index = shownTab === "sections" ? 0 : shownTab === "pages" ? 1 : 2
    const tab = (active: boolean) =>
      cn(
        "relative z-[1] flex items-center justify-center gap-1.5 h-8 rounded-md text-[13px] font-medium transition-colors duration-200",
        active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
      )
    const go = (next: "sections" | "pages" | "settings") => {
      setTabIntent(next)
      startTransition(() => {
        if (next === "pages") {
          setSidebarMode("sections")
          setPageBrowserOpen(true)
          setSelectedPanel({ type: "pages" })
        } else if (next === "sections") {
          setSidebarMode("sections")
          setPageBrowserOpen(false)
          setSelectedPanel({ type: "pages" })
        } else {
          setSidebarMode("settings")
          setPageBrowserOpen(false)
          setSelectedPanel({ type: "theme_settings" })
        }
      })
      after?.()
    }
    return (
      <div role="tablist" aria-label="Sidebar" className="relative grid grid-cols-3 p-0.5 bg-neutral-100 rounded-lg">
        <span
          aria-hidden
          data-wb-tab-indicator=""
          className="pointer-events-none absolute inset-y-0.5 left-0.5 w-[calc((100%-4px)/3)] rounded-md bg-white shadow-sm transition-[translate] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none"
          style={{ translate: `${index * 100}% 0` }}
        />
        <button
          type="button"
          role="tab"
          aria-selected={shownTab === "sections"}
          className={tab(shownTab === "sections")}
          onClick={() => go("sections")}
        >
          <Layers className="h-3.5 w-3.5" />
          Sections
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={shownTab === "pages"}
          className={tab(shownTab === "pages")}
          onClick={() => go("pages")}
        >
          <FileText className="h-3.5 w-3.5" />
          Pages
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={shownTab === "settings"}
          className={tab(shownTab === "settings")}
          onClick={() => go("settings")}
        >
          <Settings className="h-3.5 w-3.5" />
          Theme
        </button>
      </div>
    )
  }

  /**
   * A TAB CHANGE ON THE DESKTOP: the new panel starts at its top, and eases in
   * on opacity alone over 160ms. Only a TAB change: clicking a section is
   * still a cut, as asked (see "NO ANIMATION ON A PANEL SWAP" below), and
   * nothing moves sideways or down, so no scrollbar appears for a frame.
   * The Theme group that was open is shown open without replaying its
   * entrance when you come back to it.
   */
  useEffect(() => {
    if (sidebarMode !== "settings" || selectedPanel.type !== "section") return
    const id = (selectedPanel as { sectionId?: string }).sectionId
    if (!sections.some((s) => s.id === id)) setSelectedPanel({ type: "pages" })
  }, [sidebarMode, selectedPanel, sections])
  const desktopPanelRef = useRef<HTMLDivElement>(null)
  const desktopScrollRef = useRef<HTMLDivElement>(null)
  /* Clicking into a field the sidebar already shows never moves the sidebar (lib/website-builder/steady-focus.ts). */
  useEffect(() => installSteadyFocus(), [])
  const lastTabRef = useRef(committedTab)
  useLayoutEffect(() => {
    if (lastTabRef.current === committedTab) return
    lastTabRef.current = committedTab
    const scroller = desktopScrollRef.current
    if (scroller) scroller.scrollTop = 0
    const panel = desktopPanelRef.current
    if (!panel || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    panel.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 160, easing: "cubic-bezier(0.32, 0.72, 0, 1)" })
  }, [committedTab])

  const createMissingPage = useCallback((path: string) => {
    setNewPageTitle(pageTitleFromKey(path.replace(/^\//, "").replace(/\/$/, "")))
    setAddPageOpen(true)
  }, [])

  // Section settings change
  /* A name of the creator's own for a section, from the title of its settings; null goes back to its code's name. */
  const renameSection = (sectionId: string, label: string | null) => {
    pushUndo()
    setSections(prev => prev.map(s => {
      if (s.id !== sectionId) return s
      if (label) return { ...s, label }
      const { label: _gone, ...rest } = s
      return rest
    }))
    setIsDirty(true)
  }

  const updateSectionSetting = (sectionId: string, key: string, value: unknown) => {
    if (isLive()) {
      setLiveSectionSetting(sectionId, key, value)
      deferLive(`section:${sectionId}:${key}`, () => updateSectionSettingLatest.current(sectionId, key, value))
      return
    }
    const current = sectionsRef.current.find(s => s.id === sectionId)
    if (current && sameSettingValue(current.settings?.[key], value)) return
    /* Drawn by its section now, ahead of the deferred canvas (live-settings.ts, echoes). */
    if (current) echoSectionSetting(sectionId, key, value)
    debouncedPushUndo(`section:${sectionId}:${key}`)
    setSections(prev => {
      const section = prev.find(s => s.id === sectionId)
      // If updating header section logo settings, also sync to theme settings
      if (section?.type === "header" && key in LOGO_SYNC_HEADER_TO_THEME) {
        const themeKey = LOGO_SYNC_HEADER_TO_THEME[key]
        setSettingsDraft(p => ({ ...p, [themeKey]: value }))
      }
      return prev.map(s =>
        s.id === sectionId ? { ...s, settings: { ...s.settings, [key]: value } } : s
      )
    })
    setIsDirty(true)
  }

  /**
   * ===========================================================================
   *  BLOCKS
   * ===========================================================================
   * The repeatable part of a section: FAQ entries, slides, logos, team
   * members. Every one of these records an undo step, because none of them
   * used to — adding, deleting or reordering a block simply could not be
   * taken back, and Undo went past them to whatever edit had last bothered to
   * record itself, which is worse than not offering it at all. That was fixed
   * for sections once and never for the blocks inside them.
   */

  /**
   * BLOCKS INSIDE BLOCKS. Every operation below takes a block's PATH (its
   * id, and its parents' ids above it, joined by "/": block-tree.ts), or a
   * bare id, which means the first block with that id: what the header's
   * link editor and Website Settings › Navigation still send. A static block
   * the template places and nobody has edited yet does not exist in the
   * data; editing it, or hiding it, is what creates it, as `static: true`.
   */
  const blockDefAt = (schema: SectionSchema | undefined, path: readonly string[], type: string): BlockSchema | undefined =>
    path.length <= 1 ? blockSchemaIn(schema, blockCatalog, type) : blockCatalog[type]
  const ownerOf = (schema: SectionSchema | undefined, section: SectionInstance, parent: readonly string[]) => {
    if (parent.length === 0) {
      return { owner: schema ? { name: schema.name, max_blocks: schema.max_blocks } : undefined, siblings: section.blocks ?? [] }
    }
    const hit = blockAt(section.blocks, parent)
    if (!hit) return null
    const def = blockDefAt(schema, parent, hit.block.type)
    return { owner: def ? { name: def.name, max_blocks: def.max_blocks } : undefined, siblings: hit.block.blocks ?? [] }
  }

  // Block settings change (debounced undo push, as for a section's own)
  const updateBlockSetting = (sectionId: string, blockKey: string, key: string, value: unknown, staticType?: string) => {
    const section = sectionsRef.current.find(s => s.id === sectionId)
    if (!section) return
    /* A static block nobody has edited yet is created by its first commit, so it is not drawn live. */
    if (isLive() && resolvePath(section.blocks, blockKey)) {
      setLiveBlockSetting(sectionId, blockKey, key, value)
      deferLive(`block:${sectionId}:${blockKey}:${key}`, () => updateBlockSettingLatest.current(sectionId, blockKey, key, value, staticType))
      return
    }
    const path = resolvePath(section.blocks, blockKey)
    if (!path) {
      if (!staticType) return
      const target = parsePath(blockKey)
      debouncedPushUndo(`block:${sectionId}:${blockKey}:${key}`)
      setSections(prev => prev.map(s =>
        s.id === sectionId
          ? { ...s, blocks: insertBlockAt(s.blocks, target.slice(0, -1), { id: target[target.length - 1], type: staticType, settings: { [key]: value }, static: true }) }
          : s
      ))
      setIsDirty(true)
      return
    }
    const block = blockAt(section.blocks, path)?.block
    if (block && sameSettingValue(block.settings?.[key], value)) return
    /* Drawn by its section now, ahead of the deferred canvas (live-settings.ts, echoes). */
    if (block) echoBlockSetting(sectionId, blockKey, key, value)
    debouncedPushUndo(`block:${sectionId}:${blockKey}:${key}`)
    setSections(prev => prev.map(s =>
      s.id === sectionId
        ? { ...s, blocks: updateAt(s.blocks, path, b => ({ ...b, settings: { ...b.settings, [key]: value } })) }
        : s
    ))
    setIsDirty(true)
  }

  const updateSectionSettingLatest = useRef(updateSectionSetting)
  updateSectionSettingLatest.current = updateSectionSetting
  const updateBlockSettingLatest = useRef(updateBlockSetting)
  updateBlockSettingLatest.current = updateBlockSetting

  const addBlock = (
    sectionId: string,
    blockType: string,
    initialSettings: Record<string, unknown> = {},
    opts: { parent?: string | null; preset?: SectionPreset; index?: number } = {},
  ) => {
    const section = sectionsRef.current.find(s => s.id === sectionId)
    if (!section) return
    const schema = schemaFor(section.type, storelibSources, librarySchemas)
    const asked = opts.parent ? resolvePath(section.blocks, opts.parent) : []
    if (!asked) return
    let parent: string[] = asked
    /*
      INTO THE PRODUCT'S DETAILS, NOT UNDER THE PRODUCT. A theme's product
      section (Horizon's "Product information") is a media block and a Details
      block, both static, side by side; a block added to the section itself
      lands after both, under the picture and the details (the owner: "it
      puts the blocks under the section instead of in the information side").
      Added to the section, a block goes into its Details block when that
      block can hold it, as Shopify's editor offers it.
    */
    if (!opts.parent && !PRODUCT_DETAILS_BLOCK.test(blockType) && !/media|gallery/i.test(blockType)) {
      const details = (section.blocks ?? []).find((b) => b.static && PRODUCT_DETAILS_BLOCK.test(b.type))
      if (details) {
        const into = [details.id]
        const owner = ownerOf(schema, section, into)
        const inner = owner ? blockDefAt(schema, [...into, blockType], blockType) : null
        if (owner && inner && blockRoom(owner.owner, owner.siblings, inner, blockType, section, { depth: 2, size: 1, height: 1 }).ok) parent = into
      }
    }
    const at = ownerOf(schema, section, parent)
    if (!at) return
    const def = blockDefAt(schema, [...parent, blockType], blockType)
    /**
     * A NEW BLOCK ARRIVES FILLED IN. Its defaults come from the block's own
     * schema, the same way a section's do when it is added, then the preset
     * picked in Add block, with the blocks that preset holds. Without this
     * the preset blocks had their question and answer and a block you added
     * by hand was blank, which reads as the section being broken rather than
     * as a row waiting to be typed into.
     */
    const children = freshBlocks(opts.preset?.blocks, newBlockId)
    const newBlock: BlockInstance = {
      id: newBlockId(),
      type: blockType,
      settings: { ...blockDefaults(def), ...(opts.preset?.settings ?? {}), ...initialSettings },
      ...(children.length ? { blocks: children } : {}),
    }
    const room = blockRoom(at.owner, at.siblings, def, blockType, section, { depth: parent.length + 1, size: countAll([newBlock]), height: depthOf([newBlock]) })
    if (!room.ok) { toast.error(room.reason); return }
    pushUndo()
    setSections(prev => prev.map(s =>
      s.id === sectionId ? { ...s, blocks: insertBlockAt(s.blocks, parent, newBlock, parent === asked ? opts.index : undefined) } : s
    ))
    setSelectedBlockId(pathKey([...parent, newBlock.id]))
    setIsDirty(true)
  }

  /**
   * ===========================================================================
   *  ADD A BLOCK BETWEEN TWO BLOCKS, FROM THE CANVAS (round 12)
   * ===========================================================================
   * Which levels of which sections take another block, by the same rules as
   * the sidebar's Add block (BlockTreeFor): the schema's own blocks or the
   * theme blocks it accepts, its `max_blocks`, the depth. The canvas (and an
   * imported theme's frame) offers its + between two blocks of these levels
   * only (components/website-builder/editor/canvas-block-insert.tsx). The
   * header's links are its menu, edited in its own panel; a product's own
   * level, where the picture and the Details column sit side by side, sends
   * a new block into Details (addBlock), so it is not a place.
   */
  const canvasBlockLevel = (section: SectionInstance, parent: readonly string[]) => {
    if (section.type === "header" || parent.length >= MAX_BLOCK_DEPTH) return null
    const schema = schemaFor(section.type, storelibSources, librarySchemas)
    if (!schema) return null
    let owner: { name: string; blocks?: BlockSchema[]; accepts?: string[]; max_blocks?: number }
    let siblings: BlockInstance[]
    if (parent.length === 0) {
      if ((section.blocks ?? []).some((b) => b.static && PRODUCT_DETAILS_BLOCK.test(b.type))) return null
      owner = { name: schema.name, blocks: schema.blocks, accepts: schema.accepts, max_blocks: schema.max_blocks }
      siblings = section.blocks ?? []
    } else {
      const hit = blockAt(section.blocks, [...parent])
      const def = hit ? blockDefAt(schema, parent, hit.block.type) : undefined
      if (!hit || !def) return null
      owner = { name: def.name, accepts: def.accepts, max_blocks: def.max_blocks }
      siblings = hit.block.blocks ?? []
    }
    const options = addableBlocks(parent.length === 0 ? owner : { accepts: owner.accepts }, blockCatalog)
    if (options.length === 0) return null
    if (owner.max_blocks && siblings.filter((b) => !b.static).length >= owner.max_blocks) return null
    return { schema, owner, siblings, options }
  }
  const canvasBlockLevelRef = useRef(canvasBlockLevel)
  canvasBlockLevelRef.current = canvasBlockLevel
  /*
    Round 73: THE + BETWEEN BLOCKS IS WORKED OUT ONCE THE CANVAS HAS ITS PAGE. Each level needs its section's schema
    and the theme's block catalogue; reading them for every section on the page was 299 ms (and the catalogue 219 ms)
    of the task that draws the canvas first, at a quarter speed on Materia (scripts/check-editor-open-r68.mjs PROFILE=1).
    The + shows under a pointer over a painted canvas, so it waits for the paint and a moment after it.
  */
  const [blockLevelsOn, setBlockLevelsOn] = useState(false)
  useEffect(() => {
    if (blockLevelsOn) return
    let later = 0
    const cancel = afterCanvasPainted(() => {
      later = window.setTimeout(() => setBlockLevelsOn(true), BLOCK_LEVELS_AFTER_PAINT_MS)
    })
    return () => {
      cancel()
      window.clearTimeout(later)
    }
  }, [blockLevelsOn])
  const canvasBlockLevels = useMemo(() => {
    const out: Record<string, string[]> = {}
    if (!blockLevelsOn) return out
    const walk = (section: SectionInstance, blocks: BlockInstance[] | undefined, parent: string[]) => {
      if (canvasBlockLevelRef.current(section, parent)) (out[section.id] ??= []).push(parent.join("/"))
      if (parent.length + 1 >= MAX_BLOCK_DEPTH) return
      for (const b of blocks ?? []) walk(section, b.blocks, [...parent, b.id])
    }
    for (const section of sections) walk(section, section.blocks, [])
    return out
    // The schemas and the catalogue are read through the ref, as they are when the sections change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sections, storelibSources, librarySchemas, blockCatalog, blockLevelsOn])
  /* The block library's opener, from the provider beside the canvas (BlockPickerHandle). */
  const blockPickerRef = useRef<((request: BlockPickerRequest) => void) | null>(null)
  const addBlockAtLatest = useRef<(place: CanvasBlockPlace, anchor: HTMLElement) => void>(() => {})
  addBlockAtLatest.current = (place, anchor) => {
    const section = sectionsRef.current.find((s) => s.id === place.sectionId)
    const level = section ? canvasBlockLevel(section, place.parent) : null
    if (!section || !level) return
    const index = insertIndexFor(level.siblings, place) ?? undefined
    const parentKey = place.parent.length ? pathKey(place.parent) : null
    const choices = blockChoices(level.options)
    const onAdd = (choice: BlockChoice) => {
      /* The section's panel, with the new block open in it: where Add block in the sidebar leaves you. */
      setSelectedPanel({ type: "section", sectionId: section.id })
      addBlock(section.id, choice.type, {}, { parent: parentKey, preset: choice.preset, index })
    }
    if (choices.length === 1 || !blockPickerRef.current) {
      if (choices[0]) onAdd(choices[0])
      return
    }
    const depth = place.parent.length + 1
    const reasonFor = (choice: BlockChoice): string | null => {
      const room = blockRoom(level.owner, level.siblings, blockDefAt(level.schema, [...place.parent, choice.type], choice.type), choice.type, section, { depth, size: 1 + countAll(choice.preset?.blocks), height: 1 + depthOf(choice.preset?.blocks) })
      return room.ok ? null : room.reason
    }
    blockPickerRef.current({ anchor, options: level.options, choices, section, parent: place.parent, index, reasonFor, onAdd })
  }
  const addBlockFromCanvas = useCallback((place: CanvasBlockPlace, anchor: HTMLElement) => addBlockAtLatest.current(place, anchor), [])
  const addBlockFromFrame = useCallback(
    (place: CanvasBlockPlace, box: { top: number; left: number; width: number; height: number }) => addBlockAtLatest.current(place, canvasAnchorAt(box)),
    [],
  )

  /**
   * A PRODUCT'S BLOCKS STAY IN ITS DETAILS COLUMN (lib/website-builder/
   * product-details-rule.ts). A page saved with blocks at a product section's
   * own level (they were drawn under the product), and anything a drag, an
   * undo or Storelib AI puts there, is moved into the Details block, so the
   * sidebar, the canvas and the website agree. Not an edit of its own: it is
   * saved with the next one, and the website already draws it this way.
   */
  useEffect(() => {
    let changed = false
    const next = sections.map((s) => {
      const schema = schemaFor(s.type, storelibSources, librarySchemas)
      const takes = (detailsType: string, type: string) => {
        const def = blockSchemaIn(schema, blockCatalog, detailsType)
        return addableBlocks({ accepts: def?.accepts }, blockCatalog).some((k) => k.type === type)
      }
      const homed = blocksIntoDetails(s.type, s.blocks, takes, schema?.statics ?? [])
      if (!homed) return s
      changed = true
      /* The block being edited keeps being edited, at its new address. */
      const details = homed.find((b) => b.static && PRODUCT_DETAILS_BLOCK.test(b.type))
      const kept = new Set(homed.map((b) => b.id))
      const moved = (s.blocks ?? []).filter((b) => !kept.has(b.id)).map((b) => b.id)
      if (details) setSelectedBlockId((key) => (key && moved.includes(key) ? pathKey([details.id, key]) : key))
      return { ...s, blocks: homed }
    })
    if (changed) setSections(next)
  }, [sections, storelibSources, librarySchemas, blockCatalog])

  /** The same block again, right below it, with its own ids all the way down. */
  const duplicateBlock = (sectionId: string, blockKey: string) => {
    const section = sectionsRef.current.find(s => s.id === sectionId)
    if (!section) return
    const path = resolvePath(section.blocks, blockKey)
    const hit = path ? blockAt(section.blocks, path) : null
    if (!path || !hit || hit.block.static) return
    const schema = schemaFor(section.type, storelibSources, librarySchemas)
    const parent = path.slice(0, -1)
    const at = ownerOf(schema, section, parent)
    if (!at) return
    const copy = cloneTree(hit.block, newBlockId)
    const room = blockRoom(at.owner, at.siblings, blockDefAt(schema, path, hit.block.type), hit.block.type, section, { depth: path.length, size: countAll([copy]), height: depthOf([copy]) })
    if (!room.ok) { toast.error(room.reason); return }
    pushUndo()
    setSections(prev => prev.map(s => s.id !== sectionId ? s : {
      ...s,
      blocks: withChildren(s.blocks, parent, (children) => {
        const next = [...children]
        next.splice(next.findIndex(b => b.id === hit.block.id) + 1, 0, copy)
        return next
      }),
    }))
    setSelectedBlockId(pathKey([...parent, copy.id]))
    setIsDirty(true)
  }

  /**
   * One level in its new order. A list hands back only the blocks it can
   * move; the static ones at that level are kept, since their place is in
   * the template, not in this order.
   */
  const reorderBlocks = (sectionId: string, blocks: BlockInstance[], parentKey: string | null = null) => {
    const section = sectionsRef.current.find(s => s.id === sectionId)
    const parent = parentKey ? (section ? resolvePath(section.blocks, parentKey) : null) : []
    if (!parent) return
    pushUndo()
    setSections(prev => prev.map(s =>
      s.id === sectionId
        ? { ...s, blocks: withChildren(s.blocks, parent, (children) => [...children.filter(c => c.static && !blocks.some(b => b.id === c.id)), ...blocks]) }
        : s
    ))
    setIsDirty(true)
  }

  const removeBlock = (sectionId: string, blockKey: string) => {
    const section = sectionsRef.current.find(s => s.id === sectionId)
    const path = section ? resolvePath(section.blocks, blockKey) : null
    if (!section || !path || blockAt(section.blocks, path)?.block.static) return
    pushUndo()
    // Everything inside it goes with it, and so do header links whose parent_id names it.
    setSections(prev => prev.map(s => (s.id === sectionId ? { ...s, blocks: removeAt(s.blocks, path) } : s)))
    const key = pathKey(path)
    setSelectedBlockId(prev => (prev && (prev === key || prev === blockKey || prev.startsWith(`${key}/`)) ? null : prev))
    setIsDirty(true)
  }

  /**
   * A block to another level: into a group, or out of one. Its children go
   * with it. Refused, with nothing changed, when the result would break the
   * tree's own rules (depth, a block inside itself), which the tree checks too.
   */
  const moveBlockTo = (sectionId: string, blockKey: string, parentKey: string | null, index?: number) => {
    const section = sectionsRef.current.find(s => s.id === sectionId)
    const path = section ? resolvePath(section.blocks, blockKey) : null
    const found = section && path ? blockAt(section.blocks, path) : null
    if (!section || !path || !found || found.block.static) return
    const parent = parentKey ? resolvePath(section.blocks, parentKey) : []
    if (!parent) return
    if (pathKey(parent) === pathKey(path) || pathKey(parent).startsWith(`${pathKey(path)}/`)) return
    if (parent.length + depthOf([found.block]) > MAX_BLOCK_DEPTH) return
    pushUndo()
    hapticTap("medium")
    setSections(prev => prev.map(s => (s.id === sectionId ? { ...s, blocks: insertBlockAt(removeAt(s.blocks, path), parent, found.block, index) } : s)))
    const was = pathKey(path)
    const now = pathKey([...parent, found.block.id])
    setSelectedBlockId(prev => (prev === was || prev === blockKey ? now : prev && prev.startsWith(`${was}/`) ? now + prev.slice(was.length) : prev))
    setIsDirty(true)
  }

  /** A block one step up or down among its own siblings (the canvas toolbar over a selected block: lib/website-builder/block-tree.ts, stepBlock). */
  const moveBlockBy = (sectionId: string, blockKey: string, dir: -1 | 1) => {
    const section = sectionsRef.current.find(s => s.id === sectionId)
    const path = section ? resolvePath(section.blocks, blockKey) : null
    const next = section && path ? stepBlock(section.blocks, path, dir) : null
    if (!section || !path || !next) return
    pushUndo()
    setSections(prev => prev.map(s => (s.id === sectionId ? { ...s, blocks: next } : s)))
    /* Selected where it is now: the same path, the same block. */
    setSelectedBlockId(pathKey(path))
    setIsDirty(true)
  }

  /** Kept, not drawn: hiding a block is not deleting it. A static block nobody has edited is created hidden. */
  const toggleBlockHidden = (sectionId: string, blockKey: string, staticType?: string) => {
    const section = sectionsRef.current.find(s => s.id === sectionId)
    if (!section) return
    const path = resolvePath(section.blocks, blockKey)
    pushUndo()
    if (!path) {
      if (!staticType) return
      const target = parsePath(blockKey)
      setSections(prev => prev.map(s =>
        s.id === sectionId
          ? { ...s, blocks: insertBlockAt(s.blocks, target.slice(0, -1), { id: target[target.length - 1], type: staticType, settings: {}, static: true, hidden: true }) }
          : s
      ))
    } else {
      setSections(prev => prev.map(s =>
        s.id === sectionId
          ? {
              ...s,
              blocks: updateAt(s.blocks, path, (b) => {
                if (b.hidden) { const { hidden: _shown, ...rest } = b; return rest }
                return { ...b, hidden: true }
              }),
            }
          : s
      ))
    }
    setIsDirty(true)
  }

  const toggleSectionHidden = (sectionId: string) => {
    // Hiding a section changes the page as much as deleting one does, and it
    // was the one change Undo could not take back.
    pushUndo()
    /* Showing a header hides the one that is drawn: never two (lib/storelib-theme/section-groups.ts). */
    setSections(prev => toggleShown(prev, sectionId, kindOfType))
    setIsDirty(true)
  }

  /** The header and the footer: one of each on a site, so never duplicated (duplicateSection). */
  const oneOfASite = (s: SectionInstance) => isChromeType(s.type) || !!kindOfType(s.type)
  /* Round BC: the page's own sections (its main, the header, the footer) are hidden, never deleted (lib/website-builder/pinned-sections.ts). */
  const pinnedSection = (s: SectionInstance) =>
    isPinnedSection(s, sectionsRef.current, { page: currentPage, compat: compatInstall, kindOfType, schemaOf: (t) => librarySchemas[t] })
  const removeSection = (sectionId: string) => {
    /* The header or the footer itself, deleted: the next save takes it off every page. */
    const gone = sectionsRef.current.find((s) => s.id === sectionId)
    if (gone && pinnedSection(gone)) {
      showNotification(tt(PINNED_NOTE))
      return
    }
    pushUndo()
    if (gone) {
      for (const kind of ["header", "footer"] as const) {
        if (groupOf(gone) !== kind || !isKind(gone, kind, kindOfType)) continue
        const others = sectionsRef.current.filter((s) => s.id !== sectionId && groupOf(s) === kind && isKind(s, kind, kindOfType))
        if (others.length === 0) chromeRemoved.current[kind] = true
      }
      /* The last thing in the Overlay group gone: the other pages lose it too on the next save. */
      if (groupOf(gone) === "overlay" && !sectionsRef.current.some((s) => s.id !== sectionId && groupOf(s) === "overlay")) chromeRemoved.current.overlay = true
    }
    setSections(prev => prev.filter(s => s.id !== sectionId))
    if (selectedSectionId === sectionId) {
      setSelectedPanel({ type: "pages" })
    }
    setIsDirty(true)
  }

  /**
   * `fromCanvas` is the toolbar over the canvas. A press there never moves
   * the canvas: the copy lands directly under the section that was pressed,
   * and the person is looking at the place it lands. From the layer list it
   * is revealed, and only if none of it is on screen.
   */
  const duplicateSection = (sectionId: string, fromCanvas = false) => {
    const idx = sections.findIndex(s => s.id === sectionId)
    if (idx === -1) return
    const orig = sections[idx]
    /*
      A SITE HAS ONE HEADER AND ONE FOOTER (round 91, scripts/check-editor-hunt-r91.mjs
      footer-panel-duplicate). The layer list, the canvas toolbar and the panel's menu never
      offered Duplicate for them; the row of actions under the footer's settings did, and
      the copy was a second footer, copied to every page by the next save. Refused here
      for every caller, as Paste refuses them.
    */
    if (oneOfASite(orig)) return
    pushUndo()
    /**
     * ITS BLOCKS ARE COPIED, NOT SHARED. A spread copies the reference to the
     * blocks array and every block object inside it, so the duplicate and the
     * original were the same twelve blocks under the same twelve ids: a
     * `data-block-id` that matched two places on the page, and a click on
     * either selecting whichever the canvas found first.
     */
    const copy: SectionInstance = {
      ...orig,
      id: `${orig.type}-${Date.now()}`,
      name: `${orig.name} (copy)`,
      blocks: (orig.blocks ?? []).map((b) => cloneTree(b, newBlockId)),
    }
    const next = [...sections]
    next.splice(idx + 1, 0, copy)
    setSections(next)
    setIsDirty(true)
    if (fromCanvas) return
    // Two frames: one for React's commit, one for the layout after it.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => revealSection(copy.id, true))
    })
  }

  /**
   * ===========================================================================
   *  COPY AND PASTE: A SECTION, ITS SETTINGS, A BLOCK
   * ===========================================================================
   * The last thing copied, kept for this creator account in this browser
   * and on the system clipboard (lib/website-builder/section-clipboard.ts,
   * editor/use-section-clipboard.ts): still there on another page, after a
   * reload, and in another theme of the same account. Paste section goes in
   * after the open section, as Shopify's does; Paste settings and Paste
   * block are their own. Each paste is one Undo step, and the canvas draws
   * it the moment it lands, because it is the page's own state.
   */
  const clipOwner = install?.creator_id ?? null
  const { clip, write: writeClip } = useSectionClipboard(clipOwner)
  const clipFrom = { installId, page: String(currentPage) }
  /* An imported theme draws only its own files; a Storelib theme its own and Storelib's. */
  const hasSectionType = (type: string) => (compatInstall ? !!customSchemas[type] : !!schemaFor(type, storelibSources, librarySchemas))
  /** Whether the copy can be pasted here: an imported theme cannot take a Storelib file along with it. */
  const sectionPasteCheck = (from: Clip | null) => {
    const r = pasteSectionCheck(from, { hasType: hasSectionType })
    if (r.ok && r.needsCode && compatInstall) return { ok: false as const, reason: `${(from as SectionClip).typeName} isn't in this theme` }
    return r
  }
  /** What a confirm card is asking before a copy or a paste goes ahead. */
  const [pendingAction, setPendingAction] = useState<
    | { kind: "copy-code"; sectionId: string; name: string }
    | { kind: "paste-code"; clip: SectionClip; afterId: string | null; top?: boolean }
    | { kind: "paste-settings"; sectionId: string; next: Record<string, unknown>; changes: string[]; from: string; to: string }
    | { kind: "edit-ai"; sectionId: string; path: string; name: string }
    | { kind: "redesign" }
    | null
  >(null)
  /* What Redesign with AI is asked, and how far it may go: only the changes described, or a new look for the whole site. */
  const [redesignText, setRedesignText] = useState("")
  const [redesignScope, setRedesignScope] = useState<"changes" | "full">("changes")
  /* One key per press of Start, kept until it is answered, so a retry of the same press is the same job and the same backup. */
  const redesignKey = useRef<string | null>(null)
  const [pendingBusy, setPendingBusy] = useState(false)
  /* What Edit with AI is asked, while its card is open. */
  const [editAiText, setEditAiText] = useState("")

  const copySectionNow = (sectionId: string): Clip | null => {
    const s = sectionsRef.current.find((x) => x.id === sectionId)
    if (!s) return null
    const schema = schemaFor(s.type, storelibSources, librarySchemas)
    /* The creator's own file comes with it, so a theme without it can take the file too. Storelib's own types are in every Storelib theme. */
    const target = sectionCodeTarget(s.type, { sources: storelibSources, defaults: DEFAULT_THEME_SOURCES as Record<string, string> })
    const code = !compatInstall && target.kind === "file" && !(target.path in DEFAULT_THEME_SOURCES) ? { path: target.path, source: storelibSources[target.path] } : null
    const copied = copySection(s, { owner: clipOwner, from: clipFrom, typeName: schema?.name ?? s.type, fields: schema?.fields, code })
    void writeClip(copied)
    showNotification(`Copied ${sectionDisplayName(s, librarySchemas)}`)
    return copied
  }

  const copySettingsNow = (sectionId: string) => {
    const s = sectionsRef.current.find((x) => x.id === sectionId)
    if (!s) return
    const schema = schemaFor(s.type, storelibSources, librarySchemas)
    void writeClip(copySettings(s, { owner: clipOwner, from: clipFrom, typeName: schema?.name ?? s.type, fields: schema?.fields }))
    showNotification(`Copied the settings of ${sectionDisplayName(s, librarySchemas)}`)
  }

  /** The copied section, in after `afterId` (in that section's group), or at the end of the page. One undo step. */
  const placePastedSection = (c: SectionClip, afterId: string | null, schemaOverride?: SectionSchema, top = false) => {
    const pasted = sectionFromClip(c, { section: (t) => `${t}-${Date.now()}`, block: newBlockId })
    const schema = schemaOverride ?? schemaFor(pasted.type, storelibSources, librarySchemas)
    const list = sectionsRef.current
    const target = afterId ? list.find((x) => x.id === afterId) ?? null : null
    const group: SectionGroup = target ? groupOf(target) : "template"
    const inGroup = splitGroups(list)[group]
    const at = target ? inGroup.findIndex((x) => x.id === target.id) + 1 : top ? 0 : null
    pushUndo()
    const placed = placeSection(list, pasted, { groups: sectionGroupsFor(schema as never, { type: pasted.type, kind: null }), kind: null, group, at, kindOfType })
    setSections(placed.sections)
    setSelectedBlockId(null)
    setSelectedPanel({ type: "section", sectionId: pasted.id })
    setIsDirty(true)
    requestAnimationFrame(() => requestAnimationFrame(() => revealSection(pasted.id, true)))
    showNotification(`Pasted ${sectionDisplayName(pasted, librarySchemas)}`)
  }

  const pasteSectionNow = (afterId: string | null, from: Clip | null = clip, top = false) => {
    /* A section copied from the page goes into the page: with the header open it lands first, with the footer open last, never inside either group. */
    const opened = afterId ? sectionsRef.current.find((x) => x.id === afterId) : null
    if (opened && groupOf(opened) !== "template") {
      top = groupOf(opened) === "header"
      afterId = null
    }
    const check = sectionPasteCheck(from)
    if (check.ok === false) { toast.error((check as { reason: string }).reason); return }
    const c = from as SectionClip
    if (kindOfType(c.section.type)) { toast.error("Use Add section for headers and footers"); return }
    /* A section the creator wrote, into a theme that does not have its file: asked first, since the file is written too. */
    if ((check as { needsCode: boolean }).needsCode) { setPendingAction({ kind: "paste-code", clip: c, afterId, top }); return }
    placePastedSection(c, afterId, undefined, top)
  }

  /** Paste at a place among the page's own sections, as the sidebar's insert line and row menu name it: 0 is the top of the page. */
  const pasteSectionAt = (at: number) => {
    const body = splitGroups(sectionsRef.current).template
    if (at > 0 && body[at - 1]) pasteSectionNow(body[at - 1].id)
    else pasteSectionNow(null, clip, true)
  }
  /** The copied section, for the sidebar's Paste rows: its name and whether it fits this page. */
  const sidebarPaste = (() => {
    if (!clip || clip.kind !== "section") return null
    const check = sectionPasteCheck(clip)
    if (check.ok && kindOfType(clip.section.type)) return { name: clip.typeName, ok: false, reason: "Use Add section for headers and footers" }
    return { name: clip.typeName, ok: check.ok, reason: check.ok ? undefined : (check as { reason: string }).reason }
  })()

  /** Write the copied section's file into this theme, then paste it. */
  const pasteWithCode = async (c: SectionClip, afterId: string | null, top = false) => {
    if (!c.code) return
    setPendingBusy(true)
    try {
      const res = await fetch(`/api/website-builder/themes/${installId}/files`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: c.code.path, content: c.code.source }),
      })
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string }
        toast.error(d.error || "Could not copy file. Try again.")
        return
      }
      const files = await loadStorelibSources()
      setPendingAction(null)
      placePastedSection(c, afterId, files ? customSectionSchemas(files)[c.section.type] : undefined, top)
    } catch {
      toast.error("Could not copy file. Try again.")
    } finally {
      setPendingBusy(false)
    }
  }

  const applySettings = (sectionId: string, next: Record<string, unknown>) => {
    pushUndo()
    setSections((prev) => prev.map((x) => (x.id === sectionId ? { ...x, settings: next } : x)))
    setIsDirty(true)
  }

  const pasteSettingsNow = (sectionId: string, from: Clip | null = clip) => {
    const s = sectionsRef.current.find((x) => x.id === sectionId)
    if (!s) return
    const schema = schemaFor(s.type, storelibSources, librarySchemas)
    const plan = pasteSettingsPlan(from, { type: s.type, settings: s.settings ?? {}, fields: schema?.fields ?? [] })
    if (plan.ok === false) { toast.error((plan as { reason: string }).reason); return }
    const ok = plan as Extract<typeof plan, { ok: true }>
    if (ok.same) {
      applySettings(sectionId, ok.next)
      showNotification(`Pasted settings onto ${sectionDisplayName(s, librarySchemas)}`)
      return
    }
    /* Another kind of section: say what changes before it does. */
    setPendingAction({ kind: "paste-settings", sectionId, next: ok.next, changes: ok.changes.map((c) => c.label), from: clipNoun(from as Clip), to: sectionDisplayName(s, librarySchemas) })
  }

  /** Where a pasted block goes: after the open block at its level, else at the end of the section's own blocks. */
  const blockPastePlace = (sectionId: string, afterKey: string | null, from: Clip | null = clip) => {
    const section = sectionsRef.current.find((x) => x.id === sectionId)
    if (!section) return null
    const schema = schemaFor(section.type, storelibSources, librarySchemas)
    const afterPath = afterKey ? resolvePath(section.blocks, afterKey) : null
    const parent = afterPath ? afterPath.slice(0, -1) : []
    const at = ownerOf(schema, section, parent)
    if (!at) return null
    const holder = parent.length ? blockAt(section.blocks, parent)?.block : null
    const holderDef = holder ? blockDefAt(schema, parent, holder.type) : undefined
    const level = parent.length === 0 ? { blocks: schema?.blocks, accepts: schema?.accepts } : { accepts: holderDef?.accepts }
    const type = from?.kind === "block" ? from.block.type : ""
    const check = pasteBlockCheck(from, {
      sectionName: holder ? holderDef?.name ?? holder.type : sectionDisplayName(section, librarySchemas),
      section,
      takes: (t) => addableBlocks(level, blockCatalog).some((k) => k.type === t),
      owner: at.owner,
      siblings: at.siblings,
      def: type ? blockDefAt(schema, [...parent, type], type) : undefined,
      depth: parent.length + 1,
    })
    const index = afterPath ? at.siblings.findIndex((b) => b.id === afterPath[afterPath.length - 1]) + 1 : undefined
    return { section, parent, index, check }
  }

  const copyBlockNow = (sectionId: string, blockKey: string): Clip | null => {
    const section = sectionsRef.current.find((x) => x.id === sectionId)
    const path = section ? resolvePath(section.blocks, blockKey) : null
    const hit = section && path ? blockAt(section.blocks, path) : null
    if (!section || !path || !hit) return null
    const schema = schemaFor(section.type, storelibSources, librarySchemas)
    const name = blockDefAt(schema, path, hit.block.type)?.name ?? hit.block.type
    const copied = copyBlock(section.type, hit.block, { owner: clipOwner, from: clipFrom, blockName: name })
    void writeClip(copied)
    showNotification(`Copied ${name}`)
    return copied
  }

  /** In, as one undo step, opened. */
  const insertPastedBlock = (sectionId: string, place: { parent: string[]; index?: number }, from: Clip) => {
    if (from.kind !== "block") return
    const block = blockFromClip(from, { section: (t) => t, block: newBlockId })
    pushUndo()
    setSections((prev) => prev.map((x) => (x.id === sectionId ? { ...x, blocks: insertBlockAt(x.blocks, place.parent, block, place.index) } : x)))
    setSelectedPanel({ type: "section", sectionId })
    setSelectedBlockId(pathKey([...place.parent, block.id]))
    setIsDirty(true)
  }

  const pasteBlockNow = (sectionId: string, afterKey: string | null) => {
    const place = blockPastePlace(sectionId, afterKey)
    if (!place || !clip) return
    if (place.check.ok === false) { toast.error((place.check as { reason: string }).reason); return }
    insertPastedBlock(sectionId, place, clip)
  }

  /**
   * EDIT CODE: the section's own file, opened in the code editor at it; a
   * built-in, copied first (after asking) and the section switched to the
   * copy with every setting and block; or nothing, said in the menu
   * (lib/website-builder/section-code-target.ts).
   */
  const codeTargetOf = (type: string) => sectionCodeTarget(type, { sources: storelibSources, defaults: DEFAULT_THEME_SOURCES as Record<string, string> })
  const codeMenuFor = (s: SectionInstance, at: "top" | "schema"): { label: string; hint?: string; run?: () => void } => {
    const target = codeTargetOf(s.type)
    if (target.kind === "file") return { label: "Edit code", run: () => void openCode(target.path, { at, sectionId: s.id }) }
    if (target.kind === "copy") return { label: "Edit a copy", hint: "Storelib's own section", run: () => setPendingAction({ kind: "copy-code", sectionId: s.id, name: sectionDisplayName(s, librarySchemas) }) }
    return { label: "Edit code", hint: (target as { reason: string }).reason }
  }

  const editCopyNow = async (sectionId: string) => {
    const s = sectionsRef.current.find((x) => x.id === sectionId)
    const target = s ? codeTargetOf(s.type) : null
    if (!s || !target || target.kind !== "copy") return
    const copy = makeCodedCopy({
      type: s.type,
      source: target.source,
      takenTypes: new Set([...Object.keys(librarySchemas), ...Object.keys(storelibSources).map((p) => p.replace(/^sections\//, "").replace(/\.storelib$/, ""))]),
      takenNames: new Set(Object.values(librarySchemas).map((x) => String(x?.name ?? "").toLowerCase())),
    })
    if (copy.ok === false) { toast.error((copy as { error: string }).error); return }
    const made = copy as Extract<typeof copy, { ok: true }>
    setPendingBusy(true)
    try {
      const res = await fetch(`/api/website-builder/themes/${installId}/files`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: made.path, content: made.source }),
      })
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string }
        toast.error(d.error || "Could not make the copy. Try again.")
        return
      }
      await loadStorelibSources()
      setPendingAction(null)
      /* Same settings, same blocks: only the file it is drawn from changes. One undo step. */
      pushUndo()
      setSections((prev) => prev.map((x) => (x.id === sectionId ? { ...x, type: made.type } : x)))
      setIsDirty(true)
      void openCode(made.path, { at: "top", sectionId })
    } catch {
      toast.error("Could not make the copy. Try again.")
    } finally {
      setPendingBusy(false)
    }
  }

  /**
   * EDIT WITH AI, ASKED. The agent's edit mode when it is on (lib/ai-builder/edit-request.ts: a job on this
   * file alone, its progress over the canvas); otherwise Ask Storelib with this section selected, which reads
   * the file and changes only the lines that change (edit_section_code). Either way it is a draft with a
   * version row, the run is undone in one step, and an edit made since is never written over.
   */
  const editWithAiNow = async (a: { sectionId: string; path: string; name: string }, ask: string) => {
    if (!ask.trim()) { toast.error("Say what should change"); return }
    setPendingBusy(true)
    try {
      const source = storelibSources[a.path]
      const agent = await requestAgentEdit(installId, {
        mode: "edit",
        path: a.path,
        sectionId: a.sectionId,
        page: currentPage,
        prompt: ask.trim(),
        expectedVersion: typeof source === "string" ? await browserFileVersion(source) : null,
      }, fetch, { enabled: agentOn })
      if (agent.kind === "job") {
        setPendingAction(null)
        try { rememberJob(window.sessionStorage, installId, agent.jobId) } catch { /* nothing kept */ }
        setGenDismissed(false)
        setGenSource({ kind: "job", jobId: agent.jobId })
        return
      }
      if (agent.kind === "error") { toast.error(agent.message); return }
      setPendingAction(null)
      /* The section stays selected, so the assistant reads it and its file (lib/website-builder/agent/selected-section.ts). */
      setSelectedPanel({ type: "section", sectionId: a.sectionId })
      setStartAskSeq((n) => n + 1)
      setStartAsk(componentEditPrompt({ path: a.path, name: a.name, ask }))
      setStartOpen(true)
    } finally {
      setPendingBusy(false)
    }
  }

  /**
   * REDESIGN WITH AI (round M): a whole-site agent job on this website (POST .../redesign). What is unsaved is saved
   * first, so the backup the server takes before the job (and Undo puts back) has it. The progress panel follows the
   * job as it follows Start with AI.
   */
  const redesignNow = async (ask: string, scope: "changes" | "full") => {
    if (!ask.trim()) { toast.error("Say what should change"); return }
    setPendingBusy(true)
    try {
      if (isDirty && !(await saveDraft({ quiet: true }))) { toast.error("Your edits are not saved yet. Try again."); return }
      redesignKey.current = redesignKey.current ?? newStartKey()
      const res = await fetch(`/api/website-builder/themes/${installId}/redesign`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt: ask, key: redesignKey.current, scope }) })
      const d = (await res.json().catch(() => ({}))) as { job?: { id?: string }; error?: string }
      if (!res.ok || typeof d.job?.id !== "string") {
        if (res.status === 501) setAgentOn(false)
        toast.error(d.error || "Could not start. Try again.")
        return
      }
      redesignKey.current = null
      setPendingAction(null)
      setRedesignText("")
      try { rememberJob(window.sessionStorage, installId, d.job.id) } catch { /* nothing kept */ }
      setGenDismissed(false)
      setGenSource({ kind: "job", jobId: d.job.id })
    } catch {
      toast.error("Could not reach Storelib. Try again.")
    } finally {
      setPendingBusy(false)
    }
  }

  /** The open section's menu, on its title row. Worked out when it opens. */
  const sectionPanelItems = (section: SectionInstance): ActionMenuItem[] => {
    const schema = schemaFor(section.type, storelibSources, librarySchemas)
    const chrome = section.type === "header" || section.type === "footer" || !!kindOfType(section.type)
    const pasteS = sectionPasteCheck(clip)
    const pasteSet = pasteSettingsPlan(clip, { type: section.type, settings: section.settings ?? {}, fields: schema?.fields ?? [] })
    const items: ActionMenuItem[] = [
      { id: "copy-section", label: "Copy section", icon: <Copy strokeWidth={1.75} />, disabled: chrome, hint: chrome ? `A site has one ${kindOfType(section.type) ?? section.type}` : undefined, onClick: () => copySectionNow(section.id) },
      { id: "paste-section", label: "Paste section", icon: <ClipboardPaste strokeWidth={1.75} />, disabled: !pasteS.ok, hint: pasteS.ok ? undefined : (pasteS as { reason: string }).reason, onClick: () => pasteSectionNow(section.id) },
      { id: "copy-settings", label: "Copy settings", icon: <SlidersHorizontal strokeWidth={1.75} />, separatorBefore: true, onClick: () => copySettingsNow(section.id) },
      { id: "paste-settings", label: "Paste settings", icon: <ClipboardPaste strokeWidth={1.75} />, disabled: !pasteSet.ok, hint: pasteSet.ok ? undefined : (pasteSet as { reason: string }).reason, onClick: () => pasteSettingsNow(section.id) },
    ]
    if (clip?.kind === "block") {
      const place = blockPastePlace(section.id, null)
      const ok = !!place && place.check.ok
      items.push({ id: "paste-block", label: "Paste block", icon: <ClipboardPaste strokeWidth={1.75} />, disabled: !ok, hint: ok || !place ? undefined : (place.check as { reason: string }).reason, onClick: () => pasteBlockNow(section.id, null) })
    }
    const code = codeMenuFor(section, "schema")
    items.push({ id: "edit-code", label: code.label, hint: code.hint, disabled: !code.run, icon: <Code2 strokeWidth={1.75} />, separatorBefore: true, onClick: code.run })
    /*
      EDIT WITH AI: a change to this section's own code, in words (round L). Only for a section with a file of
      the creator's own (an AI component, a coded copy): a built-in is Edit a copy first. Not for a team member,
      whose AI is the owner's (lib/team/website).
    */
    const target = codeTargetOf(section.type)
    if (target.kind === "file" && !teamMember) {
      items.push({ id: "edit-with-ai", label: "Edit with AI", icon: <StorelibLogo size={16} alt="" />, onClick: () => { setEditAiText(""); setPendingAction({ kind: "edit-ai", sectionId: section.id, path: target.path, name: sectionDisplayName(section, librarySchemas) }) } })
    }
    if (!chrome) items.push({ id: "duplicate", label: "Duplicate", icon: <Copy strokeWidth={1.75} />, onClick: () => duplicateSection(section.id) })
    items.push({ id: "toggle-hidden", label: section.hidden ? "Show" : "Hide", icon: section.hidden ? <Eye strokeWidth={1.75} /> : <EyeOff strokeWidth={1.75} />, onClick: () => toggleSectionHidden(section.id) })
    const pinned = pinnedSection(section)
    items.push({ id: "delete", label: "Delete", icon: <Trash2 strokeWidth={1.75} />, variant: "destructive", separatorBefore: true, disabled: pinned, hint: pinned ? tt(PINNED_NOTE) : undefined, onClick: () => removeSection(section.id) })
    return items
  }

  /** The open block's menu. */
  const blockPanelItems = (section: SectionInstance, blockKey: string, block: BlockInstance, canHide: boolean, virtualType?: string): ActionMenuItem[] => {
    const place = blockPastePlace(section.id, blockKey)
    const pasteOk = !!place && place.check.ok
    const items: ActionMenuItem[] = [
      { id: "copy-block", label: "Copy block", icon: <Copy strokeWidth={1.75} />, disabled: !resolvePath(section.blocks, blockKey), hint: resolvePath(section.blocks, blockKey) ? undefined : "Change a setting first", onClick: () => copyBlockNow(section.id, blockKey) },
      { id: "paste-block", label: "Paste block", icon: <ClipboardPaste strokeWidth={1.75} />, disabled: !pasteOk, hint: pasteOk ? undefined : place ? (place.check as { reason: string }).reason : undefined, onClick: () => pasteBlockNow(section.id, blockKey) },
    ]
    if (!block.static) items.push({ id: "duplicate", label: "Duplicate", icon: <Copy strokeWidth={1.75} />, separatorBefore: true, onClick: () => duplicateBlock(section.id, blockKey) })
    if (canHide) items.push({ id: "toggle-hidden", label: block.hidden ? "Show" : "Hide", icon: block.hidden ? <Eye strokeWidth={1.75} /> : <EyeOff strokeWidth={1.75} />, separatorBefore: block.static, onClick: () => toggleBlockHidden(section.id, blockKey, virtualType) })
    if (!block.static) items.push({ id: "delete", label: "Delete", icon: <Trash2 strokeWidth={1.75} />, variant: "destructive", separatorBefore: true, onClick: () => removeBlock(section.id, blockKey) })
    return items
  }

  /**
   * Cmd/Ctrl+C and Cmd/Ctrl+V on the sidebar or the canvas, never in a field:
   * C copies the open block or section; V pastes what the system clipboard
   * holds when it is a Storelib copy (and keeps it as this account's copy),
   * else the copy kept here.
   */
  const clipKeys = useRef<{ copy: () => Clip | null; paste: (c: Clip | null) => void }>({ copy: () => null, paste: () => {} })
  clipKeys.current.copy = () => {
    const id = selectedPanel.type === "section" ? selectedPanel.sectionId : null
    if (!id) return null
    return selectedBlockId ? copyBlockNow(id, selectedBlockId) : copySectionNow(id)
  }
  clipKeys.current.paste = (c: Clip | null) => {
    const from = c ?? clip
    if (!from) { toast.error("Copy a section first"); return }
    const id = selectedPanel.type === "section" ? selectedPanel.sectionId : null
    if (c) void writeClip(c)
    if (from.kind === "block") {
      if (!id) { toast.error("Open a section to paste a block into"); return }
      const place = blockPastePlace(id, selectedBlockId, from)
      if (!place) return
      if (place.check.ok === false) { toast.error((place.check as { reason: string }).reason); return }
      insertPastedBlock(id, place, from)
      return
    }
    if (from.kind === "settings") {
      if (!id) { toast.error("Open a section to paste settings onto"); return }
      pasteSettingsNow(id, from)
      return
    }
    pasteSectionNow(id, from)
  }
  useEffect(() => {
    const quiet = (t: EventTarget | null) => {
      const el = t instanceof HTMLElement ? t : null
      return !!el && (isTypingTarget(el) || !!el.closest("[role='dialog'], [role='alertdialog']"))
    }
    const onCopy = (e: ClipboardEvent) => {
      if (quiet(e.target) || quiet(document.activeElement)) return
      const sel = window.getSelection()
      if (sel && !sel.isCollapsed && sel.toString().trim() !== "") return
      const copied = clipKeys.current.copy()
      if (!copied) return
      e.clipboardData?.setData("text/plain", encodeClip(copied))
      e.preventDefault()
    }
    const onPaste = (e: ClipboardEvent) => {
      if (quiet(e.target) || quiet(document.activeElement)) return
      const text = e.clipboardData?.getData("text/plain") ?? ""
      const fromSystem = decodeClip(text)
      if (fromSystem) {
        e.preventDefault()
        if (fromSystem.owner !== null && fromSystem.owner !== clipOwner) { toast.error("That was copied in another account"); return }
        clipKeys.current.paste(fromSystem)
        return
      }
      /* Something else is on the clipboard: it is not ours to paste. Nothing at all: the copy kept here. */
      if (text.trim() !== "" || (e.clipboardData?.files?.length ?? 0) > 0) return
      e.preventDefault()
      clipKeys.current.paste(null)
    }
    /* The same keys pressed inside an imported theme's canvas frame (compat-canvas, "clip-key"): the copy kept here is what pastes. */
    const onFrameKey = (e: Event) => {
      const key = (e as CustomEvent<unknown>).detail
      if (key === "copy") {
        const copied = clipKeys.current.copy()
        if (!copied) toast.error("Open a section to copy it")
      } else if (key === "paste") clipKeys.current.paste(null)
    }
    document.addEventListener("copy", onCopy)
    document.addEventListener("paste", onPaste)
    window.addEventListener("storelib:clip-key", onFrameKey)
    return () => {
      document.removeEventListener("copy", onCopy)
      document.removeEventListener("paste", onPaste)
      window.removeEventListener("storelib:clip-key", onFrameKey)
    }
  }, [clipOwner])

  const addSection = (
    type: string,
    presetIndex = 0,
    replaceConfirmed = false,
    /** From Storelib Reviews › Add to website: settings laid over the preset's, and a list index to go in at (null: the end of the page). */
    extra?: { settings?: Record<string, unknown>; at: number | null },
  ) => {
    const schema = librarySchemas[type]
    if (!schema) return
    /* One drawn in the canvas and not yet in the editor's page goes in first, and this one is placed on the page that has it. */
    if (afterAddLands(() => addSectionRef.current(type, presetIndex, replaceConfirmed, extra))) return
    if (flushPendingAdd()) {
      addSectionRef.current(type, presetIndex, replaceConfirmed, extra)
      return
    }
    /**
     * WHERE IT GOES, BY WHAT IT IS (lib/storelib-theme/section-groups.ts). An
     * announcement bar goes in the Header group above the header from
     * wherever it was added; a header is the header. A header chosen while
     * one is drawn asks first, and the one it replaces is hidden, not deleted.
     */
    const kind = kindOfType(type)
    const groups = sectionGroupsFor(schema as never, { type, kind })
    if (kind && !replaceConfirmed) {
      const current = visibleOfKind(sections, kind, kindOfType)
      if (current) {
        setPendingReplace({ type, presetIndex, kind, current: sectionDisplayName(current, librarySchemas), next: schema.name })
        return
      }
    }
    const preset = schema.presets?.[presetIndex] ?? schema.presets?.[0]
    const newSection: SectionInstance = {
      id: `${type}-${Date.now()}`,
      type,
      name: schema.name,
      settings: { ...newSectionSettings(type, preset?.settings, storelibSources), ...(extra?.settings ?? {}) },
      /* The preset's blocks as this section's own: new ids, so adding the same preset twice is two sets of blocks, not one shared. */
      blocks: freshBlocks(preset?.blocks, newBlockId),
      hidden: false,
    }
    /**
     * A canvas gap counts body sections, so it is turned into a list index
     * here — where the list is — rather than in the canvas, which does not
     * know how much chrome is above it. Then it is counted inside the page's
     * own sections, which is where placeSection takes it, so an insert can
     * never land above the header or below the footer.
     */
    const insertAt =
      extra ? extra.at : canvasInsertAt != null ? bodyGapToListIndex(sections, canvasInsertAt) : pendingInsertIndex
    const before = splitGroups(sections)
    const requested: SectionGroup = extra || canvasInsertAt != null ? "template" : addGroup
    const placeOpts = {
      groups,
      kind,
      group: requested,
      at: requested === "template" && insertAt != null ? Math.max(0, Math.min(before.template.length, insertAt - before.header.length)) : requested !== "template" && groupInsertAt != null ? groupInsertAt : null,
      kindOfType,
    }
    const placed = placeSection(sections, newSection, placeOpts)
    const next = placed.sections
    const placedFrom = sections
    /**
     * Where every section is BEFORE this one goes in, so the canvas can open
     * the page where it lands instead of jumping (lib/website-builder/
     * section-arrival.ts). The canvas plays it in the frame the section is
     * committed, and brings it on screen if it is not.
     */
    const scroller = document.getElementById("wb-preview-root")
    arrivalRef.current = scroller
      ? {
          id: newSection.id,
          before: measureSectionTops(scroller),
          /* On a phone the sheet is about to rise over the foot of the canvas: the section goes above it. */
          bottomInset: isMobileView ? sheetCoverAbovePeek(document.documentElement.style) : undefined,
        }
      : null
    /* The editor's own state for the add: the page, its history, the selection and the panel it opens. */
    const commit = () => {
      pushUndo()
      /* Placed again on the page as it is now, should anything have reached it since the click (an agent's edit): nothing that came in is written over. */
      setSections((prev) => (prev === placedFrom ? next : prev.some((s) => s.id === newSection.id) ? prev : placeSection(prev, newSection, placeOpts).sections))
      setPendingInsertIndex(null)
      setCanvasInsertAt(null)
      setGroupInsertAt(null)
      if (kind) chromeRemoved.current[kind] = false
      if (placed.replaced.length > 0) {
        showNotification(`Replaced the ${kind}. Old one hidden.`)
      }
      setSelectedPanel({ type: "section", sectionId: newSection.id })
      quietPanel.current = `section:${newSection.id}`
      /* Its settings are where the sidebar is looking, whichever tab it was on. */
      setPageBrowserOpen(false)
      setSidebarMode("sections")
      setIsDirty(true)
      /*
        An imported theme's canvas is a frame the arrival cannot measure: told
        the section is arriving, it plays the same arrival itself once the
        section is drawn, styles and all (canvas-bridge.ts, A SECTION ADDED
        ARRIVES). A Storelib theme's canvas has no listener for it.
      */
      window.dispatchEvent(new CustomEvent(REVEAL_EVENT, { detail: { id: newSection.id, arrival: true } }))
      if (isMobileView) riseOnAdded(newSection.id)
    }
    /*
      ═══════════════════════════════════════════════════════════════════════
       A SECTION JUST ADDED, CANVAS FIRST (lib/website-builder/added-section-
       store.ts)
      ═══════════════════════════════════════════════════════════════════════
      On a Storelib theme the canvas is told first: the section drawn as the
      canvas draws the page, between the two it goes between, with the ring
      on it. That renders the canvas and nothing else, so it is on screen in
      the next frame. The editor's own state (the list, the settings panel,
      the history) follows once the arrival has played, in a transition. A
      press, a key, Undo, Redo or another add before then takes it in at once
      (flushPendingAdd); one while the transition renders waits for it to
      land (afterAddLands).
    */
    const drawnNext = scroller && !canvasCompat ? drawForCanvas.current(next) : null
    const drawnNew = drawnNext?.find((s) => s.id === newSection.id)
    const between = drawnNext ? neighboursOf(drawnNext, newSection.id) : null
    if (drawnNew && between) {
      const page = currentPage
      /* The canvas rings it as it draws it (WithAddedSection); the list and the toolbar follow with the editor. */
      addedStore.add({ section: drawnNew, page: sectionsOnPage.page, ...between })
      const pending: NonNullable<typeof pendingAdd.current> = {
        /* Not onto a page opened in the meantime: that page's sections are not the ones it was placed among. */
        commit: () => { if (currentPageRef.current === page) commit() },
        raf: 0,
        timer: 0,
      }
      pendingAdd.current = pending
      /*
        In a transition: the editor renders in slices with frames between
        them, so the arrival's slide and fade are drawn while it does. The
        list and the toolbar ring the section at once (the pick), and the
        canvas goes on ringing it once its own page has it.
      */
      const run = () => {
        if (pendingAdd.current !== pending) return
        pendingAdd.current = null
        /* Another page is open: nothing to place, the close still goes in. */
        if (currentPageRef.current !== page) { pending.commit(); return }
        pickStore.set({ id: newSection.id, from: selectedPanelNow.current })
        landingAdd.current = { id: newSection.id, then: [], timer: setTimeout(landAdd, 4000) }
        startTransition(pending.commit)
      }
      /*
        After its arrival has played (or at once with reduced motion), two
        frames on at the least: the first frames of the fade and the slide
        are drawn with nothing else to do. Anything the person does first
        takes the add in then (the pointer and key listener by flushPendingAdd).
      */
      const go = () => {
        if (pendingAdd.current !== pending) return
        if (pending.timer) clearTimeout(pending.timer)
        pending.timer = setTimeout(run, 0)
      }
      pending.raf = requestAnimationFrame(() => {
        pending.raf = requestAnimationFrame(() => {
          const arriving = arrivalPlaying(`wb-section-${newSection.id}`)
          if (!arriving) { go(); return }
          void arriving.then(go)
          pending.timer = setTimeout(go, ARRIVAL_SCROLL_MS + ARRIVAL_MS + 120)
        })
      })
      return
    }
    commit()
  }

  /**
   * ═════════════════════════════════════════════════════════════════════════
   *  ON A PHONE, A SECTION JUST ADDED COMES UP WITH ITS SETTINGS OPEN
   * ═════════════════════════════════════════════════════════════════════════
   * "It adds it smoothly and takes me to it, but not with the mobile bottom
   * sheet open on that section's settings; it just shows me the section
   * with it selected. It then needs to open, from the bottom, smoothly, the
   * sections mobile bottom sheet."
   *
   * In order, one thing at a time. The library closes (it started on the
   * tap). The section is selected the moment it is added, so the sheet's
   * panel changes to its settings then, while the sheet is still down at its
   * peek and that panel is out of sight. The canvas brings the section into
   * the room the risen sheet will leave (the arrival's `bottomInset`, from
   * the number the sheet publishes). Then, with the library gone and the
   * canvas still, the sheet rises to the stop it always opens to: one
   * movement, already on the panel it stays on, over a page that does not
   * move under it. A sheet that was already open goes back to that stop, so
   * it does not cover the section it was brought up for.
   */
  const cancelRise = useRef<(() => void) | null>(null)
  useEffect(() => () => cancelRise.current?.(), [])
  const riseOnAdded = (sectionId: string) => {
    cancelRise.current?.()
    cancelRise.current = afterAddSettles(
      { waitMs: sheetMoveMs(), scroller: document.getElementById("wb-preview-root"), sectionId },
      () => {
        cancelRise.current = null
        /* The library was opened again in the meantime: it owns the bottom of the screen. */
        if (addSectionOpenRef.current) return
        setAiOpen(false)
        setMobileSidebarOpen(true)
        setSheetRestKey((n) => n + 1)
      },
    )
  }

  // Add custom page
  const handleAddCustomPage = async () => {
    if (!newPageTitle.trim()) return
    setAddingPage(true)

    /**
     * ═════════════════════════════════════════════════════════════════════
     *  THE NAME BECOMES THE ADDRESS, SO IT HAS TO BE A FREE ONE
     * ═════════════════════════════════════════════════════════════════════
     * The key was a title with its spaces and punctuation taken out, and
     * nothing checked what came back. A page called "Home" made the key
     * "home" and saved a header and a footer over the draft of the home
     * page. A page called "!!!" made an empty key, which the API refuses
     * and the failure was swallowed, so the page appeared in the switcher
     * and existed nowhere.
     */
    const pageKey = toPageSlug(newPageTitle) as PageKey
    const taken =
      !pageKey ||
      pageKeyFromSegment(pageKey) === null ||
      BUILT_IN_PAGE_KEYS.has(pageKey) ||
      customPages.some((p) => p.key === pageKey)
    if (taken) {
      showNotification(
        pageKey && (BUILT_IN_PAGE_KEYS.has(pageKey) || customPages.some((p) => p.key === pageKey))
          ? `There is already a page at /${pageKey}.`
          : "Use letters or numbers in the name.",
        "error",
      )
      setAddingPage(false)
      return
    }
    const newPage = { id: pageKey, name: newPageTitle.trim(), key: pageKey }

    // Reuse the current session's header/footer so new pages inherit the
    // exact same nav links, logo, colors, and footer that the rest of the
    // site already uses. Falling back to the schema preset would show a
    // blank factory header on the new page until the next sync, breaking
    // the "universal header" contract.
    // The whole Header and Footer groups, announcement bars included. A site
    // whose header was deleted gets a page without one, as every other page.
    const currentGroups = splitGroups(sections)
    const headerSchema = SECTION_SCHEMAS["header"]
    const footerSchema = SECTION_SCHEMAS["footer"]
    const defaultSections: SectionInstance[] = []
    const freshSite = sections.length === 0
    if (currentGroups.header.length > 0) {
      defaultSections.push(...currentGroups.header)
    } else if (freshSite && headerSchema) {
      defaultSections.push({
        id: `header-${Date.now()}`,
        type: "header",
        name: headerSchema.name,
        settings: headerSchema.presets?.[0]?.settings ?? {},
        blocks: headerSchema.presets?.[0]?.blocks ?? [],
        hidden: false,
      })
    }
    if (currentGroups.footer.length > 0) {
      defaultSections.push(...currentGroups.footer)
    } else if (freshSite && footerSchema) {
      defaultSections.push({
        id: `footer-${Date.now() + 1}`,
        type: "footer",
        name: footerSchema.name,
        settings: footerSchema.presets?.[0]?.settings ?? {},
        blocks: footerSchema.presets?.[0]?.blocks ?? [],
        hidden: false,
      })
    }

    /* Shopify's default page template: the header, a Page content section
       holding the title just typed, and the footer (lib/website-builder/shop-page). */
    const starterSections = customPageSections(
      defaultSections.find(s => s.type === "header"),
      defaultSections.find(s => s.type === "footer"),
      newPageTitle,
      `page_content-${Date.now()}`,
    )

    /*
      THE PAGE ON SCREEN IS LEFT AS A PAGE SWITCH LEAVES IT (round 86,
      scripts/check-editor-hunt-r86.mjs). Making a page opens it, and this
      path skipped what handlePageChange does on the way out: the history
      stayed, so Undo on the new page put the page left behind onto it and
      autosave wrote that there; and the copy held of the page left was not
      renewed, so going back to it within ten minutes showed it as it was
      before the edit, and the next save wrote the edit away. Its unsaved
      edit is saved now, while `currentPage` and `sections` still describe it.
    */
    const leaving = currentPage
    const leavingSections = sections
    const leavingDirty = isDirty && !saving && !publishing
    const leftSaved: Promise<boolean> = leavingDirty ? saveDraft({ quiet: true }) : Promise.resolve(true)

    // Save sections for the new page. A page that did not save is not a
    // page, so the switcher is not told about one.
    try {
      const res = await fetch(`/api/website-builder/themes/${installId}/sections`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ page_key: pageKey, sections: starterSections, mode: "draft" }),
      })
      if (!res.ok) throw new Error(String(res.status))
    } catch {
      showNotification("Could not create the page. Try again.", "error")
      setAddingPage(false)
      return
    }

    const leftOk = await leftSaved.catch(() => false)
    clearHistory()
    keepPageLeft(leaving, leavingSections, leftOk, leavingDirty)
    /* Written above without a version: no version held from an earlier page of this name goes with its first save. */
    draftVersions.current.pages.delete(pageKey)
    forgetPage(pageKey)
    setCustomPages(prev => [...prev, newPage])
    setAddPageOpen(false)
    setNewPageTitle("")
    setAddingPage(false)

    // Navigate to new page
    setSectionsLoading(true)
    setCurrentPage(pageKey)
    setSelectedPanel({ type: "pages" })
    setPageBrowserOpen(false)
    setSections(starterSections)
    setSectionsLoading(false)
  }

  /**
   * ===========================================================================
   *  DELETING A PAGE SOMEBODY MADE
   * ===========================================================================
   * The row is taken out of the list AND out of the database. It used to be
   * only the list: the page came back on the next reload, and if the site had
   * been published it stayed live at its own address with no way to reach it
   * from the editor. The switcher asks before calling this.
   *
   * If the page being deleted is the one on screen, the editor goes home
   * first, because the alternative is editing a page that no longer exists.
   */
  const handleDeletePage = useCallback(async (key: string) => {
    const before = customPages
    // Out of the list at once: the click has to land, and the request is the
    // slow part. Put back below if the server refuses.
    setCustomPages(prev => prev.filter(p => p.key !== key))
    if (currentPage === key) await handlePageChange("home")
    /* Kept as it was left (pageCache): a page made again under this name starts from what the server has. */
    forgetPage(key)
    /*
      And the version held of it (round 86, scripts/check-editor-hunt-r86.mjs):
      a page made again under this name is a new row, and its first save sent
      the old page's version, so it was refused as another tab's and the
      creator was asked to pick between their page and a page that is gone.
    */
    draftVersions.current.pages.delete(key)

    try {
      const res = await fetch(
        `/api/website-builder/themes/${installId}/sections?page=${encodeURIComponent(key)}`,
        { method: "DELETE" },
      )
      if (!res.ok) throw new Error(String(res.status))
      /*
        ITS LINKS IN THE MENUS GO WITH IT (round 86, scripts/check-editor-hunt-r86.mjs).
        They stayed, and the next Publish put a link to a missing page in the
        header or a footer column. Taken out the way Shopify takes them out; a
        link that holds sub-links keeps them and only opens them now. Saved
        with the draft, like any change to the menus.
      */
      const menus = settingsRef.current.menus
      const kept = menusWithoutPage(menus, `/${key}`)
      if (kept !== menus) updateSettingRef.current("menus", kept)
      /*
        And the header's own links (round 91): a header that does not read a
        menu draws its nav_link blocks, which the menus above never held.
        Saved with the draft, which copies the header to every page.
      */
      const drawn = sectionsRef.current
      const cleaned = drawn.map((s) => (isChromeType(s.type) ? headerWithoutPage(s, `/${key}`) : s))
      const headerChanged = cleaned.some((s, i) => s !== drawn[i])
      if (headerChanged) {
        setSections(cleaned)
        setIsDirty(true)
      }
      showNotification(kept !== menus || headerChanged ? "Page deleted, menu links removed" : "Page deleted")
    } catch {
      setCustomPages(before)
      showNotification("Could not delete the page. Try again.", "error")
    }
  }, [customPages, currentPage, handlePageChange, installId, showNotification, forgetPage])

  // Keyboard shortcuts for undo/redo
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "z" && !e.shiftKey) { e.preventDefault(); handleUndo() }
      if ((e.metaKey || e.ctrlKey) && (e.key === "y" || (e.key === "z" && e.shiftKey))) { e.preventDefault(); handleRedo() }
    }
    window.addEventListener("keydown", handler)
    return () => window.removeEventListener("keydown", handler)
  }, [handleUndo, handleRedo])

  /**
   * Every change puts the draft ahead of the public site.
   *
   * Derived from `isDirty` going true rather than added to the twelve handlers
   * that set it — twelve call sites is twelve chances for the next one to
   * forget, and forgetting here means a creator is told they have published
   * when they have not.
   */
  useEffect(() => {
    if (isDirty) setUnpublished(true)
  }, [isDirty])

  /**
   * ===========================================================================
   *  AUTOSAVE — THE DRAFT ONLY, NEVER THE LIVE SITE
   * ===========================================================================
   * `handleSave` PUBLISHES when the theme is live. Autosave calling it would
   * push every keystroke to the public site: a half-written headline visible to
   * customers, and no way to work on something without shipping it. So this
   * calls `saveDraft` directly and publishing stays a decision somebody makes.
   *
   * Debounced rather than run on every change. A drag produces a change per
   * frame, and a request per frame would be a request storm that arrives out of
   * order — the last one to land wins, and that is not necessarily the last one
   * sent.
   *
   * Not while a save is already going, and not while the AI is mid-run: both
   * would write a state nobody has finished producing.
   */
  useEffect(() => {
    /* Not over a version GitHub just wrote, until the creator picks (syncConflict). */
    if (!isDirty || saving || publishing || loading || syncConflict) return
    const timer = setTimeout(() => {
      // Checked when it FIRES, not when it was scheduled: the switch may have
      // started in between, and that is the whole window this guards.
      if (switchingPage.current || restoreHold.current) return
      void saveDraft({ quiet: true })
    }, AUTOSAVE_DELAY_MS)
    return () => clearTimeout(timer)
    // `saveDraft` is redefined on every render and is not a dependency worth
    // tracking: what should restart the timer is a CHANGE, not a re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDirty, saving, publishing, loading, sections, settingsDraft, syncConflict])

  // Save header/footer to all pages so they stay universal
  /* The page's sections and its key are the ones being written (a save's snapshot), not whatever is on screen when the request goes. */
  const syncHeaderFooterToAllPages = async (mode: "draft" | "publish" = "draft", list: SectionInstance[] = sections, page: PageKey = currentPage) => {
    /**
     * THE HEADER AND FOOTER GROUPS, whole: an announcement bar above the
     * header, a header written as a section file, a header hidden because
     * another replaced it. An empty group is sent only when the creator
     * deleted the header (or footer) here; otherwise an empty one means
     * "nothing to copy", and the other pages keep theirs.
     */
    const g = splitGroups(list)
    const headerGroup = g.header.length > 0 ? g.header : chromeRemoved.current.header ? [] : null
    const footerGroup = g.footer.length > 0 ? g.footer : chromeRemoved.current.footer ? [] : null
    /* The Overlay group is the site's too: a popup or a bottom bar is on every page, as Shopify's groups are. */
    const overlayGroup = g.overlay.length > 0 ? g.overlay : chromeRemoved.current.overlay ? [] : null
    if (!headerGroup && !footerGroup && !overlayGroup) return true

    // Fetch all pages for this install
    const res = await fetchSignedIn(() => fetchWithin(`/api/website-builder/themes/${installId}/sections/sync-global`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        header: null,
        footer: null,
        header_group: headerGroup,
        footer_group: footerGroup,
        overlay_group: overlayGroup,
        current_page: page,
        mode,
      }),
    }, 20_000)).catch(() => null)
    if (!res?.ok) {
      /* What the route said, for the save banner (round 85): a copy that did not land is an unsaved edit, not a warning in the console. */
      chromeFailure.current = { status: res?.status ?? null, body: res ? ((await res.json().catch(() => null)) as { error?: unknown } | null) : null }
      return false
    }
    /* Each page it wrote, before and after: a page held at the version before takes the one after (round 81). */
    const written = (await res.json().catch(() => null)) as { versions?: unknown } | null
    adoptSynced(draftVersions.current, written?.versions)
    return true
  }

  // Strip runtime-only `_product_data` that the preview injects into
  // product sections — we don't want a specific product's data baked into
  // the page template because every product page renders from the same
  // saved template and injects its own data at view time.
  const sectionsForSave = (input: SectionInstance[]): SectionInstance[] =>
    input.map(sec => {
      if (!sec.settings || !("_product_data" in sec.settings)) return sec
      const { _product_data: _omit, ...rest } = sec.settings as Record<string, unknown>
      return { ...sec, settings: rest }
    })

  /**
   * ===========================================================================
   *  A SAVE ASKS THE SERVER FOR A NEW COVER
   * ===========================================================================
   * The website page's cover is two screenshots of this site's saved home
   * page — a laptop's width and a phone's — taken by a real browser on the
   * server after the saving has stopped (lib/website-builder/cover-refresh.ts,
   * app/api/website-builder/themes/[installId]/cover).
   *
   * This used to photograph the editor's own canvas in the page, three ways
   * wrong in turn: blank below the header, because the theme's entrance
   * animation replayed inside the picture; phone-shaped from a phone; and
   * then a hidden copy of the page to work round that. The server opens the
   * page the way a visitor does, so none of it applies, and it does not
   * matter which page of the site is open here or which device this is.
   */
  const snapshotAfterSave = () => {
    scheduleCoverRefresh(installId)
  }

  /**
   * ===========================================================================
   *  THE DRAFT, WRITTEN ONE SNAPSHOT AT A TIME
   * ===========================================================================
   * What a save writes is taken when it is asked for (the page, its
   * sections, the settings, and the edit count then), and written through
   * one queue (lib/website-builder/save-queue.ts): never two writes of the
   * draft in flight, so an older one cannot land after a newer one and put
   * the older page back; of saves waiting for the same page only the newest
   * is sent. Publish writes its draft through the same queue.
   */
  type DraftSnapshot = { page: PageKey; sections: SectionInstance[]; settings: ThemeSettingsValues; rev: number }
  type DraftResult = { ok: true } | { ok: false; problem: SaveProblem; reason: string; conflict?: DraftConflict }
  const sendDraft = async (snap: DraftSnapshot): Promise<DraftResult> => {
    try {
      /*
        THE THREE WRITES AT ONCE (round 25), as Publish already sends them:
        the settings, this page, and the header and footer on every other
        page are different rows, and each was waited for before the next
        was sent, three round trips in front of every save and of every page
        switch with something unsaved. Each is a whole value written again
        (idempotent), so one that fails leaves the edit unsaved and the next
        save sends all three again; what is said is the first that failed.
      */
      /*
        ONLY WHAT CHANGED SINCE THE LAST WRITE THAT WENT THROUGH (round 34).
        Every save sent all three, so typing in a hero wrote the theme
        settings and copied the header and footer to every page on each
        autosave: three requests where one changed (measured: 36 keys, 9
        PUTs, scripts/check-editor-sections.mjs). The settings are sent when
        they are not the object last written (with the same theme schema
        under them); the header and footer when a section of theirs is not
        the one last copied, or one was deleted. The page itself is always
        sent: it is the row the save is for.
      */
      const sent = sectionsForSave(snap.sections)
      const settingsKey = { settings: snap.settings, groups: themeGroups }
      const chromeKey = chromeKeyOf(snap.sections)
      const last = lastWritten.current
      const settingsSame = !!last.settings && last.settings.settings === settingsKey.settings && last.settings.groups === settingsKey.groups
      const chromeSame = !!last.chrome && sameChrome(last.chrome, chromeKey)
      /* The versions these writes were made from (round 81): absent when unknown, and then written as before. */
      const versions = draftVersions.current
      const pageBase = versions.pages.get(snap.page)
      const settingsBase = versions.settings
      const [settingsRes, sectionsRes, chromeOk] = await Promise.all([
        settingsSame ? Promise.resolve(new Response(null, { status: 200 })) : putJsonWithRetry(`/api/website-builder/themes/${installId}/settings`, { draft_settings: withThemeDefaults(snap.settings as Record<string, unknown>, themeGroups), ...(settingsBase ? { base_version: settingsBase } : {}) }),
        putJsonWithRetry(`/api/website-builder/themes/${installId}/sections`, { page_key: snap.page, sections: sent, mode: "draft", ...(pageBase ? { base_version: pageBase } : {}) }),
        // Sync header/footer to all other pages
        chromeSame ? Promise.resolve(true) : syncHeaderFooterToAllPages("draft", snap.sections, snap.page),
      ])
      if (settingsRes.ok) last.settings = settingsKey
      if (chromeOk) last.chrome = chromeKey
      /* Each write that landed answers the version the next is made from; the other tabs of this site hear of it (round 81). */
      const settingsBody = settingsRes.ok && !settingsSame ? ((await settingsRes.json().catch(() => null)) as { version?: unknown } | null) : null
      const sectionsBody = sectionsRes.ok ? ((await sectionsRes.json().catch(() => null)) as { version?: unknown } | null) : null
      if (typeof settingsBody?.version === "string") versions.settings = settingsBody.version
      if (typeof sectionsBody?.version === "string") versions.pages.set(snap.page, sectionsBody.version)
      if (settingsBody || sectionsBody) {
        draftChannel.current?.post({
          kind: "saved",
          tab: tabId,
          ...(typeof sectionsBody?.version === "string" ? { page: snap.page, version: sectionsBody.version } : {}),
          ...(typeof settingsBody?.version === "string" ? { settings: settingsBody.version } : {}),
        })
      }
      if (!settingsRes.ok) {
        const d = await settingsRes.json().catch(() => ({}))
        /* Another tab or device saved the settings since they were loaded: not a failure to try again, a choice to make. */
        const conflict = conflictOf(settingsRes.status, d, snap.page)
        if (conflict) return { ok: false, problem: explainSaveProblem(409, d), reason: "conflict", conflict }
        return { ok: false, problem: explainSaveProblem(settingsRes.status, d), reason: `http_${settingsRes.status}` }
      }
      if (!sectionsRes.ok) {
        const d = await sectionsRes.json().catch(() => ({}))
        const conflict = conflictOf(sectionsRes.status, d, snap.page)
        if (conflict) return { ok: false, problem: explainSaveProblem(409, d), reason: "conflict", conflict }
        // A FAILED autosave is not quiet. Silence here is how somebody keeps
        // working for an hour against a server that stopped accepting writes.
        return { ok: false, problem: explainSaveProblem(sectionsRes.status, d, sent), reason: `http_${sectionsRes.status}` }
      }
      /*
        THE HEADER AND FOOTER ON THE OTHER PAGES ARE PART OF THE SAVE (round 85).
        A copy that failed was a console warning and the bar said Saved: every
        other page kept the old header, nothing tried again (nothing was left
        unsaved), and Publish put the old header live on all of them. It is an
        unsaved edit like any other now: said, and tried again on its own.
      */
      if (!chromeOk) {
        const failed = chromeFailure.current
        const offline = typeof navigator !== "undefined" && navigator.onLine === false
        return { ok: false, problem: explainSaveProblem(failed?.status ?? (offline ? null : 503), failed?.body ?? null), reason: failed?.status ? `chrome_http_${failed.status}` : offline ? "offline" : "network" }
      }
      return { ok: true }
    } catch {
      const offline = typeof navigator !== "undefined" && navigator.onLine === false
      return { ok: false, problem: explainSaveProblem(offline ? null : 503, null), reason: offline ? "offline" : "network" }
    }
  }
  /*
    What the last write that went through sent of the settings and of the
    header and footer, so the next sends them only when they changed. Kept
    by object: a draft read again (a load, a push from GitHub, a restore)
    is new objects, so the next save after it sends them all.
  */
  const lastWritten = useRef<{ settings: { settings: ThemeSettingsValues; groups: unknown } | null; chrome: unknown[] | null }>({ settings: null, chrome: null })
  /** The last header and footer copy that failed: its status (null when nothing answered) and what the route said. */
  const chromeFailure = useRef<{ status: number | null; body: { error?: unknown } | null } | null>(null)
  /** The header, footer and overlay groups' sections, and which of them were deleted here, as one list to compare. */
  const chromeKeyOf = (list: SectionInstance[]): unknown[] => {
    const g = splitGroups(list)
    const gone = chromeRemoved.current
    return [...g.header, "|", ...g.footer, "|", ...g.overlay, "|", gone.header, gone.footer, gone.overlay]
  }
  const sameChrome = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((x, i) => x === b[i])
  const sendDraftLatest = useRef(sendDraft)
  sendDraftLatest.current = sendDraft
  const [draftQueue] = useState(() =>
    createSaveQueue<DraftSnapshot, DraftResult>((snap) => sendDraftLatest.current(snap), {
      sameTarget: (a, b) => a.page === b.page,
      /* The same objects: nothing was edited between the two, so the second would write what the first did. */
      equal: (a, b) => a.sections === b.sections && a.settings === b.settings,
      succeeded: (r) => r.ok,
    }),
  )
  /** Nothing edited since `snap` was taken: what it wrote is what is here. */
  const writtenIsCurrent = (snap: DraftSnapshot) =>
    editRev.current === snap.rev && sectionsRef.current === snap.sections && settingsRef.current === snap.settings

  /**
   * A SAVE THAT COULD NOT GO THROUGH FOR A REASON THAT PASSES (offline, the
   * server not answering, too many at once) IS TRIED AGAIN ON ITS OWN, a
   * little later each time (retryDelayMs), and at once when the browser is
   * back online. The banner's words already promised this ("Saving resumes
   * when you're back", "it saves again on its own"); nothing did it until
   * the next edit. A refusal that says what is wrong (a 400, a 413, signed
   * out) is not tried again: the same body would be refused the same way.
   */
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const retryAttempt = useRef(0)
  const saveDraftLatest = useRef<(o?: { quiet?: boolean; keepMine?: boolean }) => Promise<boolean>>(async () => false)
  const retrySaveNow = useCallback(() => {
    if (retryTimer.current) clearTimeout(retryTimer.current)
    retryTimer.current = null
    /* The same holds as autosave's: not over GitHub's version, not across a page switch or a restore. */
    if (!isDirtyRef.current || syncConflictRef.current || switchingPage.current || restoreHold.current) return
    void saveDraftLatest.current({ quiet: true })
  }, [])
  const scheduleRetry = (problem: SaveProblem) => {
    if (retryTimer.current) clearTimeout(retryTimer.current)
    retryTimer.current = null
    if (problem.action !== "retry") return
    retryTimer.current = setTimeout(retrySaveNow, retryDelayMs(retryAttempt.current++))
  }
  useEffect(() => {
    const online = () => {
      if (retryTimer.current) retrySaveNow()
    }
    window.addEventListener("online", online)
    return () => {
      window.removeEventListener("online", online)
      if (retryTimer.current) clearTimeout(retryTimer.current)
      retryTimer.current = null
    }
  }, [retrySaveNow])

  const saveDraft = async (options: { quiet?: boolean; keepMine?: boolean } = {}): Promise<boolean> => {
    /* Never over GitHub's version while the creator has not picked (syncConflict), unless saving IS their pick. */
    if (syncConflictRef.current) {
      if (!options.keepMine) {
        showNotification("Pick which version to keep first", "error")
        return false
      }
      setSyncConflict(null)
    }
    /* Timed for /admin/performance (lib/perf/mark): how long a save took, or that it failed. */
    const t0 = performance.now()
    const snap: DraftSnapshot = { page: currentPage, sections, settings: settingsDraft, rev: editRev.current }
    const result = await draftQueue.save(snap)
    if (!result.ok) {
      perfFail("/step/editor/save", result.reason)
      if (result.conflict) {
        showDraftConflict(result.conflict)
        return false
      }
      setSaveProblem(result.problem)
      scheduleRetry(result.problem)
      return false
    }
    if (retryTimer.current) clearTimeout(retryTimer.current)
    retryTimer.current = null
    retryAttempt.current = 0
    /*
      Saved is said only for what is on screen. An edit made while this was
      on its way is still unsaved: its own autosave writes it, and this asks
      for one too, for an edit that changed no section (nothing for autosave
      to notice).
    */
    if (writtenIsCurrent(snap)) setIsDirty(false)
    else retryTimer.current = setTimeout(retrySaveNow, AUTOSAVE_DELAY_MS)
    setSaveProblem(null)
    snapshotAfterSave()
    /**
     * Autosave says nothing. A toast every couple of seconds is noise that
     * trains somebody to ignore the one that matters: the bar already shows
     * the state.
     */
    perfStep("/step/editor/save", performance.now() - t0)
    if (!options.quiet) showNotification("Saved")
    return true
  }
  saveDraftLatest.current = saveDraft

  const publishChanges = async () => {
    /* Two versions of the same page: which one goes live is the creator's to say first. */
    if (syncConflictRef.current) {
      showNotification("Pick which version to keep first", "error")
      return
    }
    /* One press at a time: a second while one is going would be a second publish. */
    if (publishingRef.current) return
    publishingRef.current = true
    setPublishing(true)
    try {
      /*
        1. Save what is in the editor and not saved yet. Only then: with
        nothing unsaved, the draft on the server already is this editor's
        work, plus whatever GitHub or an agent wrote since, and writing this
        copy again would put the editor's older copy of the settings and
        this page over a push it had not read yet. Publish publishes the
        draft, exactly. The writes go to different rows, so at the same time;
        each one ends (lib/website-builder/save-request).
      */
      /* Through the draft's queue, after any autosave still on its way, so none of them lands after this. */
      const snap: DraftSnapshot = { page: currentPage, sections, settings: settingsDraft, rev: editRev.current }
      /*
        The save in front of Publish ends too (round 51): its writes retry by
        themselves for up to a minute, and Publish spun all that time. Past
        PUBLISH_SAVE_MS the press stops and says so; the save goes on and
        autosave finishes it.
      */
      if (isDirtyRef.current) {
        const written = await deadline(draftQueue.save(snap), PUBLISH_SAVE_MS, "the save before publishing").catch(() => null)
        if (!written) {
          showNotification("Couldn't save. Publish again soon.", "error")
          setPublishing(false)
          return
        }
        if (!written.ok) {
          if (written.conflict) showDraftConflict(written.conflict)
          else {
            setSaveProblem(written.problem)
            scheduleRetry(written.problem)
          }
          setPublishing(false)
          return
        }
      } else {
        await within(draftQueue.idle(), PUBLISH_SAVE_MS, undefined)
      }

      /*
        2. Publish: every page's draft, the settings, the saved section files
           and the live switch, in one step on the server, as a job with a
           deadline (round 51, lib/website-builder/publish-run.ts and
           publish-job.ts). A slow or lost answer is not a button that spins:
           the job is asked for until it is done, failed or past its
           deadline, and the press is sent again (the same job, so one
           publish) when it never arrived.
      */
      const url = `/api/website-builder/themes/${installId}/publish`
      /*
        WHAT IS ON SCREEN IS WHAT GOES LIVE (round 81): the versions of this
        page and of the settings as this editor holds them, saved or loaded.
        When another tab or device saved over either since, the server
        publishes nothing and the conflict line asks which to keep.
      */
      const heldPage = draftVersions.current.pages.get(snap.page)
      const heldSettings = draftVersions.current.settings
      const expect = heldPage || heldSettings ? { ...(heldPage ? { pages: { [snap.page]: heldPage } } : {}), ...(heldSettings ? { settings: heldSettings } : {}) } : null
      const read = async (r: Response) => ({ status: r.status, body: (await deadline(r.json(), BODY_MS, "the publish answer").catch(() => null)) as { job?: unknown; error?: unknown } | null })
      const outcome = await runPublish({
        post: async (job) => read(await fetchSignedIn(() => fetchWithin(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "publish", job, ...(expect ? { expect } : {}) }) }, PUBLISH_TIMES.postMs))),
        status: async (job) => read(await fetchWithin(`${url}?job=${encodeURIComponent(job)}`, { cache: "no-store" }, 10_000)),
        wait: (ms) => new Promise((r) => setTimeout(r, ms)),
        now: () => Date.now(),
        newId: () => (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : fallbackUuid()),
        online: () => typeof navigator === "undefined" || navigator.onLine !== false,
        onPhase: (p) => setPublishSlow(p === "slow"),
      })

      if (!outcome.ok) {
        /* Refused because the draft is not the one on screen: the conflict line, not a toast. */
        if (outcome.status === 409) showDraftConflict(/theme settings/i.test(outcome.error) ? { target: "settings" } : { target: "page", page: snap.page })
        else showNotification(outcome.error, "error")
        setPublishing(false)
        setPublishSlow(false)
        return
      }

      // Update local install status so subsequent saves also publish
      const wasLive = install?.status === "published"
      if (install) {
        setInstall({ ...install, status: "published", published_at: new Date().toISOString() })
      }
      /* Went live from here (round 67): the panel says so with the link, and nothing else is live now. */
      if (!wasLive) {
        setWentLive(true)
        setLiveElsewhere(null)
      }

      /* An edit made while it published is not live and not saved: it stays unsaved, and autosave writes it. */
      if (writtenIsCurrent(snap)) {
        setIsDirty(false)
        setUnpublished(false)
      }
      setHasPublished(true)
      /* For /admin's creator activity (lib/activity/creator-activity-client). */
      noteActivity("editor.publish")
      setAgentNote(null)
      snapshotAfterSave()
      showNotification(wasLive ? "Changes saved and published" : "Your website is live")
      /* Nothing left to publish now; the server says so, and the GitHub line goes with it. */
      void refreshSync()
    } catch {
      showNotification("Couldn't publish. Try again.", "error")
    } finally {
      publishingRef.current = false
    }
    setPublishing(false)
    setPublishSlow(false)
  }

  const handleSave = async () => {
    setSaving(true)
    if (install?.status === "published") {
      await publishChanges()
    } else {
      await saveDraft()
    }
    setSaving(false)
  }

  /* With the defaults the theme's own settings_schema.json gives, under any value never set, so the canvas draws what the live site will. */
  const activeThemeSettings: ThemeSettingsValues = useMemo(() => withThemeDefaults(settingsDraft as Record<string, unknown>, themeGroups) as ThemeSettingsValues, [settingsDraft, themeGroups])

  /**
   * ===========================================================================
   *  THE CONTROL ANSWERS THE FINGER; THE CANVAS CATCHES UP
   * ===========================================================================
   * Every control in the editor ends in the same place: a setting changes and
   * the canvas re-renders every section of the page to show it. That is the
   * right thing to happen and it is not cheap — it is a page — and while it
   * happens nothing else can run, because it is all one render.
   *
   * So on a phone, dragging a slider in the sheet meant a page re-render
   * between one touch and the next, and the thumb fell behind the finger.
   * Reported as the sheet lagging, which it was, just not because of anything
   * the sheet does.
   *
   * These two are the canvas's copy of the state, and they are deferred.
   * React renders the urgent update first — the control, the number beside
   * it, the sheet — and paints it; the canvas is re-rendered afterwards, at
   * low priority, and if another touch arrives in the meantime that work is
   * thrown away and started again from the newer value. EditorCanvasPage is
   * memoised, so an unchanged deferred value costs nothing at all.
   *
   * What it buys is that the canvas can be up to a frame or two behind
   * during a drag. That is the trade, and it is the right way round: a
   * preview catching up is invisible, a control that stutters is the whole
   * feel of the product.
   *
   * Not `selectedSectionId`, and not `inspectorEnabled`. Selecting a section
   * has to light up the canvas at once, because the tap WAS on the canvas.
   */
  const canvasThemeSettings = useDeferredValue(activeThemeSettings)
  /*
    EXCEPT ACROSS A PAGE CHANGE. `handlePageChange` puts the new page and its
    sections in one commit so no frame shows one page's name over another's
    content; deferring the sections alone undid that, and for a frame or two
    the canvas drew the page being left under the page being opened
    (scripts/check-page-switch.mjs, "the page's name never moves ahead of its
    content"). The deferred copy is used only while it belongs to the page on
    screen; a page's first render takes its sections at once.
  */
  const sectionsOnPage = useMemo(
    () => ({ page: `${currentPage}|${selectedProductPage ?? ""}`, sections }),
    [currentPage, selectedProductPage, sections],
  )
  const deferredOnPage = useDeferredValue(sectionsOnPage)
  const deferredSections = deferredOnPage.page === sectionsOnPage.page ? deferredOnPage.sections : sections

  /**
   * THE PLACEHOLDER GOES IN HERE AND NOWHERE ELSE. `sections` is what is
   * saved, undone and published; this is only what the canvas draws. It is
   * shown on the page it was started from, and until the canvas is drawing
   * the section that replaced it.
   */
  const writingShown =
    aiWriting !== null &&
    aiWriting.page === currentPage &&
    !(aiWriting.placedId && deferredSections.some((s) => s.id === aiWriting.placedId))
  /* Theme settings › Breadcrumbs, drawn here as the live site draws it (theme-breadcrumbs.ts); never in `sections`. */
  const crumbTheme = settingsDraft as Record<string, unknown>
  const crumbsOn = crumbTheme.breadcrumbs_enabled
  const crumbsSep = crumbTheme.breadcrumbs_separator
  const crumbsAlign = crumbTheme.breadcrumbs_align
  const canvasSections = useMemo(
    () => (writingShown && aiWriting ? withWritingPlaceholder(deferredSections, aiWriting.anchor, aiWriting.prompt) : deferredSections),
    [writingShown, aiWriting, deferredSections],
  )

  /** Placed and drawn, or placed and left behind on another page: either way, done. */
  useEffect(() => {
    if (!aiWriting?.placedId) return
    if (aiWriting.page !== currentPage || deferredSections.some((s) => s.id === aiWriting.placedId)) {
      aiWritingRef.current = null
      setAiWriting(null)
    }
  }, [aiWriting, currentPage, deferredSections])
  useEffect(() => {
    if (!arrivedId) return
    const t = setTimeout(() => setArrivedId(null), 700)
    return () => clearTimeout(t)
  }, [arrivedId])

  /**
   * The canvas's two callbacks, made once.
   *
   * They exist as their own useCallbacks because EditorCanvasPage below is
   * memoised, and a memoised component handed a freshly built arrow function
   * on every render is a memoised component that re-renders on every render.
   * Neither closes over a section, so neither has a reason to be rebuilt.
   */
  /**
   * ═════════════════════════════════════════════════════════════════════════
   *  CLICKING THE CANVAS DOES NOT MOVE THE CANVAS
   * ═════════════════════════════════════════════════════════════════════════
   * This used to call `scrollToSection`, which brought the clicked section to
   * the top of the card. Think about when that runs: you are looking at the
   * section, you put a finger on it, and the page slides out from under the
   * finger — to show you the thing you were already looking at. Tap a button
   * halfway down a hero and the hero jumps; tap the next thing and it jumps
   * again. There is nothing to reveal, so there is nothing to scroll for.
   *
   * The five other callers stay, because each has something you cannot see:
   * a section just ADDED or DUPLICATED is somewhere else on the page, and a
   * row picked in the SIDEBAR is a section you pointed at from a list rather
   * than from the page. Selecting from a list is the case where scrolling is
   * the whole answer.
   */
  /*
    THE RING FIRST, THE PANEL WHEN IT IS READY (round 36). Selecting a section
    drew the ring, the row and the new settings panel in one render: the
    panel's mount (a thousand components, its tooltips and fields) held the
    ring back, 50 to 140ms at 1x and 250 to 620ms at 4x CPU (scripts/
    check-editor-select.mjs). The pick is now said at once (`picked`, read by
    the canvas, the list and the toolbar) and the panel follows in a
    transition, so the ring and the row are in the next frame and the
    panel's work never holds them. `from` is the panel the pick was made
    over: once any panel change lands (this one, or another that overtook
    it), the panel itself is the truth again.
  */
  /*
    THE PICK IS NOT THE EDITOR'S STATE (round 44). Said at once it was a
    render of the whole editor, and the tree opening for it a third one after
    the panel's: three editor renders a pick. It is a small store now, read
    where it is drawn (lib/website-builder/pick-store.ts ShownSection), and
    the tree opens in the panel's own transition: one editor render a pick.
  */
  const [pickStore] = useState(() => createPickStore<Panel>())
  const selectedPanelNow = useRef(selectedPanel)
  selectedPanelNow.current = selectedPanel
  const pickSection = useCallback((sectionId: string, blockId: string | null) => {
    pickStore.set({ id: sectionId, from: selectedPanelNow.current })
    startTransition(() => {
      setSelectedPanel({ type: "section", sectionId })
      setSelectedBlockId(blockId)
      setTreeOpen((prev) => (prev.has(sectionId) ? prev : new Set(prev).add(sectionId)))
    })
  }, [pickStore])
  const selectSectionFromCanvas = useCallback(
    (sectionId: string, blockId?: string | null, field?: ClickTarget | null) => {
      /* Switched off, and the rings are still fading: a tap now is a preview's tap. */
      if (!inspectorRef.current) return
      const el = document.getElementById("wb-preview-root")
      /* The breadcrumb bar is the theme's, not the page's: it opens where it is set. */
      if (sectionId === THEME_BREADCRUMBS_ID) {
        setSidebarMode("settings")
        setPageBrowserOpen(false)
        setSelectedPanel({ type: "theme_settings" })
        /* Breadcrumbs are under Layout now. */
        setExpandedSettings("layout")
        if (isMobileViewRef.current) setMobileSidebarOpen(true)
        return
      }
      if (el) {
        /**
         * SELECTING A SECTION MOVES NOTHING. ANYWHERE.
         *
         * It brought the section to the top of the canvas on a phone for one
         * deploy, and even done smoothly and on purpose that is the same
         * thing the accidental jumps were: the page moving under a thumb
         * that asked for a section and not for a scroll. What was tapped is
         * already in front of the person who tapped it. The canvas is held
         * where they left it, and a finger or a wheel releases the hold at
         * once.
         */
        touchingCanvas.current = false
        pinScroll(
          el,
          PIN_AFTER_SELECT_MS,
          (cb) => window.requestAnimationFrame(cb),
          () => Date.now(),
          () => touchingCanvas.current,
        )
      }
      /*
        FELT ON A PHONE (round 23, the owner: "when I click on a section ... a smooth haptic"). A soft tick for the pick;
        a tap that brings the sheet up is felt once, by the sheet's own arrival (mobile-editor-sheet.tsx, A TAP WHEN IT
        ARRIVES), not twice.
      */
      if (isMobileViewRef.current && !(field && !mobileSidebarOpenRef.current)) {
        hapticTap("soft")
        bumpSheet()
      }
      pickSection(sectionId, blockId ?? null)
      /**
       * A CLICK ON ONE THING OPENS ITS FIELD. A heading clicked lands the
       * sidebar on Heading, a picture on Image (the effect below). On a phone
       * that is the one tap that brings the sheet up: the person pointed at
       * something to change, not at the section as a whole. A tap on the
       * section's empty space still leaves the sheet where it was.
       */
      if (field) {
        setFieldFocus({ sectionId, block: field.block, setting: field.setting, n: ++fieldFocusSeq.current })
        if (isMobileViewRef.current) {
          setAiOpen(false)
          setMobileSidebarOpen(true)
        }
      }
    },
    [],
  )
  /**
   * ═════════════════════════════════════════════════════════════════════════
   *  THE SIDEBAR LANDS ON THE FIELD
   * ═════════════════════════════════════════════════════════════════════════
   * The panel for the section (or the block's row) is drawn a render or two
   * after the click, so the field is looked for each frame until it is there,
   * for half a second at most. Then its own scroller is moved, and nothing
   * above it (the reason the block row above scrolls by hand too), the field
   * takes a violet ring that fades, and on a computer its input takes the
   * focus without scrolling anything a second time. On a phone the input is
   * not focused: that would bring the keyboard up over the sheet.
   */
  useEffect(() => {
    if (!fieldFocus) return
    let frame = 0
    let tries = 0
    const find = (): HTMLElement | null => {
      const panel = document.querySelector<HTMLElement>(`[data-wb-section-panel="${window.CSS.escape(fieldFocus.sectionId)}"]`)
      if (!panel) return null
      if (fieldFocus.block) {
        const row = panel.querySelector<HTMLElement>(`[data-block-row="${window.CSS.escape(fieldFocus.block)}"]`)
        if (!row) return null
        return Array.from(row.querySelectorAll<HTMLElement>(`[data-block-field="${window.CSS.escape(fieldFocus.setting)}"]`)).find((f) => f.closest("[data-block-row]") === row) ?? null
      }
      return Array.from(panel.querySelectorAll<HTMLElement>(`[data-setting-field="${window.CSS.escape(fieldFocus.setting)}"]`)).find((f) => !f.closest("[data-block-row]")) ?? null
    }
    const land = () => {
      const el = find()
      if (!el) {
        if (++tries < 40) frame = requestAnimationFrame(land)
        return
      }
      const scroller = el.closest("[data-sheet-scroll], [data-wb-sidebar-scroll]") as HTMLElement | null
      if (scroller) {
        const r = el.getBoundingClientRect()
        const box = scroller.getBoundingClientRect()
        /* What of the scroller is on the screen: on a phone the sheet's lower part is below it at the half stop. */
        const seenBottom = Math.min(box.bottom, window.visualViewport?.height ?? window.innerHeight)
        /* A third of the way down, so the field is read with what is above it; not moved when it is already in plain view. */
        const fits = r.top >= box.top + 8 && r.bottom <= seenBottom - 8
        if (!fits) scroller.scrollBy({ top: r.top - box.top - Math.min((seenBottom - box.top) / 3, 120), behavior: "smooth" })
      }
      /* Taken off and put back, so a second click on the same thing rings it again. */
      el.removeAttribute("data-sl-flash")
      void el.offsetWidth
      const stamp = String(fieldFocus.n)
      el.setAttribute("data-sl-flash", stamp)
      window.setTimeout(() => {
        if (el.getAttribute("data-sl-flash") === stamp) el.removeAttribute("data-sl-flash")
      }, FIELD_FLASH_MS)
      if (!isMobileViewRef.current) {
        const input = el.querySelector<HTMLElement>('input:not([type="hidden"]):not([type="range"]):not([type="checkbox"]), textarea, [contenteditable="true"]')
        input?.focus({ preventScroll: true })
      }
    }
    /* Two frames: the block list opens its row in an effect of its own. On a
       phone, after the sheet has finished rising, so what is on the screen is
       measured where it stays. */
    const wait = isMobileViewRef.current ? window.setTimeout(() => { frame = requestAnimationFrame(land) }, sheetMoveMs()) : 0
    if (!wait) frame = requestAnimationFrame(() => { frame = requestAnimationFrame(land) })
    return () => {
      window.clearTimeout(wait)
      cancelAnimationFrame(frame)
    }
  }, [fieldFocus])
  /**
   * AND THE SIDEBAR GOES TO IT. Selecting the ninth FAQ entry on the canvas
   * is only half an answer if its row is four screens down a list of twelve
   * that all look alike. The row opens, takes the ring, and is brought into
   * view; `nearest` rather than `center`, so a row already on screen does not
   * move under the cursor.
   */
  useEffect(() => {
    if (!selectedBlockId) return
    /*
      NOT THE BLOCK'S OWN PANEL (round 1023, part 2). Its settings carry the
      same mark as a row of a list, so they were taken for a row: taller
      than the sidebar, "brought into view" by their foot, and every block
      opened scrolled to the bottom of its settings. A row in a list is
      brought into view; the panel opens at its top.
    */
    const row = Array.from(document.querySelectorAll(`[data-block-row="${window.CSS.escape(selectedBlockId)}"]`)).find((el) => !el.closest("[data-wb-block-panel]"))
    if (!row) return
    const id = requestAnimationFrame(() => {
      /**
       * THE SIDEBAR'S OWN SCROLLER, AND NOTHING ABOVE IT. `scrollIntoView`
       * walks every scrollable ancestor, so on a phone — where the sidebar
       * is a sheet over the canvas — it could bring the canvas along with
       * it, which is the movement clicking a section is not supposed to
       * cause. Scrolling the one container by hand cannot reach past it.
       */
      const scroller = row.closest("[data-sheet-scroll], [data-wb-sidebar-scroll]") as HTMLElement | null
      if (!scroller) return
      const r = row.getBoundingClientRect()
      const box = scroller.getBoundingClientRect()
      /* Its top in view, whatever its height: a row taller than the sidebar is never brought in by its foot (steady-focus.ts rowIntoView). */
      const delta = rowIntoView(r, box)
      if (delta) scroller.scrollBy({ top: delta, behavior: "smooth" })
    })
    return () => cancelAnimationFrame(id)
  }, [selectedBlockId])

  /** The name the canvas chip shows for a section: the one its row in the sidebar has. */
  const hoverNameOf = useCallback((id: string) => {
    const sec = sectionsRef.current.find((s) => s.id === id)
    return sec ? sectionDisplayName(sec, librarySchemas) : ""
  }, [librarySchemas])
  const openAddSection = useCallback(() => {
    openLibrary(() => {
      setAddGroup("template")
      setGroupInsertAt(null)
    })
  }, [openLibrary])
  /**
   * STABLE, SO THE LIBRARY STAYS PUT. The library is mounted for the life of
   * the editor (its sheet keeps it, so opening it is instant), and it was
   * handed a new `onOpenChange` and `addSection` on every render of the
   * editor. Each card is memoised on `onAdd`, so every keystroke anywhere
   * re-rendered thirty-eight cards and their previews.
   */
  const addSectionOpenRef = useRef(addSectionOpen)
  addSectionOpenRef.current = addSectionOpen
  const onAddSectionOpenChange = useCallback((o: boolean) => {
    /*
      Closed by the section just picked, which the canvas is drawing ahead of
      the editor: the editor hears of the close with the add, in one render
      after that frame (the dialog's own element is already closed).
    */
    if (!o) libraryClosedByHand.current = true
    const pending = pendingAdd.current
    if (!o && pending) {
      const add = pending.commit
      pending.commit = () => {
        add()
        onAddSectionOpenChange(false)
      }
      return
    }
    setAddSectionOpen(o)
    if (!o) {
      /**
       * NOT AT ONCE. A section chosen in the library is added on the frame
       * after the library starts to close (the close goes first, so it is
       * already with the compositor), and it needs to know which gap it was
       * chosen for. Clearing the gap here, in the same commit as the close,
       * is what sent every section tapped into a gap to the end of the page
       * instead (scripts/check-add-section.mjs: "at 9 of 11"). Two frames
       * later the add has used it and cleared it itself; a library closed
       * without a choice is cleared then too, unless it was opened again.
       */
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (addSectionOpenRef.current) return
        setPendingInsertIndex(null)
        setCanvasInsertAt(null)
        setGroupInsertAt(null)
      }))
    }
  }, [])
  const addSectionRef = useRef<typeof addSection>(() => {})
  const addSectionStable = useCallback((type: string, presetIndex?: number) => addSectionRef.current(type, presetIndex), [])
  addSectionRef.current = addSection

  /**
   * ═════════════════════════════════════════════════════════════════════════
   *  STORELIB REVIEWS › WIDGETS › ADD TO WEBSITE
   * ═════════════════════════════════════════════════════════════════════════
   * The gallery opens the editor on the page it chose (`previewPath`) with
   * `?addReviewWidget=<widget>&reviewConfig=<id>&placement=<where>`
   * (app/app/reviews/widgets/add). Once that page's sections are in, the
   * Reviews widget section goes in where it was asked (under the product,
   * at the top or at the end of the page) naming the saved look, selected,
   * with its settings open, unsaved like any section just added. The words
   * are taken off the address so a reload does not add it again.
   */
  const widgetArrival = useRef<WidgetArrival | null | undefined>(undefined)
  useEffect(() => {
    if (widgetArrival.current === undefined) {
      const read = readWidgetArrival(window.location.href)
      widgetArrival.current = read.want
      if (read.cleaned !== null) window.history.replaceState(window.history.state, "", read.cleaned)
    }
    const want = widgetArrival.current
    if (!want) return
    /* Not while a page is still being put in: a product page from the address is the generic template first, then the product's own page over it (lib/reviews/widgets/arrival.ts). */
    const plan = planWidgetArrival(want, {
      busy: loading || canvasLoading || sectionsLoading,
      sections,
      headerCount: splitGroups(sections).header.length,
      compat: compatInstall || importedTheme.current,
      schemaOf: (t) => librarySchemas[t],
    })
    if (!plan) return
    widgetArrival.current = null
    addSection(plan.type, plan.presetIndex, true, { settings: plan.settings, at: plan.at })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, canvasLoading, sectionsLoading, sections, librarySchemas, compatInstall])

  /**
   * Everywhere on this site a link can point, for the link fields.
   *
   * Built from exactly what the page browser already lists, so the two cannot
   * disagree about what pages a site has: if it is somewhere you can open in
   * the editor, it is somewhere you can link to.
   */
  /**
   * THE SECTIONS OF THE PAGE THAT IS OPEN, for "Sections on this page". From
   * the sections being edited, so a heading changed a second ago is the name
   * in the list. Kept the same array while nothing a link shows has changed,
   * or every keystroke anywhere would draw every link field again.
   */
  const openPagePath = selectedProductPage ? null : editorPagePath(currentPage, SHOP_PATH)
  const sectionTargetsRef = useRef<{ key: string; list: LinkTarget[] }>({ key: "", list: [] })
  const sectionTargets = useMemo(() => {
    const list = sectionLinkTargets(sections, openPagePath, (s) => sectionDisplayName(s, librarySchemas))
    const key = JSON.stringify(list)
    if (key !== sectionTargetsRef.current.key) sectionTargetsRef.current = { key, list }
    return sectionTargetsRef.current.list
  }, [sections, openPagePath, librarySchemas])
  /**
   * Another page's sections, read when somebody opens that page's row in a
   * link field. Its saved draft, through the same route the page switcher
   * uses, once per page while this page is open.
   */
  const pageSectionsCache = useRef(new Map<string, Promise<LinkTarget[]>>())
  useEffect(() => { pageSectionsCache.current.clear() }, [currentPage])
  const baseTargetsRef = useRef<LinkTarget[]>([])
  const sectionSource = useMemo<SectionLinkSource>(() => ({
    currentPath: openPagePath,
    load: (path: string) => {
      const key = editorPageKeyOf(path, { shopPath: SHOP_PATH, customPageKeys: customPagesRef.current.map((p) => p.key) })
      if (!key) return Promise.resolve([])
      const hit = pageSectionsCache.current.get(key)
      if (hit) return hit
      const label = baseTargetsRef.current.find((t) => t.kind === "page" && t.href === path)?.label
      const read = fetch(`/api/website-builder/themes/${installId}/sections?page=${encodeURIComponent(key)}`)
        .then((r) => (r.ok ? r.json() : { sections: [] }))
        .then((d: { sections?: SectionInstance[] }) =>
          sectionLinkTargets(d.sections ?? [], path, (s) => sectionDisplayName(s, librarySchemas), label),
        )
        .catch(() => {
          pageSectionsCache.current.delete(key)
          return [] as LinkTarget[]
        })
      pageSectionsCache.current.set(key, read)
      return read
    },
  }), [openPagePath, installId, librarySchemas])
  /* The published collections, as a link goes to them: /collections/<handle>. None while collections are off. */
  const siteCollectionTargets = useMemo(
    () => Object.values(builderCollections?.cards ?? {}).map((c) => ({ handle: c.handle, title: c.title, image: c.image })),
    [builderCollections],
  )
  /* The blog, once it has a post a visitor can open: Blog and its categories under Pages (components/website-builder/use-canvas-blog.ts). */
  const blogLinks = useBlogLinkInfo(installId, !compatInstall)
  const linkTargets = useMemo<LinkTarget[]>(
    /* The store's pages, collections and products, the same list Navigation offers (lib/website-builder/link-targets.ts). */
    () => [
      ...sectionTargets,
      ...storeLinkTargets({
        customPages: customPages.map((p) => ({ key: p.key as string, name: p.name })),
        products,
        collections: siteCollectionTargets,
        blog: blogLinks,
      }),
    ],
    [customPages, products, sectionTargets, siteCollectionTargets, blogLinks],
  )
  baseTargetsRef.current = linkTargets
  /**
   * Insert at a gap in the canvas. `at` counts BODY sections — 0 is above the
   * first — and `addSection` clamps whatever lands here into the range
   * between the header and the footer, so this does not need to know where
   * the chrome is. Stable, for the same reason as the two above.
   */
  const openAddSectionAt = useCallback((at: number) => {
    openLibrary(() => {
      setAddGroup("template")
      setGroupInsertAt(null)
      setPendingInsertIndex(null)
      setCanvasInsertAt(at)
    })
  }, [openLibrary])
  /*
    AN IMPORTED THEME'S CANVAS POINTS AT A PLACE BY THE SECTIONS EITHER SIDE
    OF IT (round 1023, canvas-bridge.ts ADD A SECTION HERE): the page's own
    content is a canvas gap as above; a place inside the header or footer
    group opens Add section for that group, at that place in it.
  */
  const openAddSectionBetween = useCallback((place: { before: string | null; after: string | null }) => {
    const at = insertPlaceBetween(sectionsRef.current, place)
    if (!at) return
    if (at.group === "template") { openAddSectionAt(at.at); return }
    openLibrary(() => {
      setAddGroup(at.group)
      setPendingInsertIndex(null)
      setCanvasInsertAt(null)
      setGroupInsertAt(at.at)
    })
  }, [openAddSectionAt, openLibrary])

  // Narrow the selected section id safely
  const selectedSectionId: string | null =
    selectedPanel.type === "section" ? (selectedPanel as { type: "section"; sectionId: string }).sectionId : null
  /* What is drawn as selected: the pick while its panel is on the way (pickSection), the panel's section otherwise. Read where it is drawn, through ShownSection. */
  /* The section being edited is open in the tree when you go back to it, its blocks showing, as Shopify's tree follows a selection. */
  useEffect(() => {
    if (!selectedSectionId) return
    setTreeOpen((prev) => (prev.has(selectedSectionId) ? prev : new Set(prev).add(selectedSectionId)))
  }, [selectedSectionId])

  /**
   * =========================================================================
   *  A SECTION ASK AI WRITES LANDS ON THE PAGE
   * =========================================================================
   * It used to land in Add Section under "Created by you", with nothing on
   * the canvas for the thirty seconds it took and nothing there after. Now
   * the spot is held while it is written, and the section is put in it the
   * moment it compiles: added, selected, saved with the page like a section
   * added by hand, and one Undo away from gone.
   *
   * The spot: the gap the creator picked, or under the section they have
   * open, or the end of the page above the footer.
   */
  const handleWriteStart = useCallback(
    (prompt: string, place?: { selectedId?: string; near?: "after" | "before"; end?: "top" | "bottom" }) => {
      const current = sectionsRef.current
      const chosenIndex =
        canvasInsertAt != null ? bodyGapToListIndex(current, canvasInsertAt) : pendingInsertIndex
      const next = {
        /* Round 69: `place` is where the chat's chip said it goes ("New section below Hero"). */
        anchor: writingAnchor(current, { chosenIndex, selectedId: selectedSectionId, prompt, place }),
        prompt,
        page: currentPageRef.current,
      }
      aiWritingRef.current = next
      setAiWriting(next)
      /*
        TAKEN TO WHERE IT IS BEING WRITTEN (round 16, the owner: "smoothly
        close the sheet and take me there"). On a phone the chat covers the
        canvas, and the canvas is the point: the sheet goes down first, and
        only once it is down does the canvas glide to the spot, so the glide
        is seen, and the spot is measured against the canvas uncovered. It
        was asked for 80ms into the sheet's move and only when the spot was
        off screen, and a spot under the sheet counted as on screen: nobody
        was taken anywhere. On a computer the chat sits beside the page, and
        the canvas glides to the spot whenever it starts.
      */
      if (isMobileView) {
        setAiOpen(false)
        revealSection(WRITING_SECTION_ID, true, sheetMoveMs() + 60)
      } else {
        revealSection(WRITING_SECTION_ID, true)
      }
    },
    [canvasInsertAt, pendingInsertIndex, selectedSectionId, isMobileView, revealSection],
  )

  /**
   * True when the section is on the page. False sends the chat's other
   * message, "add it from Add Section": the creator went to another page
   * while it was written, or its file could not be read back just now.
   */
  /* The section library draws nothing ahead while Storelib AI works on the page (section-library.tsx holdPreviewsForAi). */
  useEffect(() => {
    holdPreviewsForAi(aiBusy || !!aiWriting)
  }, [aiBusy, aiWriting])
  useEffect(() => () => holdPreviewsForAi(false), [])

  const handleWriteDone = useCallback(
    /* The new section's id when it is on the page: the chat hands it back to aiRunFinished, which glides to it and rings it once. */
    async ({ type, snapshotted }: { type: string; name: string; path: string; snapshotted?: boolean }): Promise<string | false> => {
      const writing = aiWritingRef.current
      /* The file is new, so the canvas has to fetch it before it can draw it. */
      const files = await loadStorelibSources()
      const schema = files ? customSectionSchemas(files)[type] : undefined
      if (!writing || !schema || writing.page !== currentPageRef.current) {
        aiWritingRef.current = null
        setAiWriting(null)
        return false
      }
      const id = `${type}-${Date.now()}`
      /*
        NO JUMP AS IT LANDS (round 16). The finished section takes the spot's
        place, and it is rarely the spot's height: the browser's scroll
        anchoring kept the section below it still, which moved the canvas by
        the difference (44px to the top of the page in the probe) a frame
        before the glide to it began. Off for the swap and the glide that
        follows, so the page changes where the person is looking and the only
        movement is the glide; on again after, where it keeps a picture that
        loads above the screen from shoving the page.
      */
      const canvas = document.getElementById("wb-preview-root")
      if (canvas) {
        canvas.style.overflowAnchor = "none"
        window.setTimeout(() => { canvas.style.overflowAnchor = "" }, 1400)
      }
      /* The chat's run took the snapshot already (round 69, Keep and Discard under the section): one undo step, not two. */
      if (!snapshotted) pushUndo()
      setSections((previous) => placeWrittenSection(previous, writing.anchor, instanceFromSchema(id, type, schema)))
      const placed = { ...writing, placedId: id }
      aiWritingRef.current = placed
      setAiWriting(placed)
      setSelectedPanel({ type: "section", sectionId: id })
      setIsDirty(true)
      setArrivedId(id)
      revealSection(id, true)
      return id
    },
    [loadStorelibSources, pushUndo, revealSection],
  )

  /**
   * The reason is in the chat. A phone closed the chat to show the canvas, so
   * it opens again; on a desktop the chat may have been closed meanwhile,
   * and then the reason is said here instead of the spot vanishing unexplained.
   * Refs, because this runs from a request that started several renders ago.
   */
  const aiOpenRef = useRef(aiOpen)
  aiOpenRef.current = aiOpen
  const isMobileViewRef = useRef(isMobileView)
  isMobileViewRef.current = isMobileView
  const handleWriteFailed = useCallback(
    (reason: string, answered?: boolean) => {
      aiWritingRef.current = null
      setAiWriting(null)
      /* An answer is read where it was asked: the chat opens on it, and it
         is never a red error notice. */
      if (isMobileViewRef.current || answered) setAiOpen(true)
      else if (!aiOpenRef.current) showNotification(reason, "error")
    },
    [showNotification],
  )

  /* A writer started at Enter that the server gave to the page assistant (theme-chat.tsx writerAtOnce): the spot goes, and on a phone the chat comes back for the answer. */
  const handleWriteCancel = useCallback(() => {
    aiWritingRef.current = null
    setAiWriting(null)
    if (isMobileViewRef.current) setAiOpen(true)
  }, [])

  /**
   * =========================================================================
   *  SECTIONS A CONNECTED AGENT WRITES
   * =========================================================================
   * Claude Code, Codex or another agent connected under Website settings ›
   * Connections saves section files through app/api/mcp, or pushes them to a
   * linked GitHub repository (app/api/github/webhook). Either way it cannot place them
   * on a page itself: the page's sections are this editor's, and a server
   * write under an open editor would be overwritten by its next autosave.
   *
   * So the editor listens (useSiteActivity: quick while changes arrive,
   * slower while nothing happens, never while the tab is hidden, not at all
   * while nothing is connected). A NEW section is put on the page that is
   * open, above the footer, the way Add Section would, and arrives with the
   * same animation Ask AI's sections do. A change to an existing one redraws
   * it. Every change is a line in the notice under the connection's mark.
   *
   * The canvas is NOT scrolled to a new section. The person may be working
   * somewhere else on the page while an agent writes, and a page that moves
   * by itself is the "it autoscrolls" report. The notice's line for it
   * selects it and brings it into view when they want it.
   *
   * Nothing is replayed: the first answer is only a cursor, so opening the
   * builder does not add everything agents wrote last week.
   */
  const [liveBatch, setLiveBatch] = useState<LiveBatch | null>(null)
  const handleAgentEvents = async (events: ActivityEvent[], info?: { catchUp?: boolean; isCurrent?: () => boolean }) => {
    const catchUp = info?.catchUp === true
    const isCurrent = () => info?.isCurrent?.() !== false
    let replacedHere = false
    /*
      EVERYTHING AN AGENT OR A PUSH WRITES IS A DRAFT (a section file's
      draft_content, a page's draft_sections, the draft settings), so the
      site now differs from what is live: Publish says so, as it does for an
      edit made here.
    */
    if (events.length > 0) setUnpublished(true)
    /* The library's drawing ahead waits while this lands (section-library.tsx). */
    if (events.length > 0) deferPreviewsForChange()
    /* Any page may have been written: each is read afresh when it is next opened (pageCache). */
    if (events.length > 0) forgetPage()
    /*
      ONE PASS. The files a push changed are read while the page stays as it
      is, then the editor takes them in a single render: the sections whose
      files changed redraw, and an imported theme's page is drawn once behind
      the one on screen. Downloading the whole theme and patching every
      section in place, on every poll, is what made the editor stutter.
    */
    let replacedWhat: string | null = null
    for (const ev of events) {
      if (!ev.detail?.replaced) continue
      const page = ev.detail.page ?? null
      if (page === null || page === currentPageRef.current || page === "home") {
        replacedHere = true
        replacedWhat = page === null ? "the theme settings" : page === currentPageRef.current ? "this page" : "the header and footer"
      }
    }
    /* An agent's own changes, counted for the "Publish to make them live" line (a push says its own, from the server). */
    const byAgents = events.filter((ev) => !isGitHubName(ev.agent_name))
    const shopifyPaths = events.filter((ev) => ev.path.startsWith("shopify/")).map((ev) => ev.path)
    /* Only the files this push names. The whole theme is read when that read fails, not on every poll. */
    const sourcePaths = events.map((ev) => ev.path).filter((p) => /\.storelib$/.test(p) || p.endsWith("settings_schema.json") || p.endsWith("settings_data.json"))
    /* A pile of files from while the tab was away is one read of the theme, not one request per file. */
    const folded = sourcePaths.length > 8
    const [shopify, sourcePatch] = await Promise.all([
      readThemeTexts(installId, shopifyPaths),
      folded ? Promise.resolve(null) : readThemeTexts(installId, sourcePaths),
    ])
    if (!isCurrent()) return
    let files: Record<string, string> | null = null
    if (sourcePaths.length > 0) {
      if (folded) files = await loadStorelibSources({ hold: true })
      else if (sourcePatch && Object.keys(sourcePatch).length > 0) files = { ...storelibSourcesRef.current, ...sourcePatch }
      else files = await loadStorelibSources({ hold: true })
    }
    const schemaFile = sourcePaths.find((p) => p.endsWith("settings_schema.json"))
    if (schemaFile && sourcePatch?.[schemaFile]) heldSchema.current = sourcePatch[schemaFile]
    const importedNow = compatInstall || (!!files && isCompatSource(files["layout/theme.storelib"] ?? "")) || isCompatSource(storelibSourcesRef.current["layout/theme.storelib"] ?? "")
    if (sourcePaths.length > 0 && !files) throw new Error("Could not read the changed theme sources")
    if (shopifyPaths.length > 0 && !shopify) throw new Error("Could not read the changed imported theme files")
    if (!isCurrent()) return
    const landedFiles = files
    const landRemote = () => {
      if (!isCurrent()) return
      if (landedFiles) {
        const schema = heldSchema.current
        storelibSourcesRef.current = landedFiles
        setStorelibSources((prev) => (sameFiles(prev, landedFiles) ? prev : landedFiles))
        setThemeSchemaText((prev) => (prev === schema ? prev : schema))
      }
      if (shopifyPaths.length > 0) {
        /* The text we just read, or, when it could not be read, the whole set again. */
        if (!(shopify && Object.keys(shopify).length > 0 && patchCompatFiles(installId, shopify))) compatFilesChanged(installId)
        setCompatFilesVersion((n) => n + 1)
      }
      /*
        A fresh document only when the theme's own code changed, or the open
        page was rewritten whole, or a lot of files arrived at once. One
        section file is drawn in place, so the canvas follows the agent
        without loading the page again.
      */
      const themeCode = shopifyPaths.some((p) => /\/layout\//.test(p) || /\.(css|js)(\.liquid)?$/.test(p))
      const many = shopifyPaths.length + sourcePaths.length > 4
      /* Coming back to a pile of section files draws them in place. Reloading the document for that pile is the blank frame. */
      if (importedNow && (themeCode || replacedHere || (many && !catchUp))) setReplaceDocument((n) => n + 1)
      if (importedNow && events.some((ev) => ev.path === "settings" || ev.path.endsWith("settings_schema.json") || ev.path.endsWith("settings_data.json"))) {
        setCompatPanelVersion((n) => n + 1)
      }
      if (byAgents.length) {
        const whoNote = byAgents[byAgents.length - 1].agent_name
        setAgentNote((prev) => (prev && prev.who === whoNote ? { who: whoNote, count: prev.count + byAgents.length } : { who: whoNote, count: byAgents.length }))
      }
    }
    const custom = files ? customSectionSchemas(files) : {}
    /* One poll can hold two writers; each gets its own run of lines. */
    let who = events[0]?.agent_name ?? ""
    let changes: LiveChange[] = []
    const flush = () => {
      if (!changes.length) return
      const lines = changes
      const by = who
      setLiveBatch((b) => addToBatch(b, by, lines, Date.now()))
      changes = []
    }
    const applyIncoming = () => { for (const ev of events) {
      if (ev.agent_name !== who) {
        flush()
        who = ev.agent_name
      }
      /**
       * A PAGE CHANGE is already in the draft. This copy of the page would be
       * saved over it on the next autosave, so the same operations are
       * replayed here, through the same applier the assistant's go through
       * (applyAiOp: undo, unsaved, the header's logo kept in step). An add of
       * the creator's own section type takes the schemas just loaded, which
       * the applier's may not have yet. See pageEventPlan.
       */
      const plan = pageEventPlan(ev, currentPageRef.current)
      /* A page rewritten whole is read back below. Replaying its operations and then reading it again drew the page twice. */
      if (!replacedHere) for (const op of [...plan.themeOps, ...plan.pageOps]) {
        if (op.kind === "add_section" && custom[op.sectionType]) {
          pushUndo()
          setSections((previous) => applyOp({ sections: previous, settings: {} }, op, { ...librarySchemas, ...custom }).sections)
          setIsDirty(true)
          setArrivedId(op.id)
        } else {
          applyAiOp(op)
        }
      }
      if (plan.newPage && !customPages.some((p) => p.key === plan.newPage) && !BUILT_IN_PAGE_KEYS.has(plan.newPage)) {
        const key = plan.newPage as PageKey
        setCustomPages((prev) => (prev.some((p) => p.key === key) ? prev : [...prev, { id: key, name: pageTitleFromKey(key), key }]))
      }
      const type = sectionTypeOf(ev.path)
      const schema = type ? custom[type] : undefined
      /* Placed by the agent itself: the page change that follows puts it where it asked. */
      if (!replacedHere && type && ev.action === "created" && schema && !ev.detail?.placed && !sectionsRef.current.some((sec) => sec.type === type)) {
        const id = `${type}-${Date.now()}`
        pushUndo()
        setSections((previous) => placeWrittenSection(previous, writingAnchor(previous), instanceFromSchema(id, type, schema)))
        setIsDirty(true)
        setArrivedId(id)
      }
      changes.push({ key: ev.path, text: describeChange(ev, (t) => custom[t]?.name ?? SECTION_SCHEMAS[t]?.name), sectionType: type })
      /* A page or the settings rewritten whole: this one, home's header and footer, or the settings, are on screen now. */
      if (ev.detail?.replaced) {
        const page = ev.detail.page ?? null
        if (page === null || page === currentPageRef.current || page === "home") {
          replacedHere = true
          replacedWhat = page === null ? "the theme settings" : page === currentPageRef.current ? "this page" : "the header and footer"
        }
      }
    } }
    /*
      REWRITTEN WHOLE, NOT EDITED (a push to the linked GitHub repository,
      lib/github-sync/sync.ts). There are no operations to replay, and the
      copy held here would be autosaved over the new draft, so it is read
      again from the draft. An edit made here and not saved yet is kept
      instead, and the line says how to take GitHub's version.

      In place: the sidebar and the canvas keep showing the page until the
      draft is here, then take it, with the open section still open. The
      editor is not loaded again around it.
    */
    if (replacedHere && !isDirtyRef.current && !savingRef.current && !publishing) afterQuietLoad.current = () => { landRemote(); applyIncoming(); flush() }
    if (replacedHere) {
      if (!isDirtyRef.current && !savingRef.current && !publishing) {
        clearHistory()
        if (await loadData({ quiet: true }) === false) throw new Error("Could not read the updated page")
      } else {
        /*
          BOTH CHANGED IT. The edit here is not saved yet and the draft under
          it is GitHub's now. Autosave would have written this copy over
          theirs without a word; it waits instead, and the creator picks.
        */
        setSyncConflict({ what: replacedWhat ?? "this page", by: events[events.length - 1]?.agent_name ?? who })
        changes.push({ key: "github-conflict", text: "Your unsaved edit is kept until you pick a version.", sectionType: null })
        /* Keep the canvas responsive while the files land after this gesture. */
        await whenCanvasRests()
        if (!isCurrent()) return
        startTransition(() => { landRemote(); applyIncoming(); flush() })
      }
    } else {
      await whenCanvasRests()
      if (!isCurrent()) return
      /*
        The agent's operations are replayed into this copy, so this copy is
        the draft plus them: its next save is written over the agent's write,
        as before round 81, rather than refused as another tab's.
      */
      if (events.length > 0) {
        draftVersions.current.pages.delete(currentPageRef.current)
        draftVersions.current.settings = undefined
      }
      startTransition(() => { landRemote(); applyIncoming(); flush() })
    }
    void refreshSync()
  }
  /** The conflict line's two buttons. */
  const keepMyVersion = () => {
    const c = draftConflict.current
    draftConflict.current = null
    if (syncConflictRef.current?.kind === "draft" && c) {
      /* Saved over the version the server has now, and at once: the creator said so (round 81). */
      keepMine(draftVersions.current, c)
      void saveDraftLatest.current({ quiet: true, keepMine: true })
      return
    }
    /* GitHub's version is under this edit: the next save is written over it, as before, whatever version this editor held. */
    draftVersions.current.pages.delete(currentPageRef.current)
    draftVersions.current.settings = undefined
    setSyncConflict(null)
  }
  const takeGitHubVersion = async () => {
    const fromTab = syncConflictRef.current?.kind === "draft"
    draftConflict.current = null
    /*
      The newer version from another tab or device (round 81): what is on
      screen now is one Undo step, so the creator's own edit is never more
      than one press away. GitHub's version clears the history, as before.
    */
    if (fromTab) pushUndo()
    setSyncConflict(null)
    setIsDirty(false)
    /* Their pick: the edit here is let go now, not on the next render. */
    isDirtyRef.current = false
    if (!fromTab) clearHistory()
    await loadData({ quiet: true })
    if (fromTab) showNotification("Newer version loaded. Undo to get yours.")
  }
  /** A save or a publish refused because another tab or device saved first: the conflict line, and nothing autosaves until a pick. */
  function showDraftConflict(c: DraftConflict) {
    draftConflict.current = c
    if (retryTimer.current) clearTimeout(retryTimer.current)
    retryTimer.current = null
    setSaveProblem(null)
    setSyncConflict((prev) => (prev && prev.kind !== "draft" ? prev : { what: conflictWhat(c), by: "another tab or device", kind: "draft" }))
  }
  /*
    THE EDITOR'S OTHER TABS OF THIS SITE (round 81). A save here is told to
    them, and a save there is heard here: a page on screen with nothing
    unsaved is read again quietly; under an unsaved edit the conflict line
    shows now, before any save is refused; another page's copy is forgotten
    and read afresh when it is opened.
  */
  const peerHeard = useRef<(data: unknown) => void>(() => {})
  peerHeard.current = (data: unknown) => {
    const unsaved = isDirtyRef.current || savingRef.current
    const action = peerAction(data, tabId, draftVersions.current, currentPageRef.current, unsaved)
    if (action.act === "forget") {
      forgetPage(action.page)
      draftVersions.current.pages.delete(action.page)
    } else if (action.act === "conflict") {
      showDraftConflict(action.conflict)
    } else if (action.act === "reload" && !publishingRef.current && !syncConflictRef.current) {
      void loadData({ quiet: true, peer: true })
    }
  }
  useEffect(() => {
    const ch = openDraftChannel(installId, (d) => peerHeard.current(d))
    draftChannel.current = ch
    return () => {
      ch?.close()
      if (draftChannel.current === ch) draftChannel.current = null
    }
  }, [installId])
  /**
   * One button of the sync line, through the requests Website settings ›
   * GitHub already uses (rate limited per site there): Pull, Push, and a
   * built-in back to Storelib's version. Reconnect and Pick repository open
   * that panel. Resolves to the words to show when it did not work.
   */
  const runSyncAction = async (action: SyncAction, file?: ReportFile): Promise<string | null> => {
    if (action === "open") {
      if (file?.url) window.open(file.url, "_blank", "noopener,noreferrer")
      return null
    }
    if (action === "reconnect" || action === "repo") {
      openGitHub()
      return null
    }
    const post = async (body: Record<string, unknown>) => {
      try {
        const r = await fetch(`/api/website-builder/themes/${encodeURIComponent(installId)}/github`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        })
        const d = (await r.json().catch(() => ({}))) as { error?: string }
        return { status: r.status, error: r.ok ? null : (d.error ?? "That didn't work. Try again in a minute.") }
      } catch {
        return { status: 0, error: "Couldn't reach Storelib. Check your connection and try again." }
      }
    }
    let result: { status: number; error: string | null }
    if (action === "branch") {
      /* A protected branch: the site goes to storelib, made when it is new, and is followed there. */
      result = await post({ action: "use-branch", branch: "storelib", then: "push" })
    } else if (action === "follow" && syncStatus.github?.ignored?.branch) {
      /* An agent pushed to another branch: follow it, and bring that push in now. */
      result = await post({ action: "use-branch", branch: syncStatus.github.ignored.branch, then: "pull" })
    } else if (action === "reset" && file) {
      /* The site's own copy goes, or, when it never took one, Storelib's text goes back to GitHub with a Push. */
      result = await post({ action: "reset-override", path: file.path })
      if (result.status === 404) result = await post({ action: "export" })
    } else if (action === "push" || (action === "retry" && syncStatus.github?.direction === "to_github")) {
      result = await post({ action: "export" })
    } else {
      result = await post({ action: "pull" })
    }
    await refreshSync()
    if (!result.error) void loadStorelibSources()
    return result.error
  }
  const { brief: connectionsBrief, following: agentConnected, settled: connectionsSettled } = useSiteActivity({
    installId,
    recheck: projectSettingsOpen,
    onEvents: handleAgentEvents,
    onSyncChanged: () => void refreshSync(),
    /* Applying a line threw: the files are already saved. Read them, instead of waiting for a refresh. */
    onStale: async () => {
      // Acknowledge activity only after the replacement files arrived. The
      // cache and every consumer then take the same authoritative snapshot.
      const files = await loadStorelibSources({ hold: true })
      if (!files) throw new Error("Could not refresh theme sources")
      let imported: Record<string, string> | null = null
      if (compatInstall) {
        forgetCompatFiles(installId)
        imported = await loadCompatFiles(installId)
      }
      await whenCanvasRests()
      startTransition(() => {
        setStorelibSources(files)
        setThemeSchemaText(heldSchema.current)
      })
      if (imported) {
        patchCompatFiles(installId, imported)
        setCompatFilesVersion((n) => n + 1)
        setCompatPanelVersion((n) => n + 1)
      }
      if (!isDirtyRef.current && !savingRef.current && !publishing && await loadData({ quiet: true }) === false) throw new Error("Could not refresh the updated page")
    },
  })
  /**
   * WHAT IS OPEN, for a connected agent's storelib_read_selected_section.
   * Only while an agent is connected, only when it changes, and a moment
   * after it settles, so clicking down a page is one request, not ten.
   */
  const focusKey = [
    currentPage,
    selectedPanel.type === "section" ? selectedPanel.sectionId : "",
    selectedPanel.type === "section" ? parsePath(selectedBlockId).pop() ?? "" : "",
  ].join("|")
  const sentFocus = useRef("")
  useEffect(() => {
    if (!agentConnected || focusKey === sentFocus.current) return
    const t = setTimeout(() => {
      const [page_key, section_id, block_id] = focusKey.split("|")
      sentFocus.current = focusKey
      fetch(`/api/website-builder/themes/${encodeURIComponent(installId)}/focus`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ page_key, section_id: section_id || null, block_id: block_id || null }),
        keepalive: true,
      }).catch(() => {
        sentFocus.current = ""
      })
    }, 700)
    return () => clearTimeout(t)
  }, [agentConnected, focusKey, installId])
  const connection = useMemo(() => pickConnection(connectionsBrief), [connectionsBrief])
  /** The linked repository, owner/name, for the Actions menu's GitHub line. */
  const githubRepo = (connectionsBrief?.github?.repo as string | null | undefined) ?? null
  const connectionButtonRef = useRef<HTMLButtonElement>(null)
  /** A line in the notice is only a way in when its section is on the open page. */
  const liveShown = useMemo<LiveBatch | null>(
    () =>
      liveBatch && {
        ...liveBatch,
        changes: liveBatch.changes.map((c) =>
          c.sectionType && sections.some((sec) => sec.type === c.sectionType) ? c : { ...c, sectionType: null },
        ),
      },
    [liveBatch, sections],
  )
  const selectFromNotice = (type: string) => {
    const target = sectionsRef.current.find((sec) => sec.type === type)
    if (!target) return
    setSidebarMode("sections")
    setPageBrowserOpen(false)
    setSelectedPanel({ type: "section", sectionId: target.id })
    revealSection(target.id)
    if (isMobileView) setMobileSidebarOpen(true)
  }
  /** The mark opens the path its connection lives on. */
  const openConnection = () => (connection.online && connection.kind !== "github" ? openConnections() : openGitHub())

  // ── Sidebar panel rendering ─────────────────────────────────

  /**
   * EVERY PAGE THE SITE HAS, for the bar's page switcher and the Pages tab:
   * the theme's own and the creator's, each with the address it is served at.
   */
  const sitePages = useMemo<SwitcherPage[]>(
    () => compatInstall ? compatPages(rowPageKeys, customPages.filter((p) => !rowPageKeys.includes(p.key)).map((p) => p.key)) : [
      /* The collections page is listed while collections are on (physical commerce); off, the site has none to show. */
      ...(Object.keys(PAGE_META) as PageKey[]).filter((k) => (k !== "collections" && k !== "collection") || builderCollections !== null).map((k) => ({ key: k, name: PAGE_META[k].label, path: pagePath(k) })),
      ...customPages.map((p) => ({ key: p.key as string, name: p.name, path: `/${p.key}`, custom: true })),
    ],
    [customPages, builderCollections, compatInstall, rowPageKeys],
  )
  const switcherProducts = useMemo(() => products.map((p) => ({ id: p.id, title: p.title })), [products])
  /* A page's row under the pointer: read before the press (pageCache). */
  const pageIntent = useCallback((key: string) => {
    prefetchPageSections(key as PageKey)
    warmCompatPage(key as PageKey)
  }, [prefetchPageSections, warmCompatPage])
  /*
    THE SITE'S OTHER PAGES, READ ONCE THE EDITOR IS IDLE (round 25). A
    page switch that has its sections in hand starts drawing on the press.
    The pages the site has stored, in the order the list shows them,
    READ_AHEAD_PAGES of them, one after another while nothing else is
    going on, and none on a connection that asks to save data.
  */
  useEffect(() => {
    if (loading) return
    /* The same plan as the rest of the app: nothing on Save-Data or 2g, one page on a small phone, a few on a normal one, and never more than READ_AHEAD_PAGES. */
    const plan = prefetchPlan()
    if (plan.idleBudget === 0) return
    /* Only pages the site has stored: one the server builds (the shop, search) is kept a moment only, and is not worth the request. */
    const listed = sitePages.map((p) => p.key)
    const keys = [...listed.filter((k) => rowPageKeys.includes(k)), ...rowPageKeys.filter((k) => !listed.includes(k))]
      .filter((k) => k !== currentPageRef.current && k !== "product")
      .slice(0, Math.min(READ_AHEAD_PAGES, plan.idleBudget))
    const w = window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void }
    let cancelled = false
    let idle = 0
    const next = (i: number) => {
      if (cancelled || i >= keys.length) return
      const run = () => {
        if (cancelled) return
        prefetchPageSections(keys[i] as PageKey)
        const read = pageCache.current.get(keys[i])?.read ?? Promise.resolve()
        read.then(() => next(i + 1), () => next(i + 1))
      }
      idle = w.requestIdleCallback ? w.requestIdleCallback(run, { timeout: 4000 }) : window.setTimeout(run, 300)
    }
    /* After the first page has had the network to itself, and later still on a slower device. */
    const start = window.setTimeout(() => next(0), Math.max(1200, plan.idleDelayMs))
    return () => {
      cancelled = true
      window.clearTimeout(start)
      if (w.cancelIdleCallback) w.cancelIdleCallback(idle)
      else window.clearTimeout(idle)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading])
  const selectProductById = (id: string) => {
    const p = products.find((x) => x.id === id)
    if (p) void handleSelectProductPage(p.id, p.title)
  }

  /**
   * THE PAGES TAB IS THE PAGE SWITCHER'S OWN LIST (components/website-builder/
   * page-switcher.tsx), light, and 48px a row on a phone, where this tab is
   * the page switcher. It was a list of its own: a "Custom Pages" box holding
   * Home, About and Contact beside the creator's pages, a "Product Pages" box,
   * and no account, sign in or wishlist at all.
   */
  const renderPageBrowser = () => (
    <div className="flex h-full flex-col">
    <PageList
      className="min-h-0 flex-1"
      tone="light"
      boxed
      touch={isMobileView}
      pages={sitePages}
      current={currentPage}
      currentProduct={selectedProductPage}
      products={switcherProducts}
      onSelect={(key) => { void handlePageChange(key as PageKey) }}
      onSelectProduct={selectProductById}
      onCreate={() => setAddPageOpen(true)}
      onDelete={(key) => { void handleDeletePage(key) }}
      onIntent={pageIntent}
    />
    {/* The store's menus sit beside its pages, the way Shopify keeps Navigation next to Pages. */}
    <div className="shrink-0 border-t border-border p-2">
      <button
        type="button"
        data-open-navigation=""
        onClick={() => { setPageBrowserOpen(false); openMenus() }}
        className="flex h-10 w-full items-center gap-2.5 rounded-md px-2.5 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/15 max-sm:h-12"
      >
        <MenuIcon className="h-4 w-4 shrink-0 text-muted-foreground" strokeWidth={1.75} />
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-medium max-sm:text-[15px]">Navigation</span>
        </span>
        <span className="text-[12px] text-muted-foreground">Menus</span>
        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70" />
      </button>
    </div>
    </div>
  )

  /**
   * WHICH PANEL IS IN THE SIDEBAR, as one string.
   *
   * Used as a React key so a panel replacing another remounts and replays its
   * entrance. Without it the swap is a cut — the same element with different
   * children on the next frame — which reads as a glitch rather than as
   * navigation, because nothing connects the two states.
   */
  const sidebarPanelKey = pageBrowserOpen
    ? "pages"
    : selectedPanel.type === "section"
      ? `section:${(selectedPanel as { sectionId?: string }).sectionId ?? ""}`
      : `${sidebarMode}:${selectedPanel.type}`

  /**
   * ═════════════════════════════════════════════════════════════════════════
   *  WHICH WAY THE PANEL JUST MOVED, FOR THE PHONE ONLY
   * ═════════════════════════════════════════════════════════════════════════
   * On the desktop a panel swap is a cut, deliberately: the sidebar is always
   * there, clicking sections is the most common thing anybody does, and a
   * slide on every click is a twitch (see the note above).
   *
   * In the sheet it is navigation. There is one surface, it shows the list or
   * it shows one section's settings, and going in and coming back are moves
   * with a direction. Without one the settings are simply there, and so is
   * the list again, and the sheet reads as if it re-rendered rather than as
   * if you went somewhere. Asked for as the back feeling "a little bit more
   * smooth" and opening a section "a little smooth, not so direct".
   *
   * A position, not a history, so the direction is subtraction. The ref is
   * only ever written when the key changes, so a re-render for any other
   * reason keeps the class it already had and cannot cut an animation short
   * halfway.
   *
   * THE THREE TABS ARE POSITIONS TOO. They were all 0, so moving between
   * Sections, Pages and Settings subtracted to nothing and the panel was
   * replaced with a cut — a heavy form appearing in one frame, which is what
   * "dragging left and right between them is glitchy" describes. They are
   * where they are drawn now, so the panel arrives from the side the tab you
   * tapped is on, exactly as going into a section already did.
   *
   * A section's settings sit past all three, because they are somewhere you
   * went from whichever tab you were on rather than a fourth tab.
   */
  const TAB_POSITION: Record<string, number> = { sections: 0, pages: 1, settings: 2 }
  const panelDepth = (key: string) => {
    if (key.startsWith("section:")) return 10
    if (key === "pages") return TAB_POSITION.pages
    const tab = key.split(":")[0]
    return TAB_POSITION[tab] ?? 0
  }
  const panelMove = useRef<{ key: string; dir: number }>({ key: sidebarPanelKey, dir: 0 })
  if (panelMove.current.key !== sidebarPanelKey) {
    /* A section just added changes the panel while nobody can see it (under the library, or below the
       peek), so it arrives without a slide to be caught halfway as the sheet comes into view. */
    const quiet = quietPanel.current === sidebarPanelKey
    quietPanel.current = null
    panelMove.current = {
      key: sidebarPanelKey,
      dir: quiet ? 0 : panelDepth(sidebarPanelKey) - panelDepth(panelMove.current.key),
    }
  }
  const panelDir = panelMove.current.dir

  /**
   * NO ANIMATION ON A PANEL SWAP.
   *
   * Selecting a section slid its settings in from the side, and at 180ms
   * over a panel full of text that is not navigation, it is a flinch: the
   * whole sidebar twitches every time you click a section, which is the most
   * common thing anybody does in this editor. Reported as looking cheap, and
   * it was.
   *
   * The direction was meant to say which way you moved through the stack.
   * That is worth saying in a sheet that slides over a page; it is not worth
   * saying in a panel that simply shows a different thing, and the price was
   * a moving target every time the mouse landed.
   *
   * The `key` stays, because that is not decoration: it is what makes React
   * build a new panel rather than reconcile one section's fields into
   * another's.
   */
  /**
   * `useRef`, not `React.useRef`. This file imports the hooks it uses by
   * name and never imports React itself, so `React` is not a binding here:
   * these two lines threw "React is not defined" the moment the editor
   * rendered, which took the whole builder down for everybody.
   *
   * It reached production because TypeScript accepts the spelling — the
   * React types declare `React` as a UMD global — and the build does not
   * fail on type errors. tests/react-binding.test.ts is what catches it now.
   */

  /*
    NEVER A BLANK SIDEBAR. A section panel whose section is gone (deleted,
    another page opened, the page still loading) drew nothing at all: the
    Sections tab with an empty column under it. It draws the sections list
    instead, and the effect below puts the panel state right once the page
    has loaded.
  */
  const panelSectionGone = selectedPanel.type === "section" && !sections.some((s) => s.id === (selectedPanel as { sectionId: string }).sectionId)
  const shownPanel: Panel = panelSectionGone && sidebarMode !== "settings" ? { type: "pages" } : selectedPanel
  useEffect(() => {
    if (panelSectionGone && !sectionsLoading) setSelectedPanel({ type: "pages" })
  }, [panelSectionGone, sectionsLoading])
  /*
    THE LIST IS WHERE IT WAS LEFT (round 36). The list is drawn again each
    time it comes back (a section's settings, Back; Theme, Sections), and it
    came back at the top: scrolled to the thirtieth row, into a section and
    Back, and the row was out of sight. Its scroll is kept for the page it
    belongs to and put back as it is drawn, before anybody sees it at the top.
    Which rows are open is the editor's own state (treeOpen), kept already.
  */
  const listScroll = useRef<{ page: string; top: number } | null>(null)
  const listPage = selectedProductPage ? `product:${selectedProductPage}` : String(currentPage)
  const listPageNow = useRef(listPage)
  listPageNow.current = listPage
  /*
    AND ON THE ROW YOU CAME FROM (round BC). The section (and the block in it)
    whose settings were last open, kept while they show; the list drawn again
    brings that row on screen if it is not, and gives it a highlight that
    fades (lib/website-builder/list-return.ts). A block's Back goes to its
    section first, so the block is kept until another section is opened.
  */
  const lastOpened = useRef<{ section: string; block: string | null } | null>(null)
  if (selectedSectionId) lastOpened.current = { section: selectedSectionId, block: selectedBlockId ?? (lastOpened.current?.section === selectedSectionId ? lastOpened.current.block : null) }
  const keepListScroll = useCallback((el: HTMLDivElement | null) => {
    const was = listScroll.current
    if (el && was && was.page === listPageNow.current && was.top > 0) el.scrollTop = was.top
    const back = lastOpened.current
    if (el && back) {
      lastOpened.current = null
      returnToRow(el, back)
    }
  }, [])
  const noteListScroll = useCallback((e: { currentTarget: HTMLDivElement }) => {
    listScroll.current = { page: listPageNow.current, top: e.currentTarget.scrollTop }
  }, [])
  const renderSidebarContent = () => {
    const selectedPanel = shownPanel
    // ── Page browser mode ──
    if (pageBrowserOpen) return renderPageBrowser()

    // ── Navigation: the store's menus, its own panel (a section's Edit, the header's Menu) ──
    if (selectedPanel.type === "navigation") {
      const back = selectedPanel.back
      const backTo: Panel = back && (back.type !== "section" || sections.some((s) => s.id === back.sectionId)) ? back : { type: "pages" }
      return (
        <div className="flex flex-col h-full" data-wb-navigation-panel="">
          <PanelBack onBack={() => setSelectedPanel(backTo)}>
            <p className="truncate text-[15px] font-semibold md:text-sm">Navigation</p>
          </PanelBack>
          <div data-sheet-scroll className="flex-1 overflow-y-auto wb-slim-scroll px-3.5 py-3.5">
            <p className="mb-3 text-[12px] leading-relaxed text-muted-foreground max-sm:text-[13px]" data-navigation-note="">
              {storeMenusRef.current.available
                ? "Menus belong to your store, so every theme shows the same ones. Changes go live right away."
                : "Menus are saved with this theme."}
            </p>
            <SharedInAllLanguages locked note={tt("Menu links are translated in Settings, Markets and languages.")}>
            <MenusEditor
              value={(settingsDraft as Record<string, unknown>).menus}
              onChange={(next) => updateSetting("menus", next)}
              openHandle={selectedPanel.handle ?? null}
            />
            </SharedInAllLanguages>
          </div>
        </div>
      )
    }

    /*
      AN IMPORTED SHOPIFY THEME'S SETTINGS, the theme's own groups read at
      import (components/website-builder/compat/compat-theme-settings.tsx).
      `atTop`: the Theme tab's own list, which has nothing to go back to.
    */
    function compatThemePanel(atTop: boolean) {
      const shopifyValues = ((settingsDraft as Record<string, unknown>).shopify ?? {}) as Record<string, unknown>
      return (
        <CompatThemeSettings
          installId={installId}
          panelVersion={compatPanelVersion}
          focusScheme={compatSchemeFocus}
          values={shopifyValues}
          open={expandedSettings}
          onOpen={(name) => (name === "__back__" ? (atTop ? undefined : setSelectedPanel({ type: "pages" })) : setExpandedSettings(name))}
          onChange={(id, v) => {
            /* Read when it changes, so two settings moved in one frame both land. */
            const now = ((settingsRef.current as Record<string, unknown>).shopify ?? {}) as Record<string, unknown>
            updateSetting("shopify", { ...now, [id]: v })
          }}
          renderField={(field, value, change) => (
            <FieldEditor label={fieldCarriesOwnLabel(field) ? undefined : field.label} field={field} value={value} onChange={change} />
          )}
          back={(label, onBack) =>
            atTop && label === "Theme settings" ? (
              <div className="shrink-0 border-b border-border px-4 py-3">
                <p className="text-sm font-semibold">Theme settings</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{compatOf(settingsDraft)?.theme || "The theme"}&apos;s own settings</p>
              </div>
            ) : (
              <PanelBack onBack={onBack}>
                <span className="text-[15px] font-semibold md:text-sm">{label}</span>
              </PanelBack>
            )
          }
        />
      )
    }

    /*
      ===========================================================================
       THEME SETTINGS ON A FREE SITE (round N, N5, lib/ai-builder/site-settings.ts)
      ===========================================================================
      An AI website declares its own settings (Palette, Type, Shape...). They
      are listed first, in place of Design tokens. On a FREE site (its chrome
      is its own) they are its whole design: the list is the site's groups,
      then only the groups that act on every site (logo, social links, cart,
      cookies, motion, custom CSS), and the default theme's style groups
      wait under one Built-in sections row. Any other site is unchanged.
    */
    function siteDesignState() {
      const theme = settingsDraft as Record<string, unknown>
      const declared = readDesignSettings(theme)
      const tokens = showsDesignTokens(theme, storelibSources)
      return { theme, declared, tokens, free: isFreeSite(theme, !!declared || tokens) }
    }
    /** The site's own group rows, or Design tokens when it declared none. */
    function siteGroupRows(state = siteDesignState()) {
      if (state.declared) return state.declared.groups.map(g => <ThemeGroupRow key={`site:${g.id}`} group={{ id: `site:${g.id}`, label: g.label }} icon={siteGroupIcon(g)} onOpen={() => setExpandedSettings(`site:${g.id}`)} />)
      return state.tokens ? <ThemeGroupRow group={DESIGN_TOKENS_GROUP} onOpen={() => setExpandedSettings("design_tokens")} /> : null
    }
    /** One of the site's groups opened, Built-in sections opened, or a free site's list; null where the theme's own panels apply. */
    function siteDesignPanel(header: React.ReactNode, groups: typeof themeGroups) {
      const state = siteDesignState()
      if (!state.declared && !state.free) return null
      const open = expandedSettings?.startsWith("site:") ? state.declared?.groups.find(g => `site:${g.id}` === expandedSettings) : undefined
      if (open) {
        return (
          <div className="flex flex-col h-full" data-theme-group-open={`site:${open.id}`}>
            <PanelBack onBack={() => setExpandedSettings(null)}>
              <p className="truncate text-[15px] font-semibold md:text-sm">{open.label}</p>
            </PanelBack>
            <div key={open.id} data-sheet-scroll data-theme-group={`site:${open.id}`} className="flex-1 overflow-y-auto wb-slim-scroll px-3.5 py-3.5 animate-in fade-in-0 slide-in-from-right-2 duration-200 motion-reduce:animate-none">
              <SharedInAllLanguages>
                <SiteSettingsGroupPanel
                  theme={state.theme}
                  group={open}
                  updateSetting={updateSetting}
                  renderToggle={(p) => <WbToggle label={p.label} value={p.value} onChange={p.onChange} info={p.info} />}
                />
              </SharedInAllLanguages>
            </div>
          </div>
        )
      }
      if (!state.free) return null
      if (expandedSettings === "built_in") {
        return (
          <div className="flex flex-col h-full" data-theme-group-open="built_in">
            <PanelBack onBack={() => setExpandedSettings(null)}>
              <p className="truncate text-[15px] font-semibold md:text-sm">{tt("Built-in sections")}</p>
            </PanelBack>
            <div data-sheet-scroll className="flex-1 overflow-y-auto wb-slim-scroll p-2 animate-in fade-in-0 slide-in-from-right-2 duration-200 motion-reduce:animate-none">
              <p className="px-3 pb-2 pt-1 text-[11.5px] leading-snug text-muted-foreground">{tt("These only style Storelib's ready-made sections, like a standard product page. Your site's own sections use its settings instead.")}</p>
              {builtInSectionGroups(groups).map(group => <ThemeGroupRow key={group.id} group={group} onOpen={() => setExpandedSettings(group.id)} />)}
            </div>
          </div>
        )
      }
      if (expandedSettings !== null) return null
      return (
        <div className="flex flex-col h-full" data-free-site-settings="">
          {header}
          <div data-sheet-scroll className="flex-1 overflow-y-auto wb-slim-scroll p-2 animate-in fade-in-0 duration-150 motion-reduce:animate-none">
            {siteGroupRows(state)}
            <p className="px-3 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">{tt("Site-wide")}</p>
            {freeSitePlatformGroups(groups).map(group => <ThemeGroupRow key={group.id} group={group} onOpen={() => setExpandedSettings(group.id)} />)}
            <ThemeGroupRow group={{ id: "built_in", label: tt("Built-in sections") }} icon={LayoutDashboard} onOpen={() => setExpandedSettings("built_in")} />
          </div>
        </div>
      )
    }

    // ── General Settings mode ──
    if (sidebarMode === "settings") {
      // Show section settings if a section is selected
      /* A section that has gone (deleted, or its page changed) falls back to the
         theme settings here, and the effect below puts the panel state right:
         setting state during render drew a blank frame and a React warning. */
      const staleSection = selectedPanel.type === "section" && !sections.some(s => s.id === (selectedPanel as any).sectionId)
      if (selectedPanel.type === "section" && !staleSection) {
        // This will fall through to the existing SECTION panel code below
      } else {
        // Global theme settings
        /* An imported Shopify theme's settings are its own (config/settings_schema.json). */
        if (compatInstall) return compatThemePanel(true)
        {
          const own = siteDesignPanel(
            <div className="px-4 py-3 border-b border-border shrink-0">
              <p className="text-sm font-semibold">{tt("Theme settings")}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{tt("This site's own design")}</p>
            </div>,
            themeGroups.filter(group => group.id !== "colors" && group.id !== "menus"),
          )
          if (own) return own
        }
        /*
          A LIST OF GROUPS, AND A GROUP OPENS AS ITS OWN PANEL. It was an
          accordion: a chevron turning on every row and the groups under an
          opened one sliding down by its height, which is the movement the
          owner did not like. Now, as Shopify's theme settings do, the list is
          still and a group replaces it, with Back to return, sliding in from
          the side. `expandedSettings` names the open group, as it did.
        */
        const generalGroups = themeGroups.filter(group => group.id !== "colors" && group.id !== "menus").filter(group => !group.shownWhen || settingsDraft[group.shownWhen as keyof ThemeSettingsValues] === true)
        /* Design tokens, on an AI website (DESIGN_TOKENS_GROUP). */
        if (expandedSettings === "design_tokens" && showsDesignTokens(settingsDraft as Record<string, unknown>, storelibSources)) {
          return (
            <div className="flex flex-col h-full" data-theme-group-open="design_tokens">
              <PanelBack onBack={() => setExpandedSettings(null)}>
                <p className="truncate text-[15px] font-semibold md:text-sm">{DESIGN_TOKENS_GROUP.label}</p>
              </PanelBack>
              <div data-sheet-scroll data-theme-group="design_tokens" className="flex-1 overflow-y-auto wb-slim-scroll px-3.5 py-3.5 animate-in fade-in-0 slide-in-from-right-2 duration-200 motion-reduce:animate-none">
                <SharedInAllLanguages>
                  <DesignTokensPanel theme={settingsDraft as Record<string, unknown>} updateSetting={updateSetting} sources={storelibSources} />
                </SharedInAllLanguages>
              </div>
            </div>
          )
        }
        const openGeneral = generalGroups.find(g => g.id === expandedSettings) ?? null
        if (openGeneral) {
          const group = openGeneral
          return (
            <div className="flex flex-col h-full" data-theme-group-open={group.id}>
              <PanelBack onBack={() => setExpandedSettings(null)}>
                <p className="truncate text-[15px] font-semibold md:text-sm">{group.label}</p>
              </PanelBack>
              <div key={group.id} data-sheet-scroll data-theme-group={group.id} className="flex-1 overflow-y-auto wb-slim-scroll px-3.5 py-3.5 space-y-4 animate-in fade-in-0 slide-in-from-right-2 duration-200 motion-reduce:animate-none">
              <TranslationScope keyFor={themeTextKey}>
                <>
                  {/* Custom Color Schemes editor */}
                  {group.id === "color_schemes" ? (
                    <SharedInAllLanguages>
                    <ColorsPanel
                      theme={settingsDraft}
                      updateSetting={updateSetting}
                      onRemapSections={(from, to) => {
                        debouncedPushUndo()
                        setSections(prev => remapScheme(prev, from, to))
                        setIsDirty(true)
                      }}
                      initialActive={editSchemeKey}
                      onInitialActiveConsumed={() => setEditSchemeKey(null)}
                      advanced={themeGroups.find(g => g.id === "colors")?.fields.map(field => (
                        <div key={field.id}>
                          <FieldEditor
                            label={fieldCarriesOwnLabel(field) ? undefined : field.label}
                            field={field}
                            value={settingsDraft[field.id as keyof ThemeSettingsValues] ?? field.default}
                            onChange={v => updateSetting(field.id, v)}
                          />
                        </div>
                      ))}
                    />
                    </SharedInAllLanguages>
                  ) : group.id === "typography" ? (
                    <SharedInAllLanguages>
                    <TypographyPanel
                      theme={settingsDraft}
                      updateSetting={updateSetting}
                      fonts={group.fields.map(field => (
                        <FontPreviewPicker
                          key={field.id}
                          label={field.label}
                          value={settingsDraft[field.id as keyof ThemeSettingsValues] ?? field.default}
                          onChange={v => updateSetting(field.id, v)}
                          options={field.options ?? []}
                        />
                      ))}
                    />
                    </SharedInAllLanguages>
                  ) : (
                    <>
                    {group.id === "branding" && (
                      <SharedInAllLanguages>
                      <BrandingTabPanel
                        settingsDraft={settingsDraft}
                        updateSetting={updateSetting}
                      />
                      </SharedInAllLanguages>
                    )}
                    {/* Its tagline in another language: BrandingTabPanel draws the website's own. */}
                    {group.id === "branding" && <BrandingWords fields={group.fields} settings={settingsDraft as Record<string, unknown>} skip={BRANDING_WORDS_ELSEWHERE} />}
                    {/* All other groups, and the branding group's fields BrandingTabPanel does not draw, use modern Wb* components */}
                    {/* Social links: the platforms as a list you add to (editor/social-links-editor), the two placement switches after it. */}
                    {group.id === "social" && (
                      <SharedInAllLanguages>
                      <SocialLinksEditor values={settingsDraft as Record<string, unknown>} onChange={(key, v) => updateSetting(key, v)} />
                      </SharedInAllLanguages>
                    )}
                    {visibleFields(group.fields, settingsDraft as Record<string, unknown>).filter(field => group.id !== "branding" || !BRANDING_PANEL_FIELDS.has(field.id)).filter(field => group.id !== "social" || !SOCIAL_FIELD_IDS.has(field.id)).filter(field => !FREE_SITE_HIDDEN_FIELDS.has(field.id) || !siteDesignState().free).map(field => {
                      const val = settingsDraft[field.id as keyof ThemeSettingsValues] ?? field.default
                      return (
                        <ThemeFieldShell key={field.id} field={field}>
                          {field.type === "toggle" ? (
                            <WbToggle
                              label={field.label}
                              value={val}
                              onChange={v => updateSetting(field.id, v)}
                              info={field.info}
                            />
                          ) : field.type === "range" ? (
                            <WbSlider
                              label={field.label}
                              value={val}
                              onChange={v => updateSetting(field.id, v)}
                              min={field.min ?? 0}
                              max={field.max ?? 100}
                              step={field.step ?? 1}
                              unit={field.unit ?? ""}
                              defaultValue={typeof field.default === "number" ? field.default : 0}
                            />
                          ) : (field.type === "select" || field.type === "font") && /^font_(heading|body|accent)$/.test(field.id) ? (
                                <FontPreviewPicker
                                  label={field.label}
                                  value={val}
                                  onChange={v => updateSetting(field.id, v)}
                                  options={field.options ?? []}
                                />
                              ) : field.type === "select" || field.type === "font" ? (
                            <WbSelect
                              label={field.label}
                              value={val}
                              onChange={v => updateSetting(field.id, v)}
                              options={field.options ?? []}
                            />
                          ) : field.type === "radio" ? (
                            <WbRadioSegment
                              label={field.label}
                              value={val}
                              onChange={v => updateSetting(field.id, v)}
                              options={field.options ?? []}
                            />
                          ) : field.type === "image" ? (
                            <>
                              <label className="text-xs font-medium text-muted-foreground mb-1.5 block">{field.label}</label>
                              <ImagePickerControl
                                value={typeof val === "string" ? val : ""}
                                onChange={url => updateSetting(field.id, url)}
                                label={field.label}
                              />
                            </>
                          ) : field.type === "color" ? (
                            /* No label here: fieldCarriesOwnLabel(field) is true for a
                               colour, because ColorField's own row is the label. */
                            <FieldEditor field={field} value={val} onChange={v => updateSetting(field.id, v)} />
                          ) : field.type === "header" || field.type === "paragraph" || field.type === "menus" ? (
                            <FieldEditor field={field} value={val} onChange={v => updateSetting(field.id, v)} />
                          ) : (
                            <FieldEditor label={field.label} field={field} value={val} onChange={v => updateSetting(field.id, v)} />
                          )}
                          {field.type !== "toggle" && field.info && (
                            <p className="text-[11px] text-muted-foreground mt-1">{field.info}</p>
                          )}
                        </ThemeFieldShell>
                      )
                    })}
                    </>
                  )}
                </>
              </TranslationScope>
              </div>
            </div>
          )
        }
        return (
          <div className="flex flex-col h-full">
            <div className="px-4 py-3 border-b border-border shrink-0">
              <p className="text-sm font-semibold">General Settings</p>
              <p className="text-xs text-muted-foreground mt-0.5">Colors, fonts, buttons, spacing</p>
            </div>
            <div data-sheet-scroll className="flex-1 overflow-y-auto wb-slim-scroll p-2 animate-in fade-in-0 duration-150 motion-reduce:animate-none">
              {siteGroupRows()}
              {generalGroups.map(group => <ThemeGroupRow key={group.id} group={group} onOpen={() => setExpandedSettings(group.id)} />)}
            </div>
          </div>
        )
      }
    }

    // ── Sections mode — PAGES panel (default — shows section list) ──
    if (selectedPanel.type === "pages") {
      const pageLabel = selectedProductPage
        ? selectedProductPage
        : (PAGE_META[currentPage]?.label ?? currentPage)

      return (
        <div className="flex flex-col h-full">
          {/* Page selector — opens Pages panel */}
          <div className="px-2.5 py-2.5 border-b border-border shrink-0">
            <button
              className="w-full flex h-8 max-sm:h-11 items-center justify-between px-2.5 rounded-md border border-border bg-background hover:bg-muted/50 transition-colors text-[13px] max-sm:text-[15px] font-medium cursor-pointer"
              onClick={() => setPageBrowserOpen(true)}
            >
              <span className="truncate">{pageLabel}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground ml-2" />
            </button>
          </div>

          {/* Skeleton loading when switching pages */}
          {/**
            * THE SAME WAIT LOOKS THE SAME WHEREVER IT CAME FROM.
            *
            * This was `sectionsLoading` alone, which is a page SWITCH. Landing
            * on the editor or refreshing it is `loading`, and that showed no
            * skeleton at all: the sidebar arrived empty, with a page name and
            * an Add section button, and the list appeared under them a moment
            * later. An empty list and a list that has not arrived look
            * identical, and the first thing somebody does on a refresh is
            * wonder where their sections went.
            */}
          {/*
            And it is a quiet wait: the rows do not pulse, and they are not
            there at all for a load that takes less than a moment (the app's
            own `skeleton-deferred`), so a quick switch shows the list, not a
            flash of grey before it.
          */}
          {/* The first load only: a page switch keeps the list it has (panelHeld, above) and swaps it in place. */}
          {/*
            Round 16, the owner: no skeleton structure while the editor opens.
            The canvas says "Loading the editor" in the middle of the screen;
            the list's place stays empty until its rows arrive, rather than
            five grey bars standing in for them.
          */}
          {loading ? (
            <div data-sheet-scroll className="flex-1 overflow-y-auto wb-slim-scroll px-2 py-2" aria-busy="true" />
          ) : (
            <div ref={keepListScroll} onScroll={noteListScroll} data-sheet-scroll className="flex-1 overflow-y-auto wb-slim-scroll px-2 py-2" aria-busy={panelHeld || undefined} data-sections-held={panelHeld ? "" : undefined} style={panelHeld ? { pointerEvents: "none" } : undefined}>
              {/* Header, Page and Footer, each with its rows: components/website-builder/editor/sections-list.tsx. Add block's picker: block-picker.tsx. */}
              <BlockPickerProvider theme={settingsDraft} sources={storelibSources} compatInstallId={compatInstall ? installId : null}>
              <ShownSection store={pickStore} panel={selectedPanel} selected={selectedSectionId}>{(shownSectionId) => (
              <SectionsList
                sections={panelHeld ? panelSections.current : sections}
                nameOf={(s) => sectionDisplayName(s, librarySchemas)}
                selectedId={shownSectionId}
                /* A row is the sidebar going into the section: its panel is what was asked for, drawn in this press, not behind the canvas's glide (round 36, measured both ways). */
                onSelect={(id) => { setSelectedBlockId(null); setSelectedPanel({ type: "section", sectionId: id }); revealSection(id) }}
                expanded={treeOpen}
                onToggleExpand={(id) => setTreeOpen((prev) => {
                  const next = new Set(prev)
                  if (next.has(id)) next.delete(id)
                  else next.add(id)
                  return next
                })}
                blocksOf={(s) => {
                  /* The header's links are its menu, edited in its own panel; every other section with blocks shows them here. */
                  if (s.type === "header") return null
                  const sch = schemaFor(s.type, storelibSources, librarySchemas)
                  if (!sch || !(sch.blocks?.length || sch.accepts?.length || sch.statics?.length)) return null
                  return (
                    <BlockTreeFor
                      section={s}
                      schema={sch}
                      catalog={blockCatalog}
                      parent={[]}
                      siblings={s.blocks ?? []}
                      owner={{ blocks: sch.blocks, accepts: sch.accepts, max_blocks: sch.max_blocks }}
                      statics={sch.statics ?? []}
                      selectedKey={selectedBlockId}
                      onSelect={(key) => {
                        setSelectedPanel({ type: "section", sectionId: s.id })
                        setSelectedBlockId(key)
                        revealSection(s.id)
                      }}
                      canHide={isStorelibSection(s.type, storelibSources)}
                      ops={{
                        add: (choice, parentKey, index) => addBlock(s.id, choice.type, {}, { parent: parentKey, preset: choice.preset, index }),
                        reorder: (next, parentKey) => reorderBlocks(s.id, next, parentKey),
                        toggleHidden: (key, staticType) => toggleBlockHidden(s.id, key, staticType),
                        remove: (key) => removeBlock(s.id, key),
                        moveTo: (key, parentKey, index) => moveBlockTo(s.id, key, parentKey, index),
                      }}
                    />
                  )
                }}
                onToggleHide={toggleSectionHidden}
                onDuplicate={duplicateSection}
                onRemove={removeSection}
                onMove={moveSectionBy}
                codeItem={(s) => codeMenuFor(s, "top")}
                onCopy={(id) => { copySectionNow(id) }}
                paste={sidebarPaste}
                onPaste={pasteSectionAt}
                kindOfType={kindOfType}
                overlayAddable={overlayAddable}
                onAdd={(at, group = "template") => {
                  /* `at` counts the page's own sections; the list index is after the Header group. */
                  openLibrary(() => {
                    setAddGroup(group)
                    setPendingInsertIndex(at === null || group !== "template" ? null : splitGroups(sectionsRef.current).header.length + at)
                    setCanvasInsertAt(null)
                    setGroupInsertAt(null)
                  })
                }}
                dnd={{ onReorder: reorderSection }}
                pinned={pinnedSection}
              />
              )}</ShownSection>
              </BlockPickerProvider>
            </div>
          )}
        </div>
      )
    }

    // SECTION panel - Header gets special treatment
    if (selectedPanel.type === "section") {
      const section = sections.find(s => s.id === selectedPanel.sectionId)
      if (!section) return null
      const schema = schemaFor(section.type, storelibSources, librarySchemas)

      // Special Header Section UI matching the screenshot
      if (section.type === "header") {
        return (
          <HeaderSectionSettings
            section={section}
            schema={schema}
            onBack={() => setSelectedPanel({ type: "pages" })}
            onUpdateSetting={(key, val) => updateSectionSetting(section.id, key, val)}
            onPickMenu={pickHeaderMenu}
            theme={settingsDraft}
            onEditScheme={(schemeKey) => {
              if (schemeKey) setEditSchemeKey(schemeKey)
              setSidebarMode("settings")
              setExpandedSettings("color_schemes")
              setSelectedPanel({ type: "pages" })
            }}
          />
        )
      }

      /*
       * ═════════════════════════════════════════════════════════════════
       *  A BLOCK'S OWN PANEL
       * ═════════════════════════════════════════════════════════════════
       * Opened from its row in the tree or by clicking it on the canvas:
       * the block's settings and nothing else, with the section it is in
       * named under its own name (tap it for the section's settings), and
       * Hide, Duplicate and Delete pinned at the foot like a section's.
       * Same `data-wb-section-panel` and `data-block-row` marks the panel's
       * old list carried, so a click on a block's heading on the canvas
       * still lands on that field here.
       */
      const blockHit = selectedBlockId && section.type !== "header" && schema ? resolveBlock(section, schema, blockCatalog, selectedBlockId) : null
      if (blockHit && schema) {
        const key = selectedBlockId as string
        const name = blockHit.def?.name ?? blockHit.block.type
        const canHide = isStorelibSection(section.type, storelibSources)
        return (
          <div className="flex flex-col h-full" data-wb-section-panel={section.id} data-wb-block-panel={key}>
            {/* Back goes up one level, as a second tap on the canvas does: the block around this one, then its section. */}
            <PanelBack
              onBack={() => { const up = parsePath(key).slice(0, -1); setSelectedBlockId(up.length ? pathKey(up) : null) }}
              action={<PanelMenuButton label={`More for ${name}`} title={name} items={() => blockPanelItems(section, key, blockHit.block, canHide, blockHit.virtual)} />}
            >
              <p className="truncate text-[15px] font-semibold md:text-sm">{name}</p>
            </PanelBack>
            <div className="border-b border-border px-3.5 py-2">
              <button
                type="button"
                data-block-parent-section=""
                onClick={() => setSelectedBlockId(null)}
                className="inline-flex max-w-full items-center gap-1 text-[12px] text-muted-foreground transition-colors hover:text-foreground"
              >
                <span className="truncate">In {sectionDisplayName(section, librarySchemas)}</span>
                <ChevronRight className="h-3 w-3 shrink-0" />
              </button>
            </div>
            {/*
              KEYED BY THE BLOCK, SO ITS SETTINGS OPEN AT THEIR TOP (round 1023,
              part 2). The same scroller was kept from one block to the next and
              opened where the last block's settings had been left.
            */}
            <div key={key} data-sheet-scroll data-wb-block-scroll="" className="flex-1 overflow-y-auto wb-slim-scroll">
              <div className="px-3.5 py-3.5 space-y-3.5" data-block-row={key}>
                <BlockFields
                  section={section}
                  schema={schema}
                  block={blockHit.block}
                  def={blockHit.def}
                  blockKey={key}
                  virtual={blockHit.virtual}
                  theme={settingsDraft}
                  onUpdate={(k, field, value, staticType) => updateBlockSetting(section.id, k, field, value, staticType)}
                />
              </div>
            </div>
            <div className="sticky bottom-0 z-10 shrink-0 border-t border-[#e5e7eb] bg-white px-3 pt-3 pb-3.5 flex gap-2" data-block-actions="">
              {canHide && (
                <button
                  type="button"
                  className={cn(
                    "flex-auto min-w-0 h-10 md:h-9 px-1.5 flex items-center justify-center rounded-lg text-[13px] font-semibold transition-colors duration-150",
                    blockHit.block.hidden
                      ? "bg-[#1a1a2e] text-white active:bg-[#2a2a44]"
                      : "bg-[#f3f4f6] text-[#1a1a2e] hover:bg-[#e9eaee] active:bg-[#e3e4e9]",
                  )}
                  onClick={() => toggleBlockHidden(section.id, key, blockHit.virtual)}
                >
                  <span className="truncate">{blockHit.block.hidden ? "Show" : "Hide"}</span>
                </button>
              )}
              {!blockHit.block.static && (
                <>
                  <button
                    type="button"
                    className="flex-auto min-w-0 h-10 md:h-9 px-1.5 flex items-center justify-center rounded-lg bg-[#f3f4f6] text-[13px] font-semibold text-[#1a1a2e] transition-colors duration-150 hover:bg-[#e9eaee] active:bg-[#e3e4e9]"
                    onClick={() => duplicateBlock(section.id, key)}
                  >
                    <span className="truncate">Duplicate</span>
                  </button>
                  <button
                    type="button"
                    className="flex-auto min-w-0 h-10 md:h-9 px-1.5 flex items-center justify-center rounded-lg bg-[#f3f4f6] text-[13px] font-semibold text-[#1a1a2e] transition-colors duration-150 hover:bg-[#fee2e2] hover:text-[#dc2626] active:bg-[#fecaca] active:text-[#b91c1c]"
                    onClick={() => removeBlock(section.id, key)}
                  >
                    <span className="truncate">Delete</span>
                  </button>
                </>
              )}
              {blockHit.block.static && !canHide && (
                <p className="flex-1 py-2 text-center text-[12px] text-muted-foreground">Placed by the section, so it stays where it is.</p>
              )}
            </div>
          </div>
        )
      }

      return (
        <div className="flex flex-col h-full" data-wb-section-panel={section.id}>
          {/**
            * ═══════════════════════════════════════════════════════════════
            *  THE SECTION IS NAMED ONCE
            * ═══════════════════════════════════════════════════════════════
            * This drew "Feature grid" and then "Feature grid" again, in two
            * sizes, and it did it for every section on the list. Not a
            * coincidence: `sectionDisplayName` PREFERS the schema's name,
            * and the line under it was the schema's name, so the two agreed
            * by construction every time a section's own file was present,
            * which is every time.
            *
            * The one case where they differ is a section whose schema is
            * gone: a type retired, or a file deleted from under a page that
            * still uses it. There the name falls back to the stored copy and
            * the type underneath is the only thing that says what it was. So
            * the second line is kept for exactly that, and shown only when it
            * says something the first does not.
            *
            * The bar is then one line tall on a phone, where it is a sheet
            * over the canvas and every row of chrome is a row of settings
            * nobody can see.
            */}
          {/* Back is the whole left of the row, the name included, on a
              quiet tile: components/website-builder/panel-back.tsx. */}
          <PanelBack
            onBack={() => setSelectedPanel({ type: "pages" })}
            action={<PanelMenuButton label={`More for ${sectionDisplayName(section, librarySchemas)}`} title={sectionDisplayName(section, librarySchemas)} items={() => sectionPanelItems(section)} />}
          >
            <SectionTitleRename name={sectionDisplayName(section, librarySchemas)} onRename={(next) => renameSection(section.id, next)} />
            {(schema?.name ?? section.type) !== sectionDisplayName(section, librarySchemas) && (
              <p className="text-[11px] text-muted-foreground truncate">{schema?.name ?? section.type}</p>
            )}
          </PanelBack>

          <div data-sheet-scroll className="flex-1 overflow-y-auto wb-slim-scroll">
            {/* A built-in this site has its own copy of (edited in GitHub or the code editor): said, with the way back. */}
            {!compatInstall && isEditedBuiltIn(section.type, storelibSources, { defaults: DEFAULT_THEME_SOURCES as Record<string, string>, drawnByStorelib: (t) => !!SECTION_SCHEMAS[t] }) && (
              <EditedBuiltInNote installId={installId} type={section.type} onReset={() => void loadStorelibSources()} />
            )}
            {/* A sign up box says where its sign ups go, with the way to them (round 43). */}
            <SignupDestinationNote type={section.type} settings={section.settings} />
            {/* A Contact Form says where its messages really go (round AX, lib/seller-inbox provenInbox). */}
            <ContactDestinationNote type={section.type} settings={section.settings} />
            {/* The section's design: its scheme, Customize, heading and body style. Storelib's own:
                an imported theme reads none of them, and its scheme and any such settings of its
                own are drawn below as the theme declares them. */}
            {!compatInstall && <SharedInAllLanguages><SectionDesignPanel
              section={section}
              schema={schema}
              theme={settingsDraft}
              firstBody={sections.find((x) => !x.hidden && !isChromeType(x.type))?.id === section.id}
              onUpdateSetting={(key, val) => updateSectionSetting(section.id, key, val)}
              onEditScheme={(schemeKey) => {
                if (schemeKey) setEditSchemeKey(schemeKey)
                setSidebarMode("settings")
                setExpandedSettings("color_schemes")
                setSelectedPanel({ type: "pages" })
              }}
            /></SharedInAllLanguages>}

            {schema?.fields && schema.fields.length > 0 && (() => {
              /**
               * THE SECTION'S OWN COLOURS ARE SHOWN; ONLY THE COPIES ARE NOT.
               *
               * Every colour field used to be hidden here, on the reasoning
               * that colours come from the scheme. That also hid the colours
               * a section declares for itself (stars, a timeline's dot, the
               * scrim over a photo), so a section could not offer a colour
               * just for itself at all. What is hidden now is only an older
               * field that Advanced colors above already edits under its new
               * name (bg_color as Background, button_color as the primary
               * button's fill: section-overrides.ts), so no colour is in the
               * panel twice. Design settings the panel above draws are
               * hidden too, and a "header" divider left with nothing under it.
               */
              const DESIGN_FIELDS = new Set(["color_scheme", "heading_style", "body_style", "custom_heading", "custom_body", "color_overrides"])
              const support = designSupport(schema)
              const covered = new Set(support.colorOverrides.flatMap(k => LEGACY_OVERRIDE_FIELDS[k] ?? []))
              // And a setting whose `visible_if` does not hold for this section's values.
              /* An imported theme's section shows every setting it declares, its scheme among them: the panel above is not drawn for it. */
              const visible = visibleFields(schema.fields, section.settings).filter(f => compatInstall || (f.type !== "color_scheme" && !DESIGN_FIELDS.has(f.id) && !(f.type === "color" && covered.has(f.id))))
              const clean: typeof visible = []
              for (let i = 0; i < visible.length; i++) {
                const f = visible[i]
                if (f.type === "header" || f.type === "paragraph") {
                  const next = visible[i + 1]
                  // Drop a header if nothing meaningful follows before the
                  // next header (i.e. the whole group was colors).
                  if (!next || next.type === "header") continue
                }
                clean.push(f)
              }
              if (clean.length === 0) return null
              /* An imported theme's countdown: its date, hour, minute and offset settings as one control (lib/storelib-theme/countdown.ts). */
              const countdown = countdownGroup(clean)
              return (
                <TranslationScope keyFor={stableTextKey(`section\u0000${section.id}`, () => (id) => translationSectionKey(section.id, id))}>
                <SiblingSettingsProvider settings={section.settings}>
                <div className="px-3.5 py-3.5 space-y-3.5">
                  {clean.map(field => countdown?.absorbed.includes(field.id) ? null : (
                    <div key={field.id} data-setting-field={field.id}>
                      {countdown?.lead === field.id ? (
                        <SharedInAllLanguages>
                        <label className="text-xs font-medium text-muted-foreground mb-1.5 block">{field.label}</label>
                        <CountdownControl
                          group={countdown}
                          fields={clean}
                          settings={section.settings}
                          label={field.label}
                          onPatch={(patch) => { for (const [k, v] of Object.entries(patch)) updateSectionSetting(section.id, k, v) }}
                        />
                        </SharedInAllLanguages>
                      ) : field.type === "color" ? (
                        <SharedInAllLanguages>
                        <SectionColorSetting
                          field={field}
                          value={section.settings[field.id]}
                          settings={section.settings}
                          theme={settingsDraft}
                          onChange={val => updateSectionSetting(section.id, field.id, val)}
                        />
                        </SharedInAllLanguages>
                      ) : (
                      <FieldEditor
                        label={fieldCarriesOwnLabel(field) ? undefined : field.label}
                        field={field}
                        value={section.settings[field.id]}
                        onChange={val => updateSectionSetting(section.id, field.id, val)}
                      />
                      )}
                      {field.type !== "header" && field.type !== "paragraph" && field.info && (
                        <p className="text-[11px] text-muted-foreground mt-1">{field.info}</p>
                      )}
                    </div>
                  ))}
                </div>
                </SiblingSettingsProvider>
                </TranslationScope>
              )
            })()}

            {/* A section's blocks are not here any more: they are rows under the
                section in the sidebar's tree, and each opens its own panel
                (BlockTreeFor, BlockFields). A short line says where they went,
                for anyone who looks for them where they used to be. */}
            {schema && section.type !== "header" && (schema.blocks?.length || schema.accepts?.length || schema.statics?.length) ? (
              <div className="border-t border-border px-3.5 py-3" data-block-hint="">
                <button
                  type="button"
                  onClick={() => {
                    setTreeOpen((prev) => (prev.has(section.id) ? prev : new Set(prev).add(section.id)))
                    setSelectedPanel({ type: "pages" })
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-1 py-1.5 text-left text-[12.5px] text-muted-foreground transition-colors hover:text-foreground"
                >
                  <span>
                    {countAll(section.blocks)} block{countAll(section.blocks) === 1 ? "" : "s"} in this section, under it in the list
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                </button>
              </div>
            ) : null}
          </div>

          {/* ── The section's actions, pinned under its settings ──
              THE ROW IS MEASURED, NOT GUESSED.

              This was three equal columns, each with a 16px icon, an 8px gap
              and its label. Measured in Chromium at 13px/600, "Duplicate" is
              69.8px wide, so that button needed 93.8px of content. At the
              sidebar's default 288px a third of the row is 82.6px, and at its
              240px minimum it is 66.7px. Measured in the browser, Duplicate
              ran 23.1px past its button at the default width and 39.1px past
              it at the minimum, and Delete 1.3px and 17.3px. That is the icon
              sitting on the word, and it is what was reported.

              Two things follow from those numbers. The icons go: with them,
              the three labels need 275px at a width that offers 216, and no
              amount of tightening closes that. And the columns stop being
              equal: `flex: 1 1 auto` starts each button at its own label's
              width and shares only the space left over, so "Hide" (33.5px)
              stops reserving as much room as "Duplicate" and every button
              fits at every width the sidebar can be dragged to. Total at the
              240px minimum: 203px of 216. See scripts/check-section-actions.mjs.

              Delete is grey at rest and red under the pointer. Both halves
              of that matter, and they were argued out separately: a button
              that is red before anyone has reached for it is a warning label
              stuck on the end of a row of controls, shouting at somebody who
              has not decided anything yet. With the bin gone, though,
              position is the only thing left telling a destructive action
              apart from a duplicate, so the colour arrives at the moment the
              hand is on it and not before. */}
          {/* ── AND IT STAYS ON SCREEN ──
              On a desktop this row is the last flex child of a column that
              fills the sidebar, so it has always been at the bottom. On a
              phone the same panel is inside the sheet's own scroller, and
              the sheet can be at any height its detents allow: at anything
              short of full, the row was below the fold and the only way to
              reach Hide, Duplicate or Delete was to drag the sheet all the
              way up and then scroll a settings panel to its end. Three
              destructive-adjacent controls that far from where you selected
              the thing is how somebody deletes the wrong section.

              `sticky` rather than `fixed`: it belongs to the panel, so it
              leaves with the panel when you go back to the list, and it is
              bounded by the panel's own box rather than by the viewport —
              nothing to undo when a different sheet opens over it. It costs
              nothing where the column already fits, because an element
              already at the bottom of its scrollport has nowhere to stick
              to. */}
          <div className="sticky bottom-0 z-10 shrink-0 border-t border-[#e5e7eb] bg-white px-3 pt-3 pb-3.5 flex gap-2">
            <button
              type="button"
              className={cn(
                "flex-auto min-w-0 h-10 md:h-9 px-1.5 flex items-center justify-center rounded-lg text-[13px] font-semibold transition-colors duration-150",
                section.hidden
                  ? "bg-[#1a1a2e] text-white active:bg-[#2a2a44]"
                  : "bg-[#f3f4f6] text-[#1a1a2e] hover:bg-[#e9eaee] active:bg-[#e3e4e9]",
              )}
              onClick={() => toggleSectionHidden(section.id)}
            >
              <span className="truncate">{section.hidden ? "Show" : "Hide"}</span>
            </button>
            {/* Not for the header or the footer: a site has one of each (duplicateSection). */}
            {!oneOfASite(section) && (
              <button
                type="button"
                className="flex-auto min-w-0 h-10 md:h-9 px-1.5 flex items-center justify-center rounded-lg bg-[#f3f4f6] text-[13px] font-semibold text-[#1a1a2e] transition-colors duration-150 hover:bg-[#e9eaee] active:bg-[#e3e4e9]"
                onClick={() => duplicateSection(section.id)}
              >
                <span className="truncate">Duplicate</span>
              </button>
            )}
            {/* The page's own section: Delete says why it is not, and Hide beside it is the way (removeSection, PINNED_NOTE). */}
            <button
              type="button"
              aria-disabled={pinnedSection(section) || undefined}
              title={pinnedSection(section) ? tt(PINNED_NOTE) : undefined}
              data-section-pinned={pinnedSection(section) ? "" : undefined}
              className={cn(
                "flex-auto min-w-0 h-10 md:h-9 px-1.5 flex items-center justify-center rounded-lg bg-[#f3f4f6] text-[13px] font-semibold text-[#1a1a2e] transition-colors duration-150",
                pinnedSection(section) ? "cursor-default opacity-45" : "hover:bg-[#fee2e2] hover:text-[#dc2626] active:bg-[#fecaca] active:text-[#b91c1c]",
              )}
              onClick={() => removeSection(section.id)}
            >
              <span className="truncate">Delete</span>
            </button>
          </div>
        </div>
      )
    }

    // THEME SETTINGS panel
    if (selectedPanel.type === "theme_settings" && compatInstall) return compatThemePanel(false)

    if (selectedPanel.type === "theme_settings") {
      /* The same list and panels as General Settings above. */
      {
        const own = siteDesignPanel(
          <PanelBack onBack={() => setSelectedPanel({ type: "pages" })}>
            <span className="text-[15px] font-semibold md:text-sm">Theme settings</span>
          </PanelBack>,
          themeGroups.filter(group => group.id !== "menus"),
        )
        if (own) return own
      }
      const panelGroups = themeGroups.filter(group => group.id !== "menus" && (!group.shownWhen || settingsDraft[group.shownWhen as keyof ThemeSettingsValues] === true))
      /* Design tokens, on an AI website (DESIGN_TOKENS_GROUP). */
      if (expandedSettings === "design_tokens" && showsDesignTokens(settingsDraft as Record<string, unknown>, storelibSources)) {
        return (
          <div className="flex flex-col h-full" data-theme-group-open="design_tokens">
            <PanelBack onBack={() => setExpandedSettings(null)}>
              <p className="truncate text-[15px] font-semibold md:text-sm">{DESIGN_TOKENS_GROUP.label}</p>
            </PanelBack>
            <div data-sheet-scroll data-theme-group="design_tokens" className="flex-1 overflow-y-auto wb-slim-scroll px-3.5 py-3.5 animate-in fade-in-0 slide-in-from-right-2 duration-200 motion-reduce:animate-none">
              <SharedInAllLanguages>
                <DesignTokensPanel theme={settingsDraft as Record<string, unknown>} updateSetting={updateSetting} sources={storelibSources} />
              </SharedInAllLanguages>
            </div>
          </div>
        )
      }
      const openPanelGroup = panelGroups.find(g => g.id === expandedSettings) ?? null
      if (openPanelGroup) {
        const group = openPanelGroup
        return (
          <div className="flex flex-col h-full" data-theme-group-open={group.id}>
            <PanelBack onBack={() => setExpandedSettings(null)}>
              <span className="text-[15px] font-semibold md:text-sm">{group.label}</span>
            </PanelBack>
            <div key={group.id} data-sheet-scroll data-theme-group={group.id} className="flex-1 overflow-y-auto wb-slim-scroll px-3.5 py-3.5 space-y-4 animate-in fade-in-0 slide-in-from-right-2 duration-200 motion-reduce:animate-none">
            <TranslationScope keyFor={themeTextKey}>
                  <>
                    {/* Logo and brand: its own panel, then the group's other fields, a theme's own among them, as General settings draws it. */}
                    {group.id === "branding" ? (
                      <SharedInAllLanguages>
                      <BrandingTabPanel
                        settingsDraft={settingsDraft}
                        updateSetting={updateSetting}
                      />
                      </SharedInAllLanguages>
                    ) : null}
                    {(
                      [
                        group.id === "social" ? (
                          <SharedInAllLanguages key="social-links">
                          <SocialLinksEditor values={settingsDraft as Record<string, unknown>} onChange={(key, v) => updateSetting(key, v)} />
                          </SharedInAllLanguages>
                        ) : null,
                        ...visibleFields(group.fields, settingsDraft as Record<string, unknown>).filter(field => group.id !== "branding" || !BRANDING_PANEL_FIELDS.has(field.id)).filter(field => group.id !== "social" || !SOCIAL_FIELD_IDS.has(field.id)).filter(field => !FREE_SITE_HIDDEN_FIELDS.has(field.id) || !siteDesignState().free).map(field => {
                        const val = settingsDraft[field.id as keyof ThemeSettingsValues] ?? field.default
                        return (
                          <ThemeFieldShell key={field.id} field={field}>
                            {field.type === "toggle" ? (
                              <WbToggle
                                label={field.label}
                                value={val}
                                onChange={v => updateSetting(field.id, v)}
                                info={field.info}
                              />
                            ) : field.type === "range" ? (
                              <WbSlider
                                label={field.label}
                                value={val}
                                onChange={v => updateSetting(field.id, v)}
                                min={field.min ?? 0}
                                max={field.max ?? 100}
                                step={field.step ?? 1}
                                unit={field.unit ?? ""}
                                defaultValue={typeof field.default === "number" ? field.default : 0}
                              />
                            ) : (field.type === "select" || field.type === "font") && /^font_(heading|body|accent)$/.test(field.id) ? (
                                <FontPreviewPicker
                                  label={field.label}
                                  value={val}
                                  onChange={v => updateSetting(field.id, v)}
                                  options={field.options ?? []}
                                />
                              ) : field.type === "select" || field.type === "font" ? (
                              <WbSelect
                                label={field.label}
                                value={val}
                                onChange={v => updateSetting(field.id, v)}
                                options={field.options ?? []}
                              />
                            ) : field.type === "radio" ? (
                              <WbRadioSegment
                                label={field.label}
                                value={val}
                                onChange={v => updateSetting(field.id, v)}
                                options={field.options ?? []}
                              />
                            ) : field.type === "image" ? (
                              <>
                                <label className="text-xs font-medium text-muted-foreground mb-1.5 block">{field.label}</label>
                                <ImagePickerControl
                                  value={typeof val === "string" ? val : ""}
                                  onChange={url => updateSetting(field.id, url)}
                                  label={field.label}
                                />
                              </>
                            ) : field.type === "color" ? (
                              /* No label here: fieldCarriesOwnLabel(field) is true for a
                                 colour, because ColorField's own row is the label. */
                              <FieldEditor field={field} value={val} onChange={v => updateSetting(field.id, v)} />
                            ) : field.type === "header" || field.type === "paragraph" || field.type === "menus" ? (
                              <FieldEditor field={field} value={val} onChange={v => updateSetting(field.id, v)} />
                            ) : (
                              <FieldEditor label={field.label} field={field} value={val} onChange={v => updateSetting(field.id, v)} />
                            )}
                            {field.type !== "toggle" && field.info && (
                              <p className="text-[11px] text-muted-foreground mt-1">{field.info}</p>
                            )}
                          </ThemeFieldShell>
                        )
                      }),
                      ]
                    )}
                    {group.id === "branding" ? <BrandingWords fields={group.fields} settings={settingsDraft as Record<string, unknown>} skip={BRANDING_WORDS_ELSEWHERE} /> : null}
                  </>
            </TranslationScope>
            </div>
          </div>
        )
      }
      return (
        <div className="flex flex-col h-full">
          <PanelBack onBack={() => setSelectedPanel({ type: "pages" })}>
            <span className="text-[15px] font-semibold md:text-sm">Theme settings</span>
          </PanelBack>
          <div data-sheet-scroll className="flex-1 overflow-y-auto wb-slim-scroll p-2 animate-in fade-in-0 duration-150 motion-reduce:animate-none">
            {siteGroupRows()}
            {panelGroups.map(group => <ThemeGroupRow key={group.id} group={group} onOpen={() => setExpandedSettings(group.id)} />)}
          </div>
        </div>
      )
    }

    return null
  }

  // ── Loading state — no separate screen, render the shell with skeleton ──

  // ── Website URL display ────────────────────────────────────
  /* The website's own name when it has one, else the creator's username. */
  const siteName = siteHandle || username
  /* Opening the live site from the editor is not a visit to it (lib/analytics/own-site). */
  useOwnMarker()
  const websiteUrl = siteName ? getWebsiteShareUrl(siteName) : ""
  /* Read by the canvas's link handler, which is made once (navigateCompatCanvas). */
  const websiteUrlRef = useRef(websiteUrl)
  websiteUrlRef.current = websiteUrl
  const websiteUrlDisplay = siteName ? getWebsiteUrlDisplay(siteName) : ""

  /**
   * ═══════════════════════════════════════════════════════════════════════
   *  WHAT THE NEWER CONTROLS AND THE CANVAS KNOW ABOUT THE SHOP
   * ═══════════════════════════════════════════════════════════════════════
   * The product list offers these products, the menu picker these menus
   * (the header's links as main-menu), and a dynamic source is offered by
   * the page that is open. The canvas draws with the same facts the live
   * site is drawn with (lib/website-builder/storefront-data.ts), so a
   * heading holding `{{ shop.name }}` reads as the shop's name here too,
   * and on the product page as the product being previewed.
   */
  /* The pickers list the products the canvas draws: the same cards, so a picture, a price and an address in the sidebar are the ones on the page. */
  const pickerProducts = useMemo(
    () => catalogCardsForCanvas.map((c) => ({ id: c.id, title: c.settings.title, price: c.settings.price, image: c.settings.image, url: c.settings.url })),
    [catalogCardsForCanvas],
  )
  /*
    Keyed on the header (the only section siteMenus reads), not the page
    (round 34): keyed on `sections`, any edit anywhere made new menus, new
    storefront data for the canvas and a new render function in its live
    provider, so every section drawn from a .storelib file drew again
    (scripts/check-editor-sections.mjs: hiding one section drew 43).
  */
  const menuHeader = sections.find((s) => s.type === "header")
  /* Keyed on the menus themselves (round 12): keyed on the whole settings, each step of a theme slider made new menus and new storefront data, and every section drawn from a .storelib file drew again on the release. siteMenus reads nothing else of the theme. */
  const activeMenus = (activeThemeSettings as Record<string, unknown>).menus
  const canvasMenus = useMemo(() => siteMenus({ menus: activeMenus }, menuHeader ? [menuHeader] : []), [activeMenus, menuHeader])
  /* An imported Shopify theme (lib/storelib-theme/compat/install.ts): its canvas, its collections. */
  const canvasCompat = useMemo(() => compatOf(canvasThemeSettings), [canvasThemeSettings])
  const compatCollections = useMemo(
    () => Object.values(builderCollections?.cards ?? {}).map((c) => ({ id: c.id, title: c.title, handle: c.handle, description: c.description, image: c.image, url: c.url, products_count: c.products_count, products: c.products })),
    [builderCollections],
  )
  /* The store's menus under the names a Shopify theme reads them by, as the live site gives them (lib/storelib-theme/compat/menus.ts). */
  /* Round 86: a link to a page this website lacks is left out here as on the live site, a page just added counting as had. */
  const compatCanvasMenus = useMemo(
    () => compatMenus(canvasMenus as never, [...rowPageKeys, ...customPages.map((p) => p.key as string)], { onlyPagesItHas: rowPageKeys.length > 0 }),
    [canvasMenus, rowPageKeys, customPages],
  )
  /*
    A LINK PRESSED IN AN IMPORTED THEME'S PAGE opens that page here, as on the
    live site: always from the header or the footer, which are the site's
    navigation, and from anywhere while the inspector is off. A link with the
    inspector on selects its section instead, as on a page of Storelib's own.
  */
  const rowPageKeysRef = useRef(rowPageKeys)
  rowPageKeysRef.current = rowPageKeys
  /*
    CHECKOUT IN AN IMPORTED THEME'S CANVAS: Add to cart and the cart drawer
    work there (lib/storelib-theme/compat/canvas-cart.ts), and Check out, Buy
    it now and a link to /checkout say where checkout is instead of doing
    nothing. One toast at a time, however often it is pressed.
  */
  const liveOnlyInCompatCanvas = useCallback((what: "checkout" | "account" = "checkout") => {
    /* The account pages draw in the canvas so they can be styled; signing in there is the live site's. */
    if (what === "account") toast("Sign in works on your live site", { id: "compat-live-only-account", description: "You can see and style these pages here." })
    else toast("Checkout only works on your live site", { id: "compat-live-only", description: "Adding to cart works here, so you can try your cart drawer." })
  }, [])
  /* True when another page is opening: the canvas keeps the page being left still until it is drawn (compat-canvas.tsx). */
  const navigateCompatCanvas = useCallback((href: string, chrome: boolean): boolean => {
    if (inspectorRef.current && !chrome) return false
    const to = compatPageForHref(href, rowPageKeysRef.current)
    if (!to) {
      /* A visitor's account and checkout are Storelib's own pages: said, rather than a click that does nothing. */
      const path = href.split(/[?#]/)[0]
      if (/^\/(account|wishlist|checkout)(\/|$)|^\/pages\/wishlist$/.test(path)) {
        if (path.startsWith("/checkout")) liveOnlyInCompatCanvas("checkout")
        else toast(/wishlist/.test(path) ? "The wishlist opens on your live site" : "Sign in and accounts open on your live site", { id: "compat-own-page" })
        return false
      }
      /*
        NEVER A CLICK THAT DOES NOTHING. A link to another website, or to a
        page this one has none of, said nothing at all, which from the
        creator's side is a broken header (scripts/check-builder-nav19.ts).
      */
      const other = href.trim().match(/^(?:https?:)?\/\/([^/?#]+)/i)
      /* Another website opens in a new tab (round 66), never in the canvas, which it would refuse; said instead when the browser holds the tab back. */
      const out = externalHref(href, websiteUrlRef.current)
      const tab = out ? window.open(out, "_blank") : null
      if (tab) tab.opener = null
      else if (other) toast(`Opens ${other[1].replace(/^www\./, "")} on your live site`, { id: "compat-link-out" })
      else if (path.startsWith("/")) toast(`No page at ${path} yet`, { id: "compat-link-missing", description: "Add it in Pages, or point the link somewhere else in Menus." })
      return false
    }
    /* A link to a product opens that product's page, as on the website, not the shop's first product. */
    const linked = to.product ? productsRef.current.find((p) => p.slug === to.product || p.id === to.product) : null
    if (linked) {
      if (currentPageRef.current === "product" && selectedProductIdRef.current === linked.id) return false
      holdCanvasWhileOpening()
      void selectProductRef.current(linked.id, linked.title)
      return true
    }
    /* A product the shop does not sell (one of the store the theme came from) is the shop, as the live site sends it (lib/storelib-theme/compat/links.ts). */
    if (to.product && productsRef.current.length > 0) {
      const shop = rowPageKeysRef.current.includes("collection") ? "collection" : "home"
      if (shop === currentPageRef.current) return false
      holdCanvasWhileOpening()
      pageChangeRef.current(shop as PageKey)
      return true
    }
    if (to.key === currentPageRef.current) {
      if (!to.product) document.querySelector<HTMLIFrameElement>("[data-compat-frame='front']")?.contentWindow?.postMessage({ storelib: 1, type: "scroll", top: 0 }, "*")
      return false
    }
    holdCanvasWhileOpening()
    pageChangeRef.current(to.key as PageKey)
    return true
  }, [holdCanvasWhileOpening, liveOnlyInCompatCanvas])
  /* The pointer on a link in the canvas: that page's sections read ahead, so its switch does not wait for them after the press. */
  const intentInCompatCanvas = useCallback((href: string) => {
    const to = compatPageForHref(href, rowPageKeysRef.current)
    if (to && !to.product) {
      prefetchPageSections(to.key as PageKey)
      warmCompatPage(to.key as PageKey)
    }
  }, [prefetchPageSections, warmCompatPage])
  const selectFromCompatCanvas = useCallback(
    (sectionId: string, blockPath: string[]) => selectSectionFromCanvas(sectionId, blockPath.length ? pathKey(blockPath) : null, null),
    [selectSectionFromCanvas],
  )
  /** Which menu Menus opens at, when something asked for one (the header's Edit, a section's menu picker). */
  const [menuRequest, setMenuRequest] = useState<{ handle: string; n: number } | null>(null)
  /* Navigation is its own panel, opened at the menu asked for; Back returns to whatever asked. */
  const openMenus = useCallback((handle?: string) => {
    setSelectedPanel((prev) => ({ type: "navigation", handle, back: prev.type === "navigation" ? prev.back : prev }))
    /* No menu asked for opens the list, not whichever menu was asked for last time. */
    setMenuRequest((r) => (handle ? { handle, n: (r?.n ?? 0) + 1 } : null))
    if (isMobileViewRef.current) setMobileSidebarOpen(true)
  }, [])
  /**
   * `?panel=navigation` lands straight on the store's menus: it is where
   * /app/website-builder/navigation sends people. Read once the page has
   * loaded, so nothing that settles the first panel can take it back, and
   * taken off the address so a reload opens the page, not the menus again.
   */
  /**
   * `?section=<id>`: back from the code editor on a phone, onto the section
   * that was open (openCode). Read once, taken off the address, and opened
   * once the page holding it has loaded.
   */
  const wantedSection = useRef<string | null>(null)
  useEffect(() => {
    const url = new URL(window.location.href)
    const id = url.searchParams.get("section")
    if (!id) return
    wantedSection.current = id
    url.searchParams.delete("section")
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash)
  }, [])
  useEffect(() => {
    const id = wantedSection.current
    if (!id || loading || !sections.some((s) => s.id === id)) return
    wantedSection.current = null
    setSidebarMode("sections")
    setPageBrowserOpen(false)
    setSelectedBlockId(null)
    setSelectedPanel({ type: "section", sectionId: id })
    revealSection(id)
    if (isMobileView) setMobileSidebarOpen(true)
  }, [loading, sections, isMobileView, revealSection])
  useEffect(() => {
    if (loading) return
    const url = new URL(window.location.href)
    if (url.searchParams.get("panel") !== "navigation") return
    setSidebarMode("sections")
    setPageBrowserOpen(false)
    openMenus()
    url.searchParams.delete("panel")
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash)
  }, [loading, openMenus])
  /**
   * A CHANGE TO THE MENUS IS SAVED TO THE STORE, on its own and soon after
   * the typing stops, whichever way it came: the Navigation panel, a header
   * picking the Main menu, Ask Storelib, Undo. It goes live on every theme,
   * as Shopify's Navigation does. Where the store does not keep menus yet,
   * they are saved with the theme as they always were.
   */
  /* Keyed on the menus (round 12): keyed on the settings, every slider step and colour pick cleaned and wrote out all the menus again. */
  const draftMenus = (settingsDraft as Record<string, unknown>).menus
  const menusJson = useMemo(() => JSON.stringify(cleanMenus(draftMenus)), [draftMenus])
  useEffect(() => {
    const st = storeMenusRef.current
    if (loading || !st.available || menusJson === st.synced) return
    const timer = window.setTimeout(async () => {
      try {
        /* Tried again on a 502 to 504, and a 401 asked about before it is a refusal (lib/website-builder/save-request.ts, session-keep.ts). */
        const res = await putJsonWithRetry("/api/website-builder/menus", { menus: JSON.parse(menusJson) })
        if (res.ok) st.synced = menusJson
        else if (res.status === 409) st.available = false
        else toast.error(res.status === 401 ? "You're signed out. Sign in again to save menus." : "Could not save menus. Try again.", { id: "wb-menus-save" })
      } catch {
        toast.error("Could not save menus. Try again.")
      }
    }, 700)
    return () => window.clearTimeout(timer)
  }, [menusJson, loading])
  /**
   * THE HEADER READS THE MAIN MENU (lib/website-builder/main-menu.ts). The
   * first time the Main menu is written, or picked for the header, the
   * header's own links are written out as the Main menu and the header is
   * pointed at it. Its blocks stay where they are.
   */
  const headerSection = sections.find((s) => s.type === "header") ?? null
  const headerRef = useRef(headerSection)
  headerRef.current = headerSection
  const updateSectionSettingRef = useRef(updateSectionSetting)
  updateSectionSettingRef.current = updateSectionSetting
  const linkHeaderToMain = useCallback(() => {
    const header = headerRef.current
    if (!header || headerReadsMenu(header)) return
    updateSectionSettingRef.current(header.id, "menu", MAIN_MENU)
  }, [])
  const pickHeaderMenu = (handle: string) => {
    const header = headerRef.current
    if (!header) return
    if (handle === MAIN_MENU) {
      const adopted = adoptHeaderLinks(settingsDraft.menus, header)
      if (adopted && adopted.menus !== (settingsDraft.menus as unknown)) updateSetting("menus", adopted.menus)
    }
    updateSectionSetting(header.id, "menu", handle)
  }
  const compatShopify = compatInstall ? ((settingsDraft as Record<string, unknown>).shopify as Record<string, unknown> | undefined) : undefined
  const compatSchemes = useMemo(() => (compatInstall ? themeSchemeList(compatShopify) : null), [compatInstall, compatShopify])
  /* An imported theme's own pictures by name, so a picture setting saved as its old store's address shows the theme's copy (lib/website-builder/picture-address.ts). */
  const [compatMedia, setCompatMedia] = useState<Record<string, string> | null>(null)
  useEffect(() => {
    if (!compatInstall) return
    let live = true
    loadCompatFiles(installId).then((files) => { if (live) setCompatMedia(assetAddresses(files)) }, () => {})
    return () => { live = false }
  }, [compatInstall, installId, compatFilesVersion])
  /**
   * A COLLECTION MADE FROM A PICKER (round 12). Saved as Products ›
   * Collections saves one, and the builder's list read again with it, so the
   * picker can pick it and the canvas draws it at once.
   */
  const createCollection = useCallback(async (input: { title: string; productIds: string[] }): Promise<{ ok: true; id: string } | { ok: false; error: string }> => {
    try {
      const res = await fetch("/api/website-builder/collections", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) })
      const data = (await res.json().catch(() => null)) as { id?: string; error?: string; choices?: unknown; cards?: unknown } | null
      if (!res.ok || !data || typeof data.id !== "string") return { ok: false, error: data?.error || tt("The collection could not be made. Try again.") }
      if (Array.isArray(data.choices) && data.cards && typeof data.cards === "object") setBuilderCollections({ choices: data.choices as PickerCollection[], cards: data.cards as BuilderCollections["cards"] })
      return { ok: true, id: data.id }
    } catch {
      return { ok: false, error: tt("The collection could not be made. Check your connection and try again.") }
    }
  }, [])
  const fieldEnv = useMemo<EditorFieldEnv>(
    () => ({
      products: pickerProducts,
      ...(catalogFull ? { searchProducts } : {}),
      menus: canvasMenus,
      template: templateForPage(currentPage),
      openMenus,
      menuRequest,
      header: headerSection,
      linkHeaderToMain,
      communities: builderCommunities?.choices ?? null,
      forms: builderForms?.choices ?? null,
      /* With each one's words and address, for a setting bound to the picked collection (lib/storelib-theme/collection-binding.ts). */
      collections: builderCollections ? builderCollections.choices.map((c) => ({ ...c, description: builderCollections.cards[c.id]?.description ?? "", url: builderCollections.cards[c.id]?.url ?? "" })) : null,
      /* Round 12: New collection / Add collection in a picker makes one and picks it (app/api/website-builder/collections). */
      createCollection,
      /* An imported theme's sections pick from its own schemes, not Storelib's (lib/storelib-theme/compat/scheme-list.ts). */
      colorSchemes: compatSchemes,
      compat: compatInstall,
      themeSettings: compatInstall ? null : (settingsDraft as Record<string, unknown>),
      /*
        Edit beside a section's scheme: Theme settings opens at that scheme, on
        any theme. Storelib's own open Colors with it chosen (ColorsPanel
        initialActive); an imported theme's open the group that holds it, the
        scheme open and in view (CompatThemeSettings focusScheme). Every
        section using it changes on the canvas as its colours are edited.
      */
      openColorSchemes: (schemeId?: string) => {
        setSidebarMode("settings")
        setPageBrowserOpen(false)
        setSelectedPanel({ type: "theme_settings" })
        if (compatInstall) {
          if (schemeId) setCompatSchemeFocus((f) => ({ id: schemeId, n: (f?.n ?? 0) + 1 }))
        } else {
          if (schemeId) setEditSchemeKey(schemeId)
          setExpandedSettings("color_schemes")
        }
        if (isMobileView) setMobileSidebarOpen(true)
      },
      pictureMedia: compatInstall ? compatMedia : null,
    }),
    [pickerProducts, catalogFull, searchProducts, canvasMenus, currentPage, openMenus, menuRequest, headerSection, linkHeaderToMain, builderCommunities, builderForms, builderCollections, createCollection, compatSchemes, compatInstall, compatMedia, isMobileView, settingsDraft],
  )
  /*
    THE CANVAS IN ANOTHER LANGUAGE OF THE WEBSITE (the language button beside
    the page switcher): the approved translations laid over the page, its
    menus and its products, as /fr draws them on the website. Drawn only;
    what is edited and saved is always the website's own language. Read
    before the page's product and shop facts below, which are drawn in it too.
  */
  const previewLang = usePreviewLanguage(installId)
  const previewMap = previewLang.map
  /* Products › Translations › Always show the original: drawn as written in every language, as the website draws them (lib/markets/live.ts). */
  const previewOriginals = previewLang.originals
  const previewedProduct = useMemo(() => {
    if (currentPage !== "product") return null
    const found = (selectedProductId ? products.find((x) => x.id === selectedProductId) : undefined) ?? products.find((x) => x.title === selectedProductPage) ?? products[0]
    /* Its title and description in the language previewed, as the live product page lays them over (lib/markets/live.ts product). */
    const p = found && previewMap && !previewOriginals.has(found.id) ? localizeRecord(found as unknown as Record<string, unknown>, `product:${found.id}`, ["title", "description"], previewMap, { approvedOnly: true, fresh: true }) as unknown as typeof found : found
    return p
      ? productFacts({ id: p.id, title: p.title, slug: p.slug, description: p.description, price_cents: p.price_cents, compare_at_cents: p.compare_at_cents, thumbnail_url: p.thumbnail_url, gallery_urls: p.gallery_urls, whats_included: p.whats_included, faqs: p.faqs })
      : null
  }, [currentPage, products, selectedProductPage, selectedProductId, previewMap, previewOriginals])
  /* The same object while what it says is the same (round 12): it was made again for every theme change, a link typed in a menu included, which was new storefront data and every section on the canvas drawn again. */
  const dynamicKept = useRef<ReturnType<typeof dynamicContext> | null>(null)
  const canvasDynamic = useMemo(
    () => keepSame(dynamicKept, dynamicContext({
      /* The brand headline, description and search engine text a placeholder fills in, in the language previewed, as the live site's theme is (localizeTheme). */
      theme: previewMap ? localizeTheme(activeThemeSettings as Record<string, unknown>, previewMap, { approvedOnly: true, fresh: true }, THEME_TEXT_FIELDS) : activeThemeSettings,
      creator: creatorFacts,
      siteUrl: websiteUrl,
      productCount: products.length,
      product: previewedProduct,
      pageTitle: pageTitleFromKey(currentPage),
      template: templateForPage(currentPage),
    })),
    [activeThemeSettings, creatorFacts, websiteUrl, products.length, previewedProduct, currentPage, previewMap],
  )
  /* Storelib Reviews: a page with a review section draws the store's reviews, or samples (components/website-builder/use-canvas-reviews.ts). */
  const canvasReviews = useCanvasReviews(canvasSections.some((s) => s.type.startsWith("reviews_") || (s.type === "product" && (s.blocks ?? []).some((b) => b.type === "rating"))), previewedProduct?.id ?? null)
  /*
    AND WITH PRICES IN A MARKET'S CURRENCY (the same button): every price
    the page draws converted, rounded and written as a visitor in that
    market sees it on the website, by the live site's own functions
    (lib/markets/pricing pricingFor, pricesInMarket, storefrontDisplay).
    Drawn only: nothing is saved, and checkout charges the store's prices.
  */
  const previewMarket = usePreviewMarket(installId)
  const previewPricing = previewMarket.pricing
  /* Money is written the page's language's way, as the live site's Localizer writes it. */
  const moneyLocale = previewLang.locale ?? previewLang.defaultLanguage
  const cardsInMarket = useCallback(
    (list: ProductCard[]): ProductCard[] => (previewPricing ? list.map((c) => ({ ...c, settings: pricesInMarket(c.settings, previewPricing, moneyLocale) })) : list),
    [previewPricing, moneyLocale],
  )
  /* The cart, the drawer, the free shipping banner and the product page convert their amounts with this, as on the website (storefront-context useMoney). */
  const canvasDisplay = useMemo<StorefrontDisplay | undefined>(
    () => (previewPricing ? storefrontDisplay(previewPricing, moneyLocale, chargeCurrencyFor(previewPricing, previewMarket.base)) : undefined),
    [previewPricing, moneyLocale, previewMarket.base],
  )
  /*
    THE THEME'S OWN LANGUAGE AND CURRENCY SELECTOR, as the website lists it
    (lib/markets/choice.ts, the live site's languageChoice): the published
    languages, a language previewed before it is published, and the
    currencies a visitor can pick. A choice in it changes the preview.
  */
  const switchLanguages = useMemo(
    () => previewLang.languages.filter((l) => l !== previewLang.defaultLanguage && (previewLang.published.includes(l) || l === previewLang.locale)),
    [previewLang.languages, previewLang.defaultLanguage, previewLang.published, previewLang.locale],
  )
  const canvasChoice = useMemo<SiteLanguageChoice | undefined>(() => {
    if (!previewMarket.saved && previewLang.languages.length < 2) return undefined
    return languageChoiceOf({
      defaultLanguage: previewLang.defaultLanguage,
      others: switchLanguages,
      locale: previewLang.locale,
      /* The markets that convert today, the day's rates or the store's own rate for one, as the website offers them (lib/markets/live.ts languageChoice). */
      markets: previewMarket.options,
      fresh: previewMarket.options.length > 0,
      pricing: previewPricing,
      base: previewMarket.base,
      charge: chargeCurrencyFor(previewPricing, previewMarket.base),
    })
  }, [previewMarket.saved, previewMarket.options, previewMarket.base, previewLang.languages.length, previewLang.defaultLanguage, previewLang.locale, switchLanguages, previewPricing])
  /* The country chosen in an imported theme's own selector, so it shows that one picked (lib/markets/compat-prices.ts themeCountries); the market button sets the market's own. */
  const [previewCountry, setPreviewCountry] = useState<string | null>(null)
  const setPreviewLocale = previewLang.setLocale
  const setPreviewMarket = previewMarket.setMarket
  const marketOptions = previewMarket.options
  const allMarkets = previewMarket.markets
  const pickPreviewMarket = useCallback((id: string | null) => {
    setPreviewCountry(null)
    setPreviewMarket(id)
  }, [setPreviewMarket])
  const canvasSwitch = useMemo<LanguageSwitchPreview>(
    () => ({
      language: (code: string) => setPreviewLocale(code),
      currency: (id: string) => pickPreviewMarket(id === "home" ? null : id),
    }),
    [setPreviewLocale, pickPreviewMarket],
  )
  /*
    THE LANGUAGE THE SIDEBAR WRITES is the one the canvas shows: in another
    language than the website's own, its text settings edit that language's
    translations (editor/translation-editing.tsx). And the switch for both,
    in the top bar, at the top of the sidebar and in Website settings
    (preview-locale-switch.tsx): every language, hidden ones included, and
    the currencies a visitor can be shown.
  */
  const translationEditing = useTranslationEditor(previewLang)
  const localeModel = useMemo<PreviewLocaleModel>(
    () => ({
      languages: previewLang.languages.length > 1 ? previewLang.languages : [previewLang.defaultLanguage],
      published: previewLang.published,
      defaultLanguage: previewLang.defaultLanguage,
      locale: previewLang.locale,
      setLocale: setPreviewLocale,
      base: previewMarket.base,
      markets: marketOptions.map((m) => ({ id: m.id, name: m.name, currency: m.currency })),
      marketId: previewMarket.marketId,
      setMarket: pickPreviewMarket,
    }),
    [previewLang.languages, previewLang.published, previewLang.defaultLanguage, previewLang.locale, setPreviewLocale, previewMarket.base, marketOptions, previewMarket.marketId, pickPreviewMarket],
  )
  /* A country chosen in the theme: the market it is in, when its prices can be shown today; else the store's own, as the website's proxy picks it. */
  const pickInTheme = useCallback(
    (choice: { language?: string; country?: string }) => {
      if (choice.language) setPreviewLocale(choice.language)
      if (choice.country) {
        const m = allMarkets.find((x) => x.countries.includes(choice.country!))
        setPreviewMarket(m && marketOptions.some((x) => x.id === m.id) ? m.id : null)
        setPreviewCountry(choice.country)
      }
    },
    [setPreviewLocale, setPreviewMarket, allMarkets, marketOptions],
  )
  const compatMarkets = useMemo<CompatMarkets | null>(() => {
    const where = themeCountries({
      markets: previewMarket.saved ? previewMarket.options : [],
      base: previewMarket.base,
      marketId: previewPricing?.market.id ?? null,
      visitorCountry: previewCountry,
      homeCountry: previewMarket.home.country,
      fresh: previewMarket.options.length > 0,
    })
    return {
      saved: previewMarket.saved,
      defaultLanguage: previewLang.defaultLanguage,
      languages: [previewLang.defaultLanguage, ...switchLanguages],
      countries: where.countries,
      ...(where.country ? { country: where.country } : {}),
      pricing: previewPricing,
      pick: pickInTheme,
    }
  }, [previewMarket.saved, previewMarket.options, previewMarket.base, previewMarket.home.country, previewPricing, previewCountry, previewLang.defaultLanguage, switchLanguages, pickInTheme])
  /* The theme's settings as the website draws them in the language and the market: its menus translated (the header's and footer's links), and the currency a section reads as theme.currency.code. */
  const canvasThemeShown = useMemo(() => {
    const localized = previewMap ? (localizeTheme(canvasThemeSettings as Record<string, unknown>, previewMap, { approvedOnly: true, fresh: true }, THEME_TEXT_FIELDS) as ThemeSettingsValues) : canvasThemeSettings
    return previewPricing ? ({ ...localized, [DISPLAY_CURRENCY_KEY]: previewPricing.currency } as ThemeSettingsValues) : localized
  }, [canvasThemeSettings, previewMap, previewPricing])
  const canvasMenusShown = useMemo(() => (previewMap ? (localizeMenus(canvasMenus as never, previewMap, { approvedOnly: true }) as typeof canvasMenus) : canvasMenus), [canvasMenus, previewMap])
  const catalogCardsShown = useMemo(() => cardsInMarket(localizeCards(catalogCardsForCanvas, previewMap, { approvedOnly: true, fresh: true }, previewOriginals)), [catalogCardsForCanvas, previewMap, cardsInMarket, previewOriginals])
  /* Each collection's name and description in the language previewed, and its products as the page's cards, as the live site's dressPage draws them. */
  const collectionCardsShown = useMemo(() => {
    const cards = builderCollections?.cards
    if (!cards || (!previewMap && !previewPricing)) return cards
    return Object.fromEntries(
      Object.entries(cards).map(([id, c]) => [
        id,
        {
          ...(previewMap ? (localizeRecord(c as unknown as Record<string, unknown>, `collection:${c.id}`, ["title", "description"], previewMap, { approvedOnly: true, fresh: true }) as unknown as typeof c) : c),
          products: cardsInMarket(localizeCards(c.products as unknown as ProductCard[], previewMap, { approvedOnly: true, fresh: true }, previewOriginals)) as unknown as typeof c.products,
        },
      ]),
    )
  }, [builderCollections, previewMap, previewPricing, cardsInMarket, previewOriginals])
  /* The blog's posts for the Blog and Blog post templates and a Blog posts section on any page: the blog's own, or sample ones while it has none, here only (use-canvas-blog.ts). */
  const canvasBlog = useCanvasBlog(installId, !compatInstall && (currentPage === "blogs" || currentPage === "article" || pageWantsBlog(canvasSections)), currentPage)
  const canvasData = useMemo(
    () => storefrontData({ dynamic: canvasDynamic, catalog: catalogCardsShown, menus: canvasMenusShown, communities: builderCommunities?.cards, forms: builderForms?.cards, collections: collectionCardsShown, reviews: canvasReviews, blog: canvasBlog?.blog, article: canvasBlog?.article, words: previewLang.words }),
    [canvasDynamic, catalogCardsShown, canvasMenusShown, builderCommunities, builderForms, collectionCardsShown, canvasReviews, previewLang.words, canvasBlog],
  )
  /*
    Each step the canvas's page is drawn through is a function below the
    editor (CANVAS PAGE STEPS), called here and by drawForCanvas, which draws
    a section just added through the same steps before the editor has it.
  */
  const sectionsInLanguage = useMemo(
    () => inLanguageStep(canvasSections, previewMap, storelibSources, librarySchemas, blockCatalog),
    [canvasSections, previewMap, storelibSources, librarySchemas, blockCatalog],
  )
  /* What the canvas draws: the page with its placeholders filled, from the product and the theme in the language previewed. Never saved. */
  const drawnSections = useMemo(
    () => filledStep(sectionsInLanguage, storelibSources, librarySchemas, canvasDynamic, { breadcrumbs_enabled: crumbsOn, breadcrumbs_separator: crumbsSep, breadcrumbs_align: crumbsAlign }, currentPage),
    [sectionsInLanguage, storelibSources, librarySchemas, canvasDynamic, crumbsOn, crumbsSep, crumbsAlign, currentPage],
  )
  const drawnInLanguage = useMemo(() => optionsStep(drawnSections, previewMap, previewOriginals), [drawnSections, previewMap, previewOriginals])
  /* And the product page's product in the market previewed, as the website hands it over (components/website-builder/theme/render-product.tsx, _product_data.display). */
  /* The product's real stars for the Star rating block, as the website hands them over (lib/reviews/storefront.ts productRating): none while it has only sample reviews. */
  const canvasRating = useMemo(() => productRating(canvasReviews as unknown as StorefrontReviews | undefined), [canvasReviews])
  const drawnShown = useMemo(() => pricedStep(drawnInLanguage, previewPricing, moneyLocale, canvasRating), [drawnInLanguage, previewPricing, moneyLocale, canvasRating])
  /* A page (a section just added in it) drawn as the canvas would draw it, from this render's values: see A SECTION JUST ADDED, CANVAS FIRST. */
  drawForCanvas.current = (list) =>
    pricedStep(
      optionsStep(
        filledStep(inLanguageStep(list, previewMap, storelibSources, librarySchemas, blockCatalog), storelibSources, librarySchemas, canvasDynamic, { breadcrumbs_enabled: crumbsOn, breadcrumbs_separator: crumbsSep, breadcrumbs_align: crumbsAlign }, currentPage),
        previewMap,
        previewOriginals,
      ),
      previewPricing,
      moneyLocale,
      canvasRating,
    )
  const shopCardsShown = useMemo(() => cardsInMarket(localizeCards(shopCards, previewMap, { approvedOnly: true, fresh: true }, previewOriginals)), [shopCards, previewMap, cardsInMarket, previewOriginals])
  const compatLanguage = useMemo(
    /* The default language too: an English theme on a store whose default is Spanish is drawn in Spanish, as the live site draws it. */
    () => (previewLang.locale || previewMap ? { locale: previewLang.locale ?? previewLang.defaultLanguage, defaultLanguage: previewLang.defaultLanguage, languages: previewLang.languages, map: previewMap } : null),
    [previewLang.locale, previewLang.defaultLanguage, previewLang.languages, previewMap],
  )

  /**
   * Undo and redo, as one pair. On a desktop they sit on the right beside the
   * AI; on a phone they are the middle of the bar, because the middle is the
   * only place on a 390px bar where two buttons can be found without looking.
   * One definition, two homes, so they cannot drift apart.
   */
  const undoRedo = (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            className="wb-depth wb-bar-key wb-bar-key-narrow h-8 w-8 flex items-center justify-center rounded-lg text-white/80 hover:text-white transition-[background-color,box-shadow,color] duration-150 shrink-0"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            aria-label="Undo"
          >
            <Undo2 className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">Undo</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            className="wb-depth wb-bar-key wb-bar-key-narrow h-8 w-8 flex items-center justify-center rounded-lg text-white/80 hover:text-white transition-[background-color,box-shadow,color] duration-150 shrink-0"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            aria-label="Redo"
          >
            <Redo2 className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">Redo</TooltipContent>
      </Tooltip>
    </>
  )

  const canvasBusy = loading || canvasLoading
  /*
    A PRODUCT OPENED FROM THE ADDRESS holds the canvas until its product is
    in (the `canvasLoading` initializer). A product that is not in the list
    (deleted, renamed, a shop with none) never let go of it: the loader
    stayed for good. It lets go by CANVAS_HOLD_CAP_MS whatever happened, and
    shows the product page as it is.
  */
  useEffect(() => {
    if (!canvasLoading || loading) return
    const t = window.setTimeout(() => {
      setCanvasLoading(false)
      reportLoadProblem("editor", "a product opened from the address never arrived")
    }, CANVAS_HOLD_CAP_MS)
    return () => window.clearTimeout(t)
  }, [canvasLoading, loading])
  /*
    AN IMPORTED THEME'S FIRST PAGE IS PART OF THE SAME WAIT. Its canvas is a
    frame that still has the theme's files to read and its page to draw once
    the editor has loaded, and that used to be a second loading screen after
    the first: the squares, then a grey outline of a page, then the page. Now
    the one loader stays over the canvas until the theme's page has painted
    (CompatCanvas, onPainted) and fades straight onto it. Never for longer
    than COMPAT_PAINT_CAP_MS: a theme that never says it has drawn falls back
    to the canvas's own placeholder rather than a loader that stays.
  */
  const [compatPainted, setCompatPainted] = useState(false)
  const onCompatPainted = useCallback(() => setCompatPainted(true), [])
  /* Round 68: an imported theme's library is drawn ahead once the canvas has its page, not beside its first draw (section-library.tsx noteCanvasPainted). */
  useLayoutEffect(() => {
    holdLibraryForCanvas()
    return () => noteCanvasPainted()
  }, [])
  const compatFirstPaint = !compatPainted && !!compatOf(settingsDraft)
  useEffect(() => {
    if (!compatFirstPaint || canvasBusy) return
    const id = window.setTimeout(() => setCompatPainted(true), COMPAT_PAINT_CAP_MS)
    return () => window.clearTimeout(id)
  }, [compatFirstPaint, canvasBusy])
  const canvasLoaderUp = canvasBusy || compatFirstPaint
  /* The canvas shows its page (any theme): what was held for it may run. */
  useEffect(() => {
    if (!loading && !canvasLoaderUp) noteCanvasPainted()
  }, [loading, canvasLoaderUp])
  /*
    THE EDITOR OPENING, TIMED for /admin/performance (lib/perf/mark): from
    the screen opening (the page load, or the tap that opened it) to the
    canvas showing the page, and from the editor's data arriving to that.
    Once per editor.
  */
  const openTimed = useRef<{ dataAt: number | null; done: boolean }>({ dataAt: null, done: false })
  useEffect(() => {
    const t = openTimed.current
    if (t.done) return
    if (!loading && t.dataAt === null) t.dataAt = performance.now()
    if (canvasLoaderUp) return
    t.done = true
    perfStep("/step/editor/open", sinceScreenStart())
    if (t.dataAt !== null) perfStep("/step/editor/canvas", performance.now() - t.dataAt)
  }, [loading, canvasLoaderUp])
  /**
   * See `useDelayedFlag`: a fast load should show nothing at all. Half a
   * second, the wait every other loader in Storelib keeps before it shows
   * (SPINNER_WAIT_MS): only a load that is genuinely slow gets one. Except
   * the editor opening (`loading`), which has nothing else to show: its
   * loader is there from the first frame, on a clean card (round 16).
   */
  const showCanvasLoader = useDelayedFlag(canvasLoaderUp, SPINNER_WAIT_MS) || loading
  /**
   * The loader's surface stays for a beat after the page has arrived, so it
   * can fade over the page rather than vanish from in front of it.
   */
  /*
    THE OPENING IS GIVEN ITS MOMENT (round 23, the owner: "when I'm entering the website builder editor ... the
    animation with just a second ... make it naturally to be like 2 seconds, 3 seconds"). The first open holds the
    loader over the canvas for OPEN_HOLD_MS from the editor's mount, however soon the page is ready: the page is
    laid out and painted under it all the while, so what it fades onto is finished. Only the first open: a page
    switch or a reload of the canvas is never held.
  */
  const [openHold, setOpenHold] = useState(true)
  useEffect(() => {
    const id = window.setTimeout(() => setOpenHold(false), OPEN_HOLD_MS)
    return () => window.clearTimeout(id)
  }, [])
  const canvasCovered = canvasLoaderUp || (openHold && !loadFailed)
  const canvasLoaderLingers = useLinger(canvasCovered, 280)
  /** Light chrome on a phone, wherever the clock can still be read. */
  /**
   * THE BAR IS DARK, EVERYWHERE.
   *
   * It was white for one round, on the argument that the surround has to be
   * the panels' own colour for the corner at the seam to open onto anything
   * that belongs there, and that the bar should match it.
   *
   * Only the first half of that was true. The surround is still white and the
   * corner still opens onto it; the bar is a separate surface ABOVE all of
   * that, with its own edge, and nothing at the seam opens onto it. So it can
   * be what it was: dark, which is what tells you at a glance which part of
   * the window is the product and which part is the page you are building.
   */
  const chromeTone = usePhoneChromeTone(isMobileView)

  /**
   * ===========================================================================
   *  NOTHING KEEPS THE EDITOR DISABLED ONCE YOU ARE BACK IN IT
   * ===========================================================================
   * `leaving` puts two things over the editor: `.wb-editor-leaving`, which is
   * `pointer-events: none` on the whole of it, and `.wb-leaving`, a fixed
   * scrim at z-index 300 with no pointer-events rule at all. Together they
   * are a deliberate, total block — correct for the second and a half between
   * pressing Back and the next page arriving.
   *
   * It was set and never cleared. The only thing that ever un-set it was the
   * component being destroyed, which is fine exactly as long as the
   * navigation happens AND the editor is thrown away. Neither is guaranteed:
   *
   *   - Back out of the page it pushed and the browser may restore this one
   *     from its back/forward cache, with every piece of React state exactly
   *     as it was. `leaving` comes back true, and so does the scrim.
   *   - A push that is cancelled, or refused, or simply slow leaves the
   *     editor sitting under its own blocker with nothing to lift it.
   *
   * Either way the editor is alive, looks nearly normal, and takes no input:
   * the canvas will not scroll and nothing in it can be pressed. That is the
   * freeze that gets reported as "the preview stopped working".
   *
   * Three ways back, because they cover different failures. `pageshow` with
   * `persisted` is the bfcache restore and is the specific one. `popstate` is
   * any in-history return. And the watchdog is the general answer to "the
   * navigation did not happen": a push that works takes this component with
   * it, so still being here after three seconds means it did not, and the
   * blocker has outlived its reason.
   */
  useEffect(() => {
    if (!leaving) return
    const revive = () => {
      setLeaving(false)
      setPendingExit(null)
      /* Still here, so the next way out asks again. */
      leaveAnswered.current = false
      /* And goes again: the screen comes down, a push still waiting on it does not go, and the next press pushes. */
      exitPushed.current = false
      cancelCeiling.current?.()
    }
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) revive()
    }
    window.addEventListener("pageshow", onPageShow)
    window.addEventListener("popstate", revive)
    /**
     * AND IF IT IS STILL HERE LONG AFTER THE PUSH, IT COMES BACK TO LIFE.
     * Loading the address for real is the ceiling's job, counted from the
     * push (leaveFor, lib/website-builder/navigate-ceiling). This watchdog
     * used to do it itself, 3s after the press: the very moment the push
     * started, after the old 3s hold. So a way back that was already on its
     * way was thrown out for a whole page load, unless the router happened to
     * finish within the same few milliseconds: the "random" reload going back
     * to Website (round 23, measured in scripts/nav23-real-router).
     */
    const watchdog = window.setTimeout(revive, exitWatchdogMs(NAVIGATE_CEILING_MS))
    return () => {
      window.removeEventListener("pageshow", onPageShow)
      window.removeEventListener("popstate", revive)
      window.clearTimeout(watchdog)
    }
  }, [leaving])

  /**
   * ===========================================================================
   *  COMING BACK TO THE EDITOR, FROM ANYWHERE
   * ===========================================================================
   * Put the app in the background with the code editor open and a keyboard
   * up, come back a minute later, and the canvas would not scroll. The state
   * that does it is not the editor's: it is whatever inline lock was on the
   * document when the webview was suspended, still there when it is resumed,
   * with the layer that set it long gone.
   *
   * The builder never locks the document inline — `wb-fullscreen` is a class
   * and a stylesheet — so an inline `overflow`, `position` or
   * `pointer-events` on the document at this moment belongs to something that
   * did not clean up after itself. It goes, unless a layer is genuinely open
   * right now and means it.
   *
   * `visibilitychange` is the app returning to the foreground, in the native
   * shell and in a browser tab alike. `pageshow` is the back/forward cache.
   * Both end in a resize when the size changed while it was away, because
   * the canvas measures itself and what it measured before may no longer be
   * true. Only then: every return used to fire one, and every listener on it
   * measured the canvas again on the frames the browser was drawing the
   * whole page back after minutes away, the lag on the way back. The visible
   * viewport counts too (a keyboard up when a phone put the app away is gone
   * when it comes back, the window the same size), and a back/forward
   * restore always resizes.
   */
  useEffect(() => {
    const sizeNow = () => `${window.innerWidth}x${window.innerHeight}:${Math.round(window.visualViewport?.height ?? 0)}:${Math.round(window.visualViewport?.offsetTop ?? 0)}`
    let size = sizeNow()
    const revive = (restored = false) => {
      /* What it was as the page went away is what the return is held against. */
      if (document.visibilityState !== "visible") {
        size = sizeNow()
        return
      }
      /**
       * THE GUARD USED TO TALK ITSELF OUT OF EVER RUNNING ON A PHONE. It
       * skipped whenever it found `[data-mobile-bottom-sheet]`, and the
       * builder's sections sheet is mounted for the whole life of the
       * editor because it has a peek. So on a phone this never ran once.
       * `clearStaleDocumentLocks` asks the narrower question that actually
       * matters: is a layer open that SETS a body lock — which the sheet
       * never does. See lib/website-builder/stuck-layer.ts.
       */
      clearStaleDocumentLocks(document)
      const now = sizeNow()
      if (!restored && now === size) return
      size = now
      window.dispatchEvent(new Event("resize"))
    }
    const onVisible = () => revive()
    const onPageShow = (e: PageTransitionEvent) => revive(e.persisted)
    document.addEventListener("visibilitychange", onVisible)
    window.addEventListener("pageshow", onPageShow)
    return () => {
      document.removeEventListener("visibilitychange", onVisible)
      window.removeEventListener("pageshow", onPageShow)
    }
  }, [])

  /**
   * ===========================================================================
   *  THE CANVAS SCROLLER PUTS ITSELF RIGHT
   * ===========================================================================
   * Every layer that has ever covered the canvas and left it frozen on the
   * way out — the leaving scrim, the code pane, project settings, a keyboard
   * — has been given its own fix, and the report keeps coming back. So the
   * scroller no longer depends on each cause being found: whenever a layer
   * that covered it goes away it is put back into a known-good state, and on
   * a phone it watches for the failure itself and recovers on the very next
   * drag. See lib/website-builder/canvas-scroll.ts for what "known-good"
   * means and why the layer is re-created.
   */
  const reviveCanvas = useCallback(() => {
    /**
     * THE DOCUMENT FIRST, and this is the half that was missing.
     *
     * Both the code editor and project settings are opened from a dropdown
     * menu, and Radix's dismissable layer sets `body { pointer-events: none }`
     * while that menu is open. Mounting a full-screen pane over it tears the
     * menu down mid-close, so the restore can be skipped and the body stays
     * dead to every press. Reviving the SCROLLER cannot help with that: the
     * touches were never reaching it.
     */
    clearStaleDocumentLocks(document)
    const el = document.getElementById("wb-preview-root")
    if (!el) return
    // A wrapper that a script scrolled is an offset no finger can undo.
    resetClippedAncestors(el, (node) => window.getComputedStyle(node as Element))
    reviveScroller(el, (cb) => window.requestAnimationFrame(cb))
    // A keyboard that was up inside the code frame leaves its scroll offset
    // on the webview; nothing the builder owns can scroll it back but this.
    if (window.scrollY !== 0) window.scrollTo(0, 0)
  }, [])

  /**
   * The gentle half of the above: the document unlocked, the window put
   * back, a script-scrolled wrapper put back. It never touches the
   * scroller's own overflow, so it is safe to run near a gesture. The
   * keyboard closing uses this one.
   */
  const settleCanvas = useCallback(() => {
    clearStaleDocumentLocks(document)
    const el = document.getElementById("wb-preview-root")
    if (el) resetClippedAncestors(el, (node) => window.getComputedStyle(node as Element))
    if (window.scrollY !== 0) window.scrollTo(0, 0)
  }, [])

  /**
   * AND THE PRESS THAT FINDS THE PAGE DEAD IS THE PRESS THAT REVIVES IT.
   *
   * With `pointer-events: none` on the body a press hit-tests through to the
   * root element, so it still reaches a listener on the DOCUMENT even though
   * it reaches nothing inside the page. That is the only signal available
   * from inside a frozen page, and it is enough — whatever left the lock
   * there, and whether or not this file ever learns what did.
   */
  useEffect(() => watchForStuckLayer(document, (cleared) => {
    /*
      Only when what was cleared moved the layout (round 34). A dialog that
      closed after another can leave `overscroll-behavior` on html and body
      (components/ui/dialog.tsx puts back what it found, which was the other
      one's); clearing that moves nothing, and the resize told every listener
      to measure the page again: 190ms on the first press into a 44 section
      page (scripts/check-editor-sections.mjs, select).
    */
    if (cleared.some((what) => !/overscroll-behavior|touch-action/.test(what))) window.dispatchEvent(new Event("resize"))
  }), [])

  /**
   * WHAT A GESTURE HELD IS LET GO ONCE THE FINGER LIFTS (round 1026). A
   * sheet's frozen list, the canvas held for a menu no drawer counts any
   * more, a page lock with nothing open: after the last finger of every
   * gesture and when the app comes back into view, a frame after the
   * listeners that end gestures properly. See lib/website-builder/touch-heal.ts.
   */
  useEffect(() => {
    let down = 0
    const count = (e: TouchEvent) => { down = e.touches.length }
    window.addEventListener("touchstart", count, { capture: true, passive: true })
    window.addEventListener("touchend", count, { capture: true, passive: true })
    window.addEventListener("touchcancel", count, { capture: true, passive: true })
    const stop = watchTouchLeftovers(window, document, () => {
      healTouchLeftovers({
        frozen: () => Array.from(document.querySelectorAll<HTMLElement>(`[${FROZEN_ATTRIBUTE}]`)),
        touchesDown: () => down,
        releaseCanvas: () => {
          const el = document.getElementById("wb-preview-root")
          return el ? releaseStrayDrawerHold(el, lockHolders(el)) : false
        },
        releaseDocument: () => clearStaleDocumentLocks(document),
      })
    }, (cb) => { window.requestAnimationFrame(() => cb()) })
    return () => {
      stop()
      window.removeEventListener("touchstart", count, { capture: true })
      window.removeEventListener("touchend", count, { capture: true })
      window.removeEventListener("touchcancel", count, { capture: true })
    }
  }, [])

  // Coming back from the code pane or from project settings.
  const coveredRef = useRef(false)
  useEffect(() => {
    const covered = previewMode === "code" || projectSettingsOpen
    const wasCovered = coveredRef.current
    coveredRef.current = covered
    if (wasCovered && !covered) {
      /**
       * On a desktop the canvas card faded to nothing under the pane, and
       * WebKit can drop a scroller's layer after that, so the full revive
       * with its overflow toggle is right there. On a phone the card never
       * faded, and the toggle is the one thing that must not run: a person
       * coming back from the code editor scrolls within the second, and an
       * overflow toggle landing inside that gesture kills the native scroll
       * it lands in. The phone gets the gentle settle: document unlocked,
       * window put back, and nothing done to the scroller itself.
       */
      const back = isMobileView ? settleCanvas : reviveCanvas
      // After the pane's own close transition, and once more for a keyboard
      // that was still on its way down.
      const a = window.setTimeout(back, 340)
      const b = window.setTimeout(back, 900)
      return () => { window.clearTimeout(a); window.clearTimeout(b) }
    }
  }, [previewMode, projectSettingsOpen, isMobileView, reviveCanvas, settleCanvas])

  /**
   * ===================================================================
   *  NO WATCHDOG ON THE CANVAS. IT WAS THE FREEZE.
   * ===================================================================
   * For one week a listener here judged a drag "dead" when the canvas had
   * not moved after 24px of finger travel, and revived the scroller on the
   * spot by toggling its overflow. On iOS the native scroll runs on another
   * thread and the page's scroll position lags the finger by a few frames,
   * so a flick reaches 24px before the position has moved. The revive then
   * tore down the scroller's native scrolling node in the middle of the
   * gesture, which killed the scroll that had just begun, and did it again
   * on the next drag, and the next. Reports from the phone described it
   * exactly: touches reaching the scroller, scripts able to move it,
   * nothing cancelling the gesture, no native scroll ever beginning, a
   * fresh element as dead as the old one. That was the code judging a
   * healthy scroll dead and then making it so.
   *
   * Scrolling worked before that listener and it works without it. The two
   * repairs that stay run on discrete events, never during a gesture:
   * coming back from the code pane or project settings (above), and the
   * keyboard closing (below), which only unlocks the document and puts the
   * window back.
   */

  /**
   * AND THE KEYBOARD, which was the layer nobody had named.
   *
   * Focus a field in the sidebar sheet, the assistant, or a section's own
   * form and iOS scrolls the WINDOW to lift it above the keyboard, locked
   * document or not, then leaves it there when the keyboard goes. The fixed
   * surface is offset from the viewport, the scroller half off screen, and
   * the next touch moves nothing. The two revives above only ran when the
   * code pane or project settings closed; a keyboard closing did the same
   * damage with no handler. Twice, staggered: once as it goes, once after
   * the keyboard animation has finished putting the viewport back.
   */
  /* Each at the start of a frame: it reads where the boxes are, and read from a timer in the middle of a sheet's slide that laid the whole page out a second time in that frame (150ms at a quarter speed, scripts/check-ask-sheet-r18.mjs). */
  useEffect(() => {
    const soon = () => requestAnimationFrame(settleCanvas)
    return watchKeyboard(window, document, () => {
      soon()
      window.setTimeout(soon, 420)
    })
  }, [settleCanvas])

  /** What leaving would cost right now, if anything. */
  const leaveReason: LeaveReason = {
    draft: isDirty,
    code: codeDirty,
    busy: saving || publishing,
  }

  /**
   * One door out, used by both exits. Asks only when there is something to
   * lose; otherwise it goes, which is what somebody pressing Back meant.
   */
  /**
   * =====================================================================
   *  THE CODE EDITOR IS A PAGE ON A PHONE, WITH ITS OWN ADDRESS
   * =====================================================================
   * On a desktop it opens over the canvas and closes back onto it. On a
   * phone that pane was a fixed, full-screen iframe layer, and coming back
   * from it was the one thing that reliably left the canvas deaf. So on a
   * phone it is not a layer at all: it is the code editor's own route,
   * reached by navigation and left by navigation, and the builder mounts
   * fresh on the way back with nothing left over from the pane. The draft
   * is saved before leaving when there is anything to save, and if that
   * save fails the person stays here with the error, rather than losing
   * their work to a page change.
   */
  const openCode = async (path?: string | null, opts: { at?: "top" | "schema"; sectionId?: string } = {}) => {
    if (path) {
      setCodeFilePath(path)
      setCodeFileAt((prev) => ({ at: opts.at ?? "top", n: prev.n + 1 }))
    }
    if (!isMobileView) {
      setPreviewMode("code")
      setMobileSidebarOpen(false)
      /* Ask Storelib's pill folds away by itself while the code is showing, and comes back after. */
      return
    }
    if (isDirty && !saving && !publishing) {
      const ok = await saveDraft({ quiet: true })
      if (!ok) return
    }
    const q = new URLSearchParams({ back: "editor" })
    if (path) q.set("path", path)
    if (path && opts.at === "schema") q.set("at", "schema")
    /* Back from the code comes back to this section, on this page (the editor reads `section` once it has loaded). */
    if (opts.sectionId) q.set("section", opts.sectionId)
    const preview = new URL(window.location.href).searchParams.get("previewPath")
    if (preview) q.set("previewPath", preview)
    // NOT `setLeaving(true)`: that is the "Going back" screen, for leaving the
    // builder. Opening the code editor is going forward, and the code page
    // says it is loading in its own words when it arrives.
    router.push(`/website-builder/code/${installId}?${q.toString()}`)
  }

  /**
   * EVERY WAY OUT GOES THROUGH HERE, AND EVERY WAY OUT ENDS.
   *
   * The soft navigation first: instant when the route is warm, and it keeps
   * the app's state. If this page is still here when the ceiling is reached,
   * the address is loaded for real. See navigate-ceiling.ts for why, and the
   * prefetch below for why the ceiling is rarely reached.
   */
  const cancelCeiling = useRef<(() => void) | null>(null)
  const leaveFor = useCallback((href: string) => {
    if (exitPushed.current) return
    exitPushed.current = true
    /*
      GOING BACK IS SAID IN THE CANVAS, AND THE EDITOR STAYS AROUND IT.
      The screen goes up over the canvas on the press (the Going back loader
      below, in the canvas loader's look) and stays EXIT_MIN_MS, the owner's
      three seconds (lib/website-builder/exit-hold.ts). The bar and the
      sidebar stay as they are; nothing covers the window, so there is no
      white sheet over everything to come and go. The push goes when the
      minimum is over, to a route warmed now and before, and the page that
      arrives replaces the editor in one commit.
    */
    leavingHref.current = href
    setLeaving(true)
    cancelCeiling.current?.()
    try {
      router.prefetch(href)
    } catch {
      /* A router that will not prefetch still navigates. */
    }
    /* The ceiling starts from the push, so a slow route is loaded for real NAVIGATE_CEILING_MS after it, not after the press. */
    const start = window.setTimeout(() => {
      cancelCeiling.current = navigateWithCeiling(
        () => router.push(href),
        () => window.location.assign(href),
        (cb, ms) => window.setTimeout(cb, ms),
        (id) => window.clearTimeout(id),
      )
    }, EXIT_MIN_MS)
    cancelCeiling.current = () => window.clearTimeout(start)
  }, [router])
  // Navigating unmounts this page, and that cancels the fallback: a hard load
  // happens only when the soft one did not.
  useEffect(() => () => {
    cancelCeiling.current?.()
  }, [])

  /**
   * The two addresses out of here, warmed while nothing else is happening, so
   * the way back is a repaint rather than a round trip.
   */
  useEffect(() => {
    const warm = () => {
      try {
        router.prefetch("/app/website-builder")
        router.prefetch("/app")
      } catch {
        // A router that will not prefetch still navigates; this is only a head start.
      }
    }
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }
    if (typeof w.requestIdleCallback === "function") {
      const id = w.requestIdleCallback(warm, { timeout: 4000 })
      return () => (w as unknown as { cancelIdleCallback?: (h: number) => void }).cancelIdleCallback?.(id)
    }
    const id = window.setTimeout(warm, 1500)
    return () => window.clearTimeout(id)
  }, [router])

  const requestExit = useCallback(
    (href: string) => {
      if (hasSomethingToLose({ draft: isDirty, code: codeDirty, busy: saving || publishing })) {
        setPendingExit(href)
        return
      }
      leaveFor(href)
    },
    [isDirty, codeDirty, saving, publishing, leaveFor],
  )

  /**
   * ===========================================================================
   *  THE BROWSER'S BACK, AND A PHONE'S, ASK TOO
   * ===========================================================================
   * Back in the bar went through `requestExit`; the browser's Back, Android's
   * back button and an iOS edge swipe did not, and took unsaved edits with
   * them. A history entry for the same address is put on top while there is
   * something to lose. Back then lands on the entry under it, which is still
   * this editor, and the question is asked there: Cancel puts the entry back,
   * Save and Discard go on back. With nothing to lose the press carries on at
   * once, so one press of Back is still one press.
   *
   * The entry carries the router's own state, so Next lets the push through
   * and does nothing with it (the reason components/onepage/onepage-editor.tsx
   * replaces state the same way).
   */
  const BACK_EXIT = "__back__"
  const loseNow = hasSomethingToLose({ draft: isDirty, code: codeDirty, busy: saving || publishing })
  const loseRef = useRef(loseNow)
  loseRef.current = loseNow
  const guardArmed = useRef(false)
  const goingBack = useRef(false)
  const armBackGuard = useCallback(() => {
    if (guardArmed.current || typeof window === "undefined") return
    try {
      const state = (window.history.state ?? {}) as Record<string, unknown>
      window.history.pushState({ ...state, wbLeaveGuard: true }, "", window.location.href)
      guardArmed.current = true
    } catch {
      /* A history that refuses the entry: Back is then the browser's alone, and beforeunload still asks. */
    }
  }, [])
  /* In a quiet moment, not in the frame the first edit lands: the entry copies the router's whole state, a 97ms task at a quarter speed in the frame a section Storelib AI wrote was put on the page (scripts/check-wb-write-r16.mjs). */
  useEffect(() => {
    if (!loseNow || guardArmed.current) return
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void }
    if (!w.requestIdleCallback) {
      armBackGuard()
      return
    }
    const id = w.requestIdleCallback(armBackGuard, { timeout: 1000 })
    return () => w.cancelIdleCallback?.(id)
  }, [loseNow, armBackGuard])
  /* Arrived back ON a guard entry (back from the code editor on a phone): it is this editor's, and armed. */
  useEffect(() => {
    if ((window.history.state as { wbLeaveGuard?: boolean } | null)?.wbLeaveGuard) guardArmed.current = true
  }, [])
  const goBackForReal = useCallback(() => {
    goingBack.current = true
    leaveAnswered.current = true
    /* The Going back screen goes up with leaveFor, once the browser has stepped off the guard entry. */
    backThen(() => leaveFor("/app/website-builder"))
  }, [leaveFor])
  /** Website settings' Back, when the Website page sent the creator here for it: back to that page. */
  const leaveSettingsForWebsite = useCallback(() => {
    if (hasSomethingToLose({ draft: isDirty, code: codeDirty, busy: saving || publishing })) {
      /* Something to keep first: the builder's own question, over the builder. */
      setSettingsFromWebsite(false)
      setProjectSettingsOpen(false)
      setPreviewMode("preview")
      requestExit("/app/website-builder")
      return
    }
    goingBack.current = true
    leaveAnswered.current = true
    /* A leave guard left on top from an earlier edit is this editor's own entry: back over it too. */
    const steps = guardArmed.current ? 2 : 1
    guardArmed.current = false
    backThen(() => leaveFor("/app/website-builder"), undefined, steps)
  }, [isDirty, codeDirty, saving, publishing, requestExit, leaveFor])
  useEffect(() => {
    const onPop = () => {
      /*
        THE BROWSER'S BACK, OR A PHONE'S, WITH NOTHING TO LOSE. Next takes it
        straight to the page before, and the editor is already on its way
        out: there is no canvas left to say Going back in, and nothing is
        laid over the page that arrives (it was a white sheet over the whole
        window). Only when it leaves the builder: the code editor's own route
        is part of it.
      */
      if (!guardArmed.current && !goingBack.current && !leavingRef.current && !window.location.pathname.startsWith("/website-builder/")) return
      if (!guardArmed.current || goingBack.current) return
      /* Forward onto the guard again: nothing has been left. */
      if ((window.history.state as { wbLeaveGuard?: boolean } | null)?.wbLeaveGuard) return
      guardArmed.current = false
      if (!loseRef.current) {
        goBackForReal()
        return
      }
      setPendingExit(BACK_EXIT)
    }
    /* Brought back from the back/forward cache: the editor is in use again, and its next Back is asked about again. */
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return
      goingBack.current = false
      leaveAnswered.current = false
      if (loseRef.current) armBackGuard()
    }
    window.addEventListener("popstate", onPop)
    window.addEventListener("pageshow", onShow)
    return () => {
      window.removeEventListener("popstate", onPop)
      window.removeEventListener("pageshow", onShow)
    }
  }, [goBackForReal, armBackGuard])

  /**
   * AND A LINK IN THE BUILDER'S OWN PANELS. The bar's Back and the actions
   * menu go through `requestExit`, and so does Website settings; a plain link
   * somewhere in a panel (a control's "Manage" link to another part of the
   * app) did not, and was a full page load past the question. Same-origin
   * links that leave the editor are sent through the same door. The canvas
   * is not touched: it has its own rules for links (lib/website-builder/
   * canvas-intercept.ts).
   */
  const requestExitRef = useRef(requestExit)
  requestExitRef.current = requestExit
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return
      if (a.closest("#wb-preview-root")) return
      let url: URL
      try {
        url = new URL(a.href, window.location.href)
      } catch {
        return
      }
      if (url.origin !== window.location.origin) return
      if (url.pathname.startsWith("/website-builder/")) return
      e.preventDefault()
      requestExitRef.current(url.pathname + url.search + url.hash)
    }
    /* Capture, so it is ahead of a Next <Link>, which stands down for a click already prevented. */
    document.addEventListener("click", onClick, true)
    return () => document.removeEventListener("click", onClick, true)
  }, [])

  /** Save, from the leave dialog: the draft is written and then the page goes where it was going. */
  const saveThenLeave = async (): Promise<boolean> => {
    /* Save, pressed on the way out, keeps this editor's version. */
    const ok = await saveDraft({ quiet: true, keepMine: true })
    if (!ok) return false
    const href = pendingExit
    setPendingExit(null)
    if (href === BACK_EXIT) goBackForReal()
    else if (href) {
      leaveAnswered.current = true
      leaveFor(href)
    }
    return true
  }

  /**
   * ===========================================================================
   *  THE ACTIONS MENU, BUILT ONLY WHEN WHAT IT SAYS CHANGES
   * ===========================================================================
   * Its rows were an array literal in the bar, so every render of this
   * editor (an autosave, a poll, a keystroke in a field) handed the menu a
   * new list and a new trigger, and an open phone sheet redrew its rows
   * underneath a finger that was dragging it. The rows depend on five facts;
   * the functions they call are read at the moment of the press, through a
   * ref, so they can be as new as they like without the list changing.
   */
  const calls = {
    openCode,
    setPreviewMode,
    openThemeSettings: () => {
      setSidebarMode("settings")
      setPageBrowserOpen(false)
      setSelectedPanel({ type: "theme_settings" })
      if (isMobileView) setMobileSidebarOpen(true)
    },
    openSettings: () => {
      setPreviewMode("settings")
      setProjectSettingsOpen(true)
      setMobileSidebarOpen(false)
      if (isMobileView) setAiOpen(false)
    },
    openConnections,
    openConnection,
    openGitHub,
    handleUndo,
    handleRedo,
    requestExit,
    openRedesign: () => {
      setRedesignScope("changes")
      setPendingAction({ kind: "redesign" })
    },
  }
  const actionCalls = useRef(calls)
  actionCalls.current = calls
  const inCode = previewMode === "code"
  const siteLive = install?.status === "published"
  const actionItems = useMemo<ActionMenuItem[]>(() => {
    return [
      {
        label: inCode ? "Back to preview" : "View code",
        icon: <Code2 className="h-4 w-4" />,
        onClick: () => {
          if (inCode) actionCalls.current.setPreviewMode("preview")
          else void actionCalls.current.openCode()
        },
      },
      {
        label: "Theme settings",
        icon: <Settings className="h-4 w-4" />,
        onClick: () => actionCalls.current.openThemeSettings(),
      },
      {
        // The desktop pill has a Website Settings segment. A phone has
        // no pill, so this is the phone's way in; on a desktop it is
        // the same page from a second door.
        label: "Website settings",
        icon: <SlidersHorizontal className="h-4 w-4" />,
        onClick: () => actionCalls.current.openSettings(),
      },
      /*
        TWO WAYS TO CONNECT, NOT FOUR: GitHub (with its repository when it
        is linked, so the state is right there) and your own AI key. Claude
        Code and Codex are one fold away inside Connections.
      */
      /* Redesign with AI (round M): a whole-site agent job on this website, with a backup first and an Undo. Only where the agent is on for this account. */
      ...(agentOn && !teamMember
        ? [{
            label: "Redesign with AI",
            icon: <Wand2 className="h-4 w-4" />,
            onClick: () => actionCalls.current.openRedesign(),
            separatorBefore: true,
          }]
        : []),
      /* The store owner's alone (round 42): not in a team member's menu. */
      ...(teamMember ? [] : [
        {
          label: githubRepo ? "GitHub" : "Connect GitHub",
          hint: githubRepo ?? "Recommended",
          icon: <ConnectionMarkIcon kind="github" className="h-4 w-4" />,
          onClick: () => actionCalls.current.openGitHub(),
        },
        {
          label: "Your own AI",
          hint: "Claude or OpenAI key",
          icon: <KeyRound className="h-4 w-4" />,
          onClick: () => actionCalls.current.openConnections(),
        },
      ]),
      {
        label: "Undo",
        icon: <Undo2 className="h-4 w-4" />,
        onClick: () => actionCalls.current.handleUndo(),
        separatorBefore: true,
      },
      {
        label: "Redo",
        icon: <Redo2 className="h-4 w-4" />,
        onClick: () => actionCalls.current.handleRedo(),
      },
      ...(websiteUrl
        ? [siteLive
            ? {
                label: "View live site",
                icon: <ExternalLink className="h-4 w-4" />,
                href: ownOpen(websiteUrl),
                target: "_blank" as const,
                separatorBefore: true,
              }
            : {
                /* Not published yet: its preview, with the drafts, in a new tab (lib/website-builder/open-preview). */
                label: "View preview",
                icon: <Eye className="h-4 w-4" />,
                onClick: () => void openInstallPreview(installId, websiteUrl).then((err) => { if (err) toast.error(err) }),
                separatorBefore: true,
              }]
        : []),
      {
        label: "Back to Dashboard",
        icon: <ArrowLeft className="h-4 w-4" />,
        onClick: () => actionCalls.current.requestExit("/app"),
        separatorBefore: !websiteUrl,
      },
    ]
  }, [inCode, githubRepo, websiteUrl, siteLive, installId, teamMember, agentOn])
  /**
   * The three dots. 32px drawn, and on a phone a 44px press area around it
   * (an invisible band, so the bar does not move). It presses in the way the
   * bar's other buttons do: a step smaller, on `scale`, which is what the
   * transition names.
   */
  const actionsTrigger = useMemo(
    () => (
      <button
        type="button"
        className="wb-depth wb-bar-key relative h-8 w-8 flex items-center justify-center rounded-lg text-[var(--wb-chrome-fg-2)] hover:text-[var(--wb-chrome-fg)] transition-[background-color,box-shadow,color] duration-150 shrink-0 [-webkit-tap-highlight-color:transparent]"
        title="Theme options"
        aria-label="Actions"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
    ),
    [],
  )

  /*
    ASK STORELIB'S CALLBACKS, STABLE. The chat is memoised, so it renders
    when what it is given changes and not on every edit the editor makes;
    an arrow written inline here would be a new prop every render and undo
    that. `openCode` is a plain function of this render, reached through a
    ref for the same reason.
  */
  const openCodeRef = useRef(openCode)
  openCodeRef.current = openCode
  const closeAiSheet = useCallback(() => setAiOpen(false), [])
  /** Closed with its X on a computer: the pill goes, and stays gone until the bar's Ask AI. */
  const closeAiDock = useCallback(() => {
    setAiOpen(false)
    rememberAskDockClosed(true)
  }, [])
  /*
    THE ASSISTANT BUILT ANOTHER PAGE (build_page): it is a draft on the server, so the site has unpublished changes and the
    page belongs in the list. Its sections load from the server when it is opened, as every page's do.
  */
  const aiPageWritten = useCallback((key: string, title: string) => {
    setUnpublished(true)
    forgetPage(key)
    if (key === "home" || key in PAGE_META) return
    setCustomPages((prev) => (prev.some((p) => p.key === key) ? prev : [...prev, { id: key, name: title || pageTitleFromKey(key), key: key as PageKey }]))
  }, [forgetPage])
  const reloadAiSources = useCallback(async () => {
    const files = await retrying(async () => {
      const next = await loadStorelibSources({ hold: true })
      if (!next) throw new Error("Could not refresh the AI's theme changes")
      return next
    }, [800, 2000]).catch((error) => { reportLoadProblem("editor", error); return null })
    if (!files) return
    await whenCanvasRests()
    startTransition(() => {
      setStorelibSources(files)
      setThemeSchemaText(heldSchema.current)
      /* Drop the copy read when the editor opened. Without this, the canvas asks again and is handed that copy, so a run's files show only after a full refresh. */
      compatFilesChanged(installId)
      /* An imported theme draws from its own files and its panel is made from its schema: both read again after a run that wrote code. */
      if (compatInstall) {
        setCompatFilesVersion((n) => n + 1)
        setCompatPanelVersion((n) => n + 1)
        setReplaceDocument((n) => n + 1)
      }
    })
  }, [loadStorelibSources, compatInstall, installId])
  /**
   * A SECTION FILE THE RUN HAS JUST WRITTEN, drawn now. It was compiled and
   * drawn on the server before it was sent, and it is saved when the run
   * ends; `reloadAiSources` then reads back what was stored. Only the one
   * file changes, so every other section keeps its compiled copy and the
   * canvas updates in place, with no reload and no flash.
   */
  const pendingAiSources = useRef<Record<string, string>>({})
  const aiSourceFlush = useRef<Promise<void> | null>(null)
  const aiSourceWritten = useCallback((path: string, source: string) => {
    /* Round 69: the text before the run's first write of this file, for Discard (undoAiRun). */
    const run = aiRunNow.current ? aiRuns.current.get(aiRunNow.current) : undefined
    if (run && !(path in run.files)) run.files[path] = pendingAiSources.current[path] ?? storelibSourcesRef.current[path] ?? null
    pendingAiSources.current[path] = source
    if (aiSourceFlush.current) return
    // A streamed run may write several files before the next frame. Fold
    // them, and never compile a section while the canvas is being scrolled.
    aiSourceFlush.current = whenCanvasRests().then(() => {
      const patch = pendingAiSources.current
      pendingAiSources.current = {}
      aiSourceFlush.current = null
      startTransition(() => {
        setStorelibSources((previous) => {
          const changed = Object.entries(patch).some(([key, text]) => previous[key] !== text)
          return changed ? { ...previous, ...patch } : previous
        })
        const imported = Object.fromEntries(Object.entries(patch).filter(([key]) => key.startsWith("shopify/")))
        if (Object.keys(imported).length) {
          if (!patchCompatFiles(installId, imported)) compatFilesChanged(installId)
          setCompatFilesVersion((n) => n + 1)
        }
      })
    })
  }, [installId])
  /**
   * WHAT STORELIB AI IS WORKING ON, AND WHAT IT JUST CHANGED: a faint sheen
   * over the first while the run works, a violet ring that fades once over
   * the second (components/website-builder/editor/ai-working-overlay.tsx).
   * When the run ends the first section it changed is brought into view if
   * it is not on screen, smoothly, by the same reveal Add section uses.
   */
  const [aiWorkingIds, setAiWorkingIds] = useState<string[]>([])
  const [aiSettledIds, setAiSettledIds] = useState<string[]>([])
  /* What the run is about ("Editing Pricing", "New section: Hero with flag"), shown on the section it marks. */
  const [aiWorkingLabel, setAiWorkingLabel] = useState<string | undefined>(undefined)
  const aiWorkingChange = useCallback((ids: string[], label?: string) => {
    setAiWorkingIds((was) => (was.length === ids.length && was.every((id, i) => id === ids[i]) ? was : ids))
    setAiWorkingLabel(ids.length ? label : undefined)
  }, [])
  /*
    ROUND 84: THE SECTION BEING CHANGED IS WHERE IT CAN BE WATCHED. When a run first marks a section, and that section
    is off screen or behind the Ask card, the canvas glides once so it sits at the top, clear of the card. Once a run,
    never after the person has scrolled the canvas themselves, and not at all for a section already there.
  */
  const revealedForRun = useRef(0)
  useEffect(() => {
    if (aiWorkingIds.length === 0 || revealedForRun.current === aiRunStartedAt.current) return
    revealedForRun.current = aiRunStartedAt.current
    revealSection(aiWorkingIds[0], true, undefined, aiRunStartedAt.current, true)
  }, [aiWorkingIds, revealSection])
  const aiRunFinished = useCallback(
    (ids: string[]) => {
      /* Whatever it streamed that is still waiting is taken in now, before its one undo step closes. */
      aiOps.flush()
      /* The run is over: its one undo step is complete, and the next change is a step of its own (lib/website-builder/undo-run.ts). */
      undoRun.release()
      /* A section placed this moment is on the page from the next render: looked for again a frame later. */
      const settle = (again: boolean) => {
        const order = sectionsRef.current.map((s) => s.id)
        const onPage = ids.filter((id) => order.includes(id)).sort((a, b) => order.indexOf(a) - order.indexOf(b))
        if (onPage.length === 0) {
          if (again) requestAnimationFrame(() => requestAnimationFrame(() => settle(false)))
          return
        }
        setAiSettledIds(onPage)
        /* Not if the person scrolled the canvas while it worked: the page stays where they took it. */
        revealSection(onPage[0], true, undefined, aiRunStartedAt.current, true)
      }
      settle(true)
    },
    [revealSection, undoRun, aiOps],
  )
  /*
    START WITH AI: the server's build, replayed onto this canvas as it lands (lib/website-builder/ai-site/use-generation.ts).
    The same path as a chat run: one undo step (startAiRun before the first operation, aiRunFinished at the end), each
    operation through the burst queue and applyAiOp, so it is unsaved, saved by autosave and editable at once; pages it
    made appear in the page switcher.
  */
  const [genDismissed, setGenDismissed] = useState(false)
  /*
    THE SITE'S OWN SECTIONS, READ BEFORE THEY ARE PLACED (round AP). A generation now codes its own header, footer and
    sections (lib/website-builder/ai-site/code.ts). Their files are read here and committed before the operations that
    place them are replayed, so the canvas draws each one as it lands instead of an empty slot until a reload. Never
    waits more than a few seconds: the operation carries the built section either way.
  */
  const sourcesLanded = useRef<(() => void)[]>([])
  useEffect(() => {
    const waiting = sourcesLanded.current.splice(0)
    for (const done of waiting) done()
  }, [storelibSources])
  const generationFiles = useCallback(async (paths: string[]) => {
    if (paths.every((p) => p in storelibSourcesRef.current)) return
    const files = await loadStorelibSources({ hold: true })
    if (!files || sameFiles(storelibSourcesRef.current, files)) return
    await new Promise<void>((resolve) => {
      const timer = window.setTimeout(resolve, 4_000)
      sourcesLanded.current.push(() => {
        window.clearTimeout(timer)
        resolve()
      })
      setStorelibSources(files)
      setThemeSchemaText(heldSchema.current)
    })
  }, [loadStorelibSources])
  /*
    AN AGENT BUILD (round L) writes the drafts itself, so the canvas reads them again when its events say files, pages or
    colours changed, and once when it ends. What the creator is editing wins: with unsaved changes only the section files
    are read, the open page waits for the next quiet moment.

    ROUND N (N1, "I cannot see it"). This read at most every 8 s, and only the page that was open, so the agent's work
    showed in bursts, and a page it wrote other than home never showed at all. Now:
      • debounced, not throttled: read LIVE_QUIET_MS after the last change, never later than LIVE_MAX_WAIT_MS after the
        first (lib/website-builder/ai-site/live-build.ts liveRefreshDelay), one read at a time, a change during a read
        reads again after it;
      • the section files first, then the page, so a section the agent placed is drawn with its own file, never empty;
      • the page the agent is on is followed (followPage) until the person picks a page themselves;
      • the sections that arrived are marked (the settle ring), the newest glides in and is brought into view, unless the
        person scrolled the canvas since the build opened.
    Read quietly (loadData quiet: only the sections that differ are new objects), so the canvas never flashes.
  */
  const agentRefresh = useRef<{ timer: ReturnType<typeof setTimeout> | null; firstAt: number; lastAt: number; events: AgentEvent[]; running: boolean; again: boolean; finished: boolean }>({ timer: null, firstAt: 0, lastAt: 0, events: [], running: false, again: false, finished: false })
  /* What was on the page before a read of the agent's drafts: the sections after it that are new arrive (the effect below). */
  const agentArrival = useRef<{ before: string[]; reveal: boolean; at: number } | null>(null)
  /* Round 84: the build has ended and its last read (which opens Home) has not landed yet. The footer keeps its room until it has. */
  const [buildSettling, setBuildSettling] = useState(false)
  const agentDraftsChanged = useCallback((finished: boolean, events: AgentEvent[] = []) => {
    const box = agentRefresh.current
    const read = async () => {
      box.timer = null
      if (box.running) {
        box.again = true
        return
      }
      box.running = true
      const taken = box.events
      box.events = []
      box.firstAt = 0
      /*
        ROUND 84: THE BUILD ENDS ON THE HOME PAGE. The canvas follows the agent from page to page, so a build used to
        end wherever the agent wrote last (About, Contact) and "Your website is ready" sat over a page that is not the
        website's front. While it is still following (the person has not picked a page themselves), the last read
        opens Home.
      */
      const ended = box.finished
      box.finished = false
      try {
        forgetPage()
        await reloadAiSources()
        const target = followAgent.current ? (ended ? "home" : followPage(taken)) : null
        const calm = !isDirtyRef.current && !savingRef.current
        if (target && target !== currentPageRef.current && calm) {
          agentArrival.current = { before: [], reveal: false, at: Date.now() }
          followingNow.current = true
          try {
            await handlePageChangeRef.current(target as PageKey)
          } finally {
            followingNow.current = false
          }
        } else if (calm) {
          agentArrival.current = { before: sectionsRef.current.map((x) => x.id), reveal: true, at: Date.now() }
          await loadData({ quiet: true })
        }
      } finally {
        box.running = false
        /* Let go a moment after Home is asked for: the page is put in one frame once it is drawn (canvas-still), which is after this read returns. */
        if (ended) window.setTimeout(() => setBuildSettling(false), 1_500)
        if (box.again) {
          box.again = false
          void read()
        }
      }
    }
    box.events.push(...events)
    const now = Date.now()
    if (!box.firstAt) box.firstAt = now
    box.lastAt = now
    if (box.timer) clearTimeout(box.timer)
    if (finished) {
      box.finished = true
      setBuildSettling(true)
      void read()
      return
    }
    box.timer = setTimeout(() => void read(), liveRefreshDelay({ now, firstAt: box.firstAt, lastAt: box.lastAt }))
  }, [forgetPage, reloadAiSources, loadData])
  useEffect(() => () => { if (agentRefresh.current.timer) clearTimeout(agentRefresh.current.timer) }, [])
  /* The sections a read of the agent's drafts brought: ringed as they settle, the newest arriving and brought into view. */
  useEffect(() => {
    const plan = agentArrival.current
    if (!plan) return
    /* The read has not landed yet (the page is as it was): wait for it, but never mark a change long after the read. */
    if (Date.now() - plan.at > 6_000) {
      agentArrival.current = null
      return
    }
    if (sections.length === plan.before.length && sections.every((x, i) => x.id === plan.before[i])) return
    const fresh = arrivedIds(plan.before, sections)
    agentArrival.current = null
    if (!fresh.length) return
    setAiSettledIds(fresh)
    if (!plan.reveal) return
    const newest = fresh[fresh.length - 1]
    setArrivedId(newest)
    revealSection(newest, true, undefined, buildOpenedAt.current)
  }, [sections, revealSection])
  const generation = useSiteGeneration({
    onFiles: generationFiles,
    installId,
    source: teamMember ? null : genSource,
    ready: !loading && !loadFailed,
    page: currentPage,
    onStart: () => {
      /* The build has the description now: this tab stops keeping it, so a reload never starts a second build. */
      try {
        clearStartPrompt(window.sessionStorage, installId)
      } catch {
        /* storage refused: nothing kept */
      }
      startAiRun()
    },
    onOp: queueAiOp,
    onFinish: () => aiRunFinished([]),
    onPages: (pages) => pages.forEach((p) => p.key !== "home" && aiPageWritten(p.key, p.title)),
    onAgentChange: (finished, events) => agentDraftsChanged(finished, events),
    onJobChange: (jobId) => {
      try {
        rememberJob(window.sessionStorage, installId, jobId)
      } catch {
        /* this tab only */
      }
    },
    /* Round AQ: an inline build's checkpoint, kept in this tab so a reload carries the build on; null once it is done. */
    onCheckpoint: (checkpoint) => {
      if (genSource?.kind !== "inline") return
      try {
        if (checkpoint) saveInlineBuild(window.sessionStorage, installId, { prompt: genSource.prompt, checkpoint })
        else clearInlineBuild(window.sessionStorage, installId)
      } catch {
        /* storage refused: a reload starts nothing, as before */
      }
    },
    /*
      UNDO THIS AI JOB (round M): the server put the backup back as the draft and removed the pages and files the AI
      added. As after a restore in Backups, every state the editor holds is stale, and a reload is the honest way to
      pick all of it up; what was done is said once it is back.
    */
    onUndone: (answer) => {
      const kept = answer.kept.length
      const words = kept
        ? `AI changes undone. ${kept === 1 ? "One page or file you added since stays" : `${kept} pages or files you added since stay`}: remove ${kept === 1 ? "it" : "them"} in Backups if you want.`
        : "AI changes undone. Your website is back as it was before."
      try {
        rememberJob(window.sessionStorage, installId, null)
        window.sessionStorage.setItem(`storelib:ai-undone:${installId}`, words)
      } catch {
        /* nothing kept: the reload says nothing */
      }
      leaveAnswered.current = true
      window.location.reload()
    },
  })
  /* Undo this AI job: what is unsaved is saved first and autosave waits, as before a restore, so the safety copy has it and nothing lands on the restored draft. */
  const undoAiJob = async () => {
    restoreHold.current = true
    if (isDirty && !(await saveDraft({ quiet: true }))) {
      restoreHold.current = false
      toast.error("Your edits are not saved yet. Try again.")
      return
    }
    const ok = await generation.agent.undo()
    if (!ok) restoreHold.current = false
  }
  const genPhase = generation.view ? generationPhase(generation.view) : null
  /* Finished: this tab stops remembering the job; the panel stays until it is closed. */
  useEffect(() => {
    if (genPhase !== "complete" && genPhase !== "partial") return
    try {
      rememberJob(window.sessionStorage, installId, null)
    } catch {
      /* nothing kept, nothing to forget */
    }
  }, [genPhase, installId])
  const agentEnded = generation.agent.view !== null && ["complete", "partial", "failed", "cancelled"].includes(generation.agent.view.status)
  /* The follow switches pages the way the switcher does (handlePageChange is drawn anew each render). */
  handlePageChangeRef.current = handlePageChange
  /*
    ROUND N (N1): A BUILD IS LIVE. From the editor's first frame on a build (the job is known before its first answer),
    while the agent's or the classic job's view says it is still working. While it is, an open page with nothing of its
    own shows the building state (components/website-builder/ai-generation/building-canvas.tsx), not "Empty Page" under
    the theme's header and footer and not a blank white card, and says what the AI is on.
  */
  const buildLive =
    !teamMember &&
    genSource !== null &&
    (generation.agent.view ? !agentEnded : generation.view ? genPhase === "working" : true)
  const buildStep = generation.agent.view
    ? currentStep(generation.agent.events) ?? (generation.agent.view.status === "queued" ? tt("Getting started") : null)
    : generation.view
      ? classicStepWords(generation.view.step)
      : null
  const building = useMemo(() => (buildLive ? { step: buildStep } : null), [buildLive, buildStep])
  useEffect(() => {
    if (!agentEnded) return
    try {
      rememberJob(window.sessionStorage, installId, null)
    } catch {
      /* nothing kept, nothing to forget */
    }
  }, [agentEnded, installId])
  const closeGeneration = useCallback(() => {
    setGenDismissed(true)
    try {
      rememberJob(window.sessionStorage, installId, null)
    } catch {
      /* nothing kept */
    }
  }, [installId])
  /* Ask AI to fix: the chat agent, told exactly what the build could not do. */
  const askAiToFix = useCallback(() => {
    const gaps = [...(generation.view?.notes ?? []), ...(generation.view?.findings ?? [])].slice(0, 6)
    setStartAsk(gaps.length ? `Finish this website. The AI build could not do these:\n${gaps.map((g) => `- ${g}`).join("\n")}` : "Finish this website: complete anything that is missing or unfinished.")
    setStartOpen(true)
    if (genPhase === "complete" || genPhase === "partial") closeGeneration()
  }, [generation.view, genPhase, closeGeneration])

  useEffect(() => {
    if (aiSettledIds.length === 0) return
    const done = setTimeout(() => setAiSettledIds([]), SETTLE_MS + 100)
    return () => clearTimeout(done)
  }, [aiSettledIds])
  const openAiCodeFromSheet = useCallback((path: string) => {
    setAiOpen(false)
    void openCodeRef.current(path)
  }, [])
  const openAiCodeFromDock = useCallback((path: string) => {
    void openCodeRef.current(path)
  }, [])
  /** Ask Storelib's Connect AI: Website settings on Connections, where Claude Code and Codex are connected. */
  const connectAiFromChat = useCallback(() => actionCalls.current.openConnections(), [])
  /** What Ask Storelib's suggestions know about the store and the site's pages. Unknown while the list loads. */
  const aiStore = useMemo(
    () => ({
      productCount: productsLoading ? null : products.length,
      productsWithoutImages: productsLoading ? null : products.filter((p) => !p.thumbnail_url && !(p.gallery_urls ?? []).length).length,
      pages: customPages.flatMap((p) => [p.key, p.name]),
    }),
    [productsLoading, products, customPages],
  )
  const aiSettings = settingsDraft as Record<string, unknown>
  const aiSelected = selectedSectionId ?? undefined
  /* The block selected inside it, for the chat's "Editing: Heading in Hero" and the router. */
  const aiSelectedBlock = selectedPanel.type === "section" && selectedBlockId ? selectedBlockId : undefined

  // ── Main editor layout ─────────────────────────────────────
  /* Ask Storelib's key: on the right on a computer, beside the menu on a phone (round 24). */
  const askButton = (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                className={cn(
                  // Shown on every size. It was `hidden sm:flex`, which hid the
                  // AI from the device most likely to want it.
                  "wb-ai-button wb-bar-key h-8 w-8 flex items-center justify-center rounded-lg transition-[scale,box-shadow] duration-150 cursor-pointer active:scale-90",
                  /*
                    The mark keeps its own colour in both states. Inverting the
                    button to solid black used to be fine for a line-art
                    sparkle and is not for a logo — a brand mark on a black
                    tile reads as a different brand.
                  */
                  aiOpen ? "wb-ai-button-open" : "",
                )}
                onClick={() => {
                  setAiOpen(open => !open)
                  // The section sheet and the AI sheet cannot both own the
                  // bottom of the screen.
                  if (isMobileView) setMobileSidebarOpen(false)
                  // On a computer this shows or hides the pill, and a pill
                  // brought back is no longer one that was closed.
                  else rememberAskDockClosed(aiOpen)
                }}
                aria-label="Ask Storelib"
                aria-pressed={aiOpen}
                /* The ring turns only while Storelib AI works: a ring always turning kept the screen drawing a new frame every frame, idle or not. */
                data-ai-spin={aiBusy ? "" : undefined}
              >
                {/* The ring round its edge: a gradient drawn once and turned,
                    inside a mask drawn once. See `.wb-ai-ring` in globals.css. */}
                <span aria-hidden className="wb-ai-ring">
                  <span className="wb-ai-ring-spin" />
                </span>
                <StorelibLogo size={18} alt="" className={cn("transition-opacity", aiOpen ? "opacity-100" : "opacity-80")} />
                {/* Still working with the panel closed: the same live dot the connection mark uses. */}
                {aiBusy && !aiOpen && <span aria-hidden className="wb-live-dot" data-pulse="" data-ai-working="" />}
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom">{aiOpen ? "Hide Storelib AI" : aiBusy ? "Storelib AI is working" : "Ask Storelib"}</TooltipContent>
          </Tooltip>
  )

  return (
    /* One tooltip provider for every tooltip of the editor (components/ui/tooltip.tsx): not one each. */
    <TooltipProvider>
    <div
      /**
       * This surface polices its own touch. `CapacitorBounceGuard` listens on
       * the document and cancels a vertical gesture whenever the DOCUMENT is
       * not scrollable — and this one never is, by design. Everything the
       * guard would do here is already done: html and body are locked with
       * `overscroll-behavior: none`, the canvas is `touch-action: pan-y` with
       * `overscroll-behavior: contain`, and it nudges itself off either end
       * at touchdown. See the opt-out in that component.
       */
      data-wb-no-bounce-guard=""
      /* Full screen: the canvas's rings go at once, in the stylesheet, while the sections are told a fold later (fullSettled). */
      data-wb-full={fullView ? "" : undefined}
      className={cn(
        // `fixed inset-0`, not `h-svh`. A 100svh element is CONTENT, and the
        // body adds its safe-area padding underneath it — one screen plus
        // 34px, a document that scrolls, a top bar that slides back under
        // the status bar. Fixed is measured against the viewport and adds
        // nothing to the document. FullScreenLock below zeroes that padding
        // so nothing else can put the scroll back.
        /**
         * ONE TONE, BECAUSE THERE IS ONLY ONE THING IN HERE WITH A COLOUR.
         *
         * This carried three: a grey root, a darker row between the panels,
         * and white panels on top of them. The idea was that an arc is only
         * visible if what it opens onto differs from what is beside it, so
         * each ring of corners got its own backdrop.
         *
         * It is true and it was the wrong conclusion. The corner at the seam
         * is not there to be seen, it is there so the page has a shape. Give
         * the surround a tone of its own and that corner opens onto a colour
         * belonging to neither panel, which is the wedge that kept being
         * reported however it was drawn or filled.
         *
         * So the surround is white, the same white as the panels standing on
         * it, and the four pixels between them are that white showing
         * through. Below the bar the only thing with a colour of its own is
         * the page somebody is building.
         *
         * The BAR is dark, and is not part of this. It sits above the row
         * with its own edge, and nothing at the seam opens onto it.
         */
        "wb-editor fixed inset-0 flex flex-col bg-[#eef1f5] overflow-hidden wb-editor-enter",
        chromeTone === "light" && "wb-chrome-light",
        // Leaving fades the editor while the next page is fetched, so the
        // hand-off is a dissolve rather than a hard cut when it lands.
        leaving && "wb-editor-leaving",
      )}
    >
      <FullScreenLock tone={chromeTone} fromFirstPaint />
      <CanvasTopLayerGuard />
      {/* ── Top bar ── */}
      {/* Dark, like the reference: the bar is chrome, and chrome that is the
          same colour as the page it frames is chrome you keep mistaking for
          the page. Everything on it is white-on-dark from here down. */}
      {/* data-sheet-clear: the phone sheets' tallest stop covers this bar or
          clears it, never cuts across its buttons (sheet-gestures, clearOfBar). */}
      <header className="wb-editor-topbar relative bg-[var(--wb-chrome-bg)] text-[var(--wb-chrome-fg)] border-b border-[var(--wb-chrome-line)] flex items-center px-3 md:px-4 gap-2 shrink-0 z-50" data-sheet-clear="">
        {/* LEFT: Exit + sidebar mode toggles (desktop only) */}
        <div className="flex items-center gap-1.5 min-w-0">
          {/* Exit button — X on mobile (Shopify-style editor close), back arrow on desktop */}
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                className={cn(
                  "h-8 w-8 flex items-center justify-center rounded-lg text-[var(--wb-chrome-fg-2)] hover:text-[var(--wb-chrome-fg)] transition-[background-color,box-shadow,color] duration-150 shrink-0",
                  isMobileView ? "wb-depth wb-bar-key" : "hover:bg-[var(--wb-chrome-hover)] active:bg-[var(--wb-chrome-active)]",
                )}
                onClick={() => requestExit("/app/website-builder")}
                aria-label="Back"
              >
                {isMobileView ? (
                  <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={2} />
                ) : (
                  <BackWithBarIcon className="h-4 w-4" />
                )}
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom">Exit</TooltipContent>
          </Tooltip>
          {/* A hairline between leaving and the project's own controls (round 24). */}
          {isMobileView ? <span aria-hidden className="mx-0.5 h-5 w-px shrink-0 bg-[var(--wb-chrome-line)]" data-wb-bar-divider="" /> : null}

<div className="flex items-center gap-1.5 min-w-0">
          <span className="text-sm font-medium text-[var(--wb-chrome-fg)] truncate hidden md:block max-w-[180px]">{install?.name}</span>
          {/*
            THE DOT IS THE WHOLE BADGE.

            "Live" in a bordered pill is a word, a border and a colour all
            saying one thing, sitting next to the theme's name where the name
            is what you are reading. The dot says it in one glyph, and the
            word is still there for anyone who hovers or is using a screen
            reader — where it belongs, rather than occupying the bar.
          */}
          {install?.status === "published" && (
            <Tooltip>
              <TooltipTrigger asChild>
                <span
                  className="hidden md:flex h-4 w-4 shrink-0 items-center justify-center"
                  aria-label="Site is live"
                >
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                </span>
              </TooltipTrigger>
              <TooltipContent side="bottom">Site is live</TooltipContent>
            </Tooltip>
          )}
          {/* Built once per state of what it lists (see `actionItems`), so the
              builder re-rendering under an open sheet does not rebuild it. */}
          <ResponsiveActionMenu
            title="Actions"
            align="center"
            menuWidth="w-52"
            trigger={actionsTrigger}
            items={actionItems}
          />
          {/*
            THE PHONE'S BAR, ROUND 24 (the owner): leaving and the project on the left (Back, a hairline, the menu, Ask
            Storelib beside it); what you do to the page on the right (undo and redo, the inspector, Publish as an
            icon). Every one of them a 40px key with a little depth, so a thumb finds it without looking.
          */}
          {isMobileView && !teamMember && askButton}
          {/* No running commentary on the save. The Publish button already
              says whether the public site is behind, in the one place
              somebody goes to do something about it, and a sentence of grey
              text beside the project's name only pushed the name and its
              menu away from the switcher they belong next to. */}
        </div>
          {/* Preview, the code, or the project. It follows the project's own
              name and menu rather than preceding them: the row reads left to
              right as which project, what to do with it, then how you are
              looking at it. A phone has no room for it and reaches Code and
              Website settings from the menu. */}
          {!isMobileView && (
            <div className="ml-1.5 shrink-0">
              <PreviewModeSwitch
                mode={previewMode}
                onChange={(m) => {
                  setPreviewMode(m)
                  if (m === "settings") setProjectSettingsOpen(true)
                }}
              />
            </div>
          )}
        </div>

        {/* CENTER: theme name + Live badge + 3-dots menu + unsaved indicator */}
        

        {/*
          CENTRE: WHICH PAGE, AND HOW YOU ARE LOOKING AT IT.

          The page you are editing is the most important fact on this bar, so
          it is in the middle and it is named rather than implied. Everything
          immediately around it is about LOOKING at that page — the format you
          are viewing it in on the left, reloading it and opening it for real
          on the right — and everything about the PROJECT stays on the edges.
        */}
        <div className="flex flex-1 items-center justify-center gap-1.5 min-w-0">
          {/*
            HOW YOU ARE LOOKING: ONE ICON, TWO SIZES (round 22, the owner: "keep only mobile and desktop"). It shows the size
            you are looking at, and a click moves to the other. Large (the page full screen with the sidebar folded) is no
            longer one of the stops: the desktop canvas already takes the room the editor has, and the live site is one
            click to the right. A session that was left in Large comes back to Desktop on the first click or Escape. A
            phone has no room for it, and its canvas is already the screen.
          */}
          {!isMobileView && (() => {
            const SIZES = [
              { key: "desktop", label: "Desktop", Icon: Monitor },
              { key: "mobile", label: `Phone (${DEVICE_WIDTH.mobile}px)`, Icon: Smartphone },
            ] as const
            const at = fullView || device !== "mobile" ? 0 : 1
            const now = SIZES[at]
            const next = fullView ? SIZES[0] : SIZES[(at + 1) % SIZES.length]
            const go = (key: (typeof SIZES)[number]["key"]) => {
              if (fullView) setFullScreen(false)
              setDevice(key)
            }
            return (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label={`Preview size: ${now.label}. Switch to ${next.label}`}
                    data-wb-device-switch=""
                    data-wb-device={now.key}
                    onClick={() => switchCanvas(() => go(next.key))}
                    className="hidden sm:flex h-8 w-8 aspect-square shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-[var(--wb-chrome-fg)] transition-[background-color,color] duration-150 hover:bg-white/[0.1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/25"
                  >
                    {/* Swapped in place, like the full screen icon beside it: no fade (the owner: "it fades"). */}
                    <now.Icon className="h-[15px] w-[15px]" strokeWidth={1.75} />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom">{`${now.label} · click for ${next.label}`}</TooltipContent>
              </Tooltip>
            )
          })()}

          {/* FULL SCREEN, beside the size (the owner: "a fullscreen button next to desktop and mobile"): the sidebar folds away and the canvas takes the room; again, or Escape, and it all comes back. */}
          {!isMobileView && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label={fullView ? "Exit full screen" : "Full screen"}
                  aria-pressed={fullView}
                  data-wb-full-toggle=""
                  onClick={() => switchCanvas(() => toggleCanvasFullScreen(!fullView))}
                  className="hidden sm:flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-[var(--wb-chrome-fg)] transition-[background-color,color] duration-150 hover:bg-white/[0.1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/25"
                >
                  {fullView ? <Minimize2 className="h-[14px] w-[14px]" strokeWidth={1.75} /> : <Maximize2 className="h-[14px] w-[14px]" strokeWidth={1.75} />}
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{fullView ? "Exit full screen" : "Full screen"}</TooltipContent>
            </Tooltip>
          )}

          {/* The language and the currency the canvas is drawn in (and the sidebar writes), for a website with more than one. */}
          {!isMobileView && <PreviewLocaleButton model={localeModel} />}

          {!isMobileView && (
          <PageSwitcher
            pages={sitePages}
            current={currentPage}
            onSelect={(key) => { void handlePageChange(key as PageKey) }}
            onCreate={() => setAddPageOpen(true)}
            onDelete={(key) => { void handleDeletePage(key) }}
            onReload={() => { void handlePageChange(currentPage) }}
            reloading={sectionsLoading}
            disabled={sectionsLoading}
            products={switcherProducts}
            currentProduct={selectedProductPage}
            onSelectProduct={selectProductById}
            onIntent={pageIntent}
          />
          )}

          {/* Open the real thing, to the right of the page it opens. */}
          {websiteUrl && (
            <Tooltip>
              <TooltipTrigger asChild>
                <a
                  {...liveSiteLink(ownOpen(websiteUrl))}
                  /* Not published yet: the press opens its preview instead (nothing is live at the address). Live: the phone's browser in the app, a new tab here (lib/website-builder/live-site-link.ts). */
                  onClick={siteLive ? openLiveSite(ownOpen(websiteUrl)) : (e) => { e.preventDefault(); void openInstallPreview(installId, websiteUrl).then((err) => { if (err) toast.error(err) }) }}
                  className="hidden sm:flex h-8 w-8 items-center justify-center rounded-lg text-[var(--wb-chrome-fg-3)] transition-colors hover:bg-[var(--wb-chrome-hover)] hover:text-[var(--wb-chrome-fg)] shrink-0"
                  aria-label={siteLive ? "Open the live page" : "Open a preview"}
                >
                  <ExternalLink className="h-4 w-4" strokeWidth={1.75} />
                </a>
              </TooltipTrigger>
              <TooltipContent side="bottom">{siteLive ? "Open the live page" : "Open a preview"}</TooltipContent>
            </Tooltip>
          )}
        </div>

        {/* RIGHT: where the site is, and what to do with it. */}
        <div className="flex items-center gap-2 shrink-0">
          {/* The address, as an address.
              A globe icon said "there is a website somewhere"; the domain says
              WHICH website, which is the thing somebody actually wants to
              check before they publish — and it is one fewer hover to find
              out. Falls back to the icon where there is no room for text. */}
          {/* Device Switcher — pill toggle */}
          
          {/* Inspector toggle — filled when on.
              When ON (default): clicking a section highlights it with the
              blue selection rectangle and opens its settings panel.
              When OFF: canvas behaves like a pure preview — no outlines,
              no section-click interception. */}
          {/* Undo and redo are a pair and sit as one: the left button and
              the right button. On a desktop they are here; a phone puts them
              beside the menu, on the left. */}
          {undoRedo}

          {/* The inspector, immediately beside the AI at every size. The two
              of them are the builder's own tools — everything else on this
              side is about the site — so they stand together, and the pair
              is what a thumb reaches for on a phone. */}
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                className={cn(
                  "wb-depth wb-bar-key wb-inspector h-8 w-8 flex items-center justify-center rounded-lg text-[var(--wb-chrome-fg-2)] hover:text-[var(--wb-chrome-fg)] shrink-0",
                  inspectorEnabled && "wb-inspector-on",
                )}
                onClick={toggleInspector}
                aria-label={inspectorEnabled ? "Disable section inspector" : "Enable section inspector"}
                aria-pressed={inspectorEnabled}
              >
                <MousePointerClick className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom">
              {inspectorEnabled ? "Inspector: on, click to disable" : "Inspector: off, click to enable"}
            </TooltipContent>
          </Tooltip>

          {/* What this site is connected to, by that company's own mark:
              Claude's, OpenAI's, or GitHub's, which is also the mark when
              nothing is connected yet. A green dot while the connection is
              live, pulsing while it is working. It opens Connections on the
              path that connection lives on. A phone reaches it from the menu.
              The notice of what is changing hangs from it. */}
          {!isMobileView && !teamMember && (
            <ConnectionButton
              mark={connection}
              working={!!liveBatch}
              onOpen={openConnection}
              buttonRef={connectionButtonRef}
            />
          )}
          <LiveChangeNotice
            batch={liveShown}
            phone={isMobileView}
            anchorRef={connectionButtonRef}
            onPick={selectFromNotice}
            onGone={() => setLiveBatch(null)}
          />

          {/* Ask Storelib: here on a computer, beside the menu on a phone (askButton). */}
          {!isMobileView && !teamMember && askButton}
          {/* The button says what is actually true.
              On a LIVE theme it is Publish: the draft is saved automatically,
              so "Save" would be a button for something that has already
              happened, and greying it out would say "Saved" over a public site
              that is still showing last week's page. It is enabled exactly
              when the draft is ahead of what visitors see.
              On a theme that is not live there is nothing to publish TO, so it
              stays Save and follows `isDirty`. */}
          {(() => {
            const live = install?.status === "published"
            const pending = live ? unpublished : isDirty
            const busyNow = saving || publishing
            /*
              PUBLISH FROM THE EDITOR, FOR A WEBSITE THAT IS NOT LIVE YET (round
              67, the owner: "I want to publish the website live from the editor,
              next to Save"). On a computer Save stays as it was and Publish sits
              beside it, in the live Publish's colour, opening the same panel,
              which says what goes live and what it replaces before the press.
              A phone has room for one key: it is Publish, and autosave keeps
              the draft saved as it does on a computer.
            */
            const firstOnPhone = !live && isMobileView
            const asPublish = live || firstOnPhone
            const publishWords = publishing ? (publishSlow ? "Still publishing" : "Publishing") : "Publish"
            const togglePanel = () => {
              hapticTap("light")
              setPublishOpen((v) => !v)
              if (isMobileView) { setMobileSidebarOpen(false); setAiOpen(false) }
            }
            return (
              <div ref={publishBtnRef} className="relative flex items-center gap-2">
                <Button
                  size="sm"
                  aria-label={isMobileView ? (busyNow ? (asPublish ? publishWords : "Saving") : asPublish ? "Publish" : pending ? "Save" : "Saved") : undefined}
                  className={cn(
                    "h-8 cursor-pointer min-w-[92px] rounded-full transition-all duration-200 gap-2",
                    /* On a phone an icon in a 40px round key (round 24): the word was a third of the bar. */
                    isMobileView && "h-10 w-10 min-w-0 px-0 gap-0",
                    // White on purple whatever the chrome's tone; the chrome's
                    // own text only on the chrome's own surface.
                    asPublish ? "bg-[#8B56FA] text-white hover:bg-[#7b46ec]" : "bg-[var(--wb-chrome-hover)] text-[var(--wb-chrome-fg)] hover:bg-[var(--wb-chrome-active)]",
                  )}
                  onClick={() => {
                    if (firstOnPhone) { togglePanel(); return }
                    hapticTap("light")
                    if (!live) { void handleSave(); return }
                    setPublishOpen((v) => !v)
                    if (isMobileView) { setMobileSidebarOpen(false); setAiOpen(false) }
                  }}
                  /* Not live, on a computer: Save, busy while it saves and off while a publish from beside it runs. */
                  disabled={asPublish ? busyNow : saving || publishing || !pending}
                >
                  {(asPublish ? busyNow : saving) ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : isMobileView ? (
                    <span className="relative">
                      <ArrowUpFromLine className="h-[18px] w-[18px]" strokeWidth={2} />
                      {live && pending ? <span aria-hidden className="absolute -right-1.5 -top-1 h-2 w-2 rounded-full bg-white ring-2 ring-[#8B56FA]" /> : null}
                    </span>
                  ) : live ? (
                    <span className={cn("h-2 w-2 rounded-full", pending ? "bg-white" : "bg-white/50")} />
                  ) : null}
                  <span className={cn(isMobileView && "sr-only")}>{asPublish ? (busyNow ? publishWords : "Publish") : saving ? "Saving" : pending ? "Save" : "Saved"}</span>
                </Button>
                {!live && !isMobileView && (
                  <Button
                    size="sm"
                    data-editor-first-publish=""
                    aria-haspopup="dialog"
                    aria-expanded={publishOpen}
                    className="h-8 cursor-pointer min-w-[92px] rounded-full gap-2 bg-[#8B56FA] text-white transition-colors duration-200 hover:bg-[#7b46ec]"
                    onClick={togglePanel}
                    disabled={publishing}
                  >
                    {publishing ? <Loader2 className="h-4 w-4 animate-spin" /> : <span aria-hidden className="h-2 w-2 rounded-full bg-white/50" />}
                    <span>{publishWords}</span>
                  </Button>
                )}
                <PublishPanel
                  open={publishOpen}
                  installId={installId}
                  onOpenChange={setPublishOpen}
                  anchorRef={publishBtnRef}
                  backupsReady={backupsReady}
                  mobile={isMobileView}
                  live={live}
                  pending={pending}
                  publishedAt={install?.published_at ?? null}
                  websiteUrl={websiteUrl}
                  websiteUrlDisplay={websiteUrlDisplay}
                  busy={busyNow}
                  replaces={liveElsewhere}
                  wentLive={wentLive}
                  /* Live: Publish changes, as before. Not live: saved first, then published through the same route (publishChanges). */
                  onPublish={() => { if (live) void handleSave(); else void publishChanges() }}
                  /* The phone's sheet ends with what is connected, from the
                     same read as the bar's mark. Something connected opens
                     where the mark does; nothing yet opens Connections on
                     its first path, where Claude Code and Codex connect. */
                  connections={connectionsBrief}
                  connectionsSettled={connectionsSettled}
                  onConnections={() => {
                    setPublishOpen(false)
                    if (connection.online) openConnection()
                    else openConnections()
                  }}
                  onDomains={openDomainSettings}
                />
              </div>
            )
          })()}
        </div>

        {/* ── Thin page-load progress bar ──
            Single A→B sweep (NProgress-style), never looping. Creeps toward
            ~90% while the load is in flight, snaps to 100% and fades out.
            Lives on the bar's bottom edge so it has no height of its own.

            EVERY WAIT, NOT JUST ONE. It was wired to `sectionsLoading`, which
            is the page switch and nothing else, so arriving at the editor,
            following a footer link and opening a page from settings all
            waited with no sign that anything was happening. Every one of
            those is the canvas being replaced, and this is the one line of
            the editor whose job is to say so. */}
        <WbLoadProgressBar active={sectionsLoading || canvasBusy} />
      </header>

      <ProjectSettings
        open={projectSettingsOpen}
        exitLabel={settingsFromWebsite ? tt("Back") : undefined}
        onExit={settingsFromWebsite ? leaveSettingsForWebsite : undefined}
        onClose={() => {
          setSettingsFromWebsite(false)
          setProjectSettingsOpen(false)
          setSettingsSection(null)
          setGithubReturned(null)
          setConnectVia(null)
          setPreviewMode("preview")
        }}
        initialSection={settingsSection}
        teamMember={teamMember}
        githubReturned={githubReturned}
        connectVia={connectVia}
        installId={installId}
        name={install?.name ?? ""}
        onRenamed={(name) => setInstall((cur) => (cur ? { ...cur, name } : cur))}
        /* Policies are found in settings and edited in the builder. */
        onEditPage={(pageKey) => handlePageChange(pageKey as PageKey)}
        websiteUrl={websiteUrl}
        websiteUrlDisplay={websiteUrlDisplay}
        storeName={creatorFacts?.storeName}
        displayName={creatorFacts?.name}
        /* A new name on Storelib is a new address for the site, shown at once. */
        onAddressChanged={(handle) => setSiteHandle(handle && handle !== username.toLowerCase() ? handle : null)}
        live={install?.status === "published"}
        publishedAt={install?.published_at ?? null}
        // The draft on the server has just been replaced. The editor's own
        // copy of it is stale in every state it holds, and reloading is the
        // one honest way to pick all of it up at once.
        onRestored={() => {
          /* Answered already: the restore replaced the draft on purpose, so the browser does not ask about leaving it. */
          leaveAnswered.current = true
          window.location.reload()
        }}
        /* A restore saves what is unsaved first, so the safety copy has it, and no autosave lands on the restored draft after. */
        onHoldDraft={async (hold) => {
          if (!hold) {
            restoreHold.current = false
            return true
          }
          restoreHold.current = true
          if (!isDirty) return true
          const ok = await saveDraft({ quiet: true })
          if (!ok) restoreHold.current = false
          return ok
        }}
        /* The website's own settings, through the one writer the editor has:
           a favicon or a meta description set in Website Settings is a change
           like any other, saved with the draft, undone with Undo, and live
           when it is published. */
        settings={settingsDraft}
        onSettingChange={updateSetting}
        pages={[
          ...(Object.keys(PAGE_META) as PageKey[]).map((k) => ({
            key: k,
            name: PAGE_META[k].label,
            path: pagePath(k),
          })),
          ...customPages.map((p) => ({ key: p.key as string, name: p.name, path: `/${p.key}`, custom: true })),
        ]}
        productCount={productsLoading || products.length >= 100 ? null : products.length}
        onAddPage={() => setAddPageOpen(true)}
        /* A menu is edited in Navigation, beside Pages, with the page drawn next to it. */
        onEditMenu={(handle) => {
          setSidebarMode("sections")
          setPageBrowserOpen(false)
          openMenus(handle)
        }}
        /* The cookie banner is a theme setting: Policies opens it there. */
        onOpenThemeGroup={(group) => {
          setSidebarMode("settings")
          setPageBrowserOpen(false)
          setSelectedPanel({ type: "theme_settings" })
          setExpandedSettings(group)
          if (isMobileViewRef.current) setMobileSidebarOpen(true)
        }}
        onOpenCode={() => void openCode()}
        onPublish={() => setPublishOpen(true)}
        onUnpublished={() => setInstall((cur) => (cur ? { ...cur, status: "unpublished" } : cur))}
        onNavigate={requestExit}
        /* Website Settings › Navigation edits the header and footer through the same writers the sidebar uses. */
        navigation={{
          header: sections.find((sec) => sec.type === "header"),
          footer: sections.find((sec) => sec.type === "footer"),
          onSectionSetting: updateSectionSetting,
          onBlockSetting: updateBlockSetting,
          onAddBlock: addBlock,
          onRemoveBlock: removeBlock,
          onReorderBlocks: reorderBlocks,
          linkTargets,
          linkSections: sectionSource,
          /* Policies: the open page goes through the writers above, any other through the sections route. */
          currentPageKey: currentPage,
          currentSections: sections,
          /* General's Languages and currencies switches what the builder shows, as the top bar does. */
          preview: localeModel,
          onPageDraftSaved: (key) => {
            setUnpublished(true)
            forgetPage(key)
            setCustomPages((prev) => (prev.some((p) => p.key === key) || key in PAGE_META ? prev : [...prev, { id: key, name: pageTitleFromKey(key), key: key as PageKey }]))
          },
        }}
      />

      {/* The outline and the section's name under the pointer: components/website-builder/canvas-hover.tsx. */}
      <CanvasHover enabled={inspectorEnabled && canvasInspecting && !fullView && !isMobileView && previewMode === "preview"} nameOf={hoverNameOf} />

      {/* A header (or footer) chosen while one is drawn: see addSection. */}
      {/* Copy and paste that write a file, or land on another kind of section: asked first (editor/section-panel-menu.tsx). */}
      <SectionActionConfirm
        open={pendingAction !== null}
        busy={pendingBusy}
        title={
          pendingAction?.kind === "copy-code" ? `Edit a copy of ${pendingAction.name}?`
            : pendingAction?.kind === "edit-ai" ? `Edit ${pendingAction.name} with AI`
            : pendingAction?.kind === "redesign" ? "Redesign with AI"
            : pendingAction?.kind === "paste-code" ? `Paste ${pendingAction.clip.typeName} with its code?`
            : pendingAction?.kind === "paste-settings" ? `Paste settings onto ${pendingAction.to}?`
            : ""
        }
        confirm={pendingAction?.kind === "copy-code" ? "Make a copy" : pendingAction?.kind === "edit-ai" ? "Ask AI" : pendingAction?.kind === "redesign" ? "Start" : pendingAction?.kind === "paste-code" ? "Paste with code" : "Paste settings"}
        onCancel={() => setPendingAction(null)}
        onConfirm={() => {
          const a = pendingAction
          if (!a) return
          if (a.kind === "copy-code") void editCopyNow(a.sectionId)
          else if (a.kind === "edit-ai") void editWithAiNow(a, editAiText)
          else if (a.kind === "redesign") void redesignNow(redesignText, redesignScope)
          else if (a.kind === "paste-code") void pasteWithCode(a.clip, a.afterId, a.top)
          else { setPendingAction(null); applySettings(a.sectionId, a.next) }
        }}
      >
        {pendingAction?.kind === "copy-code" ? (
          <p>{`Storelib's ${pendingAction.name} stays as it is. This section switches to your copy, with its settings and blocks, and the copy opens in the code editor.`}</p>
        ) : pendingAction?.kind === "edit-ai" ? (
          <>
            <p>{`Only this section's code changes. Its settings stay in the sidebar, and you can undo the change.`}</p>
            <textarea
              data-edit-ai-text=""
              /* Focused once the menu that opened it has handed focus back and the card's own Cancel has taken it. */
              ref={(el) => { if (el && !el.dataset.focused) { el.dataset.focused = "1"; window.setTimeout(() => el.focus(), 150) } }}
              aria-label="What should change"
              value={editAiText}
              onChange={(e) => setEditAiText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && pendingAction) { e.preventDefault(); void editWithAiNow(pendingAction, editAiText) } }}
              placeholder="Make the cards stack on phones and slow the fade"
              rows={3}
              maxLength={4000}
              className="mt-3 w-full resize-none rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2.5 text-[14.5px] text-white placeholder:text-white/40 outline-none focus:border-white/35"
            />
          </>
        ) : pendingAction?.kind === "redesign" ? (
          <RedesignFields text={redesignText} scope={redesignScope} onText={setRedesignText} onScope={setRedesignScope} onSubmit={() => void redesignNow(redesignText, redesignScope)} />
        ) : pendingAction?.kind === "paste-code" ? (
          <p>{`This theme doesn't have ${pendingAction.clip.typeName}. Its file, ${pendingAction.clip.code?.path ?? ""}, is copied into this theme too.`}</p>
        ) : pendingAction?.kind === "paste-settings" ? (
          <>
            <p>{`The settings are from ${pendingAction.from}. These change:`}</p>
            <ul data-paste-changes="" className="mt-2 max-h-40 list-disc overflow-y-auto pl-5 text-white/80">
              {pendingAction.changes.map((c, i) => <li key={i}>{c}</li>)}
            </ul>
          </>
        ) : null}
      </SectionActionConfirm>

      <ReplaceChromeConfirm
        open={pendingReplace !== null}
        kind={pendingReplace?.kind ?? "header"}
        current={pendingReplace?.current ?? ""}
        next={pendingReplace?.next ?? ""}
        onCancel={() => setPendingReplace(null)}
        onReplace={() => {
          const r = pendingReplace
          setPendingReplace(null)
          if (r) addSection(r.type, r.presetIndex, true)
        }}
      />

      <LeaveConfirm
        open={pendingExit !== null}
        reason={leaveReason}
        onCancel={() => {
          /* Staying after the browser's Back: the entry that catches the next one goes back on top. */
          if (pendingExit === BACK_EXIT) armBackGuard()
          setPendingExit(null)
        }}
        onLeave={() => {
          const href = pendingExit
          setPendingExit(null)
          if (href === BACK_EXIT) goBackForReal()
          else if (href) {
            leaveAnswered.current = true
            leaveFor(href)
          }
        }}
        onSave={saveThenLeave}
      />


      {/* ── A save that did not go through: what happened and the one thing to do ── */}
      {/* ── What came in from GitHub or an agent, what didn't, and two versions of one page: lib/github-sync/editor-status.ts ── */}
      <div className="pointer-events-none fixed left-0 right-0 flex flex-col items-center gap-2" style={{ top: `calc(env(safe-area-inset-top, 0px) + ${saveProblem ? 116 : 60}px)`, zIndex: 100 }}>
        <SyncNotice
          installId={installId}
          report={syncStatus.github}
          pending={syncStatus.pending}
          live={install?.status === "published"}
          publishedAt={install?.published_at ?? null}
          unpublished={unpublished}
          agentNote={agentNote}
          conflict={syncConflict}
          phone={isMobileView}
          onPublish={() => {
            setPublishOpen(true)
            if (isMobileView) { setMobileSidebarOpen(false); setAiOpen(false) }
          }}
          onAction={runSyncAction}
          onKeepMine={keepMyVersion}
          onUseTheirs={() => void takeGitHubVersion()}
          onAgentNoteSeen={() => setAgentNote(null)}
        />
        {/* A site selling physical products buyers can't check out with yet (components/website-builder/editor/physical-readiness-notice). */}
        <PhysicalReadinessNotice />
      </div>
      {saveProblem ? (
        <div className="pointer-events-none fixed left-0 right-0 z-[99] flex justify-center" style={{ top: "calc(env(safe-area-inset-top, 0px) + 60px)", zIndex: 101 }}>
          <SaveProblemBanner
            problem={saveProblem}
            onClose={() => setSaveProblem(null)}
            onAction={(a: SaveAction) => {
              if (a === "retry") void saveDraft({ quiet: true })
              else if (a === "reload") window.location.reload()
              else if (a === "signin") window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`
              else if (a === "back") router.push("/app/website-builder")
              else if (a === "undo") { handleUndo(); setSaveProblem(null) }
            }}
          />
        </div>
      ) : null}

      {/* ── Top notification bar ── */}
      {/*
        UNDER THE BAR, NEVER ON IT (round 51, the owner: "it overlaps the site
        and the black top bar badly, place it lower"). It was laid at the top
        of the window, 12px down, which is on the bar itself: a dark pill on
        the dark bar, over Publish. On a computer it now rises from the foot
        of the canvas, clear of the bar and of the page's header; on a phone
        it drops in just under the bar (--wb-chrome-top, the bar's own
        height with the notch in it, so the two are one number), where the
        sections sheet at the foot is not.
      */}
      <div
        className={cn(
          "fixed left-0 right-0 z-[100] flex justify-center pointer-events-none transition-[translate,opacity] duration-200 ease-out",
          isMobileView ? "top-[calc(var(--wb-chrome-top,48px)+8px)]" : "bottom-6",
          notification ? "translate-y-0 opacity-100" : isMobileView ? "-translate-y-2 opacity-0" : "translate-y-2 opacity-0"
        )}
        data-editor-notice={notification ? notification.type : undefined}
        style={!isMobileView && noticeBox ? { left: noticeBox.left, right: "auto", width: noticeBox.width, bottom: noticeBox.bottom } : undefined}
      >
        <div
          className={cn(
            /* Between 16px gutters on a phone, and one line: a longer message ends in "...". */
            "mx-4 flex min-w-0 max-w-[calc(100vw-2rem)] items-center gap-2 rounded-full px-4 py-2 text-[13.5px] font-medium shadow-[0_8px_24px_-8px_rgba(15,23,42,0.35)] md:max-w-[480px]",
            /* Only while it shows: a faded notice must not take a press meant for the canvas under it. */
            notification && "pointer-events-auto",
            notification?.type === "error"
              ? "bg-red-600 text-white"
              : "bg-[#1a1a2e] text-white"
          )}
        >
          {notification?.type === "error" ? (
            <X className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <Check className="h-3.5 w-3.5 shrink-0" />
          )}
          <span className="min-w-0 truncate">{notification?.message}</span>
        </div>
      </div>

      {/* ── The panels stand on a shelf ──
          There was a hairline down the seam and a corner drawn on it, and
          between them they were the whole of eleven rounds. Then there was a
          gap of the panels' own white, which closed the argument about what to
          draw and opened a smaller one: a gap you cannot see is not a gap, and
          on a white page it made the sidebar, the space and the canvas one
          undifferentiated field.

          So the space has a tone. The panels are cards now, inset a little and
          rounded on both top corners, standing on a light grey the builder
          already uses for the surface a device preview sits on. That grey is
          why this shape works where every earlier version of it did not: a
          sliver of a third colour between one rounded panel and one flush one
          is a wedge, and the SAME sliver between two panels that both curve
          away from it, with the same surface running behind both of them, is a
          channel. The tone was never the problem on its own; the tone with
          only one side curving was.

          Open at the bottom on purpose. Padding on three sides is a shelf;
          padding on four is a frame, and a band of grey under the page is the
          gutter that failed to close.

          AND IT IS A DESKTOP IDEA. On a phone the canvas is not a card on a
          surface, it IS the surface: there is no sidebar beside it to be
          separated from, and six pixels of grey around a 390px screen is six
          pixels taken from the page and given to nothing. Flush there, with
          no radius, which is what the preview card already does. */}
      <div
        className={cn(
          "relative flex flex-1 min-h-0 overflow-hidden bg-[#eef1f5]",
          // Six, not eight. Eight read as a margin; six reads as a seam with
          // a surface behind it, which is what it is.
          !isMobileView && "gap-1.5 px-1.5 pt-1.5",
        )}
      >
        {/* ── Left sidebar (desktop — no vertical rail, switches live in topbar) ── */}
        {!isMobileView ? (
          <div
            ref={sidebarFoldRef}
            className="relative flex-shrink-0 flex h-full overflow-visible"
            data-wb-sidebar-fold={fullView ? "folded" : "open"}
            aria-hidden={fullView || undefined}
            /*
              Full screen folds the sidebar by its own width, so the canvas
              grows into the room rather than jumping. These are where it
              ends; the way there is played from where it was on screen
              (switchCanvas: a view transition, wb-sidebar in app/globals.css).
            */
            style={{
              maxWidth: fullView ? 0 : sidebarWidth,
              /* And the 6px seam beside it, so the canvas meets the edge. */
              marginRight: fullView ? -6 : 0,
              overflow: fullView ? "hidden" : undefined,
              pointerEvents: fullView ? "none" : undefined,
            }}
            {...(fullView ? { inert: true } : {})}
          >
            {/* Clipped HERE, on the box with the width, so the list's own
                scrollbar stays inside it. The outer box stays
                `overflow-visible` for the grab edge that hangs past it.

                Rounded on both top corners, because it is a card standing on
                the shelf rather than a panel butted against the window: the
                grey runs behind it on the left as well as in the gap, and a
                card with one square corner and one round one reads as a
                mistake. Square at the bottom, where the shelf is open. */}
            {/* Its own width, never squeezed: as the fold closes, or as the
                sidebar is dragged, only the canvas beside it is laid out again. */}
            <div
              ref={sidebarRef}
              data-wb-sidebar-panel=""
              className="flex-none flex flex-col min-h-0 overflow-hidden bg-white rounded-t-[20px]"
              style={{ width: sidebarWidth, minWidth: SIDEBAR_MIN, maxWidth: SIDEBAR_MAX, opacity: fullView ? 0 : 1, transform: fullView ? `translateX(-${sidebarWidth}px)` : undefined }}
            >
              {/*
                SECTIONS, PAGES AND THEME, AT THE TOP OF THE SIDEBAR THEY SWITCH.
                They were three icons in the black top bar, away from the panel
                they change, in the bar's chrome rather than the sidebar's. The
                phone sheet always had them here, as this same control.
              */}
              <div className="shrink-0 px-3 pt-3 pb-2" data-wb-sidebar-tabs="">
                {renderSidebarTabs()}
              </div>
              <SidebarLanguageBar model={localeModel} editing={translationEditing} />
              <div ref={desktopScrollRef} data-wb-sidebar-scroll className="flex-1 min-h-0 overflow-y-auto wb-slim-scroll overflow-x-hidden">
                <LinkTargetsProvider targets={linkTargets} sections={sectionSource}>
                <EditorFieldProvider value={fieldEnv}>
                  <div
                    key={sidebarPanelKey}
                    ref={desktopPanelRef}
                    /* Round AK: going into a section reads as going in, short and quiet (wb-desk-panel in globals.css). */
                    className="h-full wb-desk-panel"
                    data-dir={panelDir > 0 ? "in" : panelDir < 0 ? "back" : "none"}
                  >
                    <TranslationEditingProvider value={translationEditing}>{renderSidebarContent()}</TranslationEditingProvider>
                  </div>
                </EditorFieldProvider>
                </LinkTargetsProvider>
              </div>
            </div>
            {/* The grab edge. Wider than it looks, so it can be found; drawn
                only under the pointer, so it is not a second border. */}
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize the sidebar"
              onPointerDown={startSidebarResize}
              onDoubleClick={() => {
                setSidebarWidth(288)
                if (sidebarRef.current) sidebarRef.current.style.width = "288px"
              }}
              className="group/resize absolute -right-1.5 top-0 z-20 h-full w-3 cursor-col-resize touch-none"
            >
              <div className="mx-auto h-full w-px bg-transparent transition-colors duration-150 group-hover/resize:bg-[#8B56FA]/70 group-active/resize:bg-[#8B56FA]" />
            </div>
          </div>
        ) : (
          /* Mobile — persistent bottom sheet (Shopify-style). Always visible
             with a small peek at the bottom when "closed", expands to ~50% of
             the viewport when opened. Drag the pill handle to move between
             states — finger tracks in real time. */
          /**
           * AND NOTHING OF THE EDITOR IS LEFT OVER A PAGE THAT COVERS THE
           * SCREEN. Website settings is a full surface; the sheet is a
           * separate layer in the body, and it once printed itself over the
           * settings page, so it was taken out of the page while settings
           * was open. Putting it back was the cost of Back to editor: its
           * sections, rows and pictures, 1,349 elements, styled and laid out
           * from nothing in the tap's frame, a 500 to 1,100ms freeze at a
           * quarter speed before settings went (scripts/check-website-
           * settings-back.mjs). It stays now, closed (openSettings closes
           * it) and under the settings page, which is z-[150] over its 50.
           */
          previewMode !== "code" && (
          <MobileEditorSheet
            open={mobileSidebarOpen}
            restKey={sheetRestKey}
            onOpenChange={(next) => {
              setMobileSidebarOpen(next)
              // Two sheets cannot both own the bottom of the screen. Whichever
              // is being opened wins; the other gets out of the way.
              if (next) setAiOpen(false)
            }}
            /**
             * THE SHEET DOES NOT MOVE WHEN A SECTION IS SELECTED. It lifted
             * a little for one deploy, and it was wrong twice over: nobody
             * asked the sheet to open by tapping the canvas, and its peek is
             * what the canvas pads itself by, so changing it changed how much
             * room the canvas has to scroll. On a short page that turns a
             * scrollable canvas into one that fits, and the browser puts the
             * scroll back to zero — the jump to the top that selecting a
             * section was reported to cause.
             */
          >
            {/* Segmented tabs — Sections / Pages / Theme, the same control the desktop sidebar has */}
            <div className="px-3 pt-1 pb-2 shrink-0 bg-background">
              {renderSidebarTabs(() => setMobileSidebarOpen(true))}
            </div>
            <SidebarLanguageBar model={localeModel} editing={translationEditing} />

            {/* data-sheet-scroll as well as the sidebar's own marker. It is
                what the stylesheet hangs the room after the content on
                (--wb-sheet-hidden), and without it the bottom of this list
                sat below the screen at the half stop with no way to scroll
                it into view. scripts/check-sheet-reach.mjs measures it. */}
            <div data-wb-sidebar-scroll data-sheet-scroll className="flex-1 min-h-0 overflow-y-auto wb-slim-scroll overflow-x-hidden bg-background">
              <LinkTargetsProvider targets={linkTargets} sections={sectionSource}>
              <EditorFieldProvider value={fieldEnv}>
                  <div
                    key={sidebarPanelKey}
                    className="h-full wb-sheet-panel"
                    data-dir={panelDir > 0 ? "in" : panelDir < 0 ? "back" : "none"}
                  >
                    <TranslationEditingProvider value={translationEditing}>{renderSidebarContent()}</TranslationEditingProvider>
                  </div>
              </EditorFieldProvider>
                </LinkTargetsProvider>
            </div>
          </MobileEditorSheet>
          )
        )}

        {/*
          START WITH AI: the progress view while the server builds the site. ROUND N: docked in the canvas's top right
          corner on a computer, a one line card under the editor's bar on a phone (its steps open with a tap), never
          in the middle of the canvas where the sections arrive.
        */}
        {generation.agent.view && !genDismissed && !teamMember && (
          <div className={GENERATION_DOCK} data-generation-dock="">
            <AgentProgressPanel
              view={generation.agent.view}
              events={generation.agent.events}
              busy={generation.agent.busy}
              problem={generation.agent.problem}
              onCancel={generation.agent.cancel}
              onContinue={generation.agent.resume}
              onStartOver={generation.agent.startOver}
              onClose={closeGeneration}
              onUndo={() => void undoAiJob()}
              onAsk={() => {
                closeGeneration()
                setStartAsk(null)
                setStartOpen(true)
              }}
              onPublish={() => {
                closeGeneration()
                setPublishOpen(true)
                if (isMobileView) { setMobileSidebarOpen(false); setAiOpen(false) }
              }}
              startCollapsed={isMobileView}
            />
          </div>
        )}
        {generation.view && !genDismissed && !teamMember && (
          <div className={GENERATION_DOCK} data-generation-dock="">
            <GenerationPanel
              view={generation.view}
              mode={genSource?.kind === "inline" ? "inline" : "job"}
              continuing={generation.continuing}
              onContinue={generation.resume}
              onAskFix={askAiToFix}
              onClose={closeGeneration}
              onPublish={() => {
                closeGeneration()
                setPublishOpen(true)
                if (isMobileView) { setMobileSidebarOpen(false); setAiOpen(false) }
              }}
            />
          </div>
        )}
        {/* ── AI panel ──
            On a computer it is no longer a column beside the sidebar: it is
            Ask Storelib's pill, drawn over the bottom of the canvas inside
            <main> below, which opens into the conversation. Mounted once shown
            and kept, hidden rather than unmounted, so a conversation and a
            running change survive it being closed and reopened. */}
        {/* The AI on a phone.
            It was desktop-only — `!isMobileView` — so the one place somebody
            is most likely to want to describe a change rather than hunt for a
            control had no way to. It opens straight to the tallest stop,
            because a conversation is the case that needs the room and starting
            at half only ever has one answer.

            ITS TALLEST STOP IS THE WHOLE SCREEN BELOW THE STATUS BAR, not
            92% of it. At 92% its top edge landed 9px under the safe area,
            inside the editor bar, and the top pixel of the bar's buttons
            showed above the sheet as violet slivers at its corners. At 1 the
            sheet starts where the bar's buttons are not, and what shows
            around its corners is the bar's own dark strip. */}
        {/* THE SAME MOTION AS THE EDITOR'S OWN SHEET (round 23, the owner:
            "more smooth and clean on open and close, similar to the mobile
            bottom sheet of the sidebar"). It faded as it moved, over 320ms:
            a full height panel half see-through over the canvas while it
            rose and fell. Now a solid slide on the sidebar's curve and time,
            nothing else changing. */}
        {isMobileView && aiMounted && !teamMember && (
          <MobileEditorSheet open={aiOpen} onOpenChange={(next) => setAiOpen(next)} openFull layer="raised" peekHeight={0} detents={AI_SHEET_DETENTS} keyboard="composer">
            <ThemeChat
              variant="sheet"
              sendRequest={startSend}
              onSendRequestTaken={startTaken}
              installId={installId}
              page={currentPage}
              sections={sections}
              settings={aiSettings}
              selectedSectionId={aiSelected}
              selectedBlockId={aiSelectedBlock}
              store={aiStore}
              onRunStart={startAiRun}
              onRunEnd={backupAfterTask}
              onUndoRun={undoAiRun}
              onBusyChange={setAiBusy}
              onOp={queueAiOp}
              onClose={closeAiSheet}
              onConnectAi={connectAiFromChat}
              onSourcesChanged={reloadAiSources}
              onPageWritten={aiPageWritten}
              onSourceWritten={aiSourceWritten}
              onWorkingChange={aiWorkingChange}
              onRunFinished={aiRunFinished}
              onWriteStart={handleWriteStart}
              onWriteDone={handleWriteDone}
              onWriteFailed={handleWriteFailed}
              onWriteCancel={handleWriteCancel}
              onOpenCodeEditor={openAiCodeFromSheet}
            />
          </MobileEditorSheet>
        )}

        {/* ── Canvas ──
            The `<main>` is NOT scrollable. It just paints the gray surround
            and centers the preview card. The preview card itself
            (`#wb-preview-root`) IS the scroll container on both desktop and
            mobile — which means:
              • Sticky headers inside the preview stick to the TOP of the
                card, not to the top of the editor viewport.
              • Scrolled content can never visually escape the card's
                rounded corners into the editor topbar.
        */}
        <main
          ref={canvasMainRef}
          className={cn(
            // `relative` so the code pane and the mode switch can sit over
            // the canvas without leaving the flex layout.
            "relative flex-1 min-w-0 overflow-hidden flex justify-center",
            // The same 20px the panels round by. Both corners, always: the
            // shelf runs behind this on the right whether the AI is open or
            // not, so there is never a side of it butted against the window.
            // Nothing on a phone, where there is no shelf to stand on.
            !isMobileView && "rounded-t-[20px]",
            /**
             * LIGHT. THE BUILDER IS A LIGHT PRODUCT.
             *
             * This has been dark twice, and both times for the same reason:
             * a card needs something behind it for its rounded corner to be
             * a corner, and dark is the easy way to get that. It is also the
             * wrong way here. The bar is chrome and is meant to be dark; the
             * canvas is the page you are working on, and a near-black field
             * around it makes the builder read as two products, one of them
             * with a hole in the middle. On a phone preview the hole is most
             * of the screen.
             *
             * ONE LIGHT GREY, for both jobs it has. It is the shelf the
             * panels stand on, seen in the gaps between them and around
             * their top corners; and in a device preview it is the surface
             * the device stands on, which is what it always was. The same
             * surface either way, so there is one tone below the bar and not
             * two.
             *
             * Rounded now. It was square for as long as a corner was being
             * drawn INSIDE it and had to paint outside its own arc; nothing
             * is drawn there any more, and the radius belongs on the box
             * whose colour it shapes.
             */
            isMobileView ? "bg-background" : "bg-[#eef1f5]",
            // On an actual mobile viewport the preview fills the viewport
            // (no gray gutter, no phone-chrome) — it IS the phone. On desktop
            // the tablet and phone buttons render a device-width card centred
            // vertically with gray gutters, and the sections inside measure
            // that card rather than the browser window.
            isMobileView
              ? "items-start p-0"
              /**
               * A CARD ON THE SHELF, LIKE THE PANELS EITHER SIDE OF IT.
               *
               * Rounded on both top corners and open at the bottom, which is
               * the shape the sidebar and the AI have. A device preview is a
               * card floating inside this one instead, so that one is
               * rounded all the way round.
               */
              : device === "desktop" ? "items-stretch p-0" : "items-center py-6 px-6",
          )}
          /**
           * The sheet is pinned to the viewport, so the canvas keeps its peek
           * clear itself — with the number the sheet PUBLISHES, measured on
           * this device, not a second computation of the same sum in CSS.
           * The 72px fallback is the peek before any inset, for the frame
           * before the sheet has measured itself.
           */
          style={isMobileView ? { paddingBottom: "var(--wb-sheet-peek, 72px)" } : undefined}
        >
          <CodePane
            installId={installId}
            visible={previewMode === "code"}
            fullScreen={isMobileView}
            onClose={() => setPreviewMode("preview")}
            codeFilePath={codeFilePath}
            codeFileAt={codeFileAt}
          />
          {/*
            GOING BACK, IN THE CANVAS. The canvas loader's look (white, the
            nine squares, one line) over the canvas only, from the press of
            Back until the page behind arrives: the bar and the sidebar stay
            as they were, so leaving reads as this page finishing rather than
            the whole window going white (lib/website-builder/exit-hold.ts).
            Over the code pane too, which shares this area.
          */}
          {leaving && (
            <div
              className="wb-exit-canvas absolute inset-0 z-[60] flex items-center justify-center bg-white"
              data-exit-canvas=""
              role="status"
              aria-live="polite"
            >
              <BuilderLoader className="wb-loading-line" tone="light" lines={["Going back"]} />
            </div>
          )}
          {/* ── The card's rounded corners survive its scrollbar ──
              A scrollbar is laid out and painted inside the scroll
              container's own box, and it is NOT held inside that box's
              border-radius. So while the card was itself the scroller, the
              bar painted a square 12px column straight through both
              right-hand arcs: measured in Chromium, every one of the 44
              pixels that the radius should have cut away was painted, at the
              top corner and the bottom one. The corner read square on the
              right and round on the left, which is what was reported.

              Styling the bar is not the way out of that. It was tried, and
              `::-webkit-scrollbar` rules are what convert a platform overlay
              scrollbar into a classic one, which then reserves a column of
              layout — the white strip down the right of the builder. This
              wrapper leaves the scrollbar alone entirely and clips it
              instead: the radius lives out here, on a box that does not
              scroll, and `overflow: hidden` cuts everything the arc excludes,
              the scrollbar included. Same measurement afterwards: 0 of 44 at
              the top, 1 at the bottom, that one being the arc's antialiasing.

              It carries the card's size and shape; the scroller inside it is
              simply 100% of it. See scripts/check-canvas-corner.mjs. */}
          <div
            ref={canvasFrameRef}
            className={cn(
              /* wb-canvas-frame: the window every section on the page sees.
                 A section's `position: fixed` menu, its 100vh and its width
                 queries all answer to this card, never to the editor around
                 it (app/globals.css, lib/storelib-theme/storelib/css.ts). */
              /* Never `transition-all`: a size switch is a view transition (switchCanvas, wb-canvas in app/globals.css), which a CSS transition on the card would fight. Opacity only, for the code pane. */
              "wb-canvas-frame relative overflow-hidden transition-opacity duration-300",
              // Fading the whole card, not just the scroller, so the corner
              // clip goes with it.
              //
              // NOT ON A PHONE. There the code pane is a full-screen opaque
              // page over this, so the fade buys nothing, and it costs the
              // canvas: WebKit can drop the scrolling layer of a
              // `-webkit-overflow-scrolling: touch` scroller whose ancestor
              // animated opacity to zero and back, after which the preview
              // takes no touch input until layout is rebuilt. That is one of
              // the ways "the preview will not scroll after the code editor"
              // happens, and the one every earlier fix left in place.
              previewMode === "code" && !isMobileView && "opacity-0 pointer-events-none",
              isMobileView
                ? "w-full rounded-none"
                : device === "desktop"
                  ? "rounded-t-[20px] w-full"
                  // A phone or a tablet is a card floating on the canvas, so
                  // it needs the edge and the lift a card has. On the dark
                  // surround the contrast did that job; on a light one it has
                  // to be drawn.
                  : "rounded-2xl ring-1 ring-black/[0.06] shadow-[0_18px_50px_-20px_rgba(15,23,42,0.28)]",
            )}
            style={
              isMobileView
                ? { width: "100%", height: "100%" }
                : device === "desktop"
                  ? { height: "100%" }
                  : {
                      /**
                       * A device-shaped card at the device's real width. The
                       * sections inside measure THIS, so the width is the
                       * whole preview — not a frame drawn around a desktop
                       * layout.
                       *
                       * `maxWidth: 100%` so a narrow canvas — sidebar open,
                       * AI panel open, laptop screen — shrinks the tablet
                       * card instead of letting it overflow and clip. The
                       * layout it shows is then honest about the width it
                       * actually got.
                       */
                      width: `${DEVICE_WIDTH[device]}px`,
                      maxWidth: "100%",
                      height: "min(900px, 100%)",
                      flex: "0 1 auto",
                    }
            }
          >
          <div
            id="wb-preview-root"
            /**
             * THE SCROLL THAT STOPS.
             * iOS hands a scroll gesture to the parent when the scroller is
             * exactly at its top or bottom, and the parent here is
             * `overflow: hidden` on purpose — so the gesture goes nowhere,
             * and every touch after it until the finger reverses is eaten.
             * `overscroll-behavior: contain` is the modern answer and is set
             * below; this is the belt to its braces: nudge one pixel off
             * either end at touchdown so there is never a hand-off to make.
             *
             * This is the model the editor scrolled perfectly with, and it
             * is back exactly as it was. See "NO WATCHDOG ON THE CANVAS"
             * above for what was actually freezing it.
             */
            onTouchStart={(e) => {
              // A finger down is somebody scrolling on purpose: let go of the pin.
              touchingCanvas.current = true
              releaseStrayDrawerHold(e.currentTarget, lockHolders(e.currentTarget))
              if (!isMobileView) return
              const el = e.currentTarget
              /* Not under the site's open menu: the canvas is held still for
                 it, and this nudge was the one thing still moving it. */
              if (el.hasAttribute(SITE_DRAWER_OPEN_ATTRIBUTE)) return
              const max = el.scrollHeight - el.clientHeight
              if (max <= 2) return
              if (el.scrollTop <= 0) el.scrollTop = 1
              else if (el.scrollTop >= max) el.scrollTop = max - 1
            }}
            onTouchEnd={() => { touchingCanvas.current = false }}
            onScroll={() => noteCanvasScroll()}
            onWheelCapture={(e) => {
              touchingCanvas.current = true
              /* A drawer's hold on the canvas that no drawer is counted for is let go (canvas-scroll.ts, releaseStrayDrawerHold). */
              releaseStrayDrawerHold(e.currentTarget, lockHolders(e.currentTarget))
            }}
            /**
             * =============================================================
             *  WITH THE INSPECTOR ON, THE CANVAS IS NOT A PAGE YOU BROWSE
             * =============================================================
             * Two things a tap does by default, and both of them move the
             * canvas out from under the person who tapped.
             *
             * A LINK FOLLOWS. Sections written in the theme language have
             * their links intercepted; sections rendered by a React
             * component wire that up per link, and the ones that were
             * missed navigate for real. Measured by the probe: a tap on a
             * card in the features grid took the whole builder to
             * /products. An `href="#"` is worse in the quiet way, because
             * it goes nowhere and scrolls to the top on the way.
             *
             * A CONTROL TAKES FOCUS. A focused button or field is scrolled
             * into view by the browser itself, before any code here runs,
             * and on a short page the only place it can scroll to is the
             * top. That is the jump reported as "click a section and it
             * takes me back to the top, quick, like a glitch".
             *
             * So with the inspector on, a press inside the canvas does not
             * focus and a click does not follow a link. Both are capture
             * handlers on the scroller, which is the one place every
             * section passes through, whatever it is written in. Neither
             * touches `touchmove`, so scrolling is untouched: a mouse event
             * is synthesised after the browser has already decided the
             * gesture was not a scroll.
             *
             * With the inspector OFF the canvas is a preview again and both
             * are gone, which is the mode for walking the site.
             */
            /*
              EXCEPT ON SOMETHING YOU TYPE IN. Cancelling the press stops a
              control taking focus, which is the point: a focused button is
              scrolled into view by the browser and on a short page that is
              a jump to the top. A FIELD is the opposite case — refusing it
              focus means the caret never lands and nothing can be typed,
              which is the header's search field doing nothing with the
              inspector on.

              So a real editing control keeps its press. Everything else,
              which is every button and link the canvas draws, still loses
              it and still only selects.
            */
            /**
             * ═════════════════════════════════════════════════════════════
             *  A PRESS TAKES NO FOCUS, AND NOW ALSO ON A LINK BEING FOLLOWED
             * ═════════════════════════════════════════════════════════════
             * With the inspector on, nothing in the canvas takes a press:
             * a focused control is scrolled into view by the browser before
             * any code here runs, and on a short page the only place it can
             * scroll to is the top.
             *
             * With the inspector OFF the canvas is a preview, controls work
             * and this did nothing at all — which is the mode somebody is in
             * when they follow a link. A press on a footer link focused it,
             * the browser scrolled the canvas just far enough to bring a link
             * at the bottom of the page fully into view, and then the page
             * changed: the nudge in "it glitches up a little and then opens
             * the page".
             *
             * So the one exception now applies in both modes, and only where
             * focus cannot matter: a link the canvas is about to follow
             * itself. See isCanvasNavigationLink.
             */
            onMouseDownCapture={(e) => {
              const target = e.target as unknown as ClickTargetLike | null
              /* A field refused focus is a field the caret never reaches. */
              if (isTypingTarget(target)) return
              if (inspectorEnabled || isCanvasNavigationLink(target)) e.preventDefault()
            }}
            /**
             * And this pair is not about the inspector at all: the canvas
             * never takes the BROWSER anywhere, in either mode. A link goes
             * through the editor's own `onEditorNavigate`, which changes the
             * page being edited; a form in here has nowhere to post to, and
             * a section written in the theme language has no submit handler
             * running in the editor, so its button submits for real and the
             * builder is gone. That is the "it redirected me and I am back at
             * the top" in the report. Only the DEFAULT is blocked: every
             * handler, ours and the section's, still runs.
             */
            onClickCapture={(e) => {
              /**
               * ═════════════════════════════════════════════════════════════
               *  A LINK IN THE FOOTER IS A LINK, EVEN WHILE EDITING
               * ═════════════════════════════════════════════════════════════
               * With the inspector on a tap only selects, because a thumb
               * lands on the header's logo and its nav as often as beside
               * them, and every one of those taps used to change the page
               * under somebody who meant to select a section.
               *
               * THE HEADER AND THE FOOTER ARE NOT THAT. They are the site's
               * navigation: their links ARE their content, there is barely
               * any space around them to aim for, and a nav you cannot
               * follow while looking at the site is a nav you cannot check.
               * The three policy links every site now ships live in one of
               * them.
               *
               * This was the footer alone for one deploy, on the reasoning
               * that a thumb finds the header's logo by accident. It does,
               * and the accident it used to cause is fixed elsewhere: a tap
               * that navigates now lands at the TOP of the page it opened,
               * which is where a navigation is supposed to leave you, so it
               * reads as having gone somewhere rather than as a jump.
               *
               * `data-chrome` is header and footer and nothing else, which
               * is exactly the rule. A link in a hero or a feature card
               * still only selects: that one IS content being edited, and a
               * tap on it is far more often aimed at the section behind it.
               *
               * Only for a path inside this site. An external link still
               * does nothing, because leaving the editor is not what that
               * tap meant either.
               */
              const el = e.target as HTMLElement | null
              const anchor = el?.closest?.("a[href]") as HTMLAnchorElement | null
              const inNav = !!anchor?.closest?.("[data-chrome]")
              /**
               * ═════════════════════════════════════════════════════════════
               *  EXCEPT WHEN THE LINK IS IN AN OVERLAY, WHICH OWNS ITS EXIT
               * ═════════════════════════════════════════════════════════════
               * `stopPropagation` in the CAPTURE phase ends the dispatch: the
               * anchor's own handler never runs. For a link in a header bar
               * that is fine, there is nothing else to do. For a link in the
               * open mobile menu it is the bug.
               *
               * That menu is a dialog over the whole screen, and its handler
               * is what closes it. Swallowed, the page underneath changed and
               * the menu stayed up covering it — so a tap read as doing
               * nothing at all, which is exactly how it was reported. The
               * navigation had happened; nobody could see it.
               *
               * So a link inside a dialog is left to the dialog. It slides
               * out first and changes the page after, which is what a menu on
               * any site does. Measured by scripts/check-nav-drawer.mjs,
               * whose editor handler is a spy: it recorded no calls at all
               * while this branch took them.
               *
               * `data-self-nav` is the same rule for an overlay that is not
               * a dialog. The header's search panel is one: it replaces the
               * header row rather than covering the screen, so it is not
               * modal and must not claim to be, and its result links had the
               * same problem. Clicking one changed the page and left the
               * panel sitting open over the product it had just opened.
               */
              const ownsItsExit = !!anchor?.closest?.('[role="dialog"], [data-self-nav]')
              const href = anchor?.getAttribute("href")?.trim() ?? ""
              const internal = href.startsWith("/") && !/^\/\//.test(href)

              if (leavesThePage(e.target as unknown as ClickTargetLike | null)) e.preventDefault()

              /* A download in the preview opens the file in a tab of its own (canvas-intercept.ts, fileLinkHref). */
              const file = inspectorRef.current ? null : fileLinkHref(e.target as unknown as ClickTargetLike | null)
              if (file) {
                window.open(new URL(file, window.location.href).href, "_blank", "noopener,noreferrer")
                return
              }

              if (inNav && internal && !ownsItsExit) {
                e.stopPropagation()
                handleEditorNavigate(href, true)
              } else if (anchor && !ownsItsExit && href.includes("#")) {
                /*
                  A LINK TO A SECTION OF THIS PAGE SCROLLS THE CANVAS TO IT,
                  wherever the link is: a button in a hero, a footer link
                  written as `#faq`. Only when the editor's own rule says it
                  is an anchor here, which is never for a section's link
                  while the inspector is on (a tap there selects). A section
                  that also follows its own links asks for the same scroll,
                  and the second ask is the same scroll (section-motion.ts).
                */
                const decision = resolveEditorHref(href, {
                  currentPage: currentPageRef.current,
                  inspectorEnabled: inspectorRef.current,
                  fromNav: inNav,
                  shopPath: SHOP_PATH,
                  customPageKeys: customPagesRef.current.map((p) => p.key),
                })
                if (decision.kind === "anchor") handleEditorNavigate(href, inNav)
              }
            }}
            onSubmitCapture={(e) => e.preventDefault()}
            className={cn(
              /**
               * `isolate` is the whole reason the page switcher's panel stopped
               * being drawn over by the site's own header. A theme header is
               * `sticky z-[60]`, the editor's bar is `z-50`, and while this
               * card created no stacking context of its own those two numbers
               * were compared in the same place — so a site's header won, and
               * painted across a menu belonging to the editor. Isolating the
               * card means nothing inside it can ever climb out of it.
               */
              // No border. A hairline around a card that is flush with the
              // chrome is a seam, and at the rounded corner it is the little
              // hook of grey that kept showing up there.
              // Leaving for the code fades rather than cuts: `invisible`
              // removed the site between one frame and the next, which is the
              // flash you see as the code arrives. Opacity keeps the scroll
              // position and hands over on the same curve — it is on the
              // wrapper now, so the card fades as one piece.
              //
              // No border. A hairline around a card that is flush with the
              // chrome is a seam, and at the rounded corner it is the little
              // hook of grey that kept showing up there. The rounding itself
              // is the wrapper's; this box is square and simply fills it.
              "relative isolate bg-white flex flex-col overflow-y-auto overflow-x-hidden border-0 rounded-none w-full h-full",
              // On a desktop the native bar is hidden and CanvasScrollbar,
              // below, draws one over the card. A phone keeps its own.
              !isMobileView && "wb-canvas-hidebar",
            )}
            style={
              isMobileView
                ? {
                    // The card is the scroller. Say so to the browser: a
                    // vertical drag here is a scroll and nothing else, and a
                    // scroll that reaches the end stays in the card rather
                    // than bouncing the page, which on iOS is where a touch
                    // scroll gets stuck.
                    touchAction: "pan-y",
                    overscrollBehavior: "contain",
                    WebkitOverflowScrolling: "touch",
                  }
                : undefined
            }
          >
            {/* Inner wrapper — used to be the scroll container; now just
                a flex-col so the footer sits at the bottom. */}
            <div className="flex flex-col w-full flex-1">
            {/**
              * ONE SURFACE, AND THE LOADER IN THE MIDDLE OF IT.
              *
              * This was three stacked blocks in three tints, which drew a
              * hard edge across the canvas wherever one ended — the cut
              * between the white and the grey. A page that is loading is one
              * empty page, so it is one colour, and the only thing on it is
              * centred in the whole of it rather than in the top half.
              *
              * It waits a third of a second before appearing: below that a
              * person reads the pause as the interface being quick, and a
              * loader in that window makes a fast load feel slow.
              *
              * And it LEAVES rather than vanishes. Laid over the card, it
              * stays for a beat after the page has arrived and fades out
              * across it while the page rises in underneath — the swap used
              * to happen in one frame, which is the cut that read as cheap.
              */}
            {(canvasCovered || canvasLoaderLingers) && (
              <div
                className="wb-canvas-loader absolute inset-0 z-10 flex items-center justify-center bg-[#f4f5f7]"
                data-leaving={!canvasCovered}
                aria-hidden={!canvasCovered}
              >
                {/*
                  THE LOADER ALONE, ON A CLEAN CARD (round 16, the owner: "no
                  skeleton structure behind the loading animation"). Round 12
                  drew a grey outline of a page here, because the loader waited
                  half a second and the card was blank white until then. The
                  outline is gone, and opening the editor shows the loader from
                  the first frame instead (showCanvasLoader), so the card is
                  never blank and never a skeleton. The card is the editor's own
                  light grey while it waits, never a white sheet, and fades
                  into the page when it arrives.
                */}
                {/* Round N: opening on a build, the canvas is the building state from its first frame, the same picture the Website page showed. */}
                {(showCanvasLoader || openHold) && buildLive ? (
                  <div className="absolute inset-0 flex bg-white" data-building-opening="">
                    <BuildingCanvas step={buildStep ?? tt("Opening the editor")} />
                  </div>
                ) : (showCanvasLoader || openHold) && (
                  <BuilderLoader
                    /* `relative`: above the outline, which is positioned. */
                    className="wb-loading-line relative"
                    tone="light"
                    lines={
                      loading || openHold
                        ? ["Loading the editor", "Fetching your sections", "Just a moment"]
                        : ["Loading the page", "Just a moment"]
                    }
                  />
                )}
              </div>
            )}

            {/* Still opening after OPEN_SLOW_MS: said, with Try again, over the loader (round 51). */}
            {loading && loadSlow && !loadFailed && (
              <div className="absolute inset-0 z-10 bg-[#f4f5f7]">
                <CanvasProblem
                  kind="editor-still-opening"
                  title={tt("Still opening your website")}
                  body={tt("Storelib is slow to answer. It keeps trying, or you can try again now.")}
                  onRetry={() => {
                    setLoadAutoTries(0)
                    void loadData()
                  }}
                />
              </div>
            )}

            {loadFailed && !loading && (() => {
              /* Round 50: words for what happened (lib/website-builder/load-problem.ts), never "check your connection" over a server that was slow. */
              const problem = explainLoadProblem(loadFailure ?? { online: true }, loadAutoTries < LOAD_AUTO_RETRY_MS.length)
              return (
                <div className="absolute inset-0 z-10 bg-white">
                  <CanvasProblem
                    kind={`editor-${problem.kind}`}
                    title={problem.title}
                    body={problem.body}
                    onRetry={() => {
                      setLoadAutoTries(0)
                      void loadData()
                    }}
                  />
                </div>
              )
            })()}

            {!canvasBusy && (
              /**
               * ═══════════════════════════════════════════════════════════
               *  NOT KEYED BY THE PAGE. THAT WAS THE FLASH.
               * ═══════════════════════════════════════════════════════════
               * `key={currentPage}` threw away the ENTIRE canvas on every
               * page change and built a new one, which is a frame with
               * nothing in it followed by a 360ms rise-in of the whole page
               * from 6px down. On a switcher click, on a nav link, on the
               * logo: the site visibly fell into place every time, and no
               * amount of fixing the ORDER of the state updates could help,
               * because the remount happens whatever order they arrive in.
               *
               * Without the key React reconciles instead: the header and
               * footer are the same instances and do not move at all, and
               * only the body sections that actually differ are replaced.
               *
               * The rise-in is kept, and it still plays exactly once — when
               * this element mounts, which is when `canvasBusy` first goes
               * false and the editor finishes loading. Arriving at the
               * builder is worth an entrance; walking between two pages of
               * a site you are editing is not.
               */
              <div className="wb-canvas-in flex w-full flex-1 flex-col">
              {/**
               * THE SAME PAGE THE STOREFRONT RENDERS.
               *
               * The canvas used to assemble a page of its own: its own
               * announcement bar, its own header-first-footer-last rule, its
               * own wrapper — and it applied neither the theme's background
               * colour nor its body font, both of which the published page
               * did. So a creator designed against a white page in Inter and
               * published something else.
               *
               * ThemePage owns chrome, ordering and the theme's own CSS. What
               * stays here is the only thing that is genuinely the editor's:
               * how a section is rendered, with selection, hovering and the
               * device mode on it.
               */}
              <ShownSection store={pickStore} panel={selectedPanel} selected={selectedSectionId}>{(shownSectionId) => canvasCompat ? (
                /* An imported Shopify theme: drawn by the same function its website is (components/website-builder/compat/compat-canvas.tsx). */
                <CompatCanvas
                  installId={installId}
                  filesVersion={compatFilesVersion}
                  replaceDocument={replaceDocument}
                  sources={storelibSources}
                  theme={canvasThemeSettings as Record<string, unknown>}
                  pageKey={currentPage}
                  sections={canvasSections as unknown as StoredSection[]}
                  products={shopCards}
                  catalog={catalogCardsForCanvas}
                  productId={currentPage === "product" ? selectedProductId : null}
                  collections={compatCollections}
                  menus={compatCanvasMenus}
                  pageKeys={rowPageKeys}
                  shopName={typeof canvasThemeSettings.brand_name === "string" && canvasThemeSettings.brand_name ? canvasThemeSettings.brand_name : creatorFacts?.storeName || creatorFacts?.name || "My store"}
                  selectedSectionId={shownSectionId}
                  selectedBlockId={selectedBlockId}
                  /* The switch itself, not the fade behind it: the frame fades its own marks (canvas-bridge.ts), and a page that has stopped selecting must stop outlining on the same press. */
                  inspectorEnabled={inspectorEnabled && !fullView}
                  onSelect={selectFromCompatCanvas}
                  onAddSectionAt={openAddSectionBetween}
                  blockLevels={canvasBlockLevels}
                  onAddBlockAt={addBlockFromFrame}
                  onNavigate={navigateCompatCanvas}
                  onPageShown={setCompatShownPage}
                  onPageFailed={compatPageFailed}
                  onIntent={intentInCompatCanvas}
                  onLiveOnly={liveOnlyInCompatCanvas}
                  onPainted={onCompatPainted}
                  sourcesReady={canvasSourcesReady}
                  dataReady={liveCardsRead}
                  siteUrl={websiteUrl}
                  warm={compatWarm}
                  language={compatLanguage}
                  markets={compatMarkets}
                  storeCurrency={previewMarket.base}
                />
              ) : (
              /* With a section just added, drawn before the editor has it (addSection, A SECTION JUST ADDED, CANVAS FIRST). */
              <WithAddedSection store={addedStore} page={sectionsOnPage.page} sections={drawnShown}>{(drawnWithAdded, added) => (
              <EditorCanvasPage
                theme={canvasThemeShown}
                sources={storelibSources}
                pageTemplate={templateForPage(currentPage)}
                sections={drawnWithAdded}
                storefrontData={canvasData}
                arrivedId={arrivedId}
                buildReserve={buildLive || buildSettling}
                arrival={arrivalRef}
                inspectorEnabled={canvasInspecting && !fullSettled}
                selectedSectionId={added.last ?? shownSectionId}
                device={device}
                headerDevice={headerDevice}
                /**
                 * What the canvas card's top corners are cut to, so the
                 * selection ring on the top section can be cut to the same
                 * thing. It was a literal 12 in there while the card moved
                 * from 16 to 22 to 20, and a 12px ring inside a 20px card
                 * pushes its corner out past the card's curve, where the
                 * card's own `overflow: hidden` takes a bite out of it. That
                 * is the chewed blue corner that was reported.
                 */
                canvasRadiusPx={isMobileView ? 0 : device === "desktop" ? 20 : 16}
                bodyCount={bodyCount + (writingShown ? 1 : 0) + added.count}
                building={building}
                onSelectSection={selectSectionFromCanvas}
                onAddSection={openAddSection}
                onAddSectionAt={openAddSectionAt}
                onEditorNavigate={handleEditorNavigate}
                missingPath={missingPath}
                /**
                 * Opening the create dialog with the address already typed
                 * in: the person has just told us what they want it called
                 * by clicking a link to it.
                 */
                onCreateMissingPage={createMissingPage}
                shopCards={shopCardsShown}
                installId={installId}
                words={previewLang.words}
                display={canvasDisplay}
                language={canvasChoice}
                languagePreview={canvasSwitch}
                storeCurrency={previewMarket.base}
              />
              )}</WithAddedSection>
              )}</ShownSection>
              {/* The sections Storelib AI is working on, and the ones it just changed. Over the page, never in its way. */}
              <AiWorkingOverlay working={aiWorkingIds} settled={aiSettledIds} label={aiWorkingLabel} />
              </div>
            )}
            </div>
            {/* Takes the pointer over the page while the wheel moves it, so hover does not repaint a frame (wheel-hold.ts). Last, and no room. */}
            {!isMobileView && <div aria-hidden data-wb-wheel-shield="" className="wb-wheel-shield" />}
          </div>
          {!isMobileView && <CanvasScrollbar targetId="wb-preview-root" />}
          {/* The page being left, held here until the next one is drawn (canvas-still.ts). */}
          <CanvasStillHost />
          {/* end of the rounded clipping wrapper */}
          </div>
          {/* Round 12: Add block between two blocks of a section, over the canvas (canvas-block-insert.tsx), and the block library it opens. */}
          <BlockPickerProvider theme={settingsDraft} sources={storelibSources} compatInstallId={compatInstall ? installId : null}>
            <BlockPickerHandle handle={blockPickerRef} />
          </BlockPickerProvider>
          {!canvasCompat && (
            <CanvasBlockInserter rootId="wb-preview-root" enabled={canvasInspecting && !fullView && previewMode === "preview"} levels={canvasBlockLevels} onInsert={addBlockFromCanvas} />
          )}
          {/* The selected section's own toolbar, over the canvas. Only with
              the inspector on: with it off the canvas is a plain preview and
              nothing in it is selectable. */}
          {canvasInspecting && !fullView && !isMobileView && previewMode === "preview" && <ShownSection store={pickStore} panel={selectedPanel} selected={selectedSectionId}>{(shownSectionId) => {
            const current = sections.find((x) => x.id === shownSectionId)
            if (!current) return null
            /* Moved inside its own group; the header and the footer themselves are not moved, copied or deleted from here. */
            const group = groupOf(current)
            const body = splitGroups(sections)[group]
            const idx = body.findIndex((x) => x.id === shownSectionId)
            const chrome = (group === "header" || group === "footer") && isKind(current, group, kindOfType)
            /*
              A BLOCK SELECTED IS WHAT THE TOOLBAR ACTS ON (round 1023). With a
              price selected inside a product's information, Move up moved the
              whole section. The toolbar over a selected block moves it among
              its own siblings (static blocks stay where the template put
              them), and duplicates, hides and deletes it, as the block's own
              menu in the sidebar does. The built-in header's links are its
              own panel's, not here.
            */
            const blockKey = selectedBlockId && selectedSectionId === shownSectionId && current.type !== "header" ? selectedBlockId : null
            const blockSchema = blockKey ? schemaFor(current.type, storelibSources, librarySchemas) : null
            const blockHit = blockKey && blockSchema ? resolveBlock(current, blockSchema, blockCatalog, blockKey) : null
            if (blockKey && blockHit && shownSectionId) {
              const sid = shownSectionId
              const path = resolvePath(current.blocks, blockKey)
              const steps = path ? blockSteps(current.blocks, path) : { up: false, down: false }
              const fixed = !!blockHit.block.static
              return (
                <SectionToolbar
                  sectionId={sid}
                  target="block"
                  hidden={!!blockHit.block.hidden}
                  isChrome={false}
                  canMoveUp={steps.up}
                  canMoveDown={steps.down}
                  canDuplicate={!fixed && !!path}
                  canRemove={!fixed && !!path}
                  canHide={isStorelibSection(current.type, storelibSources)}
                  onMoveUp={() => moveBlockBy(sid, blockKey, -1)}
                  onMoveDown={() => moveBlockBy(sid, blockKey, 1)}
                  onDuplicate={() => duplicateBlock(sid, blockKey)}
                  onAskAi={teamMember ? undefined : () => {
                    setAiOpen(true)
                    rememberAskDockClosed(false)
                    setAiAsk((n) => n + 1)
                  }}
                  onToggleHide={() => toggleBlockHidden(sid, blockKey, blockHit.virtual)}
                  onRemove={() => removeBlock(sid, blockKey)}
                />
              )
            }
            return (
              <SectionToolbar
                sectionId={shownSectionId}
                hidden={!!current.hidden}
                isChrome={chrome}
                canMoveUp={idx > 0}
                canMoveDown={idx > -1 && idx < body.length - 1}
                onMoveUp={() => shownSectionId && moveSectionBy(shownSectionId, -1)}
                onMoveDown={() => shownSectionId && moveSectionBy(shownSectionId, 1)}
                onDuplicate={() => shownSectionId && duplicateSection(shownSectionId, true)}
                onAskAi={teamMember ? undefined : () => {
                  setAiOpen(true)
                  if (isMobileView) setMobileSidebarOpen(false)
                  else {
                    rememberAskDockClosed(false)
                    setAiAsk((n) => n + 1)
                  }
                }}
                onToggleHide={() => selectedSectionId && toggleSectionHidden(selectedSectionId)}
                onRemove={() => selectedSectionId && removeSection(selectedSectionId)}
                removeNote={pinnedSection(current) ? tt(PINNED_NOTE) : undefined}
              />
            )
          }}</ShownSection>}

          {/* ── Ask Storelib on a computer ──
              A frosted pill at the bottom centre of the canvas, over it and
              out of the layout, so the page does not move when it appears.
              Focusing it opens the conversation above it; Escape or a press
              elsewhere folds it back. Only over the preview: while the code
              or the settings fill the canvas it folds away by itself, still
              mounted, so a change it is making keeps going. The selected
              section's toolbar is drawn above it, and the pill steps out of
              its way when they meet. See components/website-builder/theme-chat.tsx. */}
          {!isMobileView && aiMounted && !teamMember && (
            <ThemeChat
              variant="dock"
              hidden={!aiOpen}
              suspended={previewMode !== "preview" || projectSettingsOpen}
              /* Full screen: it slides under the canvas's edge as the canvas grows, never fades. */
              tucked={fullView}
              openRequest={aiAsk}
              sendRequest={startSend}
              onSendRequestTaken={startTaken}
              installId={installId}
              page={currentPage}
              sections={sections}
              settings={aiSettings}
              selectedSectionId={aiSelected}
              selectedBlockId={aiSelectedBlock}
              store={aiStore}
              onRunStart={startAiRun}
              onRunEnd={backupAfterTask}
              onUndoRun={undoAiRun}
              onBusyChange={setAiBusy}
              onOp={queueAiOp}
              onClose={closeAiDock}
              onConnectAi={connectAiFromChat}
              onSourcesChanged={reloadAiSources}
              onPageWritten={aiPageWritten}
              onSourceWritten={aiSourceWritten}
              onWorkingChange={aiWorkingChange}
              onRunFinished={aiRunFinished}
              onWriteStart={handleWriteStart}
              onWriteDone={handleWriteDone}
              onWriteFailed={handleWriteFailed}
              onWriteCancel={handleWriteCancel}
              onOpenCodeEditor={openAiCodeFromDock}
            />
          )}
        </main>
      </div>

      {/* ── Add a section: components/website-builder/editor/section-library.tsx ── */}
      <SectionLibrary
        open={addSectionOpen}
        onOpenChange={onAddSectionOpenChange}
        onAddSection={addSectionStable}
        schemas={librarySchemas}
        addable={libraryAddable}
        ownTypes={libraryOwnTypes}
        sources={storelibSources}
        compatInstallId={compatInstall ? installId : null}
        theme={settingsDraft}
      />

      {/* ── Add Custom Page Modal ── */}
      <Dialog open={addPageOpen} onOpenChange={setAddPageOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-base">Add New Custom Page</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 pt-1">
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Page title</label>
              <Input
                placeholder="e.g. FAQ, Shipping, Terms..."
                value={newPageTitle}
                onChange={e => setNewPageTitle(e.target.value)}
                className="h-9"
                autoFocus
                onKeyDown={e => { if (e.key === "Enter" && newPageTitle.trim()) handleAddCustomPage() }}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => { setAddPageOpen(false); setNewPageTitle("") }} disabled={addingPage}>
              Cancel
            </Button>
            <Button
              size="sm"
              className="bg-foreground text-background hover:bg-foreground/90 min-w-[70px]"
              onClick={handleAddCustomPage}
              disabled={!newPageTitle.trim() || addingPage}
            >
              {addingPage ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                  Adding...
                </>
              ) : (
                "Add"
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Edit All Product Pages Confirmation Modal ── */}
      <Dialog open={editAllConfirmOpen} onOpenChange={setEditAllConfirmOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl">Are you sure?</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 text-sm text-muted-foreground">
            <p>Editing all product pages means that you can change all your store product pages at the same time from one place.</p>
            <p>For example, you can add a slideshow section to all your product pages simultaneously without needing to add it one by one.</p>
            <p>This is a great way to save a lot of effort while you make bulk changes.</p>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" onClick={() => setEditAllConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              className="bg-foreground text-background hover:bg-foreground/90"
              onClick={() => {
                setEditAllProductPages(true)
                setEditAllConfirmOpen(false)
                setSelectedProductPage(null)
                setSelectedProductId(null)
              }}
            >
              Start Editing All
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
    </TooltipProvider>
  )
}

// ── Insert-between-sections divider ──────────────────────────
// A 16px tall hover target that reveals a thin line + plus button
// exactly between two sections. Clicking it opens the Add Section
// library with the insert position pre-set.
/**
 * ===========================================================================
 *  THE SAME THING, IN THE CANVAS
 * ===========================================================================
 * The sidebar has had an insert strip between its rows for a while. The
 * canvas had none, so adding a section in the middle of a page meant finding
 * the two rows it belongs between in a list on the left, rather than
 * pointing at the gap on the page where you want it.
 *
 * A full-width strip in the flow, so it takes its own space and cannot
 * overlap the sections on either side of it — the mistake the sidebar's own
 * version documents. At rest it is nothing at all: a page being designed
 * should not have a row of dotted lines running down it. Under the pointer a
 * line draws itself and a button turns in.
 *
 * The plus ROTATES rather than appearing: it comes in from -90°, which is
 * the quarter turn that reads as a control arriving rather than a graphic
 * being switched on. `rotate` and `scale` are named in the transition, not
 * `transform` — Tailwind v4 compiles those utilities to the standalone
 * properties, and a transition naming `transform` animates neither.
 */
/*
  Memoised on its place and the canvas's (stable) add (round 34): the canvas
  draws one per gap, 44 on a long page, and each drew again on every canvas
  render with a new arrow function for its click.
*/
const CanvasInsertStrip = memo(function CanvasInsertStrip({ at, onAdd }: { at: number; onAdd: (at: number) => void }) {
  const onClick = () => onAdd(at)
  /**
   * ===========================================================================
   *  IT COSTS THE PAGE NO HEIGHT
   * ===========================================================================
   * This was `h-6 w-full` in flow, which is 24px of nothing inserted between
   * every pair of sections on the page. The canvas is meant to show what the
   * site looks like, and it was showing a site with a 24px gutter between
   * every section that the published page does not have. A person designing
   * against that is designing against the wrong page.
   *
   * So the element in flow is zero pixels tall and the hit area hangs off it,
   * straddling the boundary. Twelve pixels, six either side: enough to find
   * with a pointer, small enough that a click meant for the section above or
   * below almost never lands in it. Both the line and the button are
   * `pointer-events-none`, so the band is the only hover target and the
   * button being taller than it cannot flicker the hover the way the
   * sidebar's divider once did.
   */
  return (
    /* `wb-ring`: it fades and stops taking a press with the inspector's rings (globals.css, [data-wb-inspect]). */
    <div className="wb-ring relative isolate z-20 h-0 w-full">
    <div
      className="group absolute inset-x-0 -top-1.5 flex h-3 cursor-pointer select-none items-center justify-center"
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      role="button"
      tabIndex={0}
      aria-label="Add a section here"
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return
        e.preventDefault()
        e.stopPropagation()
        onClick()
      }}
    >
      {/* Grey and near-black, not purple. A brand colour drawn across the
          middle of somebody's page is the editor talking over the thing it
          is meant to be showing: the line has to be findable, not loud, and
          the only strong mark is the 24px button that says what it does. */}
      <span className="pointer-events-none absolute inset-x-0 h-[2px] origin-center scale-x-0 bg-[#d4d7dd] opacity-0 transition-[opacity,scale] duration-200 ease-out group-hover:scale-x-100 group-hover:opacity-100 group-focus-visible:scale-x-100 group-focus-visible:opacity-100 motion-reduce:transition-none" />
      <span className="pointer-events-none relative z-10 flex h-6 w-6 -rotate-90 scale-75 items-center justify-center rounded-full bg-[#1a1a2e] text-white opacity-0 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.7)] transition-[opacity,rotate,scale] duration-200 ease-out group-hover:rotate-0 group-hover:scale-100 group-hover:opacity-100 group-focus-visible:rotate-0 group-focus-visible:scale-100 group-focus-visible:opacity-100 motion-reduce:transition-none">
        <Plus className="h-3.5 w-3.5" strokeWidth={2.75} />
      </span>
    </div>
    </div>
  )
})

/**
 * ===========================================================================
 *  THE SELECTED SECTION'S OWN TOOLBAR
 * ===========================================================================
 *
 * Selecting a section in the canvas told you it was selected and then made
 * you go back to the sidebar to do anything about it. This is the handful of
 * things you actually want at that moment, next to the thing itself: move it
 * up, move it down, duplicate it, hide it, delete it.
 *
 * POSITIONED BY MEASUREMENT, NOT BY NESTING. Putting it inside the section
 * would mean threading five callbacks through every one of forty renderers,
 * and it would inherit the theme's own font, colour and stacking. So it
 * lives in the canvas and reads the section's rectangle: top-right of the
 * section, pushed down when the section starts above the fold so it never
 * scrolls out of reach, and hidden entirely when the section has scrolled
 * past.
 */
type ToolbarItemProps = {
  label: string
  onClick: () => void
  disabled?: boolean
  children: React.ReactNode
}
/** A button on the section toolbar, with its tooltip. */
function ToolbarItem(props: ToolbarItemProps) {
  return <ToolbarButton {...props} />
}
/*
  DRAWN AGAIN ONLY WHEN IT CHANGES (round 44). The toolbar renders three or
  four times a pick (where it stands, in the tree, faded in), and each time
  drew every button's tooltip again: about 80 tooltips of a four section
  walk (scripts/check-editor-perf.mjs PART=smooth HOOKS=1). Its handlers are
  stable (useStableHandlers) and every button's icon follows its label, so a
  button with the same label, state and handler is the same button.
*/
const ToolbarButton = memo(function ToolbarButton({ label, onClick, disabled, children }: ToolbarItemProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          disabled={disabled}
          onClick={(e) => {
            e.stopPropagation()
            onClick()
          }}
          className={cn(
            "flex h-8 w-8 items-center justify-center rounded-lg transition-[background-color,color,scale] duration-150",
            "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 active:scale-90",
            "disabled:pointer-events-none disabled:opacity-30",
          )}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  )
}, (a, b) => a.label === b.label && a.disabled === b.disabled && a.onClick === b.onClick)

/** How long the section toolbar takes to arrive, and to leave. */
const TOOLBAR_FADE_MS = 200

/**
 * The toolbar draws again when what it shows changes, not on every render of
 * the editor: its handlers are written inline there, so they are passed on
 * through useStableHandlers (lib/website-builder/stable-handlers.ts).
 */
function SectionToolbar(props: Parameters<typeof SectionToolbarBody>[0]) {
  const handlers = useStableHandlers({
    onMoveUp: props.onMoveUp,
    onMoveDown: props.onMoveDown,
    onDuplicate: props.onDuplicate,
    onToggleHide: props.onToggleHide,
    onRemove: props.onRemove,
    onAskAi: props.onAskAi,
  })
  return <SectionToolbarBody {...props} {...handlers} />
}

const SectionToolbarBody = memo(function SectionToolbarBody({
  sectionId,
  target = "section",
  hidden,
  canMoveUp,
  canMoveDown,
  canDuplicate = true,
  canRemove = true,
  canHide = true,
  isChrome,
  onMoveUp,
  onMoveDown,
  onDuplicate,
  onToggleHide,
  onRemove,
  onAskAi,
  removeNote,
}: {
  sectionId: string | null
  /** What the buttons act on: the section, or the block selected in it (the toolbar still stands at the section's corner). */
  target?: "section" | "block"
  hidden: boolean
  canMoveUp: boolean
  canMoveDown: boolean
  /** A static block is the template's: it is not copied or deleted. */
  canDuplicate?: boolean
  canRemove?: boolean
  /** Hiding a block is a Storelib section's (the block's own menu offers the same). */
  canHide?: boolean
  /** The header and the footer cannot be reordered or removed. */
  isChrome: boolean
  onMoveUp: () => void
  onMoveDown: () => void
  onDuplicate: () => void
  onToggleHide: () => void
  onRemove: () => void
  /** Opens the assistant on the section this toolbar belongs to. */
  /** Absent for a team member (round 42): Ask AI is the store owner's. */
  onAskAi?: () => void
  /** The page's own section (round BC): Delete's tooltip says why it is hidden instead, and pressing it says so too. */
  removeNote?: string
}) {
  const [box, setBox] = useState<{ top: number; right: number } | null>(null)
  /**
   * =====================================================================
   *  IT ARRIVES AND LEAVES, RATHER THAN BLINKING
   * =====================================================================
   * This returned `null` the moment it had nowhere to point, so selecting a
   * section put the toolbar on screen in one frame and scrolling it out of
   * view took it away in one — a hard cut both ways, on the one piece of
   * chrome that follows the pointer around.
   *
   * An element removed from the tree cannot animate its departure, so it
   * stays mounted for the length of the fade and is unmounted after. Three
   * pieces of state, because they answer three different questions: where to
   * draw it, whether it is in the tree, and whether it is faded in.
   */
  const lastBox = useRef<{ top: number; right: number } | null>(null)
  /* A new place from state is taken once; between those, `measure` moves it by hand and keeps it here. */
  const boxSeen = useRef<{ top: number; right: number } | null>(null)
  if (box && box !== boxSeen.current) {
    boxSeen.current = box
    lastBox.current = box
  }
  /*
    PLACED IN WHAT IT IS PLACED IN. It is positioned in the canvas area,
    and its place was read against the scrolling page: the same box at
    Desktop, but in the phone preview the page is a narrower frame in the
    middle and the toolbar stood out at the canvas's right edge, 24px high.
    Read against its own containing box once it is in the page.
  */
  const barRef = useRef<HTMLDivElement>(null)
  const measureNow = useRef<() => void>(() => {})
  const present = box !== null
  const shownNow = useRef(false)
  shownNow.current = present
  const [mounted, setMounted] = useState(false)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (present) {
      setMounted(true)
      return
    }
    setVisible(false)
    const id = window.setTimeout(() => setMounted(false), TOOLBAR_FADE_MS)
    return () => window.clearTimeout(id)
  }, [present])

  /**
   * Faded in on the frame AFTER it is in the tree. Setting the final state
   * in the same commit that mounts it gives the browser one computed style
   * and nothing to interpolate from, which is the cut this exists to remove.
   */
  useEffect(() => {
    if (!mounted || !present) return
    const id = requestAnimationFrame(() => setVisible(true))
    return () => cancelAnimationFrame(id)
  }, [mounted, present])

  useEffect(() => {
    if (!sectionId) {
      setBox(null)
      return
    }
    const scroller = document.getElementById("wb-preview-root")
    if (!scroller) return

    let frame = 0
    const measure = () => {
      frame = 0
      const el = document.getElementById(`wb-section-${sectionId}`)
      /* A site drawer open over the canvas (its menu, its cart) covers the section: the toolbar is not drawn over the drawer. */
      if (!el || scroller.hasAttribute(SITE_DRAWER_OPEN_ATTRIBUTE)) {
        setBox(null)
        return
      }
      const s = scroller.getBoundingClientRect()
      const r = el.getBoundingClientRect()
      // Gone past, above or below: nothing to point at.
      if (r.bottom < s.top + 8 || r.top > s.bottom - 8) {
        setBox(null)
        return
      }
      const top = Math.max(r.top + 10, s.top + 10)
      const host = (barRef.current?.offsetParent as HTMLElement | null) ?? scroller
      const h = host.getBoundingClientRect()
      const next = { top: top - h.top, right: h.right - Math.min(r.right, s.right) + 10 }
      /*
        Where it already is, nothing renders: a section resized under a slider moves its box every frame, and each one rendered every button and tooltip here (round 35).
        And once it is on screen it is moved by hand, not by a render (round 36): following a section brought into view from the sidebar was two commits of every button and tooltip here a frame, which held back the section's settings drawn behind it.
      */
      const bar = barRef.current
      if (shownNow.current && bar) {
        bar.style.top = `${next.top}px`
        bar.style.right = `${next.right}px`
        lastBox.current = next
        return
      }
      setBox((was) => (was && was.top === next.top && was.right === next.right ? was : next))
    }
    measureNow.current = measure
    // Coalesced into a frame: a scroll fires far more often than the screen
    // is painted, and a measurement per event is a measurement thrown away.
    /*
      THE SCROLL MOVES THE BAR. Reading the section's box on every frame
      laid the page out under the finger (the stutter). The bar follows the
      scroll offset, and the boxes are read once the gesture rests.
    */
    let scrolled = scroller.scrollTop
    let settle = 0
    const onScroll = () => {
      noteCanvasScroll()
      const now = scroller.scrollTop
      const bar = barRef.current
      if (shownNow.current && bar && lastBox.current) {
        const top = shiftWithScroll(lastBox.current.top, scrolled, now)
        lastBox.current = { top, right: lastBox.current.right }
        bar.style.top = `${top}px`
      }
      scrolled = now
      window.clearTimeout(settle)
      settle = window.setTimeout(measure, 120)
    }
    const onResize = () => { if (!frame) frame = requestAnimationFrame(measure) }
    measure()
    scroller.addEventListener("scroll", onScroll, { passive: true })
    window.addEventListener("resize", onResize)
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(onResize) : null
    ro?.observe(scroller)
    /* And measured again when one opens or closes. */
    const mo = typeof MutationObserver !== "undefined" ? new MutationObserver(onResize) : null
    mo?.observe(scroller, { attributes: true, attributeFilter: [SITE_DRAWER_OPEN_ATTRIBUTE] })
    return () => {
      if (frame) cancelAnimationFrame(frame)
      window.clearTimeout(settle)
      scroller.removeEventListener("scroll", onScroll)
      window.removeEventListener("resize", onResize)
      ro?.disconnect()
      mo?.disconnect()
    }
  }, [sectionId])
  /* Read again the moment it is in the page, against its own containing box. */
  useLayoutEffect(() => { if (mounted) measureNow.current() }, [mounted])

  /**
   * The last place it was, so a toolbar on its way out has somewhere to
   * fade FROM. While it is visible this is simply where it is now.
   */
  const draw = lastBox.current ?? box
  if (!mounted || !draw) return null

  /* The one component for every button here, made once outside this one (ToolbarItem): a component written inside it was a new kind of element on each render, so every press of a key in the sidebar took the toolbar's buttons out of the page and put new ones in. */
  const Item = ToolbarItem

  return (
    <div
      // Above the sections (9998) and the badge (9999), below the editor's
      // own chrome. It belongs to the editor, not to the page.
      className={cn(
        /**
         * BELOW THE CHROME, ABOVE THE CANVAS.
         *
         * This was `z-[60]`, and it outranked the editor's own top bar — so
         * with the Publish panel open, the toolbar and its tooltip painted
         * across it. The numbers looked safe and were not: `z-index` only
         * ranks things inside one stacking context, and `<main>` has
         * `position: relative` with NO z-index of its own, which creates no
         * context. So this was never being compared with its neighbours in
         * the canvas — it was competing directly with `<header>`'s `z-50` in
         * the editor's root context, and 60 beats 50.
         *
         * 30 puts it over the card (isolated) and the canvas scrollbar (20),
         * and under every piece of chrome. A tooltip cannot cover the panel
         * either once the button it belongs to is behind it.
         */
        "wb-section-toolbar wb-ring absolute z-30 flex items-center gap-0.5 rounded-xl border border-neutral-200/80 bg-white p-1 shadow-[0_8px_28px_-10px_rgba(15,23,42,0.35)]",
        /**
         * Opacity and transform only, and NOT `top`. It tracks its section
         * on every scrolled frame, so a transition on the position would
         * make it swim along behind the page it is pointing at. What
         * animates is its arrival: a few pixels down and a hair small, on
         * the curve a thrown thing settles on.
         */
        /**
         * `translate` and `scale`, NOT `transform`. Tailwind v4 compiles
         * `-translate-y-1` and `scale-[0.97]` to the standalone `translate:`
         * and `scale:` properties, so a transition naming `transform`
         * transitions nothing at all and the movement snaps while the fade
         * runs. Measured: with `transform` named, changing the class starts
         * one transition; with these named, three.
         */
        "transition-[opacity,translate,scale] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
        visible
          ? "pointer-events-auto translate-y-0 scale-100 opacity-100"
          : // Deaf while it leaves: a toolbar nobody can see is not a
            // toolbar anybody should be able to press.
            "pointer-events-none -translate-y-1 scale-[0.97] opacity-0",
      )}
      ref={barRef}
      data-toolbar-target={target}
      style={{ top: draw.top, right: draw.right }}
      onClick={(e) => e.stopPropagation()}
      /*
        THE TOOLBAR NEVER STOPS THE CANVAS SCROLLING (round 1023). It stands
        over the page, outside the scroller, so a wheel over it scrolled
        nothing: the canvas read as frozen for as long as the pointer rested
        on it. The wheel is handed on, to the card or to the imported
        theme's frame, which scrolls itself (canvas-bridge.ts, scroll-by).
      */
      onWheel={(e) => {
        const root = document.getElementById("wb-preview-root")
        if (root && root.scrollHeight > root.clientHeight + 1) root.scrollBy({ top: e.deltaY, left: 0 })
        else document.querySelector<HTMLIFrameElement>("[data-compat-frame='front']")?.contentWindow?.postMessage({ storelib: 1, type: "scroll-by", top: e.deltaY }, "*")
      }}
    >
      {/**
       * ASK STORELIB ABOUT THIS SECTION, from the section itself.
       *
       * The assistant already knows which section is selected; what it did
       * not have was a way in from the thing being looked at. Every other
       * button here changes the section by hand. This one asks for a change
       * in words, which is the same job by another route, so it sits with
       * them rather than in a menu somewhere else.
       */}
      {onAskAi ? (
        <>
          <Item label="Ask AI" onClick={onAskAi}>
            <StorelibLogo size={16} alt="" />
          </Item>
          <span aria-hidden className="mx-0.5 h-5 w-px bg-neutral-200" />
        </>
      ) : null}
      {!isChrome && (
        <>
          <Item label="Move up" onClick={onMoveUp} disabled={!canMoveUp}>
            <ArrowUp className="h-4 w-4" strokeWidth={1.75} />
          </Item>
          <Item label="Move down" onClick={onMoveDown} disabled={!canMoveDown}>
            <ArrowDown className="h-4 w-4" strokeWidth={1.75} />
          </Item>
          <span aria-hidden className="mx-0.5 h-5 w-px bg-neutral-200" />
          <Item label="Duplicate" onClick={onDuplicate} disabled={!canDuplicate}>
            <Copy className="h-4 w-4" strokeWidth={1.75} />
          </Item>
        </>
      )}
      {canHide && (
        <Item label={hidden ? "Show" : "Hide"} onClick={onToggleHide}>
          {hidden ? <Eye className="h-4 w-4" strokeWidth={1.75} /> : <EyeOff className="h-4 w-4" strokeWidth={1.75} />}
        </Item>
      )}
      {!isChrome && (
        <Item label={removeNote ?? "Delete"} onClick={onRemove} disabled={!canRemove}>
          <Trash2 className={cn("h-4 w-4", removeNote && "opacity-40")} strokeWidth={1.75} />
        </Item>
      )}
    </div>
  )
})

/**
 * ===========================================================================
 *  A THEME VALUE UNDER A FINGER, WRITTEN WHERE IT CAN BE SEEN
 * ===========================================================================
 * The theme's CSS variables, written straight onto the page for a theme
 * setting under a finger (lib/website-builder/live-settings.ts useLiveTheme):
 * a page width, a side padding or a corner radius moves on the next frame,
 * before any section has rendered again.
 *
 * NOT ON THE THEME'S ROOT WHILE THE FINGER IS DOWN. A custom property changed
 * on the root restyles every element under it, and the canvas inherits some
 * 465 of them, so on a 44 section page one value on the root cost 85ms of
 * style at 1x CPU and 550ms at 4x, every move, whichever variable it was.
 * Written onto the sections on screen (lib/website-builder/on-screen-
 * sections.ts), the same value cost 6ms and 50ms (measured with
 * scripts/check-editor-live-edit.mjs's page). Only the variables the value
 * changes are written, and only there, plus the page's own background, which
 * shows between sections and is not inherited. When the value is committed
 * the root takes it from React (ThemePage) once, and everything written by
 * hand is taken away.
 */
function canvasThemePatcher(get: {
  committed: () => ThemeSettingsValues
  ids: () => readonly string[]
  onScreen: (id: string) => boolean
  settingsOf: (id: string) => Record<string, unknown> | undefined
}): ((theme: ThemeSettingsValues) => void) & { byVariables: (id: string) => boolean } {
  const written = new Map<HTMLElement, Set<string>>()
  let rootBackground: HTMLElement | null = null
  /*
    A SCHEME COLOUR, ONLY ITS VARIABLES (round 36). A section drawn with its
    scheme as variables (lib/storelib-theme/scheme-vars.ts, its root marked
    data-scheme-vars) is not drawn again while a colour of a scheme moves:
    the variables of its root that the colour changes are written there
    (lib/website-builder/scheme-var-patch.ts), and EditorCanvasPage keeps
    the committed theme for it (byVariables).
  */
  const schemes = schemeVarWriter()
  const committedVars = new WeakMap<object, Record<string, string>>()
  const letGo = (el: HTMLElement, keys: Set<string>) => {
    for (const k of keys) el.style.removeProperty(k)
    written.delete(el)
    holdStill(el, STILL_THEME_ATTR, false)
  }
  const patch = (theme: ThemeSettingsValues) => {
    const root = document.querySelector<HTMLElement>(`#wb-preview-root [${THEME_ROOT_ATTRIBUTE}]`)
    const base = get.committed()
    if (theme === base) {
      schemes.letGo(base as unknown as Record<string, unknown>)
      for (const [el, keys] of [...written]) letGo(el, keys)
      if (rootBackground) { rootBackground.style.removeProperty("background-color"); rootBackground = null }
      if (!root) return
      for (const [k, v] of Object.entries(themeVars(theme))) {
        if (root.style.getPropertyValue(k) !== v) root.style.setProperty(k, v)
      }
      return
    }
    if (schemeColoursOnly(base as unknown as Record<string, unknown>, theme as unknown as Record<string, unknown>)) {
      const roots: SchemeRoot[] = []
      for (const id of get.ids()) {
        if (!get.onScreen(id)) continue
        const el = document.getElementById(`wb-section-${id}`)?.querySelector<HTMLElement>("[data-scheme-vars]")
        if (el) roots.push({ id, root: el, settings: get.settingsOf(id) ?? {} })
      }
      schemes.write(base as unknown as Record<string, unknown>, theme as unknown as Record<string, unknown>, roots)
    } else schemes.letGo(base as unknown as Record<string, unknown>)
    const want = themeVars(theme)
    /* The committed theme's, once per theme: a drag patches against the same one every move. */
    let was = committedVars.get(base)
    if (!was) committedVars.set(base, (was = themeVars(base)))
    const changed = Object.keys(want).filter((k) => want[k] !== was[k])
    /* A variable written in terms of a changed one is substituted where it is declared, so it is written again there too. */
    for (const [k, v] of Object.entries(want)) if (!changed.includes(k) && changed.some((c) => v.includes(`var(${c})`))) changed.push(k)
    const seen = new Set<HTMLElement>()
    for (const id of get.ids()) {
      const el = document.getElementById(`wb-section-${id}`)
      if (!el) continue
      const keys = written.get(el)
      /* Off screen it is drawn with the committed theme (EditorCanvasPage themeFor), and styled with it. */
      if (!get.onScreen(id)) { if (keys) letGo(el, keys); continue }
      /*
        No variable changed (round 12): a value no variable reads, a link
        typed in a menu say, holds nothing still. Marked still anyway, every
        section on screen was restyled whole as the mark went on and again
        as it came off, twice a key (scripts/check-wb-perf-r12.mjs).
      */
      if (!changed.length) { if (keys) letGo(el, keys); continue }
      seen.add(el)
      const own = keys ?? new Set<string>()
      for (const k of own) if (!changed.includes(k)) { el.style.removeProperty(k); own.delete(k) }
      for (const k of changed) {
        if (el.style.getPropertyValue(k) !== want[k]) el.style.setProperty(k, want[k])
        own.add(k)
      }
      written.set(el, own)
      /* Its buttons and colours drawn at the value, not eased towards it (lib/website-builder/edit-still.ts). */
      holdStill(el, STILL_THEME_ATTR, true)
    }
    for (const [el, keys] of [...written]) if (!seen.has(el)) letGo(el, keys)
    if (root && changed.includes("--theme-bg")) {
      root.style.backgroundColor = want["--theme-bg"]
      rootBackground = root
    } else if (rootBackground) {
      rootBackground.style.removeProperty("background-color")
      rootBackground = null
    }
  }
  return Object.assign(patch, { byVariables: schemes.has })
}

/**
 * ===========================================================================
 *  THE CANVAS, AND WHY IT IS ITS OWN COMPONENT
 * ===========================================================================
 *
 * Everything below this line used to be written inline in the editor's
 * render, which meant every one of the site's sections was re-rendered
 * whenever ANY of the editor's state changed. The editor has a great deal of
 * state that has nothing to do with the page: a toast, the publish sheet, the
 * width of the sidebar, which row the pointer is over, where the section
 * toolbar has measured itself to on the last scroll frame. A long page is
 * thirty or forty section renderers, several of them carousels and grids, so
 * on a mid-range phone that is thirty or forty renders of real work to move
 * a toolbar four pixels.
 *
 * Extracted and memoised, it re-renders when the page it is drawing changes
 * and not before. It is a component with props rather than a `useMemo` with a
 * dependency array on purpose: a prop this needs and does not get is a
 * compile error, where a missing dependency is a canvas that quietly stops
 * updating.
 *
 * The callbacks are the whole reason it works, so they must be stable in the
 * parent. `onSelectSection` and `onAddSection` take no closure over a
 * section; they are given the id.
 */
/*
  ── CANVAS PAGE STEPS ──
  What the canvas draws, from the page's own sections, one step at a time.
  The editor memoises each one on its own values, and draws a section just
  added through all four with the same values (drawForCanvas), so the copy
  the canvas shows first is the one it goes on showing.
*/
type PreviewMap = Parameters<typeof localizeSections>[1]
type LibrarySchemas = Parameters<typeof schemaFor>[2]

/*
  The page in the language previewed: the text settings with an approved
  translation, read with the same schemas the website reads, BEFORE its
  placeholders are filled, as the website lays them over (published-site.ts:
  localizer.sections, then dressPage). Filled first, a translation of
  "Get {{ product.title }}" was drawn with its braces showing, and Storelib
  AI's was compared with the filled words, read as outdated and hidden.
*/
function inLanguageStep(list: SectionInstance[], previewMap: PreviewMap | null | undefined, sources: Record<string, string>, schemas: LibrarySchemas, blockCatalog: ReturnType<typeof themeBlockCatalog>): SectionInstance[] {
  if (!previewMap) return list
  return localizeSections(
    list,
    previewMap,
    (t) => schemaFor(t, sources, schemas)?.fields,
    /* The section's own blocks, else the theme's (a heading in a Blocks section), as the website lays them over (custom-schemas.ts textFieldsFrom). */
    (st, bt) => schemaFor(st, sources, schemas)?.blocks?.find((b) => b.type === bt)?.fields ?? blockCatalog[bt]?.fields,
    { approvedOnly: true, fresh: true },
  )
}

/* The page with its placeholders filled, a search listing the shop, and the theme's breadcrumbs under the header. */
function filledStep(list: SectionInstance[], sources: Record<string, string>, schemas: LibrarySchemas, dynamic: ReturnType<typeof dynamicContext>, crumbs: Record<string, unknown>, page: PageKey): SectionInstance[] {
  return withThemeBreadcrumbs(
    withDynamicSources(searchListsTheShop(list), (type) => schemaFor(type, sources, schemas), dynamic),
    crumbs,
    templateForPage(page),
  )
}

/* The product page's product: its options and variants' names, as the live page lays them (render-product.tsx), unless it shows its own words everywhere. */
function optionsStep(list: SectionInstance[], previewMap: PreviewMap | null | undefined, originals: ReadonlySet<string>): SectionInstance[] {
  if (!previewMap) return list
  return list.map((s) => {
    const data = (s.settings as Record<string, unknown> | undefined)?._product_data
    const own = data && typeof data === "object" && originals.has(String((data as Record<string, unknown>).id))
    return data && !own ? { ...s, settings: { ...s.settings, _product_data: localizeOptions(data, previewMap, { approvedOnly: true, fresh: true }) } } : s
  })
}

/* The product in the market previewed, with its real stars. */
function pricedStep(list: SectionInstance[], pricing: { market: unknown; base: unknown; fx: unknown } | null | undefined, locale: string | null | undefined, rating: ReturnType<typeof productRating>): SectionInstance[] {
  if (!pricing && !rating) return list
  const display = pricing ? { market: pricing.market, base: pricing.base, fx: pricing.fx, locale } : null
  return list.map((sec) => {
    const raw = (sec.settings as Record<string, unknown> | undefined)?._product_data
    if (!raw || typeof raw !== "object") return sec
    const data = rating ? { ...(raw as Record<string, unknown>), rating } : raw
    return display ? { ...sec, settings: { ...sec.settings, _product_data: { ...(data as Record<string, unknown>), display } } } : { ...sec, settings: { ...sec.settings, _product_data: data } }
  })
}

/** The canvas's scroller, and the id each section's element is given in it. */
const CANVAS_ON_SCREEN = { rootId: "wb-preview-root", prefix: "wb-section-" }

const EditorCanvasPage = memo(function EditorCanvasPage({
  theme: committedTheme,
  sections,
  arrivedId,
  buildReserve,
  arrival,
  sources,
  pageTemplate,
  inspectorEnabled,
  selectedSectionId,
  device,
  headerDevice,
  canvasRadiusPx,
  bodyCount,
  building = null,
  onSelectSection,
  onAddSection,
  onAddSectionAt,
  onEditorNavigate,
  missingPath,
  onCreateMissingPage,
  shopCards,
  installId,
  storefrontData: canvasStorefrontData,
  words,
  display,
  language,
  languagePreview,
  storeCurrency,
}: {
  theme: ThemeSettingsValues
  sections: SectionInstance[]
  /** A section Ask AI has just put on the page, which arrives rather than appears. */
  arrivedId?: string | null
  /**
   * Round 84: a build is filling this page. The footer is held a screen below the last section (`.wb-build-reserve`,
   * app/globals.css), so a section arriving lands in empty room and never shoves the footer through what is being
   * watched. Measured: layout shift in the canvas over a build 0.62 at 1280 and 0.69 at 390 before, every entry of it
   * the footer moving.
   */
  buildReserve?: boolean
  /**
   * A section just added from the library, with where the page's sections
   * were before it went in. Played by the canvas in the commit that draws it
   * (lib/website-builder/section-arrival.ts).
   */
  arrival?: { current: { id: string; before: Map<string, number>; bottomInset?: number } | null }
  /** Saved .storelib files, path to source; see storelibSources in the editor. */
  sources: Record<string, string>
  /** Which page's sections these are, for `page.template` in a section. */
  pageTemplate: string
  inspectorEnabled: boolean
  selectedSectionId: string | null
  device: DeviceMode
  /** What the header is drawn for: the device, once the card has crossed the header's breakpoint on its way there. */
  headerDevice: DeviceMode
  /** The canvas card's top radius, so a ring inside it is cut to match. */
  canvasRadiusPx: number
  bodyCount: number
  /** Round N: a build is live; an empty page shows what the AI is on instead of "Empty Page". */
  building?: { step: string | null } | null
  onSelectSection: (sectionId: string, blockId?: string | null, field?: ClickTarget | null) => void
  onAddSection: () => void
  onAddSectionAt: (at: number) => void
  onEditorNavigate: (href: string, fromNav?: boolean) => void
  /** An address the site has no page for, so the canvas can say so. */
  missingPath?: string | null
  onCreateMissingPage?: (path: string) => void
  /**
   * The creator's real products, for a section set to draw the shop. The
   * same list the published page gets, mapped through the same `toCard`, so
   * the canvas and the site cannot disagree about a price.
   */
  shopCards: ProductCard[]
  /** Which theme install the canvas is drawing, so a section can ask on its behalf. */
  installId: string
  /** The shop's own facts, the same the live site draws with: lib/website-builder/storefront-data.ts. */
  storefrontData?: import("@/lib/storelib-theme/types").StorefrontData
  /** The shop's own words in the language previewed (lib/markets/ui-words.ts). */
  words?: Record<string, string>
  /** The market previewed: the cart's amounts in its currency, as on the website (storefront-context useMoney). */
  display?: StorefrontDisplay
  /** What the website's language and currency switch offers, drawn under the footer as on the website. */
  language?: SiteLanguageChoice
  /** What a choice in that switch does here: change the preview. */
  languagePreview?: LanguageSwitchPreview
  /** The store's own currency, as Settings › Languages & Currency saved it (/api/store/markets?preview=1 base); empty until read. */
  storeCurrency?: string
}) {
  /* A theme setting under a finger is drawn here, without the editor rendering again (lib/website-builder/live-settings.ts). */
  const committedRef = useRef(committedTheme)
  committedRef.current = committedTheme
  const idsRef = useRef<readonly string[]>([])
  const onScreenRef = useRef<(id: string) => boolean>(() => true)
  const sectionsNowRef = useRef(sections)
  sectionsNowRef.current = sections
  const [patchCanvasThemeVars] = useState(() =>
    canvasThemePatcher({
      committed: () => committedRef.current,
      ids: () => idsRef.current,
      onScreen: (id) => onScreenRef.current(id),
      settingsOf: (id) => sectionsNowRef.current.find((s) => s.id === id)?.settings as Record<string, unknown> | undefined,
    }),
  )
  /* With a committed theme setting's echo too: the sections on screen show a switch or a choice before the page is drawn again whole. */
  const theme = useLiveTheme(committedTheme, patchCanvasThemeVars, { echoes: true })
  /*
    And only by the sections on screen while it is live: the rest keep the
    committed theme, so their memo holds, until the commit draws the page
    once (lib/website-builder/on-screen-sections.ts).
  */
  const themeLive = theme !== committedTheme
  const sectionIds = useMemo(() => sections.map((s) => s.id), [sections])
  const onScreen = useOnScreenSections(sectionIds, themeLive, CANVAS_ON_SCREEN)
  idsRef.current = sectionIds
  onScreenRef.current = onScreen
  /*
    A value the page only reads as a variable (a corner radius, a page width)
    is the variables alone: no section is drawn again for it, every section
    keeps the committed theme until the release draws the page once
    (lib/website-builder/theme-variables-only.ts).
  */
  const variablesAlone = useMemo(
    () => themeLive && drawnByVariablesAlone(changedThemeKeys(theme as Record<string, unknown>, committedTheme as Record<string, unknown>), sources),
    [themeLive, theme, committedTheme, sources],
  )
  /*
    A LINK TYPED IN A MENU (round 12, lib/website-builder/menu-readers.ts):
    the sections that show no menu keep the theme they had, which differs
    from this one in its menus alone, so their memo holds and only the
    header, the footer and a section with a menu setting draw again.
  */
  const menuless = useRef(committedTheme)
  if (menuless.current !== committedTheme && !sameExceptMenus(menuless.current as Record<string, unknown>, committedTheme as Record<string, unknown>)) menuless.current = committedTheme
  const themeMenus = (committedTheme as Record<string, unknown>).menus
  const readers = useMemo(() => menuReaders(sections, sources, themeMenus), [sections, sources, themeMenus])
  /* And those are drawn again whenever the menus they are drawn with change, wherever from (the header's own links make the Main menu until it is written): a theme of their own per menus. */
  const drawnMenus = canvasStorefrontData?.menus
  const readerTheme = useMemo(() => ({ ...committedTheme }), [committedTheme, drawnMenus])
  /* A section whose scheme colours are written as its variables keeps the committed theme too (canvasThemePatcher, A SCHEME COLOUR, ONLY ITS VARIABLES). */
  const themeFor = (id: string) => {
    const t = !themeLive || (!variablesAlone && onScreen(id) && !patchCanvasThemeVars.byVariables(id)) ? theme : committedTheme
    return t === committedTheme ? (readers.has(id) ? readerTheme : menuless.current) : t
  }
  /**
   * The same navigate, already marked as coming from the site's navigation.
   * Memoised, because it is handed to every chrome section on every render
   * and SectionRenderer is memoised on its props.
   */
  const navigateFromChrome = useCallback((href: string) => onEditorNavigate(href, true), [onEditorNavigate])
  /**
   * A SECTION JUST ADDED ARRIVES. The canvas draws a deferred copy of the
   * page, so the commit that puts the new section here can be a frame or two
   * after the add; whichever commit it is, this runs before it is painted,
   * opens the page where the section went in and brings it on screen.
   */
  useLayoutEffect(() => {
    const plan = arrival?.current
    if (!plan) return
    const el = document.getElementById(`wb-section-${plan.id}`)
    if (!el) return
    arrival!.current = null
    const scroller = document.getElementById("wb-preview-root")
    if (!scroller) return
    /* On a phone the sections sheet covers the foot of the canvas by its peek.
       Read from the root's own style, where the sheet writes it: asking for
       the computed style here would make the browser restyle the page first. */
    const peek = parseFloat(document.documentElement.style.getPropertyValue("--wb-sheet-peek")) || 0
    /* Unless the add says what will cover it: on a phone, the sheet that rises on the new section. */
    void playArrival(scroller, el, plan.before, { bottomInset: plan.bottomInset ?? peek })
  }, [sections, arrival])
  /* One object per install. Inline, it was a new storefront context on every
     canvas render, and every section reading it rendered again past its memo. */
  /*
    THE STORE'S OWN CURRENCY, the one it saved. It was read off the first
    product card, so a store with no products yet drew the platform's
    currency (USD) whatever it had chosen. The cards' is the fallback only
    until the saved one is read.
  */
  const currency = storeCurrency || shopCards?.[0]?.settings.currency || undefined
  const storefront = useMemo(() => ({ inEditor: true, installId, words, display, currency, language, preview: languagePreview }), [installId, words, display, currency, language, languagePreview])
  /* The built-in header's logo, for a coded header or footer that reads theme.logo (lib/website-builder/chrome-logo.ts). */
  /*
    Keyed on the HEADER, not the page (round 34). Keyed on `sections`, any
    edit anywhere made a new logo object, a new render function in the live
    provider and a new context value: every section drawn from a .storelib
    file drew again and compiled its markup again, so hiding one section
    rebuilt the whole page (scripts/check-editor-sections.mjs: 43 sections
    for one hidden).
  */
  const canvasHeader = sections.find((s) => s.type === "header")
  /* The same object while the logo's values are the same (round 12): any other edit of the header (its menu, a link) made a new one, a new render function in the live provider, and every section drew again (69 on a 120 section page, the first link added to the Main menu). */
  const logoKept = useRef<HeaderLogo | null>(null)
  const canvasHeaderLogo = useMemo(() => {
    const next = headerLogoOf(canvasHeader ? [canvasHeader] : [])
    const was = logoKept.current
    if (was && next && (Object.keys(next) as (keyof HeaderLogo)[]).every((k) => was[k] === next[k])) return was
    logoKept.current = next
    return next
  }, [canvasHeader])
  return (
    <StorelibLiveProvider sources={sources} page={{ template: pageTemplate }} inEditor products={shopCards} data={canvasStorefrontData} headerLogo={canvasHeaderLogo}>
    <ThemePage
      /* The committed theme: a value under a finger is the sections' on screen, and written by hand where they are (canvasThemePatcher). */
      theme={committedTheme}
      /* The bars above the header are no section: drawn with the value under the finger as it moves. */
      chromeTheme={theme}
      sections={sections}
      // Designing a page is not subscribing to it. See storefront-context.
      storefront={storefront}
      /**
       * The strip you hover to add a section right there. Only with the
       * inspector on: with it off the canvas is a plain preview, and nothing
       * in it is meant to be a control.
       */
      renderGap={
        inspectorEnabled
          ? (at) => {
              /* Counted without the placeholder, which is not in the page. */
              const gap = gapWithoutPlaceholder(sections, at)
              return gap === null ? null : <CanvasInsertStrip at={gap} onAdd={onAddSectionAt} />
            }
          : undefined
      }
      /**
       * `atTop` says whether this header has any chrome above it.
       * ThemePage answers that because ThemePage draws the chrome;
       * reading the theme's own flags from here is how the
       * announcement bar came to exist in four places at once.
       */
      renderSection={(section, role, atTop) => {
        /* The spot Ask AI is writing into. Not a section: nothing to select. */
        if (section.type === WRITING_SECTION_TYPE) {
          return (
            <div key={section.id} id={`wb-section-${section.id}`}>
              <WritingSection prompt={typeof section.settings.prompt === "string" ? section.settings.prompt : ""} />
            </div>
          )
        }
        const shared = {
          section,
          theme: themeFor(section.id),
          // TRUE whether or not the Inspector is on — it tells a
          // section "you are inside the canvas card, use the
          // editor-scoped sticky mode". `isEditing` flips with the
          // toggle; this does not, which is what kept the header
          // from going `position: fixed` over the editor chrome.
          insideEditor: true,
          isEditing: inspectorEnabled,
          isSelected: inspectorEnabled && selectedSectionId === section.id,
          /**
           * CLICKING A BLOCK SELECTS THE BLOCK. Every section that has blocks
           * marks each one with `data-block-id`, so the nearest one above the
           * click is the block that was clicked; anywhere else in the section
           * is the section. Without this, the third question in an FAQ and the
           * twelfth were the same click, and finding that question again in
           * the sidebar meant counting rows.
           */
          onClick: inspectorEnabled
            ? (e: React.MouseEvent<HTMLElement>) => {
                /**
                 * A PRESS ON A FIELD IS FOR TYPING, NOT FOR SELECTING.
                 *
                 * An email box in a section could not be typed into with the
                 * inspector on: the press focused it, and the click then
                 * selected its section, which on a phone opens the settings
                 * sheet over the canvas and takes the focus and the keyboard
                 * with it. A field, or the label that points at one, now
                 * keeps its press; anywhere else in the section selects it.
                 */
                const target = e.target as HTMLElement | null
                if (isTypingTarget(target as unknown as ClickTargetLike) || target?.closest?.("label")) return
                /* A block inside a block: its path is its id and every block id around it, up to the section. */
                const path: string[] = []
                let hit = (e.target as HTMLElement | null)?.closest?.("[data-block-id]") ?? null
                while (hit && !hit.hasAttribute("data-section-id")) {
                  const bid = hit.getAttribute("data-block-id")
                  if (bid) path.unshift(bid)
                  hit = hit.parentElement?.closest?.("[data-block-id], [data-section-id]") ?? null
                }
                /* AND THE FIELD FOR WHAT WAS CLICKED: a heading opens at Heading (lib/website-builder/click-to-edit.ts). */
                const box = e.currentTarget as HTMLElement
                const field = clickTarget(
                  chainFrom(target as unknown as ElementLike, (el) => el === (box as unknown as ElementLike) || !!el.getAttribute("data-section-box")),
                  section,
                )
                onSelectSection(section.id, field ? field.block : path.length ? pathKey(path) : null, field)
              }
            : undefined,
          /*
            Only the header reads the device (the other sections answer to
            the card's width with container queries), so only the header is
            drawn again when it changes: a size switch no longer redraws
            every section of the page in the frame of the press.
          */
          deviceMode: role === "header" || section.type === "header" ? headerDevice : undefined,
          /**
           * THE HEADER AND THE FOOTER NAVIGATE; EVERYTHING ELSE SELECTS.
           *
           * The canvas already follows a link inside `[data-chrome]`, but the
           * header's nav never reaches that handler: it calls this prop and
           * then stops the event, so "Home" did nothing at all with the
           * inspector on. It is the site's navigation, so it is handed a
           * navigate that says so; a body section keeps the one that refuses
           * while the inspector is on, because a tap on a hero's button is
           * almost always aimed at the hero.
           */
          onEditorNavigate: role === "header" || role === "footer" ? navigateFromChrome : onEditorNavigate,
        }

        // The header takes `wrapperId` rather than sitting in a
        // wrapping div: the id has to land on the SectionWrapper's
        // own root, or `position: sticky` gets a containing block
        // exactly the header's height and never sticks.
        if (role === "header") {
          return (
            <SectionRenderer
              key={section.id}
              wrapperId={`wb-section-${section.id}`}
              {...shared}
              /**
               * Only when the header IS the top of the card. With an
               * announcement bar above it the header is a square band
               * in the middle of the page, and rounding its selection
               * ring there curves the corners of nothing — which is
               * the ring that looked arbitrary.
               *
               * THE CARD'S OWN NUMBER, passed in. This was a literal 12
               * while the card went 16, then 22, then 20, so the ring
               * was cut to a curve the card did not have: its corner
               * reached past the card's, and the card's `overflow:
               * hidden` bit a piece out of it.
               */
              canvasRoundedTopPx={atTop && canvasRadiusPx ? canvasRadiusPx : undefined}
            />
          )
        }

        /*
          NO WRAPPER OF THE EDITOR'S OWN. Each body section sat in a div of
          the editor's, which made the sections' boxes cousins instead of the
          siblings they are on the live page, so the theme's section gap (a
          rule between sibling boxes) applied on the live site and never in
          the canvas. The id and the arrival animation go on the box itself,
          which is the same element the live page draws.
        */
        return (
          <SectionRenderer
            key={section.id}
            {...shared}
            wrapperId={`wb-section-${section.id}`}
            boxClassName={cn(section.id === arrivedId && "wb-section-arrive", buildReserve && role === "footer" && "wb-build-reserve") || undefined}
            canvasRoundedBottomPx={
              role === "footer" && device !== "desktop" ? 16 : undefined
            }
          />
        )
      }}
    >
      {/*
        THE PLACEHOLDER IS WHAT GROWS, so the footer lands at the bottom of the
        card rather than halfway down it with the editor's white underneath.
        Only ever on an empty page: with sections there is no placeholder, and
        the page keeps natural flow. See pageFill in ThemePage.
      */}
      {missingPath ? (
        <div className="flex-1 py-24 flex items-center justify-center text-center">
          <div className="max-w-[420px] px-6">
            <p className="mb-1 text-xl font-bold uppercase tracking-tight text-neutral-300">Page not found</p>
            <p className="mb-4 text-sm text-neutral-500">
              Nothing on this website answers to <span className="font-medium text-neutral-700">{missingPath}</span> yet.
              The link works; the page it points at has not been made.
            </p>
            <button
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
              onClick={() => onCreateMissingPage?.(missingPath)}
            >
              <Plus className="h-4 w-4" />
              Create this page
            </button>
          </div>
        </div>
      ) : building && showBuilding({ live: true, bodyCount }) ? (
        <BuildingCanvas step={building.step} />
      ) : bodyCount === 0 && sections.length > 0 ? (
        <div className="flex-1 py-24 flex items-center justify-center text-center">
          <div>
            <p className="text-xl font-bold tracking-tight text-neutral-300 uppercase mb-1">Empty Page</p>
            <p className="text-sm text-neutral-400 mb-4">Create your beautiful page by adding sections</p>
            <button className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-foreground border border-border rounded-lg hover:bg-muted transition-colors" onClick={onAddSection}>
              <Plus className="h-4 w-4" />
              Add a section
            </button>
          </div>
        </div>
      ) : null}
    </ThemePage>
    </StorelibLiveProvider>
  )
})

