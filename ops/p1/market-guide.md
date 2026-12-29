# P1 市场核查

在私有输入文件的 `market` 下增补。未填项沿用本地报告。重跑时保留已填记录。只读报告 1、3、22、23、24，不启动采集。示例中的数字和 ID 仅用于说明格式。

## 01 卖点证据

程序抽取 1 至 3 星非空评论，以报告、站点、商品、时间、星级、正文去重。主题来自原报告词表和多语关键词，需回看原文排除误判。用 `product`、`time` 和 `source` 回查对应报告。将核实的痛点交给 AI 整理假设，人工实测后复制 `review` 关联凭证。

```json
{"evidence":[{"review":"评论编号","sku":"DEMO","claim":"待验证卖点","testedAt":"2025-01-01","proof":"凭证编号","result":"unclear","confirmed":false}]}
```

结果选 `pass`、`fail` 或 `unclear`。人工核对后把 `confirmed` 改为 true。程序只核登记完整性，不验证实物或文件内容。

## 04 导出额度

原有标签统计历史命中和独有款数。补词用 `searchTerms`。按时间追加从当前报告基线之后导出的 `searchBatches`，每批 ID 唯一。基线更新后只保留尚未入池的批次。

```json
{
  "searchTerms":[{"report":3,"site":"BR","term":"本地词"}],
  "searchBatches":[{"report":3,"site":"BR","batch":"B001","term":"本地词","rows":[{"id":"001","price":350}]}],
  "rules":{"newPct":5,"leadPct":50,"minRows":20,"rounds":2,"confirmed":false}
}
```

- 壳、梯按 28 天，电动工具按月销。按报告最低展示价归入原价带，合计销量最高且唯一的区间为主力价带。
- 新增率为相对本报告与之前批次的新增 ID 数除以本批去重 ID 数。主力占比按本批落入主力价带的 ID 数计算。金额填站点本币。
- 人工确认阈值后，同报告连续 `rounds` 批同时满足样本量下限、低新增率和高主力占比才提示停搜。缺价格、批次冲突或阈值未确认时不提示。程序不实际启停任务。

## 05 同款报价

从条目复制报告、站点、SKU、1688 货号和型号。人工核同款实付金额、件数、外箱长宽高、每箱件数和整箱毛重。

```json
{"quotes":[{"report":22,"site":"BR","sku":"DEMO","offer":"001","model":"演示型号","qty":20,"paidCNY":100,"paidAt":"2025-01-01","proof":"实付凭证编号","packKind":"outer","boxCm":[40,30,20],"unitsPerCarton":10,"grossKg":5,"packProof":"整箱凭证编号","sameVariant":false,"confirmed":false,"differenceConfirmed":false}]}
```

核对后将 `sameVariant` 和 `confirmed` 改为 true。若数量或金额与参考不同，或原记录仅作比较，需复核后再填 `differenceConfirmed`。同一主档保留一条当前报价。单件包装、下单预估、其他平台验证均不能替代 1688 实付与整箱凭证。TK 另核。
