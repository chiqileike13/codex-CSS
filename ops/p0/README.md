# P0 经营核查

双击上级的「打开经营台.cmd」，点「P0 核查」。也可在本机打开 http://127.0.0.1:17860/p0.html 。点一行看原程序、本次核查和待办。点分类筛选，明细可导出 CSV。编号按 TK&AI 原文排列。

**程序列**写已有逻辑如何复用。复用指原程序已有核心规则，补强指已有部分功能，新增指新写判断。**状态列**只反映本次输入。暂停表示有阻断项，待复核表示有候选、人工动作或缺项，缺资料表示没有足够输入。通过只覆盖已提交记录。页面不会调用模型、采集、重发、审批、改价、结账、发布或改动任何业务库。

## 最短操作

1. 先看 11 和 12。未决回执回原面板只读核对，样品同步异常时不要按历史候选审批。
2. 看 15 的候选和 06 的缺测。所有商品 ID 按文本处理。Excel 导入 CSV 时将 ID 列设为文本，长数字前的单引号用于防精度丢失，不属于 ID。精确值以 JSON 为准。
3. 点 03 试算。人民币货品成本、本地报告标价是历史参考，活动价和汇率需核实。选择 SKU 后可按核准汇率换算，再填其余单件费用。换款会清空试算。
4. 批量输入使用个人「文档」内的 TK-P0/经营补充.json。改后点「重新核查」。空白报价和没有商品或变体 ID 的预填候选暂不参加试算。补录只影响检查结果。明细仅保存在本机，禁止放入公开仓库。首屏缓存最多 90 秒，重新核查会重新读取本地快照。

## 命令

沿用现有 Node 26。解压后保留 CSS/market-handoff.cjs 与 CSS/ops 的相对位置。同级 TK 提供交接模块、采集摘要和夜间达人原规则，AI_Video_Workflow 提供五库 SQLite，shop 提供主题和 GLB。缺少某个来源时相应项不可判断。以下在 CSS 目录执行。

```powershell
node ops/p0/run.cjs --init
node ops/p0/run.cjs
node ops/p0/run.cjs --output "$HOME/Documents/TK-P0/核查结果.json"
node ops/p0/run.cjs --input "$HOME/Documents/TK-P0/独立输入.json"
node --test ops/p0/*.test.cjs
```

初始化只在文件不存在时写入预填模板。输出路径应选未使用的文件名。独立输入不读取经营补充.json，未替换的数据源仍会查本机。替换达人或采集输入时同组其他未提供项按缺资料处理。无自动调度。需要回退补录时先把经营补充.json 改名保存，重新核查即可只读原始数据。

## 填写说明

- [商品、利润、口径、映射](commerce-guide.md) 用 specPatch、offers、policy、mappings。
- [内容与测试](media-guide.md) 用 mediaPatch。clips 中 film 对应五库成片 ID，shot 为同一成片内唯一的镜号。清单只验证已填记录，最终逐镜复核仍需人看原片。
- [采集、回执、样品](inbox-guide.md) 只有离线读数。原流程的登录验证和主管审批保留。
- 下列设计输入全部虚构。按需复制 shop 或 models 到经营补充.json。不要放真实账号、密钥和聊天原文。

### 13 变体快照

同一款各录一条 desktop 与 mobile。顶层为同一市场、同一时点的商品基准，display 为选中后的页面或变体响应，cart 为试加购新增行。货币金额按最小货币单位，库存为可售数量，缺数不判通过。售罄填 available 和 canAdd 为 false、cart 为 null。若确实允许零库存预售，两端填 backorder 为 true。程序检查已提交款式，不能证明未提交的款式合格。未提供快照时只检查本地 Liquid 和 JS 特征。

```json
{"shop":[
  {"device":"desktop","variantId":"001","sku":"S","imageId":"I","priceMinor":1299,"currency":"BRL","stock":2,"available":true,
   "display":{"variantId":"001","imageId":"I","priceMinor":1299,"currency":"BRL","stock":2,"available":true,"canAdd":true},"cart":{"variantId":"001","sku":"S"}},
  {"device":"mobile","variantId":"001","sku":"S","imageId":"I","priceMinor":1299,"currency":"BRL","stock":2,"available":true,
   "display":{"variantId":"001","imageId":"I","priceMinor":1299,"currency":"BRL","stock":2,"available":true,"canAdd":true},"cart":{"variantId":"001","sku":"S"}}
]}
```

### 14 灰模与实测

正、侧、背三张图填不同的资料编号。程序查编号，图像内容由人复核。实物与灰模用相同原点、朝向和单位，size 为三轴外形尺寸，opening 为目标孔中心，axisStart 和 axisEnd 为转轴两端。单位为毫米。外形逐轴比较，点位按三维距离比较，公差由业务指定。可选 landmarkReport 接入 landmark-fit-repair 的 landmark_fit_report.v1 结果，像素复核与毫米比对分开。无数据时只读现有 GLB 目录和碰撞记录，不认定模型物理尺寸。多孔、多轴需逐组给独立编号并复核完整性。

```json
{"models":[{"model":"M","views":{"front":"F","side":"S","back":"B"},"toleranceMm":0.5,
 "measured":{"size":[90,60,10],"opening":[5,12,0],"axisStart":[0,1,0],"axisEnd":[0,1,80]},
 "grey":{"size":[90,60,10],"opening":[5,12,0],"axisStart":[0,1,0],"axisEnd":[0,1,80]}}]}
```
