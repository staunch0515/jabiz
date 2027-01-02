# 邮编的范围（发起方条件「邮编」旁的地图）

`quizbuks-web/sponsor/src/publishing/postal/<国家>/<前两位>.json` 由 `build.mjs` 生成，不手改。打开选择器时只取用到的几个文件（美国每个不到 160 KB，日本不到 530 KB，都未压缩）。

## 美国

来源：美国人口普查局 2020 年的 ZIP Code Tabulation Areas（`cb_2020_us_zcta520_500k`，美国政府作品，公有领域）。它是按住址近似画的，只用于信箱的邮编和 2020 年以后新设的没有；页面上照样可以填这些邮编，只是地图上没有。
一栋楼自己的邮编（不到 0.02 平方英里，如西雅图市中心的 98164）不列在“附近”里，照样可以填（`areas.ts` 的 `nearestTo`）。

重新生成（mapshaper 0.6，只在生成时用，不是应用的依赖）：

```sh
curl -O https://www2.census.gov/geo/tiger/GENZ2020/shp/cb_2020_us_zcta520_500k.zip && unzip cb_2020_us_zcta520_500k.zip
npx mapshaper@0.6 cb_2020_us_zcta520_500k.shp -filter-fields ZCTA5CE20 \
  -simplify variable "interval=Math.max(50, Math.min(800, Math.sqrt(this.area)/20))" keep-shapes -clean \
  -o us.json format=geojson precision=0.0001
node tools/quizbuks/postal-areas/build.mjs us.json quizbuks-web/sponsor/src/publishing/postal/us
```

城里的小块画得细（50 米），乡下的大块画得粗（至多 800 米）。

## 日本

日本没有官方的邮编范围。来源是 [jp-postal-polygons](https://huggingface.co/datasets/Krekun/jp-postal-polygons) v2026.12.3（Kuretan，CC BY 4.0，可商用）：由 e-Stat 2020 年国势调查的小地域边界、日本邮便的邮编资料、国土交通省的位置参照情报与数字厅的地址登记推算而成，不是官方边界，不能用于投递、合同、登记或测量。这里存的是一份固定的，轮廓经过简化；对方以后不再更新也不影响。

- **必须写明出处**：地图下面那一行（`areas.ts` 的 `CREDITS`）不能去掉。
- 120,882 个邮编中 110,114 个有范围；缺的有高楼按楼层分的、只用于信箱的，以及一部分乡下的大字。这些照样可以填，只是地图上没有。
- 2027-01-02 核对：用日本邮便与 e-Stat 的原始资料按町名自己拼了 7 个市区（涩谷、新宿、千代田、大阪北区、札幌中央区、长野、志布志），486 个邮编中 479 个重合 95% 以上，其余 7 个都在长野市。

重新生成（geopandas 与 mapshaper 只在生成时用）：

```sh
curl -LO https://huggingface.co/datasets/Krekun/jp-postal-polygons/resolve/main/japan_postal_areas.parquet
python3 -c "
import geopandas
areas = geopandas.read_parquet('japan_postal_areas.parquet', columns=['postal_code', 'geometry'])
areas.rename(columns={'postal_code': 'code'}).dissolve('code').reset_index().to_file('jp.shp')"
NODE_OPTIONS=--max-old-space-size=10000 npx mapshaper@0.6 jp.shp \
  -simplify variable "interval=Math.max(20, Math.min(800, Math.sqrt(this.area)/20))" keep-shapes -clean \
  -o jp.json format=geojson precision=0.0001
node tools/quizbuks/postal-areas/build.mjs jp.json quizbuks-web/sponsor/src/publishing/postal/jp
```

## 别的国家

把同样格式的文件放进 `postal/<国家代码>/<前两位>.json` 即有地图；国家的代码按 `qb/postal.ts` 的形式。来源要求写明出处的，加进 `CREDITS`。

## 地图下面的街道与街区名字

`StreetMap.tsx` 用 MapLibre GL JS（BSD-3-Clause，随页面打包、打开选择器时才载入）画 OpenFreeMap 的底图（`tiles.openfreemap.org`，数据为 OpenStreetMap）。不收费、不用注册、没有密钥，允许商业使用，必须在地图上写出处（地图右下角已有）。它靠捐款运行，不保证一直可用：取不到时显示原来只有轮廓的地图，选邮编不受影响。用量大或要有保证时，可把同一份底图放到自己的存储，改 `STYLE` 与发起方页面 CSP 的 `connect-src` 即可。

只有发起方的浏览器会向它发请求（IP 地址与正在看的地方），隐私政策样例第五条已写明。
