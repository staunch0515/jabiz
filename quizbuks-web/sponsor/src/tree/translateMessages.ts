import { addMessages } from '@jabiz/client'
import { SPONSOR } from '../messages'

/**
 * The texts of the skill maps and achievements in another language (boards S13t, S13bt; canvas 1797405637-bf39, S13t 1797411966-588d) and
 * the editors' notes on the originals; part of the Sponsor app's namespace `sponsor`. The words the quiz's translation
 * view has too (「还没译」「改过」「English不用改」, the line of how far the language is) are its `translate.*`.
 * `{{name}}` is a language's own name ("English"), `{{language}}` / `{{base}}` the names in the page's language.
 */
const en = {
  skillTexts: {
    tipLabel: 'About: {{label}}',
    switchTip: 'The originals are in the language of {{company}} ({{base}}) and do not follow the interface: with the interface in {{others}}, what you write under “{{baseName}} · main” is still {{base}}. {{otherLanguages}} are written only in their own language.',
    lineTip: 'Where a text is not done (not translated yet, or its original changed and it was not looked at again), Takers choosing {{name}} see the {{base}} original. Each text is used once translated, without waiting for the rest; achievements and certificates too.',
    mapLimits: 'Each text is at most as long as the original may be (name {{name}}, description {{description}} characters). Changes are saved to draft v{{n}} and take effect with it once reviewed; a text counts as translated only once it is filled in and the original has not changed since.',
    achievementLimits: 'Each text is at most as long as the original may be (name {{name}}, description {{description}} characters). Saved when you leave the box; a text counts as translated only once it is filled in and the original has not changed since.',
    achievements: 'Achievements',
    rows: { name: 'Name', description: 'Description', certificate: 'Certificate' },
    mapBlock: 'Map name and description',
    edit: 'Change',
    summary: {
      nameMissing: 'name not translated yet',
      descriptionDone: 'description translated',
      descriptionMissing: 'description not translated yet',
      descriptionStale: 'description: original changed',
      nameStale: '{{text}} (original changed)',
    },
    rest: '{{count}} more',
    doneMany: '{{names}} and {{count}} achievements in all',
    previewMap: 'A Taker choosing {{name}} opens “{{node}}”',
    previewAchievement: 'A Taker choosing {{name}} gets “{{achievement}}”',
    previewMapNote: 'Dashed: not done, Takers see the {{base}} original (the dashes are only here, Takers do not see them).',
    previewAchievementNote: 'Dashed: not done, Takers see the {{base}} original; so does the description printed on the certificate.',
    running: 'The AI is translating. You can keep editing meanwhile.',
    saveConfirmed_one: 'Save the {{count}} checked',
    saveConfirmed_other: 'Save the {{count}} checked',
    scopePending: ' ({{subject}}: {{count}})',
    scopeAll: ' ({{count}})',
    certificate: 'Name on the certificate',
    certificateHint: 'Empty: the achievement name, “{{name}}”',
    grants: '{{title}} · grants “{{achievement}}”',
    grantsNone: '{{title}} · grants no achievement, no certificate name',
    saveFailed: 'Not saved: {{reason}}',
    or: ' or ',
    previewCertificate: 'Certificate',
  },
}

const zh: typeof en = {
  skillTexts: {
    tipLabel: '说明：{{label}}',
    switchTip: '原文用{{company}}的语言（{{base}}），不随界面语言变：界面换成 {{others}}，在「{{baseName}} · 主」里写的仍是{{base}}。{{otherLanguages}}只在各自的语言里写。',
    lineTip: '没译好的地方（还没译，或原文改过还没看），选 {{name}} 的学者看到{{base}}原文。译好一处用一处，不用等全部译完；成就和证书也一样。',
    mapLimits: '每处至多同原文的字数上限（名称 {{name}} 字、说明 {{description}} 字）。改了自动存进第 {{n}} 版草稿，提交审核后随这一版生效；只有填了、而且原文没再改过的，才算译好。',
    achievementLimits: '每处至多同原文的字数上限（名称 {{name}} 字、说明 {{description}} 字）。离开输入框就保存；只有填了、而且原文没再改过的，才算译好。',
    achievements: '成就',
    rows: { name: '名称', description: '说明', certificate: '证书名' },
    mapBlock: '图的名称与说明',
    edit: '改',
    summary: {
      nameMissing: '名称还没译',
      descriptionDone: '说明已译',
      descriptionMissing: '说明还没译',
      descriptionStale: '说明原文改过',
      nameStale: '{{text}}（原文改过）',
    },
    rest: '其余 {{count}} 个',
    doneMany: '{{names}}等 {{count}} 个成就',
    previewMap: '选 {{name}} 的学者点开「{{node}}」',
    previewAchievement: '选 {{name}} 的学者得到「{{achievement}}」',
    previewMapNote: '虚线框：没译好，学者看到{{base}}原文（虚线只在这里提示，学者那边没有）。',
    previewAchievementNote: '虚线框：没译好，学者看到{{base}}原文；证书上印的说明也一样。',
    running: 'AI 正在翻译。期间可以继续编辑。',
    saveConfirmed_one: '保存已确认的 {{count}} 段',
    saveConfirmed_other: '保存已确认的 {{count}} 段',
    scopePending: '（{{subject}} {{count}} 处）',
    scopeAll: '（{{count}} 处）',
    certificate: '证书上的名称',
    certificateHint: '空着就用成就名称「{{name}}」',
    grants: '{{title}} · 颁成就「{{achievement}}」',
    grantsNone: '{{title}} · 不颁成就，没有证书名',
    saveFailed: '没存上：{{reason}}',
    or: '或',
    previewCertificate: '证书',
  },
}

const ja: typeof en = {
  skillTexts: {
    tipLabel: '説明：{{label}}',
    switchTip: '原文は{{company}}の言語（{{base}}）で、画面の言語に合わせて変わりません。画面を {{others}} に切り替えても、「{{baseName}} · メイン」に書くのは{{base}}のままです。{{otherLanguages}}はそれぞれの言語で書きます。',
    lineTip: '訳し終えていない所（まだ訳していない、または原文が変わってまだ見ていない）は、{{name}} を選んだテイカーに{{base}}の原文が表示されます。訳した所から使われ、全部を訳し終えるのを待ちません。実績と証明書も同じです。',
    mapLimits: '各所の長さは原文と同じ上限までです（名前 {{name}} 字、説明 {{description}} 字）。変更は第 {{n}} 版の下書きに自動で保存され、審査を経てこの版とともに反映されます。入力済みで、その後原文が変わっていないものだけが訳し終えたものになります。',
    achievementLimits: '各所の長さは原文と同じ上限までです（名前 {{name}} 字、説明 {{description}} 字）。入力欄を離れると保存されます。入力済みで、その後原文が変わっていないものだけが訳し終えたものになります。',
    achievements: '実績',
    rows: { name: '名前', description: '説明', certificate: '証明書の名前' },
    mapBlock: 'マップの名前と説明',
    edit: '変更',
    summary: {
      nameMissing: '名前は未翻訳',
      descriptionDone: '説明は翻訳済み',
      descriptionMissing: '説明は未翻訳',
      descriptionStale: '説明の原文が変更済み',
      nameStale: '{{text}}（原文が変更済み）',
    },
    rest: 'ほか {{count}} 件',
    doneMany: '{{names}}など {{count}} 件の実績',
    previewMap: '{{name}} を選んだテイカーが「{{node}}」を開いたとき',
    previewAchievement: '{{name}} を選んだテイカーが「{{achievement}}」を得たとき',
    previewMapNote: '破線：訳し終えていない所。テイカーには{{base}}の原文が表示されます（破線はここだけの目印で、テイカーには表示されません）。',
    previewAchievementNote: '破線：訳し終えていない所。テイカーには{{base}}の原文が表示されます。証明書に印刷される説明も同じです。',
    running: 'AI が翻訳しています。その間も編集を続けられます。',
    saveConfirmed_one: '確認済みの {{count}} 件を保存',
    saveConfirmed_other: '確認済みの {{count}} 件を保存',
    scopePending: '（{{subject}} {{count}} 件）',
    scopeAll: '（{{count}} 件）',
    certificate: '証明書に載せる名前',
    certificateHint: '空のままなら実績の名前「{{name}}」',
    grants: '{{title}} · 実績「{{achievement}}」を授与',
    grantsNone: '{{title}} · 実績を授与しないので証明書の名前はありません',
    saveFailed: '保存されませんでした：{{reason}}',
    or: 'や',
    previewCertificate: '証明書',
  },
}

addMessages(SPONSOR, { en, zh, ja })
