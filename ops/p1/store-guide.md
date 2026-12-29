# Shopify 词表与成交核对

在 CSS 目录运行 `node --test ops/p1/store.test.cjs`。核查入口为 store.cjs 的 audit()。程序只读同级 shop 主题，不执行网页脚本、不更改店铺、不安装追踪代码。

**词表**　解析 assets/locale.js 的 languages 和 table，再查 Liquid 静态键、可解析的循环列表和 JS 显式引用。词表序号从 1 开始。同文只作校译候选。当前德语 Name、法语 Message 和 Contact 均可保留。第 16、94 行 Your cart 同键冲突，西语可统一为 Tu carrito，法语可统一为 Votre panier。人工结合目标市场定稿。此检查不覆盖 Shopify 后台、结账页面及运行期拼接的所有内容。

**漏斗**　把已授权导出的事件放入私有输入文件的 store.events，实付核对放入 store.checks。用脱敏标识关联，不需要姓名、联系方式或卡号。样例见 store.test.cjs。

| 数组 | 每行字段 |
|---|---|
| events | id、session、type、at（带时区）。购买另填 order、currency、amountMinor |
| checks | order、currency、paidMinor、confirmed。核过实际扣款再填 true |

支持 product_added_to_cart / add_to_cart、checkout_started / begin_checkout、checkout_completed / purchase。标识用字符串，币种用三位大写代码，金额用对应币种的最小单位整数。交易总额与实付须同口径。不自动换汇。

按事件 ID 去重，购买再按订单去重。分开看事件、独立会话和同会话按序到达。不补造缺失步骤。支付金额、币种或人工确认不符时保留核款待办。缺事件时不估计实际转化。
