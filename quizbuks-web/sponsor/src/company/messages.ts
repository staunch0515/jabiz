import { addMessages } from '@jabiz/client'
import { SPONSOR } from '../messages'
import { BRAND } from '../qb/brand'

/**
 * The texts of the Sponsor's own pages (Q119g, boards S30–S32 of the Sponsor pages' prototype): the head shared by the
 * six tabs (the Sponsor's name, the verified mark, the line about the pages) and "Sponsor profile". Part of the
 * Sponsor app's namespace `sponsor`; the Chinese ones are the boards'.
 */
const en = {
  company: {
    head: {
      fallback: 'Your Sponsor',
      verified: 'Verified company · {{domain}}',
      description: `Everything {{name}} has on ${BRAND.names.en}: what Takers see, what the platform reviews, and the people who work for you.`,
      tabs: 'Your Sponsor pages',
    },
    profile: {
      failed: 'This could not be read.',
      retry: 'Try again',
      review: {
        title: 'Sponsor review',
        what: 'Every Sponsor is reviewed by the platform; only then can they publish quizzes.',
        status: { APPROVED: 'Approved', PENDING: 'In review', REJECTED: 'Not approved', NONE: 'Not applied' },
        approvedAt: 'Approved on',
        submittedAt: 'Submitted on',
        reviewed: 'What is reviewed',
        reviewedValue: 'Company name, introduction, logo (changed on "Public page")',
        rejectReason: 'Reason',
      },
      verification: {
        title: 'Company verification',
        what: 'Proves the company is real with an address at its own mail domain. Your page and quizzes show "Verified company" and the domain.',
        status: { verified: 'Verified', none: 'Not verified', pending: 'In progress' },
        company: 'Company',
        domain: 'Domain',
        verifiedAt: 'Verified on',
        change: 'Change name or domain',
        start: 'Verify the company',
      },
      operator: {
        title: 'Operator',
        badge: 'Looks after your account',
        what: 'The operator reviews your publications and your page, answers your questions, and sets the challenges in "Challenges & achievements".',
        name: 'Operator',
        contact: 'Contact',
        since: 'Since',
        write: 'Write to the operator',
        none: 'No operator looks after your account yet.',
      },
      setup: {
        title: 'Setup progress',
        allDone: 'All done. This card will not show next time.',
        some: '{{left}} left to do.',
        items: {
          review: 'Sponsor review', page: 'Public page', products: 'Products', staff: 'Staff',
          verification: 'Company verification', mailServer: 'Mail server',
        },
        values: {
          review: { APPROVED: 'Approved', PENDING: 'In review', REJECTED: 'Not approved', NONE: 'Not applied' },
          page: { PUBLISHED: 'Published', other: 'Not published' },
          products: '{{count}}',
          staff: '{{count}}',
          verification: { yes: 'Verified', no: 'Not verified' },
          mailServer: { yes: 'Verified (needed for invitations)', no: 'Not set (needed for invitations)' },
        },
        done: 'done',
        todo: 'to do',
      },
      methods: {
        title: 'Reward methods',
        how: 'Opened by the platform: answer the operator\'s challenge in "Challenges & achievements" and pass to open one',
        names: { PLATFORM: 'Kudos', OFFLINE_REDEEM: 'In-store redemption', DIGITAL_PRIZE: 'Digital prize', SPONSOR_CASH: 'Cash' },
        what: {
          PLATFORM: 'Paid from the Kudos wallet; Takers use them on the platform or transfer them out',
          OFFLINE_REDEEM: 'The Taker shows the prize code in your store; your staff hand the prize over',
          DIGITAL_PRIZE: 'Codes and e-vouchers, sent to the Taker automatically on passing',
          SPONSOR_CASH: 'Transferred to the Taker\'s bank account; paid once you confirm',
        },
        open: 'Open',
        openMax: 'Open · up to {{amount}} each time',
        closed: 'Not open',
        go: 'Take the challenge',
        noChallenge: 'Your operator has no challenge for this yet',
      },
      pack: {
        title: 'Sponsor profile package',
        what: 'Saves the settings of your public page, products and mail server to one file (no passwords); import it after changing accounts, or after an AI has written it from your website.',
        export: 'Export',
        import: 'Import',
        prompt: 'Prompt for an AI',
      },
    },
  },
}

const zh: typeof en = {
  company: {
    head: {
      fallback: '你的发起方',
      verified: '已实名认证 · {{domain}}',
      description: `{{name}}在${BRAND.names.zh}的一切：学者看到的、平台审核的、替你做事的人。`,
      tabs: '发起方的页面',
    },
    profile: {
      failed: '没能读到。',
      retry: '再试一次',
      review: {
        title: '发起方审核',
        what: '每一位发起方都经平台审核，通过后才能发布知识问答。',
        status: { APPROVED: '已通过', PENDING: '审核中', REJECTED: '未通过', NONE: '未申请' },
        approvedAt: '通过于',
        submittedAt: '提交于',
        reviewed: '审核的内容',
        reviewedValue: '公司名、简介、标志（在「公开主页」里改）',
        rejectReason: '原因',
      },
      verification: {
        title: '企业实名认证',
        what: '用公司自己的邮箱域名证明公司是真的。主页和知识问答上显示"已实名认证"和域名。',
        status: { verified: '已认证', none: '未认证', pending: '进行中' },
        company: '公司',
        domain: '域名',
        verifiedAt: '认证于',
        change: '改名称或域名',
        start: '去认证',
      },
      operator: {
        title: '运营商',
        badge: '负责你的账号',
        what: '运营商审核你的发布和主页，回答你的问题，也出「挑战与成就」里的挑战。',
        name: '运营商',
        contact: '联系',
        since: '自',
        write: '写信给运营商',
        none: '还没有运营商负责你的账号。',
      },
      setup: {
        title: '设置进度',
        allDone: '都做完了。下次打开这张卡就不再显示。',
        some: '还差 {{left}} 项。',
        items: {
          review: '发起方审核', page: '公开主页', products: '商品', staff: '店员',
          verification: '企业实名认证', mailServer: '邮件服务器',
        },
        values: {
          review: { APPROVED: '已通过', PENDING: '审核中', REJECTED: '未通过', NONE: '未申请' },
          page: { PUBLISHED: '已发布', other: '未发布' },
          products: '{{count}} 件',
          staff: '{{count}} 位',
          verification: { yes: '已认证', no: '未认证' },
          mailServer: { yes: '已验证（发邀请要用）', no: '未设置（发邀请要用）' },
        },
        done: '已完成',
        todo: '未完成',
      },
      methods: {
        title: '奖励方式',
        how: '由平台开通：在「挑战与成就」里答运营商的挑战，合格就开通',
        names: { PLATFORM: '学分', OFFLINE_REDEEM: '到店兑换', DIGITAL_PRIZE: '电子奖品', SPONSOR_CASH: '现金' },
        what: {
          PLATFORM: '从学分钱包付，学者可以在平台里用或转出',
          OFFLINE_REDEEM: '学者来店出示领奖码，店员交付',
          DIGITAL_PRIZE: '兑换码、电子券，合格后自动发给学者',
          SPONSOR_CASH: '转账给学者的银行账户，你确认后付出',
        },
        open: '已开通',
        openMax: '已开通 · 每次最多 {{amount}}',
        closed: '未开通',
        go: '去挑战',
        noChallenge: '运营商还没出这项挑战',
      },
      pack: {
        title: '发起方资料包',
        what: '把公开主页、商品、邮件服务器的设置存成一个文件（不含密码）；换账号或让 AI 照你的官网写好后再导入。',
        export: '导出',
        import: '导入',
        prompt: '给 AI 的提示词',
      },
    },
  },
}

const ja: typeof en = {
  company: {
    head: {
      fallback: 'あなたの主催者',
      verified: '企業認証済み · {{domain}}',
      description: `${BRAND.names.ja}での{{name}}のすべて：テイカーが見るもの、プラットフォームが審査するもの、代わりに働く人。`,
      tabs: '主催者のページ',
    },
    profile: {
      failed: '読み込めませんでした。',
      retry: 'もう一度',
      review: {
        title: '主催者の審査',
        what: 'すべての主催者はプラットフォームの審査を受け、承認されるとクイズを公開できます。',
        status: { APPROVED: '承認済み', PENDING: '審査中', REJECTED: '承認されませんでした', NONE: '未申請' },
        approvedAt: '承認日',
        submittedAt: '提出日',
        reviewed: '審査の対象',
        reviewedValue: '会社名、紹介文、ロゴ（「公開ページ」で変更）',
        rejectReason: '理由',
      },
      verification: {
        title: '企業認証',
        what: '会社のメールドメインで会社が実在することを証明します。ページとクイズに「企業認証済み」とドメインが表示されます。',
        status: { verified: '認証済み', none: '未認証', pending: '手続き中' },
        company: '会社',
        domain: 'ドメイン',
        verifiedAt: '認証日',
        change: '名称やドメインを変更',
        start: '認証する',
      },
      operator: {
        title: '運営パートナー',
        badge: 'あなたのアカウントの担当',
        what: '運営パートナーは公開とページを審査し、質問に答え、「チャレンジと実績」のチャレンジも出します。',
        name: '運営パートナー',
        contact: '連絡先',
        since: '担当開始',
        write: '運営パートナーにメール',
        none: 'まだ担当の運営パートナーはいません。',
      },
      setup: {
        title: '設定の進み具合',
        allDone: 'すべて完了しました。次からこのカードは表示されません。',
        some: 'あと {{left}} 項目です。',
        items: {
          review: '主催者の審査', page: '公開ページ', products: '商品', staff: 'スタッフ',
          verification: '企業認証', mailServer: 'メールサーバー',
        },
        values: {
          review: { APPROVED: '承認済み', PENDING: '審査中', REJECTED: '承認されませんでした', NONE: '未申請' },
          page: { PUBLISHED: '公開中', other: '未公開' },
          products: '{{count}} 件',
          staff: '{{count}} 人',
          verification: { yes: '認証済み', no: '未認証' },
          mailServer: { yes: '確認済み（招待に必要）', no: '未設定（招待に必要）' },
        },
        done: '完了',
        todo: '未完了',
      },
      methods: {
        title: '賞品の種類',
        how: 'プラットフォームが開放：「チャレンジと実績」で運営パートナーのチャレンジに合格すると開放',
        names: { PLATFORM: 'クドス', OFFLINE_REDEEM: '店頭での引き換え', DIGITAL_PRIZE: 'デジタル賞品', SPONSOR_CASH: '現金' },
        what: {
          PLATFORM: 'クドスウォレットから支払い、テイカーはプラットフォームで使うか送金できます',
          OFFLINE_REDEEM: 'テイカーが来店して受け取りコードを見せ、スタッフが渡します',
          DIGITAL_PRIZE: '引き換えコードや電子クーポン、合格後に自動でテイカーに送ります',
          SPONSOR_CASH: 'テイカーの銀行口座へ振り込み、あなたの確認後に支払います',
        },
        open: '開放済み',
        openMax: '開放済み · 1 回最大 {{amount}}',
        closed: '未開放',
        go: 'チャレンジへ',
        noChallenge: '運営パートナーはまだこのチャレンジを出していません',
      },
      pack: {
        title: '主催者情報パッケージ',
        what: '公開ページ、商品、メールサーバーの設定を 1 つのファイルに保存します（パスワードは含みません）。アカウントを変えたときや、AI が公式サイトから書いたあとに読み込みます。',
        export: '書き出す',
        import: '読み込む',
        prompt: 'AI へのプロンプト',
      },
    },
  },
}

export const companyMessages = { en, zh, ja }

addMessages(SPONSOR, companyMessages)
