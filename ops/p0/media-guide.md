# 五库补录 · P0 2、7、8、9、10

默认只读本机五库。把以下示例改成真实记录后放入本地输入文件的 `mediaPatch`，只填需要补充的数组。空数组保留原记录。切勿把真实数据放进公开仓库。

| 编号 | 程序 | 保留给人 |
|---|---|---|
| 2 | 查未授权使用，核对版本保存时的权利 | 核授权范围 |
| 7 | 汇总原有分镜候选，查失效关联和缺项 | AI 分列原片观察、创意，人工逐镜确认卖点和用途 |
| 8 | 查 SKU、款式、参考图、试镜签核 | 核对实物、开孔和开合 |
| 9 | 按标注分来源，筛性能词，查同 SKU 证据 | 复核实测与文案，关键词有漏报和误报 |
| 10 | 关联 SKU、版本、发布视频，隔离冲突，计算千播成交订单 | 确认统计期、归因窗口、流量 |

以下均为虚构格式样例。自动读取的经营补充文件只用 `mediaPatch`。用 `--input` 显式指定测试文件时，在最外层加 `"media": {}` 可完全隔离实库。独立快照用 `media` 代替 `mediaPatch`。补录只影响报告，不会写回五库。

```json
{
  "mediaPatch": {
    "assets": [{"id":"A","rights":"仅参考"}],
    "shots": [{"id":"X"}],
    "links": [{"shot":"X","asset":"A","role":"仅参考"}],
    "products": [{"id":"P","sku":"S"}],
    "versions": [{"id":"V","product":"P","point":"M","shots":[
      {"id":"X","action":"打开翻盖","links":[["A","仅参考","图名","仅参考"]]}
    ]}],
    "trials": [{"sku":"S","model":"M1","color":"红","ref":"图1","sample":"试镜1",
      "rightsOk":false,"openingsOk":false,"movementOk":false,"sampleOk":false}],
    "clips": [{"film":"F","shot":"01","source":"生成镜头","sku":"S","claim":"防摔","evidence":"实测单1",
      "evidenceSku":"S","evidenceOk":false}],
    "tests": [{"version":"V","post":"001","platform":"TK","account":"账号代号",
      "owner":"自营","traffic":"自然","start":"2026-01-01","end":"2026-01-07",
      "attr":"点击后7天","plays":1000,"orders":5}]
  }
}
```

- ID 使用字符串。素材、分镜、产品按 ID 补字段，关联按分镜和素材组合更新。版本、测试只追加，不得重用已有 ID。历史授权填版本保存时的值。
- 授权填已授权、仅参考或待核实。用途填实际使用或仅参考。候选不会自动变成实际使用。
- 逐镜来源填实拍、实图剪辑或生成镜头。涉及性能可填 `"performance": true` 强制核证。签核项仅在人工核验后填 `true`，未核可省略，`false` 代表未通过。程序不查验图片、证据真伪。
- 自营与达人、自然与付费分组。按平台、SKU、版本、统计期与归因口径分别汇总。零播放不算千播订单，不把成交归给单个镜头。
- `items` 给 ID 或从 1 开始的行号和原因，`groups` 给同口径汇总，本地完整报告的 `videos` 给各发布视频明细。`per1000` 为成交订单数除以播放量再乘 1000。

原片抽帧沿用 `video-code-studio/scripts/reverse_video_probe.py`，分镜时间检查沿用 `local-workflow-optimizer/scripts/business.py shots`。仅处理新增或变更的原片，日常巡检不会自动生成视频。
