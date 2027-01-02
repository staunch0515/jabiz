# 邮编条件

> 与受众条件的新做法一起上线：`postal` 是插件 `backend/quizbuks/src/main/resources/audience/postal/`（`AUDIENCE-PLUGINS.md`）。

需求方 2027-01-01/02：街区里的店（Union Laundry）要把知识问答只发给附近的学者，城市太大。原话："邮编应该和国家城市一起选择"、"邮编是选择用户的条件之一，是要另外计费的"、"就是邮编要和其他条件是一个抽象逻辑，不是特例"、"只是在旁边加一个地图"。原型登记在 `docs/quizbuks/prototypes.md`「邮编条件」。

## 做法

- **一个普通的条件**：`AudienceCriteria` 加 `postal`（开放的单选，来源 `PROFILE`），存储、匹配、人数、运算「是其中之一」、开放与计费规则全部沿用，匹配的模板一字不改，没有迁移。值为 `国家:邮编`，每国只有一种写法。
- **学者**：只在「资料」里填（`ProfileForm` 的 `LocationFields`），注册那一步不问。`QB_PROFILE_SAVE` 的 `postalCode`：空白即清除，没送即不变，换了国家即清除，不合该国格式为 `QB_PROFILE_POSTAL_CODE`。
- **发起方**：`publishing/postal/PostalPicker`（编号、由近到远）与 `PostalMap`（只显示）。发布只限一个国家时不问国家，否则先选国家。限定国家的发布另外要求 IP 也在那里（IP-REGION），邮编不改变这一点。没有地图的国家一个一个填。
- **地图资料**：`tools/quizbuks/postal-areas/`，美国 33,790 个、日本 110,114 个，随页面发布；街道来自 OpenFreeMap（见下）。

## 2027-01-02 需求方看截图后的修改

原话："填写邮编,万一和选择的城市不符, 有点别扭.  但是邮编也是可选项.这个怎么协调一下."、"地图太简单.  至少能放大和虽小, 并可以看到街区的名字."

- **邮编与城市不矛盾，以后填的为准**：填了邮编，城市换成它所在的城市；再选一个不是它的城市，邮编清空并说明。一个邮编跨几个城市时哪个都行；没人认得的名字（如 Brooklyn）不判断。国家照旧先选：同样的数字几个国家都有，不能由邮编定。对照资料在 `tools/quizbuks/postal-places/`（美国、日本；别的国家没有资料，各填各的）。
- **地图**：能拖、能放大缩小，有街道与街区的名字（`StreetMap.tsx`，OpenFreeMap；说明在 `tools/quizbuks/postal-areas/README.md`）。取不到底图时显示原来的轮廓图（`PostalMap.tsx`）。仍只显示，不在图上选。

## 画板对照

| 画板 | 组件 | testid | 与画板的不同 |
|---|---|---|---|
| 学者 | `pages/location/LocationFields.tsx` | `profile-postal`、`profile-postal-cleared` | 邮编与城市互相协调（见上） |
| 发起方 1 | `publishing/postal/PostalPicker.tsx`、`StreetMap.tsx` | `audience-postal-own`、`audience-postal-codes`、`audience-postal-map` | 与其他条件一样在点开的浮层里选，画板画成直接展开在这一行下面；手机上浮层不超出屏幕，往下滚到地图 |
| 发起方 2 | `publishing/AudienceConditions.tsx` | `audience-postal`、`audience-postal-price` | 无 |

## 上线后由人做的

- 运营商的价目表加上「邮编」的日价（建议 30，同城市）：没写的规则日价为 0。首发配置的 `dailyPrice` 已含它。
- 隐私政策：`first-launch-sample/legal/privacy.*.md` 已写上邮编，在管理系统发布新版本并勾选「须重新同意」。

## 日本的地图（2027-01-02）

原话："找一下日本的邮编和地图的数据."。没有官方的邮编范围，用现成的 jp-postal-polygons（CC BY 4.0，推算、非官方），存一份固定的；来源、核对与缺的部分见 `tools/quizbuks/postal-areas/README.md`。地图下面写明出处；距离按国家写，美国、英国用英里，其余用公里。
