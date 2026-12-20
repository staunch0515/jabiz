// The types of paths.mjs, for the end-to-end tests that walk every page (e2e/tests/layout-biz.spec.ts).
export const LEGAL_KINDS: Record<string, string>
export const PAGE_PATH: Record<string, string>
export const REDIRECTS: Record<string, [string, string]>
export function pagePath(language: string, page: string, base: string): string
