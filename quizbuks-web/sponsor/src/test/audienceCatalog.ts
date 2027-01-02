/*
 * The conditions as `qb.sponsor.audience-catalog` gives them: the plugins from their own folders in the backend (so a
 * test always sees what ships), and the four kept as data a system starts with (V192).
 */

const plugins = import.meta.glob<{ key: string; order: number }>(
  '../../../../backend/quizbuks/src/main/resources/audience/*/condition.json', { eager: true, import: 'default' })

const ANSWERED = [
  { "key": "age", "group": "profile", "source": "ANSWER", "kind": "YEAR", "name": {"zh": "年龄", "en": "Age", "ja": "年齢"}, "question": {"zh": "出生年份", "en": "Year of birth", "ja": "生まれた年"}, "unit": {"zh": "岁", "en": "years", "ja": "歳"}, "min": 13, "max": 100, "codeChars": null, "order": 30, options: [] },
  { "key": "gender", "group": "profile", "source": "ANSWER", "kind": "SINGLE", "name": {"zh": "性别", "en": "Gender", "ja": "性別"}, "question": null, "unit": null, "min": null, "max": null, "codeChars": null, "order": 40, options: [
    {"code": "FEMALE", "name": {"zh": "女", "en": "Female", "ja": "女性"}},
    {"code": "MALE", "name": {"zh": "男", "en": "Male", "ja": "男性"}},
    {"code": "OTHER", "name": {"zh": "其他", "en": "Other", "ja": "その他"}},
    {"code": "NO_ANSWER", "name": {"zh": "不回答", "en": "Prefer not to say", "ja": "回答しない"}},
  ] },
  { "key": "occupation", "group": "profile", "source": "ANSWER", "kind": "SINGLE", "name": {"zh": "职业", "en": "Occupation", "ja": "職業"}, "question": null, "unit": null, "min": null, "max": null, "codeChars": null, "order": 60, options: [
    {"code": "STUDENT", "name": {"zh": "学生", "en": "Student", "ja": "学生"}},
    {"code": "EMPLOYEE", "name": {"zh": "公司职员", "en": "Company employee", "ja": "会社員"}},
    {"code": "CIVIL_SERVANT", "name": {"zh": "公务员", "en": "Public servant", "ja": "公務員"}},
    {"code": "SELF_EMPLOYED", "name": {"zh": "自营业者", "en": "Self-employed", "ja": "自営業"}},
    {"code": "PART_TIME", "name": {"zh": "兼职", "en": "Part-time", "ja": "パート・アルバイト"}},
    {"code": "HOMEMAKER", "name": {"zh": "家庭主妇/主夫", "en": "Homemaker", "ja": "専業主婦・主夫"}},
    {"code": "RETIRED", "name": {"zh": "退休", "en": "Retired", "ja": "退職"}},
    {"code": "OTHER", "name": {"zh": "其他", "en": "Other", "ja": "その他"}},
  ] },
  { "key": "interest", "group": "profile", "source": "ANSWER", "kind": "MULTI", "name": {"zh": "兴趣", "en": "Interests", "ja": "興味・関心"}, "question": null, "unit": null, "min": null, "max": null, "codeChars": null, "order": 70, options: [
    {"code": "FOOD", "name": {"zh": "美食", "en": "Food", "ja": "グルメ"}},
    {"code": "TEA", "name": {"zh": "茶", "en": "Tea", "ja": "お茶"}},
    {"code": "TRAVEL", "name": {"zh": "旅行", "en": "Travel", "ja": "旅行"}},
    {"code": "TECHNOLOGY", "name": {"zh": "科技", "en": "Technology", "ja": "テクノロジー"}},
    {"code": "CULTURE", "name": {"zh": "文化艺术", "en": "Arts and culture", "ja": "文化・芸術"}},
    {"code": "SPORTS", "name": {"zh": "运动", "en": "Sports", "ja": "スポーツ"}},
    {"code": "FASHION", "name": {"zh": "时尚", "en": "Fashion", "ja": "ファッション"}},
    {"code": "BEAUTY", "name": {"zh": "美容", "en": "Beauty", "ja": "美容"}},
    {"code": "FINANCE", "name": {"zh": "理财投资", "en": "Money and investing", "ja": "お金・投資"}},
    {"code": "PARENTING", "name": {"zh": "育儿", "en": "Parenting", "ja": "子育て"}},
    {"code": "GAMES", "name": {"zh": "游戏", "en": "Games", "ja": "ゲーム"}},
    {"code": "MUSIC", "name": {"zh": "音乐", "en": "Music", "ja": "音楽"}},
    {"code": "BOOKS", "name": {"zh": "读书", "en": "Books", "ja": "読書"}},
    {"code": "OUTDOORS", "name": {"zh": "户外", "en": "Outdoors", "ja": "アウトドア"}},
    {"code": "PETS", "name": {"zh": "宠物", "en": "Pets", "ja": "ペット"}},
  ] },
]

/** The template's rows, in headquarters' order; `extra`: conditions a test adds. */
export const catalogRows = (extra: { key: string; order: number }[] = []) =>
  [...Object.values(plugins), ...ANSWERED, ...extra].sort((a, b) => a.order - b.order || a.key.localeCompare(b.key))
    .map((definition) => ({ ruleKey: definition.key, definition: JSON.stringify(definition), enabled: true, billable: true,
      sortOrder: definition.order }))

export const CATALOG_PATH = '/api/queries/qb.sponsor.audience-catalog'
