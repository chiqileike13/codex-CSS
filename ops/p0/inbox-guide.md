# 采集与达人核查

在 CSS 目录运行 `node ops/p0/inbox.cjs`，自测用 `node --test ops/p0/inbox.test.cjs`。需 Node 26 和同级 TK 项目。只查本地数据，无采集、私信、审批、寄样和定时任务写入。

| P0 | 原程序 | 本次新增及处理 |
|---|---|---|
| 05 | tiktok-product-collection 的 prepare.mjs、local-collect.ps1、local-batch.mjs | 只看 TK 私有目录最新一组计划摘要和异常表。待核数量扣除搁置项，blocks 为分字段缺口，不可相加。验证由人完成，原批次按授权续跑，先查已成功断点。|
| 11 | tk-br-creator-messages 的 reliability.cjs、reconcile.cjs | 合并发送账本与面板历史，按账号去重。未决先核回执，新来信重评，不自动重发。安全验证交人工。|
| 12 | panel-data.cjs 调用 product-track.cjs、official-policy.cjs | 沿用原六项前提及能力路径。逐款排除过期、重复、证据冲突，标出回执待核和缺项。样品同步失败时只看历史。主管决定批、拒、寄。|

**边界**　计划按异常表修改时间取最近一份，不代表全量或当前运行状态。FastMoss 的 fm_sold_local.py 已用模拟快照核对续页和异常拦截，未在线续采。快照核查不能替代发送前的店铺、账号、最新消息和授权核对。

**离线输入**　调用 `require('./ops/p0/inbox.cjs').audit(input)`。省略参数读取本机。提供以下任意字段时仅核查提供的内容。

- `collection` 包含 prepare 生成的 `summary` 和 `exceptions` 原对象。可补 `state` 为 `human-verification` 或 `paused`。
- `receipts` 为含 `handle`、`status` 的账本条目数组。无需正文。
- `people` 为原面板 build 返回的 people，逐款取 tracks。仅复核已有推荐，不能通过补几个字段产生审批。

**定位**　details 仅留在本地。序号从 1 起。账本按 seen.json 对象的原始遍历顺序，历史未决按 pending、identity 筛出后去重的顺序，面板按 people、tracks 顺序。数据更新后重查，不跨快照套用序号。样例见 inbox.test.cjs。
