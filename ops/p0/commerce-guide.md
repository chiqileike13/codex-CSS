# 商品核查输入

补规格用顶层 `"specPatch":[{"report":3,"site":"BR","id":"001","model":"直梯","size":"3m","material":"铝合金","kit":"单件","source":"验样单 A","confirmed":true}]`。仅补空缺，必须有依据，填冲突项会提示。不会回写报告。

`commerce.cjs` 的 `audit(input, {full:true})` 只读本机 TK 报告和五库。省略 `full` 时，本机规格和市场明细各取最多 12 条样例。以下键放在同一 JSON 顶层。只填要核的部分。真实数据保存到私有目录。

| P0 | 填什么 | 看什么 |
|---|---|---|
| 01、06 | 默认读报告。自备 `marketRows` 会替换本次读取。 | `01.items` 为候选组，`pending` 列缺项。壳用适配系列、梯用结构初筛，配件或电池标签仅供核套装。06 按报告、站点和字符串 ID 去重，保留来源、缺测和冲突。 |
| 03 | 取 `03.templates`，只保留要核的 SKU，填到 `offers`。 | `profit` 为单件利润，`null` 表示未算。已从活动价扣过的费用，在 `alreadyDeducted` 列字段名。 |
| 04 | 先核广告分子、样品分母和目标，确认后再改 `confirmed`。 | 未确认、分母为零或缺数据时不判断达标。 |
| 15 | `15.items` 的 `candidate` 来自报告 3 自有梯具历史财务配置。核对实物，填写本店商品与变体 ID。 | 候选和映射只校验，不写五库。缺主档 SKU 仍列待核。 |

```json
{
  "offers": [{"sku":"DEMO","currency":"BRL","price":100,"goods":30,"logistics":10,"commission":5,"ads":10,"samples":4,"afterSales":5,"alreadyDeducted":[]}],
  "policy": {"confirmed":false,"adBasis":"sales/spend","sampleBasis":"units","adTarget":20,"sampleTargetPct":5,"sales":200,"spend":10,"samples":1,"units":20},
  "mappings": [{"product":"DEMO","site":"BR","item":"001","variant":"01","sku":"DEMO"}]
}
```

- 报价全用同币种单件金额，最多两位小数。依次为卖家承担优惠后的活动价、货品、物流、佣金、广告、样品、售后。额外费用填 `other`。零填 0，未知填 null。不得把总费用和明细重复填入。
- 广告可选 `sales/spend` 销售额倍数或 `profit/spend` 利润倍数。样品可选 `units` 的 samples ÷ units，或 `sales` 的 sampleCost ÷ sales。同周期、同范围汇总，百分数填 5 即 5%。
- 自备 `marketRows` 每条填 report、site、id、source、model、size、material、kit。报告 1、3 为 BR，填 sales7、sales28、totalSales。22、23、24 对应 BR、MX、US，填 salesMonth。缺测用 null。
- 自备主档用 `products`，每条含 id、title、sku。映射的 product 对应主档 id。自备市场行时如需梯具候选，另给 `skuCatalog`，每条含 report、site、sku、name、spec、material。所有 ID 都用字符串。
- 同站同商品出现在多份报告时，06 的 `crossReport` 逐款提示。各报告销量和来源分开保留，不累计。
