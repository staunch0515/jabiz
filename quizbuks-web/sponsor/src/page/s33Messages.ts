import { addMessages } from '@jabiz/client'
import { SPONSOR } from '../messages'

/**
 * The public page's texts (Q119g, board S33 of the Sponsor pages' prototype, version 1796436871-f995), part of the
 * Sponsor app's namespace `sponsor` under `s33`. The Chinese ones are the board's; where the board's sentence is not
 * what the server does (an approved Sponsor's name, logo and introduction change without a review), the page says
 * what it does (`basics.footerNow`, the PR's "没能照画板做的").
 */
const en = {
  s33: {
    lead: 'The {{name}} Takers see in the App: the name, logo and introduction on every quiz, and your page.',
    leadNoName: 'What Takers see of you in the App: the name, logo and introduction on every quiz, and your page.',
    state: {
      PUBLISHED: 'Published', DRAFT: 'A draft', PENDING: 'In review', REJECTED: 'Sent back', TAKEN_DOWN: 'Taken down',
      NONE: 'No page yet',
    },
    tail: {
      PUBLISHED: ', changes show at once',
      DRAFT: ': Takers don\'t see it yet; send it for review and it is published once approved',
      PENDING: ': Takers see it once approved',
      REJECTED: ': change it, then send it for review again',
      TAKEN_DOWN: ': change it, then send it for review again',
      NONE: ': fill in the page\'s address and save',
    },
    endReview: '; the name, logo and introduction are reviewed by your operator first.',
    copyLink: 'Copy the page link',
    copied: 'Copied',
    qr: 'QR code',
    submitPage: 'Send the page for review',
    qrTitle: 'Your page\'s QR code',
    qrAlt: 'QR code of your page\'s link',
    downloadPng: 'Download PNG',
    downloadSvg: 'Download SVG',
    stats: { title: 'Page opened this month', count: '{{n}} times', link: 'See statistics', failed: 'Couldn\'t load' },
    sections: {
      basics: 'Name, logo & introduction', cover: 'Cover', address: 'Page address & languages',
      website: 'Website & social accounts', products: 'Products on the page',
    },
    basics: {
      logo: 'Logo',
      logoAlt: 'Your logo',
      changeLogo: 'Change',
      addLogo: 'Upload',
      company: 'Company or brand',
      companyHint: 'Shown on every quiz. After a change of name, verify the company again.',
      headline: 'Tagline',
      headlineHint: 'One sentence under your name on the page.',
      intro: 'Introduction',
      introHint: '“About the Sponsor” under a quiz, and “About us” on your page. Markdown bold and lists are allowed; no web addresses or contact details.',
      applyFirst: 'Your name, logo and introduction are part of your application. Fill them in there; once approved, you change them here.',
      applyPending: 'Your application is being reviewed. Its name, logo and introduction are in the application; once approved, you change them here.',
      openApply: 'Open the application',
      footerNow: 'Saved, it shows at once: Takers see the new name, logo and introduction.',
      inLanguage: 'The tagline and introduction in {{language}}',
      discard: 'Discard changes',
      save: 'Save',
      saved: 'Saved. Takers see it now.',
    },
    cover: {
      summarySet: 'Your cover image, which Takers see at the top of your page',
      summaryNone: 'No cover yet; Takers see it at the top of your page',
    },
    address: {
      unpublishHint: 'Takers stop seeing your page until you send it for review again.',
      summary: '{{link}} · {{languages}}',
      only: '{{main}}',
      mainWithOthers: '{{main}} first, also {{others}}',
      missing: ' ({{languages}} lacks the tagline)',
      none: 'No page address yet',
    },
    website: { none: 'No website yet' },
    products: {
      summary: 'Shows {{count}}: {{names}}. The products themselves are changed in “{{menu}} › Products”',
      none: 'No products listed. The products themselves are changed in “{{menu}} › Products”',
      open: 'Change the products',
    },
    section: { save: 'Save', discard: 'Discard changes', saved: 'Saved.' },
    save: { failed: 'Not saved: {{sections}}. See the section for why.' },
    preview: {
      label: 'Your page as Takers see it ({{language}})',
      verified: 'Verified · {{domain}}',
      challenges: 'Open challenges',
      ends: 'Ends {{time}}',
      noChallenges: 'None live yet',
      products: 'Products',
      about: 'About us',
      noCompany: 'Your name',
      note: 'The Sponsor page of the Takers\' app; your live publications are listed by themselves, no need to add them here.',
    },
    failed: 'Couldn\'t load your page.',
    retry: 'Retry',
  },
}

type Texts = typeof en

const zh: Texts = {
  s33: {
    lead: '学者在 App 里看到的{{name}}：每个知识问答上的名字、标志、简介，和你的主页。',
    leadNoName: '学者在 App 里看到的你：每个知识问答上的名字、标志、简介，和你的主页。',
    state: { PUBLISHED: '已发布', DRAFT: '草稿', PENDING: '审核中', REJECTED: '被退回', TAKEN_DOWN: '已下架',
      NONE: '还没有主页' },
    tail: {
      PUBLISHED: '，改了立即生效',
      DRAFT: '，学者还看不到；提交审核，通过后发布',
      PENDING: '，通过后学者就能看到',
      REJECTED: '，改好后再提交审核',
      TAKEN_DOWN: '，改好后再提交审核',
      NONE: '：填好主页地址后保存',
    },
    endReview: '；名字、标志、简介要先经运营商审核。',
    copyLink: '复制主页链接',
    copied: '已复制',
    qr: '二维码',
    submitPage: '提交主页审核',
    qrTitle: '主页的二维码',
    qrAlt: '主页链接的二维码',
    downloadPng: '下载 PNG',
    downloadSvg: '下载 SVG',
    stats: { title: '本月主页打开', count: '{{n}} 次', link: '看统计', failed: '读不到' },
    sections: { basics: '名字、标志与简介', cover: '封面', address: '主页地址与语言', website: '网站与社交账号',
      products: '主页上的商品' },
    basics: {
      logo: '标志',
      logoAlt: '你的标志',
      changeLogo: '换一张',
      addLogo: '上传',
      company: '公司或品牌',
      companyHint: '显示在每个知识问答上。改名后要重新做企业实名认证。',
      headline: '标语',
      headlineHint: '主页上名字下面的一句话。',
      intro: '简介',
      introHint: '知识问答页下面的"关于发起方"，也是主页的"关于我们"。可以用 Markdown 的粗体和列表；不能放网址和联系方式。',
      applyFirst: '名字、标志与简介写在入驻申请里；审核通过后在这里修改。',
      applyPending: '入驻申请正在审核；名字、标志与简介以申请为准，审核通过后在这里修改。',
      openApply: '去入驻申请',
      footerNow: '保存后立即生效：学者马上看到新的名字、标志与简介。',
      inLanguage: '{{language}}的标语与简介',
      discard: '放弃改动',
      save: '保存',
      saved: '已保存，学者现在看到的就是新的。',
    },
    cover: { summarySet: '已有封面，学者在主页顶上看到', summaryNone: '还没有封面，学者在主页顶上看到它' },
    address: {
      unpublishHint: '撤下后学者看不到你的主页，再次提交审核才会恢复。',
      summary: '{{link}} · {{languages}}',
      only: '{{main}}',
      mainWithOthers: '{{main}}为主，另有{{others}}',
      missing: '（{{languages}} 缺标语）',
      none: '还没有主页地址',
    },
    website: { none: '还没有网站' },
    products: {
      summary: '显示 {{count}} 件：{{names}}。商品本身在「{{menu}} › 商品」里改',
      none: '还没有上架的商品。商品本身在「{{menu}} › 商品」里改',
      open: '去改商品',
    },
    section: { save: '保存', discard: '放弃改动', saved: '已保存。' },
    save: { failed: '没能保存：{{sections}}，原因见该部分。' },
    preview: {
      label: '学者看到的你的主页（{{language}}）',
      verified: '已实名认证 · {{domain}}',
      challenges: '可挑战',
      ends: '{{time}} 截止',
      noChallenges: '还没有进行中的发布',
      products: '商品',
      about: '关于我们',
      noCompany: '你的名字',
      note: '对应学者端的发起方主页；进行中的发布自动列出，不用在这里加。',
    },
    failed: '读不到你的主页。',
    retry: '重试',
  },
}

const ja: Texts = {
  s33: {
    lead: 'テイカーが App で見る{{name}}：各クイズの名前・ロゴ・紹介と、あなたのページ。',
    leadNoName: 'テイカーが App で見るあなた：各クイズの名前・ロゴ・紹介と、あなたのページ。',
    state: { PUBLISHED: '公開中', DRAFT: '下書き', PENDING: '審査中', REJECTED: '差し戻し', TAKEN_DOWN: '非公開化',
      NONE: 'ページはまだありません' },
    tail: {
      PUBLISHED: '。変更はすぐに反映されます',
      DRAFT: '。テイカーにはまだ見えません。審査に出し、承認後に公開されます',
      PENDING: '。承認されるとテイカーに見えます',
      REJECTED: '。直してからもう一度審査に出してください',
      TAKEN_DOWN: '。直してからもう一度審査に出してください',
      NONE: '：ページのアドレスを入れて保存してください',
    },
    endReview: '。名前・ロゴ・紹介は運営パートナーの審査が先です。',
    copyLink: 'ページのリンクをコピー',
    copied: 'コピーしました',
    qr: 'QR コード',
    submitPage: 'ページを審査に出す',
    qrTitle: 'ページの QR コード',
    qrAlt: 'ページのリンクの QR コード',
    downloadPng: 'PNG をダウンロード',
    downloadSvg: 'SVG をダウンロード',
    stats: { title: '今月のページ表示', count: '{{n}} 回', link: '統計を見る', failed: '読み込めません' },
    sections: { basics: '名前・ロゴ・紹介', cover: 'カバー', address: 'ページのアドレスと言語',
      website: 'ウェブサイトと SNS', products: 'ページの商品' },
    basics: {
      logo: 'ロゴ',
      logoAlt: 'あなたのロゴ',
      changeLogo: '変更',
      addLogo: 'アップロード',
      company: '会社名またはブランド',
      companyHint: '各クイズに表示されます。名前を変えたら企業の本人確認をやり直してください。',
      headline: 'キャッチコピー',
      headlineHint: 'ページで名前の下に出る一文。',
      intro: '紹介',
      introHint: 'クイズの下の「主催者について」、ページの「私たちについて」です。Markdown の太字と箇条書きが使えます。URL や連絡先は書けません。',
      applyFirst: '名前・ロゴ・紹介は登録申請で入力します。承認後はここで変更できます。',
      applyPending: '登録申請を審査中です。名前・ロゴ・紹介は申請の内容で、承認後はここで変更できます。',
      openApply: '登録申請を開く',
      footerNow: '保存するとすぐに反映され、テイカーに新しい名前・ロゴ・紹介が見えます。',
      inLanguage: '{{language}}のキャッチコピーと紹介',
      discard: '変更を破棄',
      save: '保存',
      saved: '保存しました。テイカーに今すぐ反映されます。',
    },
    cover: { summarySet: 'カバー画像あり。テイカーはページの一番上で見ます',
      summaryNone: 'カバーはまだありません。テイカーはページの一番上で見ます' },
    address: {
      unpublishHint: '停止するとテイカーにページが見えなくなります。再び審査に出すと戻ります。',
      summary: '{{link}} · {{languages}}',
      only: '{{main}}',
      mainWithOthers: '{{main}}がメイン、ほかに{{others}}',
      missing: '（{{languages}} はキャッチコピーなし）',
      none: 'ページのアドレスはまだありません',
    },
    website: { none: 'ウェブサイトはまだありません' },
    products: {
      summary: '{{count}} 件を表示：{{names}}。商品そのものは「{{menu}} › 商品」で変更します',
      none: '公開中の商品はありません。商品そのものは「{{menu}} › 商品」で変更します',
      open: '商品を変更',
    },
    section: { save: '保存', discard: '変更を破棄', saved: '保存しました。' },
    save: { failed: '保存できませんでした：{{sections}}。理由は該当の項目をご覧ください。' },
    preview: {
      label: 'テイカーが見るあなたのページ（{{language}}）',
      verified: '本人確認済み · {{domain}}',
      challenges: '挑戦できる',
      ends: '{{time}} 締切',
      noChallenges: '進行中の公開はまだありません',
      products: '商品',
      about: '私たちについて',
      noCompany: 'あなたの名前',
      note: 'テイカー側の主催者ページです。進行中の公開は自動で並ぶので、ここで追加する必要はありません。',
    },
    failed: 'ページを読み込めませんでした。',
    retry: '再試行',
  },
}

export const s33En = en
export const s33Zh = zh
export const s33Ja = ja

addMessages(SPONSOR, { en, zh, ja })

/*
 * Q119k (board S33, version 1796438545-b8a9): an approved Sponsor's name, logo and introduction go to their operator's
 * review; the cover's description and size, and the social accounts. The Chinese are the board's where it draws them
 * (the section's label, the footer and the button, the cover's and the accounts' summaries); the lines of a change in
 * review or sent back are not drawn and follow the page's own review lines.
 */
const q119k = {
  en: {
    s33: {
      basics: {
        reviewed: 'Changes are reviewed by your operator',
        footerReview: 'Once submitted, Takers keep seeing the current version until the change is approved (usually within one working day).',
        footerNow: 'Saved, it shows at once.',
        submit: 'Submit for review',
        submitted: 'Submitted. Takers keep seeing the current version until the change is approved.',
        pending: 'In review · submitted {{when}}; Takers keep seeing the current version.',
        rejected: 'Your operator sent the change back: {{reason}}',
        rejectedNoReason: 'Your operator sent the change back.',
        rejectedAgain: 'Change it and submit it for review again.',
      },
      cover: {
        summaryAlt: '{{alt}} · {{size}}, which Takers see at the top of your page',
        summarySize: '{{size}}, which Takers see at the top of your page',
        alt: 'Description',
        altHint: 'What Takers read where the picture does not show.',
      },
      website: {
        summary: '{{website}} · {{socials}}',
        social: '{{kind}} @{{handle}}',
        socials: 'Social accounts',
        kind: 'Kind',
        handle: 'Account',
        handlePlaceholder: 'name, without @',
        add: '+ Add an account',
        remove: 'Remove {{kind}}',
        kinds: { INSTAGRAM: 'Instagram', X: 'X', FACEBOOK: 'Facebook', YOUTUBE: 'YouTube', TIKTOK: 'TikTok', LINE: 'LINE' },
      },
    },
  },
  zh: {
    s33: {
      basics: {
        reviewed: '改动要经运营商审核',
        footerReview: '提交后，学者照旧看到现在的版本，审核通过才换上新的（一般一个工作日）。',
        footerNow: '保存后立即生效。',
        submit: '提交审核',
        submitted: '已提交审核。学者照旧看到现在的版本，审核通过才换上新的。',
        pending: '审核中 · 提交于 {{when}}，学者照旧看到现在的版本。',
        rejected: '运营商退回了改动：{{reason}}',
        rejectedNoReason: '运营商退回了改动。',
        rejectedAgain: '改好后可以再提交审核。',
      },
      cover: {
        summaryAlt: '{{alt}} · {{size}}，学者在主页顶上看到',
        summarySize: '{{size}}，学者在主页顶上看到',
        alt: '描述',
        altHint: '学者看不到图时读到的文字。',
      },
      website: {
        summary: '{{website}} · {{socials}}',
        social: '{{kind}} @{{handle}}',
        socials: '社交账号',
        kind: '种类',
        handle: '账号',
        handlePlaceholder: '账号名，不带 @',
        add: '＋ 加一个账号',
        remove: '移除 {{kind}}',
        kinds: { INSTAGRAM: 'Instagram', X: 'X', FACEBOOK: 'Facebook', YOUTUBE: 'YouTube', TIKTOK: 'TikTok', LINE: 'LINE' },
      },
    },
  },
  ja: {
    s33: {
      basics: {
        reviewed: '変更は運営会社の審査を経ます',
        footerReview: '提出後も、承認されるまでテイカーには今の内容が表示されます（通常 1 営業日）。',
        footerNow: '保存するとすぐに反映されます。',
        submit: '審査に提出',
        submitted: '提出しました。承認されるまで、テイカーには今の内容が表示されます。',
        pending: '審査中 · {{when}} に提出。テイカーには今の内容が表示されています。',
        rejected: '運営会社が変更を差し戻しました：{{reason}}',
        rejectedNoReason: '運営会社が変更を差し戻しました。',
        rejectedAgain: '直してから、もう一度審査に提出できます。',
      },
      cover: {
        summaryAlt: '{{alt}} · {{size}}。テイカーはページの一番上で見ます',
        summarySize: '{{size}}。テイカーはページの一番上で見ます',
        alt: '説明',
        altHint: '画像が表示されないときにテイカーが読む文章です。',
      },
      website: {
        summary: '{{website}} · {{socials}}',
        social: '{{kind}} @{{handle}}',
        socials: 'SNS アカウント',
        kind: '種類',
        handle: 'アカウント',
        handlePlaceholder: '@ を除いた名前',
        add: '＋ アカウントを追加',
        remove: '{{kind}} を削除',
        kinds: { INSTAGRAM: 'Instagram', X: 'X', FACEBOOK: 'Facebook', YOUTUBE: 'YouTube', TIKTOK: 'TikTok', LINE: 'LINE' },
      },
    },
  },
}

export const s33Q119k = q119k
addMessages(SPONSOR, q119k)
