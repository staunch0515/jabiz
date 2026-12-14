// The admin extension's brand module (admin.mjs, Q55b): up to date with the profiles, every mark defining its tokens.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { ADMIN_MODULE, adminBrandsModule, standaloneMark } from './admin.mjs'

test('the committed module is the profiles\' (node quizbuks-web/brands/admin.mjs writes it)', () => {
  assert.equal(readFileSync(ADMIN_MODULE, 'utf8'), adminBrandsModule())
})

test('the marks carry the brand\'s colours of both appearances, the dark ones for a dark colour scheme', () => {
  assert.equal(standaloneMark('<svg><circle fill="var(--qb-coin)"/></svg>\n',
    ':root { --qb-coin: #fbbf24; --qb-ink: #000000; }\n.dark { --qb-coin: #ffffff; }'),
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent('<svg><style>svg{--qb-coin:#fbbf24}'
    + '@media (prefers-color-scheme: dark){svg{--qb-coin:#ffffff}}</style><circle fill="var(--qb-coin)"/></svg>')}`)
  // A token the dark appearance does not set keeps its light value.
  assert.match(decodeURIComponent(standaloneMark('<svg fill="var(--qb-a)"/>', ':root { --qb-a: #111111; }\n.dark {}')),
    /prefers-color-scheme: dark\)\{svg\{--qb-a:#111111\}/)
  assert.throws(() => standaloneMark('<svg fill="var(--qb-x)"/>', ':root {}'), /--qb-x/)
})

// 2026-12-14 (the Sponsor prototype session on #1078): on the back offices' dark frame the three-colour mark's lower
// field all but vanished; the dark appearance shows the logo set's logo-white, as the apps' dark pages do.
test('QuizBuks\'s mark in the back offices is the three colours, and logo-white in the dark', () => {
  const module = decodeURIComponent(adminBrandsModule())
  assert.match(module, /svg\{--qb-mark-knowledge:#264653;--qb-mark-achievement:#33b977;--qb-mark-learning:#e9c46a\}/)
  assert.match(module, /prefers-color-scheme: dark\)\{svg\{--qb-mark-knowledge:#ffffff;--qb-mark-achievement:#ffffff;--qb-mark-learning:transparent\}/)
})
