# 加热对照和达人跟进

在 CSS 目录用 Node 26 运行 `node ops/p1/operations.cjs`。测试命令为 `node --test ops/p1/operations.test.cjs`。只读本地数据，不采集、不发送、不修改店铺和数据库。所有原始资料放在私有目录。

## 03 加热

在输入的 operations 对象填下列数组。样例见 operations.test.cjs。起止均用带时区的时间，例如 `2026-10-01T10:00:00-03:00`。包含开始，不含结束。

| 数组 | 每行字段 |
|---|---|
| boosts | platform（含站点）、owner（自营或达人）、account、post、sku、version、attr（归因口径）、start、end。核实前后两段所有改价与缺货后填 eventsChecked 为 true |
| periods | 同上前九项。加 traffic（自然或付费）、plays、orders。数字填区间增量，不能填累计 |
| events | platform、sku、type（改价或缺货）、start、end。未恢复可省 end。改价从生效记至恢复，缺货从售罄记至补货 |

例如加热 10 点至 12 点，用 8 点至 10 点的自然数据作基线，另列 10 点至 12 点的自然、付费数据。先汇总再算每千次播放成交订单数。零播放不计算。重叠、缺段、混入其他加热或改价缺货均需核查。表中时间统一为 UTC。结果仅描述前后表现，AI 查异常，人工定续投。

未提供 periods 时读取五库 tests 和 versions，只有明确时区和完整版本关联的记录能用于分时。缺真实加热时间时不推断。序号对应输入行，从 1 开始。

## 09 达人

空模板直接复用同级 TK 的 panel-data、workflow-view、shipment-follow、panel-track。先核回执及冲突，来信交 AI 先答，再按当款最多问一个缺项。到期仅供复查，已提醒不再催。签收、发布、作品挂车、同商品有效订单分别记录。橱窗或成交都不能推定已挂车。订单沿用原面板有效口径，作品关联数不等于唯一视频或净结算订单数。

- cartChecks 可单独补录。每行填 account、application、post 三个字符串标识、verified 布尔结论和 evidence 凭据编号。三项匹配且无冲突才显示结论。
- 测试时可传非空 people 代替本机快照，沿用原面板 people 结构。receipts 可补 handle、status，pending、uncertain、identity 暂缓。
- 定位按当次 people、tracking、items 数组顺序，从 1 开始。快照变化后重跑，序号不能跨快照使用。输出不含正文、账号或凭据。同步异常时先查原面板。
