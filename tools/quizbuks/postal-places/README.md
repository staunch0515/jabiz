# 邮编属于哪些城市（学者「资料」里邮编与城市的协调）

`quizbuks-web/app/src/pages/location/postal-places/<国家>.json` 由 `build.py` 生成，不手改。内容是 `{邮编的开头: [城市, …]}`：同样开头的邮编城市都相同时只写一条；一个邮编跨几个城市时，占地最大的在前。填邮编时才读取。

- **美国**：人口普查局 2020 年的邮编与城镇对照（`tab20_zcta520_place20_natl.txt`，美国政府作品，公有领域）。占不到 1% 的部分不算。
- **日本**：日本邮便的邮编资料（不主张著作权），取自 PyPI 的 `posuto`（MIT）。东京 23 区算「東京」，政令市的区算该市，郡名不写。

重新生成：

```sh
curl -O https://www2.census.gov/geo/docs/maps-data/data/rel2020/zcta520/tab20_zcta520_place20_natl.txt
pip download posuto --no-deps && unzip posuto-*.whl posuto/postaldata.db
OUT=quizbuks-web/app/src/pages/location/postal-places
python3 tools/quizbuks/postal-places/build.py us tab20_zcta520_place20_natl.txt $OUT/us.json
python3 tools/quizbuks/postal-places/build.py jp posuto/postaldata.db $OUT/jp.json
```

别的国家：放进同样格式的文件即可，页面不用改。没有文件的国家，邮编与城市各填各的。
