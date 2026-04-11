# claude-passthrough: Anthropic 官方上游透明转发

## Context

当前代理转发到 Anthropic 上游时，会对请求做多项修改（私有参数过滤、metadata 注入、billing header 整改、max_tokens/budget_tokens 覆写、cache TTL 覆写、请求过滤器等），对响应也会做 ResponseFixer 修复。

需求：新增一种 provider 类型，仅替换认证令牌（x-api-key / Authorization），其余请求体、请求头、响应体全部原样透传。同时要求改动尽量少、纯增量，不影响从上游 git repo 拉取合并。

## 方案：新增 `claude-passthrough` provider 类型

采用新 provider type 而非在现有类型上加 flag，原因：
- 纯增量改动，不修改现有逻辑分支
- `provider_type` 是 `varchar(20)`，不是 PG enum，无需 DB migration
- `"claude-passthrough"` 18 字符，符合长度限制
- TypeScript exhaustiveness check 会自动标记所有需要适配的位置

## 改动文件清单

### 1. 类型定义
`src/types/provider.ts` (line 5-11)
- `ProviderType` union 增加 `"claude-passthrough"`

### 2. Zod 校验
`src/lib/validation/schemas.ts`
- 两处 `z.enum([...])` 增加 `"claude-passthrough"`

### 3. 核心转发逻辑（主要改动）
`src/app/v1/_lib/proxy/forwarder.ts`

3a. 新增 `buildPassthroughHeaders()` 静态方法（放在 `buildHeaders()` 附近）：
- 从 `session.headers` 复制全部原始客户端请求头
- 仅覆写 `x-api-key`、`authorization`（替换为 provider.key）
- 覆写 `host`（匹配上游目标，TLS 需要）
- 删除传输层 header（`connection`、`transfer-encoding`、`content-length`）
- 不使用 HeaderProcessor 黑名单，保留客户端的 `anthropic-beta`、`anthropic-version`、`user-agent` 等全部 header

3b. `doForward()` 中新增 `claude-passthrough` 分支（在 gemini 分支和 standard 分支之间）：
- 调用 `buildPassthroughHeaders()` 构建请求头
- 使用 `session.request.buffer`（原始字节）作为请求体，不做任何解析/过滤
- 跳过：`filterPrivateParameters`、`injectClaudeMetadataUserId`、`rectifyBillingHeader`、`applyAnthropicProviderOverridesWithAudit`、`applyCacheTtlOverrideToMessage`、`ModelRedirector.apply`、请求过滤器
- 保留：streaming 检测（从 message 中读 `stream` 字段）、session metadata 存储（可观测性）

3c. `isAnthropicProvider` 判断处增加 `"claude-passthrough"`（用于 thinking signature/budget rectifier 的错误重试）

### 4. 响应处理
`src/app/v1/_lib/proxy/response-handler.ts` (line 690)
- `ResponseFixer` 跳过条件增加 `session.provider?.providerType === "claude-passthrough"`
- 用量追踪、成本计算不受影响（它们读的是 clone 后的响应）

### 5. Provider 选择器 - 格式兼容
`src/app/v1/_lib/proxy/provider-selector.ts`
- `checkFormatProviderTypeCompatibility` 中 `"claude"` 格式兼容列表增加 `"claude-passthrough"`

### 6. 消息服务
`src/app/v1/_lib/proxy/message-service.ts`
- `isAnthropicProvider` 判断增加 `"claude-passthrough"`（用量提取）

### 7. Provider Server Actions
`src/actions/providers.ts`
- `isClaudeProviderType()` 增加 `"claude-passthrough"`
- 模型获取分支增加 `"claude-passthrough"`

### 8. UI 配置
`src/lib/provider-type-utils.tsx`
- `PROVIDER_TYPE_CONFIG` 增加 `"claude-passthrough"` 条目（使用 Anthropic 图标，区分颜色如 teal）
- `INTERNAL_PROVIDER_TYPES` 增加 `"claude-passthrough"`（作为高级/内部类型，不在基础下拉框显示）

### 9. i18n（5 个语言文件）
翻译 key 自动转换：`claude-passthrough` -> `claudePassthrough`

| 语言 | 文件路径 | 值 |
|------|---------|-----|
| en | `messages/en/settings/providers/form/providerTypes.json` | `"Claude (Passthrough)"` |
| zh-CN | `messages/zh-CN/settings/providers/form/providerTypes.json` | `"Claude (透明透传)"` |
| zh-TW | `messages/zh-TW/settings/providers/form/providerTypes.json` | `"Claude (透明透傳)"` |
| ja | `messages/ja/settings/providers/form/providerTypes.json` | `"Claude (パススルー)"` |
| ru | `messages/ru/settings/providers/form/providerTypes.json` | `"Claude (прозрачный проброс)"` |

### 10. 单元测试
新建 `tests/unit/claude-passthrough.test.ts`：
- `buildPassthroughHeaders()` 验证仅替换 auth header，保留其余客户端 header
- 格式兼容性验证
- body passthrough 验证（`_*` 私有参数保留）
- ResponseFixer 跳过验证

## 不改动的文件（by design）

- `src/drizzle/schema.ts` - 无需 migration，varchar(20) 天然支持
- `src/app/v1/_lib/proxy/guard-pipeline.ts` - pipeline 按路径选择，不按 provider
- `src/app/v1/_lib/proxy/endpoint-policy.ts` - 同上
- `src/app/v1/_lib/proxy/session.ts` - session 构造与 provider 无关

## 合并安全性分析

- 修改文件：~14 个（9 源码 + 5 i18n）
- 新增代码：~60-80 行（主要是 doForward 新分支 + buildPassthroughHeaders）
- 修改现有行：~10 行（在已有 provider type 判断处追加 `|| "claude-passthrough"`）
- 删除代码：0 行
- DB migration：0 个
- 新文件：1 个（测试）

改动几乎全部是增量的。对现有行的修改仅限于在 `||` 链末尾追加条件，与上游改动冲突概率极低。

## 验证方式

1. `bun run typecheck` - TypeScript exhaustiveness check 确认所有 switch/if 分支已覆盖
2. `bun run lint && bun run build` - 构建通过
3. `bun run test` - 现有测试不受影响 + 新测试通过
4. 手动测试：创建 `claude-passthrough` 类型 provider，指向 `https://api.anthropic.com`，发送请求验证：
   - 请求体原样到达上游（含 `_` 前缀参数）
   - 客户端 header（如 `anthropic-beta`）原样保留
   - 响应原样返回客户端
   - Dashboard 用量统计正常记录
