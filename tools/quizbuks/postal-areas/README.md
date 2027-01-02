# 美国邮编的范围（发起方条件「邮编」旁的地图）

`quizbuks-web/sponsor/src/publishing/postal/us/<前两位>.json` 由 `build.mjs` 生成，不手改。打开选择器时只取用到的几个文件（每个不到 160 KB）。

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

别的国家（先是日本）：把同样格式的文件放进 `postal/<国家代码>/<前两位>.json` 即有地图，页面不用改；国家的代码按 `qb/postal.ts` 的形式（日本为 7 位数字）。

## 地图下面的街道与街区名字

`StreetMap.tsx` 用 MapLibre GL JS（BSD-3-Clause，随页面打包、打开选择器时才载入）画 OpenFreeMap 的底图（`tiles.openfreemap.org`，数据为 OpenStreetMap）。不收费、不用注册、没有密钥，允许商业使用，必须在地图上写出处（地图右下角已有）。它靠捐款运行，不保证一直可用：取不到时显示原来只有轮廓的地图，选邮编不受影响。用量大或要有保证时，可把同一份底图放到自己的存储，改 `STYLE` 与发起方页面 CSP 的 `connect-src` 即可。

只有发起方的浏览器会向它发请求（IP 地址与正在看的地方），隐私政策样例第五条已写明。
