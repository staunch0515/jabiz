import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { BRAND } from '../src/brand.mjs'
import { LANGUAGES, PAGES, contentOf } from '../src/content/index.mjs'
import { NAV, aiTexts, pagePath, renderPage, renderRedirect } from '../src/templates/page.mjs'
import { esc } from '../src/templates/ui.mjs'
import { LEGAL_KINDS, PAGE_PATH, REDIRECTS } from '../src/templates/paths.mjs'

/*
 * The business site against the /biz/ prototype (canvas 34afa87b, version 1797605129-c752): the boards' texts, order
 * and rules (B0) are the contract (quizbuks-web/CLAUDE.md, "已确认的原型是约定"). Chinese follows the boards word for
 * word; Japanese and English have the same structure.
 */
const assets = { css: '/biz/assets/site-x.css', js: '/biz/assets/site-x.js' }
const siteUrl = 'https://quizbuks.com'
const base = '/biz/'
const render = (language: string, page: string) => renderPage({ language, page, content: contentOf(language), base, siteUrl, assets })
const text = (html: string) => html.replace(/<wbr>/g, '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ')

/** Every key path of an object, arrays by length, functions as leaves. */
function shape(value: unknown, prefix = ''): string[] {
  if (Array.isArray(value)) return [`${prefix}[${value.length}]`, ...value.flatMap((item, i) => shape(item, `${prefix}[${i}]`))]
  if (typeof value === 'function') return [`${prefix}()`]
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([key, child]) => shape(child, prefix ? `${prefix}.${key}` : key))
  return [`${prefix}:${typeof value}`]
}

describe('the three languages', () => {
  it('have the same shape, so that no language misses a text', () => {
    const [en, zh, ja] = LANGUAGES.map((language) => shape(contentOf(language)))
    expect(zh).toEqual(en)
    expect(ja).toEqual(en)
  })

  it('name the product by the brand profile, never by a written name (Q61)', () => {
    for (const language of LANGUAGES) {
      const html = render(language, 'home')
      expect(html).toContain(`<span>${BRAND.names[language as 'en']}</span>`)
      expect(JSON.stringify(contentOf(language))).not.toContain('{brand}')
    }
  })
})

describe('every page', () => {
  it('has its language, absolute alternates, the head script, no AdSense tag and no inline script', () => {
    for (const language of LANGUAGES) {
      for (const page of PAGES) {
        const html = render(language, page)
        expect(html).toContain(`<html lang="${{ en: 'en', zh: 'zh-Hans', ja: 'ja' }[language]}" data-base="/biz/" data-page="${page}" data-language="${language}"`)
        expect(html).toContain(`hreflang="x-default" href="${siteUrl}${pagePath('en', page, base)}"`)
        expect(html).toContain(`<link rel="canonical" href="${siteUrl}${pagePath(language, page, base)}" />`)
        expect(html).toContain(`<script src="${assets.js}"></script>`)
        expect(html).not.toContain('google-adsense-account')
        // Scripts only from this origin (the CSP): the one inline block is JSON data, never run.
        expect(html.match(/<script(?![^>]*(src=|type="application\/json"))/g)).toBeNull()
        expect(html).not.toMatch(/ on[a-z]+="/)
        expect(html).not.toMatch(/javascript:/i)
        expect(html.match(/<h1[ >]/g)).toHaveLength(1)
        // Both sign-ins in the header: the taker's opens the phone-sized window, the sponsor's a new tab.
        expect(html).toContain('href="/taker/login" data-signup="taker"')
        expect(html).toContain('href="/sponsor/login" data-signup="sponsor" target="_blank" rel="noopener"')
        // The AI consultation (B11): hidden, with its words as JSON data; site.js shows it when the platform has it open.
        expect(html).toContain('<div class="ai-slot" data-ai-slot hidden><script type="application/json" data-ai-texts>')
      }
    }
  })

  it('has the header of B7: eight sections in order (最佳实践 after 发起方, 12-22), then only the sign-in', () => {
    const zh = contentOf('zh')
    expect(NAV.map((key) => zh.nav[key as keyof typeof zh.nav])).toEqual(['首页', '学者', '发起方', '最佳实践', '案例', '体系', '费用', '合作'])
    expect(NAV.map((key) => contentOf('ja').nav[key as keyof typeof zh.nav])).toEqual(['ホーム', '学者', '主催者', 'ベストプラクティス', '事例', 'スキルと実績', '料金', 'パートナー'])
    expect(NAV.map((key) => contentOf('en').nav[key as keyof typeof zh.nav])).toEqual(['Home', 'Learners', 'Sponsors', 'Best practices', 'Cases', 'Skills & achievements', 'Pricing', 'Partners'])
    for (const language of LANGUAGES) {
      for (const page of PAGES) {
        const html = render(language, page)
        const header = html.slice(html.indexOf('<header'), html.indexOf('</header>'))
        const nav = [...header.matchAll(/<a class="nv" href="([^"]+)"/g)].map((m) => m[1])
        expect(nav).toEqual(NAV.map((key) => pagePath(language, key, base)))
        // No language switch and no "become a sponsor" in the header or its menu (B7).
        expect(header).not.toContain('data-lang')
        expect(header).not.toContain('#become')
        expect(header.match(/aria-current="page"/g)?.length ?? 0).toBe(NAV.includes(page) ? 2 : 0)
      }
      // On its own page 最佳实践 is the highlighted section, in the row and in the phone menu alike.
      const header = render(language, 'practices').split('</header>')[0]
      const href = pagePath(language, 'practices', base)
      expect(header).toContain(`<a class="nv" href="${href}" aria-current="page">`)
      expect(header).toContain(`<a class="dl" href="${href}" aria-current="page">`)
      expect(header.match(/aria-current="page"/g)).toHaveLength(2)
    }
  })

  it('has the site\'s only language switch in the footer, the current language marked', () => {
    for (const language of LANGUAGES) {
      const html = render(language, 'pricing')
      expect(html.match(/data-testid="language-switch"/g)).toHaveLength(1)
      const footer = html.slice(html.indexOf('<footer'))
      expect(footer).toContain('data-testid="language-switch"')
      for (const other of LANGUAGES.filter((l) => l !== language)) {
        expect(footer).toContain(`href="${pagePath(other, 'pricing', base)}" lang="${{ en: 'en', zh: 'zh-Hans', ja: 'ja' }[other]}" hreflang=`)
      }
      expect(footer).toMatch(new RegExp(`href="${pagePath(language, 'pricing', base)}" lang="[^"]+" aria-current="true"`))
    }
  })

  it('has the footer of B7: product, partners, sign-in and the six legal texts under /biz/legal/', () => {
    const html = render('zh', 'home')
    const footer = text(html.slice(html.indexOf('<footer')))
    expect(footer).toContain('把广告做成值得学的知识，支持中文、日文与英文。')
    expect(footer).toMatch(/产品 学者 发起方 最佳实践 广告形式对比 案例 体系 费用 调查问卷 合作 运营商 联系我们 登录 学者 发起方 法律 学者条款 发起方条款 隐私政策 特定商取引法标示 有奖活动规则 AI 使用说明/)
    expect(footer).toContain(`© 2026 ${BRAND.names.zh}`)
    const legal = [...html.matchAll(/href="(\/biz\/zh\/legal\/[a-z-]+\/)"/g)].map((m) => m[1])
    expect(legal).toEqual(Object.keys(LEGAL_KINDS).map((slug) => `/biz/zh/legal/${slug}/`))
    expect(html).toContain('href="/biz/zh/sponsors/#surveys"')
    // 最佳实践 after 发起方 in the 产品 column of every page (12-22).
    for (const language of LANGUAGES) {
      for (const page of PAGES) {
        const foot = render(language, page).split('<footer')[1].split('class="fcol"')[1]
        const product = foot.slice(0, foot.indexOf('</ul>'))
        const hrefs = [...product.matchAll(/href="([^"]+)"/g)].map((m) => m[1])
        expect(hrefs.slice(0, 4), `${language} ${page}`).toEqual(['takers', 'sponsors', 'practices', 'compare'].map((k) => pagePath(language, k, base)))
      }
    }
    // The app's own legal pages are where the consoles point: the site never links them.
    expect(html).not.toContain('/taker/legal/')
  })
})

describe('the action band (B7)', () => {
  const band = (html: string) => {
    const at = html.indexOf('data-testid="action-band"')
    return at < 0 ? null : text(html.slice(at, html.indexOf('</section>', at)))
  }

  it('says the same everywhere, with its page variants', () => {
    const zh = (page: string) => band(render('zh', page))
    const common = '从一份知识问答开始 先在手机上答「怎样成为发起方」，合格即成为发起方；再到电脑上做你的第一份知识问答。没有月费。'
    for (const page of ['home', 'maps', 'pricing']) expect(zh(page)).toContain(`${common} 成为发起方 联系我们`)
    // The sponsors page has the "become" section itself: only "contact us".
    expect(zh('sponsors')).toContain(`${common} 联系我们`)
    expect(zh('sponsors')).not.toContain('成为发起方 联系我们')
    expect(zh('contact')).toContain(`${common} 成为发起方`)
    expect(zh('takers')).toContain('看一段视频，开始挑战 在手机上打开，或在电脑上以手机大小的窗口打开。答题免费。 开始挑战')
    expect(zh('partners')).toContain('想代理一个地区 告诉我们你的公司和地区，我们会联系你。 联系我们')
    expect(zh('cases')).toContain('你的产品，也有值得学的地方 先在手机上答「怎样成为发起方」，合格即成为发起方；再到电脑上做你的第一份知识问答。 成为发起方 联系我们')
    for (const slug of Object.keys(LEGAL_KINDS)) expect(zh(`legal-${slug}`)).toBeNull()
    expect(render('zh', 'home')).toContain('href="/biz/zh/sponsors/#become"')
  })
})

describe('the boards', () => {
  it('B1: the home page in its order', () => {
    const page = text(render('zh', 'home'))
    // B1 as reviewed on 12-19 (canvas 1797658911-d639): no hero note, the takers' strip merged into the introduction,
    // step 1 is the AI card, the use cards end with "查看全部", the gift has its total.
    const order = ['广告 也是知识', '奖励只给了解你的人', '每一份奖励都有着落', '成为发起方', '注册成为学者', '查看案例',
      `1 分钟看懂${BRAND.names.zh}`, '有中文、日语、英语三个版本，都带字幕', '学者能做什么', '学者介绍', '发起方能做什么', '发起方介绍',
      '同样的广告费，花在看懂的人身上', '你买到什么', '看的人得到', '买过之后', '你看到的数据', '广告形式对比', '怎么做',
      'AI 出题 · 从视频与资料', '古树茶通常长在哪里？', '采用', '换一题', '做一份知识问答', '学者学懂、答对', '到店或电子领奖', '用在哪里',
      '查看全部 56 个案例', '奖励只给你想找的人', '自定义项目', '地区、语言、层级、邀请名单', '只看人数，看不到谁答了什么',
      '先送你学分，试一试', '赠送 1,000 学分', '再赠送 5,000 学分', '合计 6,000 学分', '从一份知识问答开始']
    let at = 0
    for (const words of order) {
      const next = page.indexOf(words, at)
      expect(next, words).toBeGreaterThanOrEqual(0)
      at = next
    }
    // The headline is one line (88 / 52), its second half in the primary colour.
    expect(render('zh', 'home')).toContain('<h1 class="d one">广告<em>也是<wbr>知识</em></h1>')
    expect(render('ja', 'home')).toContain('<h1 class="d one">広告も<em>知識に<wbr>なる</em></h1>')
    expect(render('en', 'home')).toContain('<h1 class="d one">Ads are <em>knowledge too</em></h1>')
    // Board Ai: the consultation's section, there from the first paint (2026-12-20: nothing pops in): grey shapes in its
    // card until the platform answers; site.js fills it, or shows the way to write to us when it is closed.
    expect(render('zh', 'home')).toContain('<section class="sec t-white ai-home" data-ai-home>')
    expect(render('zh', 'home')).toContain('说说你的生意，AI 告诉你怎么用')
    expect(render('zh', 'home')).toContain('<div class="card ai-card" data-ai-card data-state="loading"><div class="ai-live ai-size" aria-hidden="true" inert>')
    // The unseen copy of the open card that sets its height: the opening's six options, the write box, the notice.
    expect(render('zh', 'home').match(/<span class="ai-opt"><i><\/i>·<\/span>/g)).toHaveLength(6)
    expect(render('zh', 'home')).toContain('<span class="ai-input">也可以自己写，比如「在云南开茶叶店」</span>')
    expect(render('zh', 'home')).toContain('<div class="ph ai-ph" aria-hidden="true">')
    expect(render('zh', 'home')).toContain('AI 咨询暂时关闭。写信给我们，我们帮你看看怎么用。')
    // The cases page's and /compare/'s row: both ways in one cell, never hidden.
    for (const page of ['cases', 'compare']) {
      expect(render('zh', page)).toContain('<div class="ask" data-ai-cases data-state="open">')
      expect(render('zh', page)).not.toMatch(/data-ai-(cases|compare) hidden/)
    }
    // The cell is as wide as its wider way: on a phone the buttons go under the text, not past the window.
    const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/assets/site.css'), 'utf8')
    expect(css).toMatch(/\.ask \{ display: flex; flex-wrap: wrap;/)
    expect(css).toContain('.ask > span:nth-child(2) { flex: 1 1 200px; }')
  })

  it('B1 (2027-01-01): a Learner signs up from the first screen, in every language', () => {
    const label = { en: 'Sign up as a Learner', zh: '注册成为学者', ja: '学者として登録' }
    for (const language of LANGUAGES) {
      const html = render(language, 'home')
      const hero = html.slice(html.indexOf('class="hero"'), html.indexOf('</section>', html.indexOf('class="hero"')))
      const button = hero.match(/<a class="btn btn-p[^"]*" href="\/taker\/signup" data-signup="taker" data-testid="home-learn">([\s\S]*?)<\/a>/)
      expect(button, language).not.toBeNull()
      expect(text(button![1]).trim()).toBe(label[language as keyof typeof label])
    }
  })

  it('B1 (12-19): what the review took out of the home page stays out', () => {
    for (const language of LANGUAGES) {
      const html = render(language, 'home')
      // Two phones in the hero (the challenge and the pass), no quiz phone, no reward chip, no pass-rate card.
      const hero = html.slice(html.indexOf('class="hero"'), html.indexOf('</section>', html.indexOf('class="hero"')))
      expect(hero.match(/class="dev mk"/g)).toHaveLength(4) // wide and narrow, two each
      expect(hero).not.toContain('class="chip')
      expect(hero).not.toContain('78%')
      // No "worth 300" on the band; the takers' strip is gone (its button is on the introduction's card).
      expect(html).not.toContain('band-chip')
      expect(html).not.toContain('class="strip"')
      expect(html).toContain(`href="${pagePath(language, 'takers', base)}" data-testid="intro-takers"`)
      expect(html).toContain(`href="${pagePath(language, 'sponsors', base)}" data-testid="intro-sponsors"`)
      expect(html).toContain(`href="${pagePath(language, 'compare', base)}" data-testid="home-compare"`)
      // Step 1 is the AI card, not a crop of the editor; the use cards have the icon above the title.
      expect(html).not.toContain('class="fshot"')
      expect(html).toMatch(/class="card link use"[^>]*><span class="tile"/)
    }
    // Kudos are told once on the home page: in the gift section only.
    const page = text(render('zh', 'home'))
    const main = page.slice(0, page.indexOf('从一份知识问答开始'))
    expect(main.split('1,000 学分').length - 1).toBe(2) // the gift's text and its card
    expect(text(render('zh', 'home'))).not.toContain('值 300 学分')
  })

  it('B1c: the introduction is a cover only until the videos are filmed (no play button)', () => {
    for (const language of LANGUAGES) {
      const html = render(language, 'home')
      expect(html).toContain('id="intro"')
      expect(html).not.toContain('data-video-play')
    }
  })

  it('B2: the sponsors page has #surveys and #become with five steps and the gift', () => {
    const html = render('zh', 'sponsors')
    expect(html).toContain('id="surveys"')
    expect(html).toContain('id="become"')
    const become = text(html.slice(html.indexOf('id="become"')))
    for (const step of ['扫运营商的码', '看官方视频、答题合格', '注册发起方账号', '提交资料，运营商审核', '出题、发布']) expect(become).toContain(step)
    expect(become).toContain('成为发起方 赠送 1,000 学分 企业认证后 再赠送 5,000 学分 合计 6,000 学分')
    // The step's button opens the Sponsor app (whose own entry explains becoming a sponsor).
    expect(html).toMatch(/href="\/sponsor\/become-sponsor" data-signup="sponsor"/)
  })

  it('B2p (12-22): /practices/ is its own page: the title as h1, one lead, five h2 groups with items 01–21, the closing line, the default band', () => {
    const zh = contentOf('zh').practices
    expect(zh.title).toBe('最佳实践')
    expect(zh.lead).toBe('从发给谁到答完之后，分五组列出 21 条做法。')
    expect(zh.groups.map((g: { title: string }) => g.title)).toEqual(['发给谁', '考什么', '给什么，给多少', '什么时候发', '答完之后'])
    expect(zh.groups.map((g: { items: unknown[] }) => g.items.length)).toEqual([5, 5, 6, 2, 3])
    expect(zh.groups[0].items[0][0]).toBe('地区：店在哪里，就发到哪里')
    expect(zh.groups[4].items[2][0]).toBe('把成就变成身份')
    expect(contentOf('ja').practices.lead).toBe('誰に届けるかから答え終えたあとまで、5つのグループに分けて21の方法をまとめました。')
    expect(contentOf('en').practices.lead).toBe('21 practices in five groups, from who it reaches to what happens after they answer.')
    // The keys moved: nothing is left under sponsors.
    for (const language of LANGUAGES) expect(contentOf(language).sponsors).not.toHaveProperty('practices')
    expect(PAGE_PATH.practices).toBe('practices/')
    expect(PAGES.indexOf('practices')).toBe(PAGES.indexOf('sponsors') + 1)
    for (const language of LANGUAGES) {
      const c = contentOf(language)
      const p = c.practices
      expect(c.meta.practices).toEqual({ title: `${p.title} · ${BRAND.names[language as keyof typeof BRAND.names]}`, description: p.lead })
      // The brand is filled in; the closing line promises understanding, never a sale.
      expect(p.close.startsWith(BRAND.names[language as keyof typeof BRAND.names]), language).toBe(true)
      const html = render(language, 'practices')
      expect(html).toContain(`<title>${esc(c.meta.practices.title)}</title>`)
      expect(html).toContain(`<meta name="description" content="${esc(p.lead)}" />`)
      const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'))
      expect(text(main.match(/<h1[^>]*>[\s\S]*?<\/h1>/)![0]).trim(), language).toBe(p.title)
      // (ja: the site-wide line on 主催者 and クドス under the first screen's lead.)
      expect(text(main.slice(0, main.indexOf('</section>'))).trim(), language).toBe(text([p.title, p.lead, c.terms].filter(Boolean).join(' ')).trim())
      expect([...main.matchAll(/<h2 class="pr-gh">([\s\S]*?)<\/h2>/g)].map((m) => text(m[1]))).toEqual(p.groups.map((g: { title: string }) => g.title))
      expect(main.match(/<h2[ >]/g), language).toHaveLength(5)
      expect([...main.matchAll(/class="pr-num">(\d\d)</g)].map((m) => m[1])).toEqual(Array.from({ length: 21 }, (_, k) => String(k + 1).padStart(2, '0')))
      expect(main.match(/<h3 class="pr-h">/g), language).toHaveLength(21)
      expect(main.match(/class="pr-close"/g), language).toHaveLength(1)
      expect(main.lastIndexOf('pr-close')).toBeGreaterThan(main.lastIndexOf('pr-item'))
      expect(text(main)).toContain(p.close)
      // Nothing opens or closes, no index of links, no pictures.
      expect(main).not.toMatch(/<details|<a |<img|<svg/)
      // The standard closing block: 成为发起方 is its only main button.
      const band = html.slice(html.indexOf('data-testid="action-band"'), html.indexOf('</section>', html.indexOf('data-testid="action-band"')))
      expect(band).toContain(`href="${pagePath(language, 'sponsors', base)}#become"`)
      expect(text(band)).toContain(`${c.band.become} ${c.band.contact}`)
      expect(band.match(/class="btn [^"]*"/g)?.filter((cls) => !/btn-s/.test(cls))).toHaveLength(1)
    }
    expect(text(render('ja', 'practices'))).toContain(`ベストプラクティス 誰に届けるかから答え終えたあとまで、5つのグループに分けて21の方法をまとめました。 主催者：クイズを出して報酬を用意する事業者 クドス：${BRAND.names.ja}内のポイント 誰に届けるか 01 地域：店がある場所に届ける`)
    expect(text(render('en', 'practices'))).toContain('Best practices 21 practices in five groups, from who it reaches to what happens after they answer. Who it goes to 01 Region: send it where your shop is')
  })

  it('B2 (12-22): the sponsors page has no 最佳实践 section, only a whole-row link to /practices/ between 发起方做什么 and 还可以', () => {
    for (const language of LANGUAGES) {
      const c = contentOf(language)
      const html = render(language, 'sponsors')
      expect(html).not.toContain('class="pr-')
      const row = html.match(/<a class="card link row-link" id="practices" href="([^"]+)" data-testid="sponsors-practices">([\s\S]*?)<\/a>/)
      expect(row, language).not.toBeNull()
      expect(row![1]).toBe(pagePath(language, 'practices', base))
      expect(text(row![2]).trim()).toBe(`${c.practices.title} ${c.practices.lead}`)
      const at = html.indexOf('data-testid="sponsors-practices"')
      expect(at, language).toBeGreaterThan(html.indexOf(c.sponsors.more3[2][0]))
      expect(at, language).toBeLessThan(html.indexOf(esc(c.sponsors.also.cards[0][2])))
      // The same shape as the 广告形式对比 row: a tile, the title and text, an arrow.
      const compare = html.match(/<a class="card link row-link" href="[^"]+" data-testid="sponsors-compare">/)
      expect(compare).not.toBeNull()
      // /sponsors/#practices goes on to the page (site.js reads data-moved).
      expect(html).toContain(`data-moved="practices=${pagePath(language, 'practices', base)}"`)
    }
    for (const page of PAGES.filter((x) => x !== 'sponsors')) expect(render('zh', page)).not.toContain('data-moved=')
  })

  it('B1 (12-22): a secondary button 最佳实践 → under the three cards of 奖励只给你想找的人, like the compare button', () => {
    for (const language of LANGUAGES) {
      const c = contentOf(language)
      const html = render(language, 'home')
      const button = html.match(/<a class="btn btn-s[^"]*" href="([^"]+)" data-testid="home-practices">([\s\S]*?)<\/a>/)
      expect(button, language).not.toBeNull()
      expect(button![1]).toBe(pagePath(language, 'practices', base))
      expect(text(button![2]).trim()).toBe(c.home.practices)
      expect(button![2]).toContain('<svg')
      const compare = html.match(/<a class="(btn btn-s[^"]*)" href="[^"]+" data-testid="home-compare">/)
      expect(button![0].match(/class="([^"]+)"/)![1]).toBe(compare![1])
      // Under the section's three cards, before its end.
      const sec = html.lastIndexOf('<section', html.indexOf('data-testid="home-practices"'))
      const cards = html.slice(sec, html.indexOf('data-testid="home-practices"'))
      expect(text(cards)).toContain(c.home.match.title)
      for (const [, title] of c.home.match.cards) expect(text(cards)).toContain(title)
    }
  })

  it('B4: the takers page has the sign-in video section, its cover marked as not yet filmed', () => {
    const html = render('zh', 'takers')
    expect(html).toContain('id="sign-in"')
    const section = text(html.slice(html.indexOf('id="sign-in"'), html.indexOf('</section>', html.indexOf('id="sign-in"'))))
    expect(section).toContain('视频待拍摄')
    expect(section).toContain('一分钟学会 注册和登录')
    expect(section.match(/用邮箱继续|也可以用 Google、Apple、Facebook、LINE|地址已注册过，会直接登录|在别的设备上打开链接|密码可设可不设|放到手机桌面|登录后会保持登录/g)).toHaveLength(7)
  })

  it('B5: the three platform fees in every language, takers free, the notice under /biz/legal/', () => {
    const FEES = { en: ['Distribution fee', 'Audience rule fee', 'Exposure fee'], zh: ['配送费', '受众规则费', '曝光费'], ja: ['配信料', '対象者ルール料', '露出料'] } as const
    for (const language of LANGUAGES) {
      const html = render(language, 'pricing')
      for (const fee of FEES[language as keyof typeof FEES]) expect(html).toContain(`<h3 class="h3">${fee}</h3>`)
      expect(html).toContain(`href="${pagePath(language, 'legal-commerce', base)}"`)
    }
    const everythingFree = /全部免费|不向发起方收取任何|现在免费|現在はすべて無料|現在は無料|for now|no card|カード登録/i
    for (const language of LANGUAGES) expect(JSON.stringify(contentOf(language))).not.toMatch(everythingFree)
  })

  it('B8: the contact address comes from the brand profile', () => {
    for (const language of LANGUAGES) {
      const html = render(language, 'contact')
      expect(html).toContain(`href="mailto:${BRAND.supportEmail}"`)
      expect(html).toContain('href="/taker/help"')
    }
  })

  it('B10: 56 cases in 10 groups, the same counts on the home page and in every language', () => {
    const counts = [13, 11, 5, 4, 4, 5, 3, 4, 3, 4]
    const zh = contentOf('zh').cases.groups
    expect(zh.map((g: { title: string }) => g.title)).toEqual(['难懂的好产品', '等待的时间', '买过之后', '体验树与路径', '认证与证书', '团队培训与检查', '招聘时出示证书', '调查问卷', '让懂的人带朋友来', '本地与活动'])
    for (const language of LANGUAGES) {
      const groups = contentOf(language).cases.groups as { id: string, items: unknown[] }[]
      expect(groups.map((g) => g.items.length)).toEqual(counts)
      const html = render(language, 'cases')
      for (const g of groups) expect(html).toContain(`id="${g.id}"`)
      expect(html.match(/class="card case"/g)).toHaveLength(56)
      expect(render(language, 'home')).toContain(`href="${pagePath(language, 'cases', base)}#hard"`)
    }
    expect(text(render('zh', 'cases'))).toContain('难懂的好产品 · 13 等待的时间 · 11 买过之后 · 5 体验树与路径 · 4 认证与证书 · 4 团队培训与检查 · 5 招聘时出示证书 · 3 调查问卷 · 4 让懂的人带朋友来 · 3 本地与活动 · 4')
    expect(text(render('zh', 'home'))).toMatch(/难懂的好产品 相机与镜头、客制化键盘与外设、家电与智能家居…… 13 种用法/)
  })

  it('B9: the legal pages read the published text, with nothing of it written in the site', () => {
    for (const language of LANGUAGES) {
      for (const [slug, kind] of Object.entries(LEGAL_KINDS)) {
        const html = render(language, `legal-${slug}`)
        expect(html).toContain(`data-legal="${kind}" data-language="${language}"`)
        expect(html).toContain('data-legal-body')
      }
    }
    // English governs (2026-12-30): the note on a translation, none in English, none on the commerce notice (a notice
    // Japan's law requires in Japanese, not a contract).
    expect(render('ja', 'legal-terms')).toContain('data-legal-governing')
    expect(render('en', 'legal-terms')).not.toContain('data-legal-governing')
    expect(render('ja', 'legal-commerce')).not.toContain('data-legal-governing')
    expect(render('zh', 'legal-commerce')).not.toContain('data-legal-governing')
    const labels = render('zh', 'legal-terms').match(/data-legal-labels="">(.*?)<\/script>|data-legal-labels>(.*?)<\/script>/)!
    const parsed = JSON.parse(labels[1] ?? labels[2])
    expect(parsed.unpublished).toBe('尚未发布')
    expect(parsed.governing).toBe('本文以英文版为准，仅供参考')
  })
})

describe('the rules of B0', () => {
  /** The visible texts of the headings and buttons of a page. */
  function labels(html: string): string[] {
    const found: string[] = []
    for (const m of html.matchAll(/<(h[1-3])[^>]*>([\s\S]*?)<\/\1>/g)) found.push(text(m[2]).trim())
    for (const m of html.matchAll(/<a class="btn[^"]*"[^>]*>([\s\S]*?)<\/a>/g)) found.push(text(m[1]).trim())
    for (const m of html.matchAll(/<b class="h3">([\s\S]*?)<\/b>/g)) found.push(text(m[1]).trim())
    return found.filter(Boolean)
  }

  it('titles and buttons end without punctuation (FAQ questions excepted)', () => {
    for (const language of LANGUAGES) {
      for (const page of PAGES) {
        for (const label of labels(render(language, page))) expect(label, `${language} ${page}`).not.toMatch(/[。．.!！]$/)
      }
    }
  })

  it('never says 1 Kudos is ¥1, customers or stores', () => {
    for (const language of LANGUAGES) {
      for (const page of PAGES) {
        const html = text(render(language, page))
        expect(html).not.toMatch(/1\s*(学分|クドス|Kudos)\s*[=＝]\s*[¥￥]\s*1/)
        // The one exception: 最佳实践 04 and 10 (boards Sponsors / PracticesText, confirmed 2026-12-22) speak of a
        // shop's own regulars and visitors from abroad, not of the people who answer; only these phrases pass.
        expect(html.replace(/老顾客|なじみのお客様|海外のお客様/g, '')).not.toMatch(/顾客|门店|顧客|お客様|\bcustomers?\b/i)
        // F-F5 / F-F5b: sponsors, not merchants; no part of the product is a "back office".
        expect(html).not.toMatch(/商户|商家|スポンサー|加盟店|[Mm]erchant|后台|管理画面|[Ss]ponsor console/)
      }
    }
  })

  it('has no eyebrows and no big-number bands', () => {
    for (const page of PAGES) {
      const html = render('zh', page)
      expect(html).not.toMatch(/class="[^"]*(eyebrow|stat-value|stats-band)/)
    }
  })

  it('shows the AI launcher at once, never half-faded (axe read white on pale green mid-fade, 2026-12-20)', () => {
    const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/assets/site.css'), 'utf8')
    expect(css).toContain('html.ai-yield .ai-launch { visibility: hidden; }')
    expect(css).not.toMatch(/\.ai-launch[^{]*\{[^}]*transition:[^}]*opacity/)
  })

  it('changes only colours on hover: no movement, scaling or deeper shadow', () => {
    const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/assets/site.css'), 'utf8')
    const hovers = [...css.matchAll(/([^{}]*:hover[^{}]*)\{([^}]*)\}/g)]
    expect(hovers.length).toBeGreaterThan(10)
    // 2026-12-20: nothing that changes a size either (padding, borders' widths, the weight or size of the text).
    for (const [, selector, body] of hovers) {
      expect(body, selector).not.toMatch(/transform|translate|scale|box-shadow|margin|top:|left:|right:|bottom:|padding|border-width|font-weight|font-size|letter-spacing|width:|height:|zoom|display|gap|(^|[;\s])border:/)
    }
  })
})

describe('the product mocks', () => {
  it('set their own text colours, whatever section they sit on (review of #1158: white on white in deep sections)', () => {
    const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/assets/site.css'), 'utf8')
    expect(css).toContain('.mk { color: #14201c; }')
    // Four classes outweigh every section rule (the deep sections' `.t-deep .card :is(.h3, b)` is three).
    expect(css).toMatch(/\.mk\.mk\.mk\.mk :is\(b, strong[^)]*\) \{ color: inherit; \}/)
    for (const language of LANGUAGES) {
      for (const page of PAGES) {
        const html = render(language, page)
        // Every drawn screen, browser, card and tree is a mock.
        for (const root of html.matchAll(/<(figure|div) role="img"[^>]*>/g)) expect(root[0], `${language} ${page}`).toMatch(/class="[^"]*\bmk\b/)
      }
    }
  })
})

describe('the old addresses (B-page list)', () => {
  it('send the visitor on, in every language, with no script', () => {
    expect(REDIRECTS['surveys/']).toEqual(['sponsors', '#surveys'])
    expect(REDIRECTS['use-cases/']).toEqual(['cases', ''])
    for (const language of LANGUAGES) {
      const to = `${pagePath(language, 'sponsors', base)}#surveys`
      const html = renderRedirect({ language, to, content: contentOf(language), siteUrl })
      expect(html).toContain(`<meta http-equiv="refresh" content="0; url=${to}" />`)
      expect(html).toContain('<meta name="robots" content="noindex" />')
      expect(html).toContain(`<a href="${to}">`)
      expect(html).not.toContain('<script')
    }
  })
})

describe('the AI consultation (B11, AiStates)', () => {
  const texts = (language: string) => aiTexts({ language, content: contentOf(language), base }) as Record<string, any>
  const keys = (value: unknown, prefix = ''): string[] => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.entries(value).flatMap(([k, v]) => (prefix === 'cases' ? [] : keys(v, prefix ? `${prefix}.${k}` : k)))
    : [prefix]

  it('has the same words in the three languages, the brand filled in', () => {
    const en = keys(texts('en')).sort()
    for (const language of LANGUAGES) {
      expect(keys(texts(language)).sort()).toEqual(en)
      const json = JSON.stringify(texts(language))
      expect(json).not.toContain('{brand}')
      expect(json).toContain(BRAND.names[language as 'en' | 'zh' | 'ja'])
    }
  })

  it('says what the board says (zh)', () => {
    const t = texts('zh')
    expect(t.greeting.replaceAll('{n}', '5')).toBe(`你好，我是${BRAND.names.zh}的 AI 顾问。我会问你 5 个问题，然后给你一份用${BRAND.names.zh}的方案。`)
    expect(t.left.replace('{n}', '5')).toBe('还可以回答 5 次 · 免费')
    expect(t.usedUp.replace('{n}', '5')).toBe('免费的 5 次回答已用完')
    expect(t.lastOne).toBe('这是最后一次免费回答；回答后 AI 给出方案。')
    expect(t.write).toBe('也可以自己写')
    expect(t.writeFirst).toBe('也可以自己写，比如「在云南开茶叶店」')
    expect(t.waitingHint).toBe('说说你的生意，比如行业、想做成什么、遇到的困难')
    expect(t.notAvailable).toBe('目前没有这个功能：')
    expect(t.backTo).toBe('回到刚才的问题：')
    expect(`${t.failedTitle}${t.failedText.replace('{n}', '5')}`).toBe('AI 现在有点忙，没能回答。请稍后再试；这次不算在 5 次回答里。')
    expect(t.retry).toBe('再试一次')
    expect([t.plan.title, t.plan.scope, t.plan.cases, t.plan.steps, t.plan.fees, t.plan.next])
      .toEqual(['你的方案', `只用${BRAND.names.zh}现有的功能`, '推荐的案例', '具体做法', '费用怎么算', '下一步'])
    expect([t.plan.learn, t.plan.get, t.plan.feesLink, t.plan.become]).toEqual(['学什么', '答对得到', '费用说明', '成为发起方'])
    expect(t.plan.feesText).toBe('没有月费。平台费有三种：配送费（按开始答题的人数）、受众规则费（每个自定义项目按天）、曝光费（用别的发起方共享的视频时）；单价见你的运营商的价目表。成为发起方送 1,000 学分，企业认证后再送 5,000 学分，付平台费时先用它。')
    expect(t.done.replace('{n}', '5')).toBe('方案给好了，免费的 5 次回答也用完了。成为发起方后，可以在发起方页面继续咨询（按 AI 额度计费）。')
    expect(t.gift).toBe('成为发起方赠送 1,000 学分，企业认证后再赠送 5,000 学分')
    expect(t.notice).toBe('对话内容会发给 AI 服务处理，并由平台保存，供改进服务；请勿输入个人信息。')
    expect([t.noticeLink, t.privacyLink]).toEqual(['AI 使用说明', '隐私政策'])
    expect(t.home.intro.replace('{n}', '5')).toBe('我会问你 5 个问题，然后给你一份方案。')
    expect(t.home.noSignUp).toBe('不用注册。')
    expect(t.areas).toEqual({ QUIZ: '知识问答', PUBLICATION: '发布', REWARD: '奖励', SKILLS: '技能树与成就', AUDIENCE: '受众' })
  })

  it('writes the Japanese as the site does (12-19): no space between a number and kana or kanji, 対象者 not オーディエンス', () => {
    const t = texts('ja')
    const strings: string[] = []
    const walk = (v: unknown) => {
      if (typeof v === 'string') strings.push(v)
      else if (v && typeof v === 'object') Object.values(v).forEach(walk)
    }
    walk({ ...t, paths: undefined, cases: undefined })
    const kana = '[\\u3040-\\u30ff\\u4e00-\\u9fff]'
    const spaced = new RegExp(`([0-9}]) (?=${kana})|(${kana}) (?=[0-9{])`)
    expect(strings.filter((text) => spaced.test(text))).toEqual([])
    expect(strings.filter((text) => text.includes('オーディエンス'))).toEqual([])
    expect(t.plan.feesLink).toBe('料金について')
    expect(t.gift).toBe('主催者になると1,000クドス、法人認証のあとさらに5,000クドスを付与')
    expect(t.areas.AUDIENCE).toBe('対象者')
    expect(texts('en').plan.feesLink).toBe('About fees')
    expect(texts('en').gift).toContain('5,000')
  })

  it('links the plan to this site\'s pages and names only the cases page\'s cases (the AI\'s list)', () => {
    for (const language of LANGUAGES) {
      const t = texts(language)
      expect(t.paths).toEqual({
        cases: pagePath(language, 'cases', base), pricing: pagePath(language, 'pricing', base),
        become: `${pagePath(language, 'sponsors', base)}#become`, aiNotice: pagePath(language, 'legal-ai', base),
        privacy: pagePath(language, 'legal-privacy', base),
      })
      const here = dirname(fileURLToPath(import.meta.url))
      const sent = JSON.parse(readFileSync(resolve(here, `../../../backend/quizbuks/src/main/resources/quizbuks/consult/cases.${language}.json`), 'utf8')) as { cases: { name: string; learn: string; get: string }[] }[]
      const all = sent.flatMap((g) => g.cases)
      expect(all.length).toBe(Object.keys(t.cases).length)
      for (const c of all) expect(t.cases[c.name], c.name).toEqual([expect.any(String), c.learn, c.get])
      const cases = render(language, 'cases')
      for (const [group] of Object.values(t.cases) as string[][]) expect(cases).toContain(`id="${group}"`)
    }
  })
})

describe('B13: the ad formats compared (/compare/, 12-19)', () => {
  it('is a page of its own, reached from the home page, the sponsors page and the footer, not from the header', () => {
    for (const language of LANGUAGES) {
      const to = pagePath(language, 'compare', base)
      const c = contentOf(language)
      expect(PAGES).toContain('compare')
      expect(NAV).not.toContain('compare')
      const sponsors = render(language, 'sponsors')
      expect(sponsors).toContain(`href="${to}" data-testid="sponsors-compare"`)
      // The row sits right under the hero, a whole clickable row.
      const afterHero = sponsors.slice(sponsors.indexOf('</section>') + 10)
      expect(afterHero.indexOf('sponsors-compare')).toBeLessThan(afterHero.indexOf('<section', 20))
      const home = render(language, 'home')
      const footer = home.slice(home.indexOf('<footer'))
      expect(footer).toContain(`href="${to}">${c.footer.compare}</a>`)
      const header = home.slice(home.indexOf('<header'), home.indexOf('</header>'))
      expect(header).not.toContain(to)
      expect(render(language, 'compare')).toContain(`<title>${c.meta.compare.title}</title>`)
    }
  })

  it('has the board\'s sections in their order, all eleven formats, the matrix and the estimate', () => {
    const html = render('zh', 'compare')
    const page = text(html)
    const N = BRAND.names.zh
    const order = ['广告费', '交给真正了解你的人', '成为发起方', '查看对比表', '本页是一般性的说明，不针对任何公司或平台',
      '吃亏的不只是出钱的一方', '品牌方', '媒体方', '看广告的人', '能确定的是「了解」，而不是「购买」', '每种广告形式的问题',
      '电视、广播与报刊', '户外与交通广告', '传单与宣传单', '搜索广告', '社交信息流与展示广告', '短视频与贴片广告', '网红与 KOL 推广',
      '优惠券与折扣平台', '积分与会员计划', '邮件与短信', '店内试吃与试用', '对比表', `${N}一栏只写现在已有的功能`, '广告形式',
      `${N} 只在确认了解之后付出`, '电视、广播与报刊 播出时段、版面', '从全国性的饮料品牌到街角的小店', '每让一个人真正了解你的费用', '估算',
      '视频广告 · 按展示计价', '¥400–1,000', '¥8–100', `${N} · 按开始答题的人数与合格的人`, '¥106–340', '¥100–300（奖励）',
      `${N}的计算方法`, '假设', '出处', '[5]', '以上都是估算', '费用说明', '把下一笔广告费，交给了解你的人']
    let at = 0
    for (const words of order) {
      const next = page.indexOf(words, at)
      expect(next, words).toBeGreaterThanOrEqual(0)
      at = next
    }
    expect(html).toContain('id="matrix"')
    expect(html).toContain('href="#matrix"')
    expect(html).toContain('id="cost"')
    expect(html.match(/class="card fmt"/g)).toHaveLength(11)
    expect(html).toContain(`href="${pagePath('zh', 'pricing', base)}"`)
    for (const language of LANGUAGES) {
      const k = contentOf(language).comparePage
      expect(k.formats.every((f: { matrix: string[] }) => f.matrix.length === k.dims.length)).toBe(true)
      expect(k.cost.rows.every((r: string[]) => r.length === k.cost.head.length)).toBe(true)
    }
  })
})

describe('the zh/ja review (12-19)', () => {
  it('ja names takers 学者, never テイカー', () => {
    expect(JSON.stringify(contentOf('ja'))).not.toContain('テイカー')
    for (const page of PAGES) expect(render('ja', page)).not.toContain('テイカー')
  })

  it('ja shows what 主催者 and クドス mean under the first screen on every page; zh and en do not', () => {
    for (const page of PAGES) {
      const html = render('ja', page)
      expect(html.match(/data-testid="terms-line"/g), page).toHaveLength(1)
      const at = html.indexOf('data-testid="terms-line"')
      expect(at).toBeLessThan(html.indexOf('</section>'))
      expect(html).toContain(`主催者：クイズを出して報酬を用意する事業者\u3000クドス：${BRAND.names.ja}内のポイント</p>`)
      for (const language of ['zh', 'en']) expect(render(language, page)).not.toContain('terms-line')
    }
  })

  it('writes thousands with separators', () => {
    for (const language of LANGUAGES) {
      const all = JSON.stringify(contentOf(language)).replace(/https?:[^"\s]+/g, '').replace(/20\d\d/g, '')
      expect(all, language).not.toMatch(/(?<![\d.,:/-])\d{4,}(?![\d年])/)
    }
  })

  it('names the maps section 体系 / スキルと実績 / Skills & achievements', () => {
    expect(contentOf('zh').nav.maps).toBe('体系')
    expect(contentOf('ja').nav.maps).toBe('スキルと実績')
    expect(contentOf('en').nav.maps).toBe('Skills & achievements')
  })
})
// Chinese and Japanese titles break only between phrases (需求方 2026-12-19): the build puts <wbr> there, never
// inside a word, and no phrase between two <wbr> is a single character.
describe('line breaks in Chinese and Japanese titles', () => {
  const titles = (html: string) => [...html.matchAll(/<(h1|h2|h3|b class="h3")[^>]*>(.*?)<\/(?:h1|h2|h3|b)>/g)]
    .map((m) => m[2].replace(/<(?!wbr>)[^>]+>/g, ''))
  it('keeps the reported words whole', () => {
    const zh = titles(render('zh', 'cases')).join('\n')
    const ja = titles(render('ja', 'cases')).join('\n')
    for (const whole of ['难懂的<wbr>好产品', '体验树<wbr>与路径']) expect(zh).toContain(whole)
    for (const whole of ['わかりにくい<wbr>良い<wbr>製品']) expect(ja).toContain(whole)
    expect(zh).not.toMatch(/愿<wbr>意|路<wbr>径|产<wbr>品/)
  })
  it('leaves no phrase of one Chinese or Japanese character', () => {
    for (const language of ['zh', 'ja'] as const) {
      for (const page of PAGES) {
        for (const title of titles(render(language, page))) {
          for (const phrase of title.split('<wbr>')) {
            if (title.includes('<wbr>')) expect([...phrase].filter((c) => /[\u3040-\u30ff\u4e00-\u9fff]/.test(c)).length, `${language} ${page}: ${title}`).not.toBe(1)
          }
        }
      }
    }
  })
})
