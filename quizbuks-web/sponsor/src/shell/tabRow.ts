/**
 * The class that makes the platform's `PageTabs` wrap instead of scrolling sideways (Q119n, boards S19c, S20, S30,
 * S35): on a phone the row is wider than the screen, and scrolled it hid the current tab; the boards wrap it.
 */
export const WRAPPING_TABS = '[&>ul]:min-w-0 [&>ul]:flex-wrap'
