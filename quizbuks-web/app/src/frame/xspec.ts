import type { CSSProperties } from 'react'

/*
 * The timeline's layout as measured on x.com (docs/quizbuks/plans/Q113-taker-ui-tone.md section 9, 2026-11-24): every
 * number of the spec the frame uses, named once. Pages and components read the names, never the numbers (the lint
 * rule in eslint.config.js refuses the pixel values in `frame/`), and the geometry test (e2e x-spec.spec.ts) measures
 * the real pages against the same table. Phases of Q113 add the rows of their own pages here.
 */
export const XSPEC = {
  /** §9.1 "头部": the sticky header's row, and the row of tabs under it. */
  headerHeight: 53,
  tabsHeight: 53,
  /** §9.1 "一级页头部": the avatar that opens the drawer, its distance from the side, the title's size. */
  /** Board ⑦e (v290): the top bar's avatar is 36 px on every page; the bar keeps its height. */
  avatar: 36,
  /** The wide screen's left column: the platform's mark itself, in its 52 px row (unchanged by ⑦e). */
  railMarkIcon: 32,
  /** Board ⑦e (v291): the red dot on the avatar when a Sponsor's publication is short of funds, with its white ring. */
  fundsDot: 11,
  fundsDotRing: 2,
  sideInset: 16,
  titleSize: 20,
  /** §9.1 "子页头部": the back button, its distance from the side, the line under the title. */
  backButton: 36,
  backInset: 8,
  noteSize: 13,
  /** The mark in the middle of the home's head (the prototype's 30 px). */
  headMark: 30,
  /** Where the title starts in either head (the prototype's 72 px: after the avatar, or after the way back). */
  titleInset: 72,
  /** §9.1 "头部": the header's white, 85 % opaque, blurred under it by 12 px (§9.1a). */
  headerOpacity: 0.85,
  headerBlur: 12,
  /** §9.1 "底部栏（手机）": icons alone, 26 px, on a bar of 53 px (the platform's `BottomBar` `variant="icons"`). */
  bottomBar: 53,
  bottomIcon: 26,
  /** §9.1 "悬浮按钮": 56 px round, 20 px from the side and from the bottom menu (the platform's `Fab` `timeline`). */
  fab: 56,
  fabInset: 20,
  /**
   * §9.1 "侧边抽屉", board ⑭ (Q122a): from the left, 300 px wide, 18 px from its sides and 16 from its top; the avatar
   * 48 and the name 18 px; its rows 54 px high, the icon 22 and the text 19 px bold, 18 apart.
   */
  drawer: 300,
  drawerSide: 18,
  drawerTop: 16,
  drawerAvatar: 48,
  drawerName: 18,
  drawerRow: 54,
  drawerIcon: 22,
  drawerText: 19,
  drawerGap: 18,
  /** Board ⑭ (v289): the row's tag 「N 份待领取」, 26 px high, 13 px bold. */
  drawerTag: 26,
  drawerTagText: 13,
  /** Board ⑦e (v289): the top bar's page name, 18 px bold; 16 px where it does not fit (never wrapped or cut). */
  topTitle: 18,
  topTitleSmall: 16,
  /** §9.1 "宽屏": the left column, the middle column, the right one and the gap between the two. */
  rail: 275,
  column: 600,
  aside: 350,
  asideGap: 30,
  /** The left column of a middle width, its icons alone (§5 "中等宽度"; x.com's own, 88 px, the spec measured none). */
  railCompact: 88,
  /** The left column's mark, its rows (58 px, a pill of 50 inside, 12 px in, the icon 26, the text 20, 20 apart). */
  railMark: 52,
  railItem: 58,
  railPill: 50,
  railPillInset: 12,
  railText: 20,
  railGap: 20,
  /** The left column's main button: 233 × 52 px, near black, 17 px bold (scanning, §9.2). */
  railButtonWidth: 233,
  railButtonHeight: 52,
  railButtonText: 17,
  /**
   * Q120a: the first row of a page under another, in the page and not a bar (boards ㉖ ㉗: a 26 px icon and a title of
   * 26 px, 20 px from the top and 16 from the sides; ⑩: a picture of 52 px and a name of 19 px, the line under it 14 px).
   */
  leadTop: 20,
  leadIcon: 26,
  leadTitle: 26,
  leadNote: 13,
  leadAvatar: 52,
  leadName: 19,
  leadEntityNote: 14,
  /** Q120a (⑦d, ⑨b): a placeholder's picture, its bars' heights and corners, a video's frame's corners; an empty page's top. */
  boneAvatar: 40,
  boneBar: 12,
  boneTitle: 14,
  boneBarRadius: 6,
  boneMediaRadius: 16,
  /** Q121d (⑥): the answered row's cover, 136 × 77 with corners of 12; ⑪e: the mark's square corners in the first row. */
  answeredCoverWidth: 136,
  answeredCoverHeight: 77,
  answeredCoverRadius: 12,
  leadMarkRadius: 13,
  emptyTop: 56,
} as const

/** §9.1a: how the header and the bottom menu answer the page's scrolling on a phone (`scrollChrome.ts`). */
export const XSCROLL = {
  /** Scrolled down this far from where the header was shown before it starts to leave. */
  slack: 20,
  /** The header leaves one to one with the scrolling, at most this far (the header and its tabs). */
  maxOffset: 106,
  /** One upward move longer than this brings everything back; shorter ones, however many, do not. */
  revealDistance: 50,
  /** Moves of one swipe come this close together; a longer pause starts another swipe. */
  swipeGap: 150,
  /** The bottom menu's opacity when the header is all the way out. */
  minOpacity: 0.3,
  /** The header's transition, and the bottom menu's (s). */
  headerTransition: 0.35,
  barTransition: 0.17,
} as const

/**
 * The spec's lengths as CSS variables on the frame (`--x-…`), for the classes of its parts: `h-(--x-header)` and the
 * like. One source for the numbers above and the stylesheet.
 */
export function xspecVariables(): CSSProperties {
  return {
    '--x-header': `${XSPEC.headerHeight}px`,
    '--x-tabs': `${XSPEC.tabsHeight}px`,
    '--x-avatar': `${XSPEC.avatar}px`,
    '--x-rail-mark-icon': `${XSPEC.railMarkIcon}px`,
    '--x-funds-dot': `${XSPEC.fundsDot}px`,
    '--x-funds-dot-ring': `${XSPEC.fundsDotRing}px`,
    '--x-side': `${XSPEC.sideInset}px`,
    '--x-title': `${XSPEC.titleSize}px`,
    '--x-back': `${XSPEC.backButton}px`,
    '--x-back-inset': `${XSPEC.backInset}px`,
    '--x-note': `${XSPEC.noteSize}px`,
    '--x-title-inset': `${XSPEC.titleInset}px`,
    '--x-head-mark': `${XSPEC.headMark}px`,
    // Q114 M3: what a phone's floating button takes over the bottom menu, its 20 px included, kept clear at a page's end.
    '--x-fab-room': `${XSPEC.fab + XSPEC.fabInset}px`,
    '--x-header-opacity': `${XSPEC.headerOpacity * 100}%`,
    '--x-header-blur': `${XSPEC.headerBlur}px`,
    '--x-header-transition': `${XSCROLL.headerTransition}s`,
    '--x-drawer': `${XSPEC.drawer}px`,
    '--x-drawer-text': `${XSPEC.drawerText}px`,
    '--x-drawer-side': `${XSPEC.drawerSide}px`,
    '--x-drawer-top': `${XSPEC.drawerTop}px`,
    '--x-drawer-avatar': `${XSPEC.drawerAvatar}px`,
    '--x-drawer-name': `${XSPEC.drawerName}px`,
    '--x-drawer-row': `${XSPEC.drawerRow}px`,
    '--x-drawer-icon': `${XSPEC.drawerIcon}px`,
    '--x-drawer-tag': `${XSPEC.drawerTag}px`,
    '--x-drawer-tag-text': `${XSPEC.drawerTagText}px`,
    '--x-top-title': `${XSPEC.topTitle}px`,
    '--x-top-title-small': `${XSPEC.topTitleSmall}px`,
    '--x-drawer-gap': `${XSPEC.drawerGap}px`,
    '--x-rail': `${XSPEC.rail}px`,
    '--x-rail-compact': `${XSPEC.railCompact}px`,
    '--x-column': `${XSPEC.column}px`,
    '--x-aside': `${XSPEC.aside}px`,
    '--x-aside-gap': `${XSPEC.asideGap}px`,
    '--x-rail-mark': `${XSPEC.railMark}px`,
    '--x-rail-item': `${XSPEC.railItem}px`,
    '--x-rail-pill': `${XSPEC.railPill}px`,
    '--x-rail-pill-inset': `${XSPEC.railPillInset}px`,
    '--x-rail-icon': `${XSPEC.bottomIcon}px`,
    '--x-rail-text': `${XSPEC.railText}px`,
    '--x-rail-gap': `${XSPEC.railGap}px`,
    '--x-rail-button-width': `${XSPEC.railButtonWidth}px`,
    '--x-rail-button-height': `${XSPEC.railButtonHeight}px`,
    '--x-rail-button-text': `${XSPEC.railButtonText}px`,
    '--x-lead-top': `${XSPEC.leadTop}px`,
    '--x-lead-icon': `${XSPEC.leadIcon}px`,
    '--x-lead-title': `${XSPEC.leadTitle}px`,
    '--x-lead-note': `${XSPEC.leadNote}px`,
    '--x-lead-avatar': `${XSPEC.leadAvatar}px`,
    '--x-lead-name': `${XSPEC.leadName}px`,
    '--x-lead-entity-note': `${XSPEC.leadEntityNote}px`,
    '--x-bone-avatar': `${XSPEC.boneAvatar}px`,
    '--x-bone-bar': `${XSPEC.boneBar}px`,
    '--x-bone-title': `${XSPEC.boneTitle}px`,
    '--x-bone-bar-radius': `${XSPEC.boneBarRadius}px`,
    '--x-bone-media-radius': `${XSPEC.boneMediaRadius}px`,
    '--x-answered-cover-width': `${XSPEC.answeredCoverWidth}px`,
    '--x-answered-cover-height': `${XSPEC.answeredCoverHeight}px`,
    '--x-answered-cover-radius': `${XSPEC.answeredCoverRadius}px`,
    '--x-lead-mark-radius': `${XSPEC.leadMarkRadius}px`,
    '--x-empty-top': `${XSPEC.emptyTop}px`,
  } as CSSProperties
}
