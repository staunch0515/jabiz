/*
 * The cities a taker picks from (board ㉟d, Q121f; the requester's approval of the plan's scope, 2026-12-03): the
 * cities of prefecture level and above in China (with a few county-level cities many know), the prefectures' capitals
 * and the designated cities of Japan, and the largest cities of some other countries. A country with no list, or a
 * city not in it, is typed in the search ("就填「…」"). The profile keeps the city as text, in the language the taker
 * picked it in; a page shows a city of the list in the interface's language (`cityShown`).
 *
 * One entry is `zh:en[:ja]`; without `ja`, the Japanese is the Chinese (the same characters, for China's cities). The
 * English of China's cities is their pinyin, which also gives their letter in the Chinese list (a character read two
 * ways, 重庆's 重, would be misplaced by the collation).
 *
 * Q119r: shared by both SPAs (moved from the App's `pages/location/`): a Sponsor aims a publication at the same cities
 * (board S11's 「城市」), named by `cityKey`, which the profile save writes with the city.
 */

/** A city's names. */
export interface City {
  zh: string
  en: string
  ja: string
}

/** A country's cities: the popular ones first (`hot`, their Chinese names), then all of them. */
export interface CountryCities {
  hot: readonly string[]
  cities: readonly City[]
}

function parse(list: string): City[] {
  return list.split('|').map((entry) => entry.trim()).filter(Boolean).map((entry) => {
    const [zh, en, ja] = entry.split(':')
    return { zh, en, ja: ja || zh }
  })
}

const CN = `北京:Beijing:北京|上海:Shanghai|天津:Tianjin|重庆:Chongqing:重慶|
石家庄:Shijiazhuang|唐山:Tangshan|秦皇岛:Qinhuangdao:秦皇島|邯郸:Handan:邯鄲|邢台:Xingtai|保定:Baoding|张家口:Zhangjiakou:張家口|
承德:Chengde|沧州:Cangzhou:滄州|廊坊:Langfang|衡水:Hengshui|
太原:Taiyuan|大同:Datong|阳泉:Yangquan:陽泉|长治:Changzhi:長治|晋城:Jincheng:晋城|朔州:Shuozhou|晋中:Jinzhong|运城:Yuncheng:運城|
忻州:Xinzhou|临汾:Linfen:臨汾|吕梁:Lvliang:呂梁|
呼和浩特:Hohhot|包头:Baotou:包頭|乌海:Wuhai:烏海|赤峰:Chifeng|通辽:Tongliao:通遼|鄂尔多斯:Ordos:オルドス|呼伦贝尔:Hulunbuir:フルンボイル|
巴彦淖尔:Bayannur:バヤンノール|乌兰察布:Ulanqab:ウランチャブ|
沈阳:Shenyang:瀋陽|大连:Dalian:大連|鞍山:Anshan|抚顺:Fushun:撫順|本溪:Benxi|丹东:Dandong:丹東|锦州:Jinzhou:錦州|营口:Yingkou:営口|
阜新:Fuxin|辽阳:Liaoyang:遼陽|盘锦:Panjin:盤錦|铁岭:Tieling:鉄嶺|朝阳:Chaoyang:朝陽|葫芦岛:Huludao:葫芦島|
长春:Changchun:長春|吉林:Jilin|四平:Siping|辽源:Liaoyuan:遼源|通化:Tonghua|白山:Baishan|松原:Songyuan|白城:Baicheng|延吉:Yanji|
哈尔滨:Harbin:ハルビン|齐齐哈尔:Qiqihar:チチハル|鸡西:Jixi:鶏西|鹤岗:Hegang:鶴崗|双鸭山:Shuangyashan:双鴨山|大庆:Daqing:大慶|
伊春:Yichun|佳木斯:Jiamusi|七台河:Qitaihe|牡丹江:Mudanjiang|黑河:Heihe:黒河|绥化:Suihua:綏化|
南京:Nanjing|无锡:Wuxi:無錫|徐州:Xuzhou|常州:Changzhou|苏州:Suzhou:蘇州|南通:Nantong|连云港:Lianyungang:連雲港|淮安:Huai'an|
盐城:Yancheng:塩城|扬州:Yangzhou:揚州|镇江:Zhenjiang:鎮江|泰州:Taizhou|宿迁:Suqian:宿遷|昆山:Kunshan|
杭州:Hangzhou|宁波:Ningbo:寧波|温州:Wenzhou:温州|嘉兴:Jiaxing:嘉興|湖州:Huzhou|绍兴:Shaoxing:紹興|金华:Jinhua:金華|衢州:Quzhou|
舟山:Zhoushan|台州:Taizhou|丽水:Lishui:麗水|义乌:Yiwu:義烏|
合肥:Hefei|芜湖:Wuhu:蕪湖|蚌埠:Bengbu|淮南:Huainan|马鞍山:Ma'anshan:馬鞍山|淮北:Huaibei|铜陵:Tongling:銅陵|安庆:Anqing:安慶|
黄山:Huangshan:黄山|滁州:Chuzhou|阜阳:Fuyang:阜陽|宿州:Suzhou|六安:Lu'an|亳州:Bozhou|池州:Chizhou|宣城:Xuancheng|
福州:Fuzhou|厦门:Xiamen:厦門|莆田:Putian|三明:Sanming|泉州:Quanzhou|漳州:Zhangzhou|南平:Nanping|龙岩:Longyan:龍岩|宁德:Ningde:寧徳|
南昌:Nanchang|景德镇:Jingdezhen:景徳鎮|萍乡:Pingxiang:萍郷|九江:Jiujiang|新余:Xinyu|鹰潭:Yingtan:鷹潭|赣州:Ganzhou:贛州|
吉安:Ji'an|宜春:Yichun|抚州:Fuzhou:撫州|上饶:Shangrao:上饒|
济南:Jinan:済南|青岛:Qingdao:青島|淄博:Zibo|枣庄:Zaozhuang:棗荘|东营:Dongying:東営|烟台:Yantai:煙台|潍坊:Weifang:濰坊|
济宁:Jining:済寧|泰安:Tai'an|威海:Weihai|日照:Rizhao|临沂:Linyi:臨沂|德州:Dezhou:徳州|聊城:Liaocheng|滨州:Binzhou:浜州|菏泽:Heze:菏沢|
郑州:Zhengzhou:鄭州|开封:Kaifeng:開封|洛阳:Luoyang:洛陽|平顶山:Pingdingshan:平頂山|安阳:Anyang:安陽|鹤壁:Hebi:鶴壁|新乡:Xinxiang:新郷|
焦作:Jiaozuo|濮阳:Puyang:濮陽|许昌:Xuchang:許昌|漯河:Luohe|三门峡:Sanmenxia:三門峡|南阳:Nanyang:南陽|商丘:Shangqiu|信阳:Xinyang:信陽|
周口:Zhoukou|驻马店:Zhumadian:駐馬店|
武汉:Wuhan:武漢|黄石:Huangshi:黄石|十堰:Shiyan|宜昌:Yichang|襄阳:Xiangyang:襄陽|鄂州:Ezhou|荆门:Jingmen:荊門|孝感:Xiaogan|
荆州:Jingzhou:荊州|黄冈:Huanggang:黄岡|咸宁:Xianning:咸寧|随州:Suizhou:随州|
长沙:Changsha:長沙|株洲:Zhuzhou|湘潭:Xiangtan|衡阳:Hengyang:衡陽|邵阳:Shaoyang:邵陽|岳阳:Yueyang:岳陽|常德:Changde:常徳|
张家界:Zhangjiajie:張家界|益阳:Yiyang:益陽|郴州:Chenzhou|永州:Yongzhou|怀化:Huaihua:懐化|娄底:Loudi:婁底|
广州:Guangzhou:広州|韶关:Shaoguan:韶関|深圳:Shenzhen|珠海:Zhuhai|汕头:Shantou:汕頭|佛山:Foshan|江门:Jiangmen:江門|湛江:Zhanjiang|
茂名:Maoming|肇庆:Zhaoqing:肇慶|惠州:Huizhou|梅州:Meizhou|汕尾:Shanwei|河源:Heyuan|阳江:Yangjiang:陽江|清远:Qingyuan:清遠|
东莞:Dongguan:東莞|中山:Zhongshan|潮州:Chaozhou|揭阳:Jieyang:掲陽|云浮:Yunfu:雲浮|
南宁:Nanning:南寧|柳州:Liuzhou|桂林:Guilin|梧州:Wuzhou|北海:Beihai|防城港:Fangchenggang|钦州:Qinzhou:欽州|贵港:Guigang:貴港|
玉林:Yulin|百色:Baise|贺州:Hezhou:賀州|河池:Hechi|来宾:Laibin:来賓|崇左:Chongzuo|
海口:Haikou|三亚:Sanya:三亜|三沙:Sansha|儋州:Danzhou|
成都:Chengdu|自贡:Zigong:自貢|攀枝花:Panzhihua|泸州:Luzhou:瀘州|德阳:Deyang:徳陽|绵阳:Mianyang:綿陽|广元:Guangyuan:広元|
遂宁:Suining:遂寧|内江:Neijiang|乐山:Leshan:楽山|南充:Nanchong|眉山:Meishan|宜宾:Yibin:宜賓|广安:Guang'an:広安|达州:Dazhou:達州|
雅安:Ya'an|巴中:Bazhong|资阳:Ziyang:資陽|
贵阳:Guiyang:貴陽|六盘水:Liupanshui:六盤水|遵义:Zunyi:遵義|安顺:Anshun:安順|毕节:Bijie:畢節|铜仁:Tongren:銅仁|
昆明:Kunming|曲靖:Qujing|玉溪:Yuxi|保山:Baoshan|昭通:Zhaotong|丽江:Lijiang:麗江|普洱:Pu'er|临沧:Lincang:臨滄|大理:Dali|
拉萨:Lhasa:ラサ|日喀则:Shigatse:シガツェ|昌都:Qamdo|林芝:Nyingchi|山南:Shannan|那曲:Nagqu|
西安:Xi'an|铜川:Tongchuan:銅川|宝鸡:Baoji:宝鶏|咸阳:Xianyang:咸陽|渭南:Weinan|延安:Yan'an|汉中:Hanzhong:漢中|榆林:Yulin|
安康:Ankang|商洛:Shangluo|
兰州:Lanzhou:蘭州|嘉峪关:Jiayuguan:嘉峪関|金昌:Jinchang|白银:Baiyin:白銀|天水:Tianshui|武威:Wuwei|张掖:Zhangye:張掖|
平凉:Pingliang:平涼|酒泉:Jiuquan|庆阳:Qingyang:慶陽|定西:Dingxi|陇南:Longnan:隴南|
西宁:Xining:西寧|海东:Haidong:海東|
银川:Yinchuan:銀川|石嘴山:Shizuishan|吴忠:Wuzhong:呉忠|固原:Guyuan|中卫:Zhongwei:中衛|
乌鲁木齐:Urumqi:ウルムチ|克拉玛依:Karamay:カラマイ|吐鲁番:Turpan:トルファン|哈密:Hami|喀什:Kashgar:カシュガル`

const JP = `东京:Tokyo:東京|大阪:Osaka:大阪|横滨:Yokohama:横浜|名古屋:Nagoya:名古屋|札幌:Sapporo:札幌|福冈:Fukuoka:福岡|
京都:Kyoto:京都|神户:Kobe:神戸|川崎:Kawasaki:川崎|埼玉:Saitama:さいたま|广岛:Hiroshima:広島|仙台:Sendai:仙台|千叶:Chiba:千葉|
北九州:Kitakyushu:北九州|堺:Sakai:堺|新潟:Niigata:新潟|滨松:Hamamatsu:浜松|熊本:Kumamoto:熊本|相模原:Sagamihara:相模原|
冈山:Okayama:岡山|静冈:Shizuoka:静岡|鹿儿岛:Kagoshima:鹿児島|八王子:Hachioji:八王子|船桥:Funabashi:船橋|姬路:Himeji:姫路|
宇都宫:Utsunomiya:宇都宮|松山:Matsuyama:松山|金泽:Kanazawa:金沢|长崎:Nagasaki:長崎|大分:Oita:大分|高松:Takamatsu:高松|
富山:Toyama:富山|长野:Nagano:長野|岐阜:Gifu:岐阜|丰田:Toyota:豊田|宫崎:Miyazaki:宮崎|那霸:Naha:那覇|和歌山:Wakayama:和歌山|
奈良:Nara:奈良|旭川:Asahikawa:旭川|函馆:Hakodate:函館|前桥:Maebashi:前橋|高崎:Takasaki:高崎|水户:Mito:水戸|甲府:Kofu:甲府|
津:Tsu:津|大津:Otsu:大津|鸟取:Tottori:鳥取|松江:Matsue:松江|山口:Yamaguchi:山口|德岛:Tokushima:徳島|高知:Kochi:高知|
佐贺:Saga:佐賀|青森:Aomori:青森|盛冈:Morioka:盛岡|秋田:Akita:秋田|山形:Yamagata:山形|福岛:Fukushima:福島|福井:Fukui:福井|
町田:Machida:町田`

const TW = `台北:Taipei:台北|新北:New Taipei:新北|台中:Taichung:台中|高雄:Kaohsiung:高雄|台南:Tainan:台南|桃园:Taoyuan:桃園|
基隆:Keelung:基隆|新竹:Hsinchu:新竹|嘉义:Chiayi:嘉義|花莲:Hualien:花蓮`

const KR = `首尔:Seoul:ソウル|釜山:Busan:釜山|仁川:Incheon:仁川|大邱:Daegu:大邱|大田:Daejeon:大田|光州:Gwangju:光州|蔚山:Ulsan:蔚山|
水原:Suwon:水原|济州:Jeju:済州`

const US = `纽约:New York:ニューヨーク|洛杉矶:Los Angeles:ロサンゼルス|旧金山:San Francisco:サンフランシスコ|芝加哥:Chicago:シカゴ|
西雅图:Seattle:シアトル|波士顿:Boston:ボストン|休斯敦:Houston:ヒューストン|凤凰城:Phoenix:フェニックス|费城:Philadelphia:フィラデルフィア|
圣安东尼奥:San Antonio:サンアントニオ|圣迭戈:San Diego:サンディエゴ|达拉斯:Dallas:ダラス|圣何塞:San Jose:サンノゼ|奥斯汀:Austin:オースティン|
华盛顿:Washington:ワシントン|迈阿密:Miami:マイアミ|亚特兰大:Atlanta:アトランタ|拉斯维加斯:Las Vegas:ラスベガス|丹佛:Denver:デンバー|
檀香山:Honolulu:ホノルル`

const CA = `多伦多:Toronto:トロント|温哥华:Vancouver:バンクーバー|蒙特利尔:Montreal:モントリオール|卡尔加里:Calgary:カルガリー|
渥太华:Ottawa:オタワ|埃德蒙顿:Edmonton:エドモントン`

const GB = `伦敦:London:ロンドン|曼彻斯特:Manchester:マンチェスター|伯明翰:Birmingham:バーミンガム|利物浦:Liverpool:リバプール|
爱丁堡:Edinburgh:エディンバラ|格拉斯哥:Glasgow:グラスゴー|利兹:Leeds:リーズ|布里斯托尔:Bristol:ブリストル`

const AU = `悉尼:Sydney:シドニー|墨尔本:Melbourne:メルボルン|布里斯班:Brisbane:ブリスベン|珀斯:Perth:パース|阿德莱德:Adelaide:アデレード|
堪培拉:Canberra:キャンベラ|黄金海岸:Gold Coast:ゴールドコースト`

const NZ = `奥克兰:Auckland:オークランド|惠灵顿:Wellington:ウェリントン|基督城:Christchurch:クライストチャーチ`

const DE = `柏林:Berlin:ベルリン|汉堡:Hamburg:ハンブルク|慕尼黑:Munich:ミュンヘン|科隆:Cologne:ケルン|法兰克福:Frankfurt:フランクフルト|
斯图加特:Stuttgart:シュトゥットガルト|杜塞尔多夫:Düsseldorf:デュッセルドルフ`

const FR = `巴黎:Paris:パリ|马赛:Marseille:マルセイユ|里昂:Lyon:リヨン|图卢兹:Toulouse:トゥールーズ|尼斯:Nice:ニース|波尔多:Bordeaux:ボルドー`

const IT = `罗马:Rome:ローマ|米兰:Milan:ミラノ|那不勒斯:Naples:ナポリ|都灵:Turin:トリノ|佛罗伦萨:Florence:フィレンツェ|威尼斯:Venice:ヴェネツィア`

const ES = `马德里:Madrid:マドリード|巴塞罗那:Barcelona:バルセロナ|瓦伦西亚:Valencia:バレンシア|塞维利亚:Seville:セビリア`

const TH = `曼谷:Bangkok:バンコク|清迈:Chiang Mai:チェンマイ|普吉:Phuket:プーケット|芭提雅:Pattaya:パタヤ`

const VN = `胡志明市:Ho Chi Minh City:ホーチミン|河内:Hanoi:ハノイ|岘港:Da Nang:ダナン|海防:Haiphong:ハイフォン`

const MY = `吉隆坡:Kuala Lumpur:クアラルンプール|槟城:Penang:ペナン|新山:Johor Bahru:ジョホールバル|马六甲:Malacca:マラッカ|
亚庇:Kota Kinabalu:コタキナバル`

const ID = `雅加达:Jakarta:ジャカルタ|泗水:Surabaya:スラバヤ|万隆:Bandung:バンドン|棉兰:Medan:メダン|巴厘岛:Bali:バリ`

const PH = `马尼拉:Manila:マニラ|宿务:Cebu:セブ|达沃:Davao:ダバオ|奎松:Quezon City:ケソン`

const IN = `孟买:Mumbai:ムンバイ|新德里:New Delhi:ニューデリー|班加罗尔:Bangalore:バンガロール|金奈:Chennai:チェンナイ|
加尔各答:Kolkata:コルカタ|海得拉巴:Hyderabad:ハイデラバード`

function country(list: string, hot?: readonly string[]): CountryCities {
  const cities = parse(list)
  return { hot: hot ?? cities.slice(0, 8).map((city) => city.zh), cities }
}

/** The cities by country code; a country not here has none to pick (typed instead). */
export const CITIES: Readonly<Record<string, CountryCities>> = {
  // Board ㉟d's popular cities.
  CN: country(CN, ['北京', '上海', '广州', '深圳', '杭州', '成都', '重庆', '武汉', '西安']),
  JP: country(JP),
  TW: country(TW),
  KR: country(KR),
  US: country(US),
  CA: country(CA),
  GB: country(GB),
  AU: country(AU),
  NZ: country(NZ),
  DE: country(DE),
  FR: country(FR),
  IT: country(IT),
  ES: country(ES),
  TH: country(TH),
  VN: country(VN),
  MY: country(MY),
  ID: country(ID),
  PH: country(PH),
  IN: country(IN),
}

/** A city's name in a language of the interface (`zh`, `ja`, else English). */
export function cityName(city: City, language: string): string {
  if (language.startsWith('zh')) return city.zh
  if (language.startsWith('ja')) return city.ja
  return city.en
}

/** The city of a country a stored name is, in whichever language it was picked; undefined for a typed one. */
export function findCity(countryCode: string | null, name: string | null | undefined): City | undefined {
  if (!countryCode || !name) return undefined
  const wanted = name.trim().toLocaleLowerCase()
  return CITIES[countryCode]?.cities.find((city) =>
    [city.zh, city.en, city.ja].some((each) => each.toLocaleLowerCase() === wanted))
}

/**
 * A stored city as a page shows it: a city of the country's list by its name in the interface's language, whichever it
 * was picked in; a typed one as typed, and so is a name more than one city of the country has (the English "Suzhou").
 */
export function cityShown(countryCode: string | null, name: string, language: string): string {
  const wanted = name.trim().toLocaleLowerCase()
  const named = (countryCode ? CITIES[countryCode]?.cities ?? [] : []).filter((city) =>
    [city.zh, city.en, city.ja].some((each) => each.toLocaleLowerCase() === wanted))
  return named.length === 1 ? cityName(named[0]!, language) : name.trim()
}

/** A country's popular cities, as many as asked. */
export function hotCities(countryCode: string | null, count: number): City[] {
  const list = countryCode ? CITIES[countryCode] : undefined
  if (!list) return []
  return list.hot.slice(0, count).map((zh) => list.cities.find((city) => city.zh === zh)!).filter(Boolean)
}

/**
 * Q119r: the code a city of the list is matched by (board S11's condition 「城市」): its country, then its Chinese
 * name, which is unique in its country where the English is not (苏州 and 宿州 are both Suzhou). The profile save
 * writes it with the city (`cityKey`); a city typed in has none.
 */
export function cityKey(countryCode: string, city: City): string {
  return `${countryCode}:${city.zh}`
}

/** Q119r: the city a condition's code names; undefined for a code not of the list (shown as written). */
export function cityOfKey(key: string): City | undefined {
  const at = key.indexOf(':')
  if (at < 0) return undefined
  const zh = key.slice(at + 1)
  return CITIES[key.slice(0, at)]?.cities.find((city) => city.zh === zh)
}
