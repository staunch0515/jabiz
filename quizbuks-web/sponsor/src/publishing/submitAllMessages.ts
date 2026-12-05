import { addMessages } from '@jabiz/client'
import { SPONSOR } from '../messages'

/** The texts of "Submit all drafts" on the publication list, part of the page's namespace `sponsor`. */
const en = {
  submitAll: {
    cancel: 'Cancel',
    button: 'Submit all drafts',
    title: 'Submit all drafts?',
    text: 'Your drafts are submitted one by one: first knowledge maps never in effect, then publications. A draft that cannot be submitted is skipped, with the reason. Each one is then reviewed.',
    confirm: 'Submit all',
    running: 'Submitting {{done}} of {{total}}…',
    resultTitle: 'Drafts submitted',
    none: 'There are no drafts to submit.',
    ok: 'Submitted for review',
    skipped: 'Skipped: {{reason}}',
    tree: 'Knowledge map',
    publication: 'Publication',
    summary: '{{ok}} submitted, {{skipped}} skipped.',
    close: 'Close',
  },
}

const zh = {
  submitAll: {
    cancel: '取消',
    button: '提交全部草稿',
    title: '提交全部草稿吗？',
    text: '草稿会逐个提交：先提交从未生效的知识结构图，再提交发布。不能提交的草稿会跳过，并说明原因。之后逐个审核。',
    confirm: '全部提交',
    running: '正在提交 {{done}} / {{total}}…',
    resultTitle: '草稿的提交结果',
    none: '没有要提交的草稿。',
    ok: '已提交审核',
    skipped: '已跳过：{{reason}}',
    tree: '知识结构图',
    publication: '发布',
    summary: '提交了 {{ok}} 个，跳过 {{skipped}} 个。',
    close: '关闭',
  },
}

const ja = {
  submitAll: {
    cancel: 'キャンセル',
    button: 'すべての下書きを申請',
    title: 'すべての下書きを申請しますか？',
    text: '下書きをひとつずつ申請します。まだ有効になったことのない知識マップ、次に公開の順です。申請できない下書きは理由を示して飛ばします。その後、ひとつずつ審査されます。',
    confirm: 'すべて申請',
    running: '申請中 {{done}} / {{total}}…',
    resultTitle: '下書きの申請結果',
    none: '申請する下書きはありません。',
    ok: '審査に申請しました',
    skipped: '飛ばしました：{{reason}}',
    tree: '知識マップ',
    publication: '公開',
    summary: '{{ok}} 件を申請、{{skipped}} 件を飛ばしました。',
    close: '閉じる',
  },
}

export const submitAllMessages = { en, zh, ja }

addMessages(SPONSOR, submitAllMessages)
