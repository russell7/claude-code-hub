# claude-passthrough v2 实施方案

## Context

综合内置计划、仓库中的 `plan.md` 与本次代码评审结果，`claude-passthrough` 的主体实现已经基本落地：类型定义、Zod 校验、独立转发分支、ResponseFixer 跳过、格式兼容、消息服务、模型获取分支、UI 配置与 i18n 都已覆盖。

当前剩余工作主要集中在“补齐遗漏”和“把设计意图固化下来”，而不是重做原方案：
- 一个**已确认缺口**：`src/actions/providers.ts` 的 `isClaudeProviderType()` 仍未包含 `"claude-passthrough"`，会影响 batch patch 时 Claude 专属字段的保留。
- 一个**缺失交付物**：`tests/unit/claude-passthrough.test.ts` 尚未补上。
- 一个**需要澄清的点**：passthrough 分支的 streaming 判断依赖 `session.request.message.stream`。结合 `src/app/v1/_lib/proxy/session.ts` 中 `parseRequestBody()` 的实现，`request.message` 与 `request.buffer` 会同时构造，因此当前逻辑大概率可用；但仍建议用测试把这一前提锁定下来，而不是继续扩大实现面。

目标是以最小增量完成收尾：只修正确认缺口、补测试、补充必要的说明，不改变既有架构边界。

## Recommended Approach

### 1. 修复 `isClaudeProviderType()` 的遗漏
**文件**: `src/actions/providers.ts`

将 `isClaudeProviderType()` 从仅识别 `"claude" | "claude-auth"` 扩展为同时识别 `"claude-passthrough"`。

原因：这个函数不是 UI 展示用途，而是用于 batch patch 流程里判断哪些字段属于 Claude-only。若不修复，`claude-passthrough` 在批量更新时会被错误地当成非 Claude provider，对以下字段产生“静默剥离”风险：
- `anthropic_thinking_budget_preference`
- `anthropic_max_tokens_preference`
- `anthropic_adaptive_thinking`
- 其他 Claude-only patch 字段

这是当前唯一确认需要改的业务逻辑 bug。

### 2. 为 passthrough 补齐单元测试
**文件**: `tests/unit/claude-passthrough.test.ts`

测试不要直接依赖过多私有实现细节，优先验证“外部可观察行为”。建议覆盖以下场景：

1. **Header passthrough 行为**
   - 原始客户端 header 会被整体保留
   - 仅 `authorization` / `x-api-key` 被 provider.key 替换
   - `host` 被改为上游 host
   - `connection` / `transfer-encoding` / `content-length` 被移除
   - `anthropic-beta`、`anthropic-version`、`user-agent` 等客户端 header 仍然保留

2. **格式兼容性**
   - `checkFormatProviderTypeCompatibility()` 对 `claude` 格式返回兼容 `claude-passthrough`

3. **Batch patch 兼容性**
   - 通过 `isClaudeProviderType()` 所在路径的可观察行为，验证 `claude-passthrough` 不会被错误当成非 Claude provider
   - 重点验证 Claude-only 字段不会被过滤掉

4. **请求体透明透传**
   - passthrough 请求使用 `session.request.buffer`
   - `_` 前缀私有参数不会被 `filterPrivateParameters()` 清理
   - 不触发 metadata 注入、Anthropic provider overrides、cache TTL override、request filters

5. **ResponseFixer 跳过**
   - `ProxyResponseHandler.dispatch()` 在 `session.provider?.providerType === "claude-passthrough"` 时跳过 `ResponseFixer`

6. **streaming 检测前提**
   - 结合 `src/app/v1/_lib/proxy/session.ts` 的 `parseRequestBody()` 行为，补一个测试确认：当请求体是合法 JSON 且带 `stream: true` 时，passthrough 分支仍能识别 streaming
   - 这类测试的价值在于把“message 与 buffer 同时存在”的前提固化下来，避免后续重构破坏

### 3. 保持现有 passthrough 分支结构，不扩大修改面
**关键文件**: `src/app/v1/_lib/proxy/forwarder.ts`

本次评审确认，以下逻辑虽然只判断 `"claude" | "claude-auth"`，但都位于 standard handling 分支内部，对 `claude-passthrough` 实际不可达：
- `rectifyBillingHeader`
- `applyAnthropicProviderOverridesWithAudit`
- `applyCacheTtlOverrideToMessage`
- `applyClaudeMetadataUserIdInjectionWithAudit`
- `provider-overrides.ts` 中的 Anthropic override guard

因此 **v2 不建议把这些判断全部改成显式包含或排除 passthrough**，否则会扩大改动面，也偏离“纯增量”的目标。

更合适的做法是：
- 保持当前独立 passthrough 分支
- 视情况在 `forwarder.ts` 的 passthrough 分支附近补一条注释，说明该分支是对 Anthropic 标准预处理链的显式旁路
- 主要依靠测试防止后续重构误把 passthrough 并回 standard branch

### 4. 在方案与交付说明中补上安全边界与回滚方式
**文档输出目标**: `plan.v2.md`

相比原始 `plan.md`，v2 需要明确写出两件事：

1. **安全边界**
   - `claude-passthrough` 会把原始请求体、原始请求头（仅替换认证头）直接发往上游
   - `_` 前缀私有参数不会被移除
   - request filters / metadata 注入 / Anthropic 参数覆写 / cache TTL 覆写不会执行
   - 因此该 provider type 只适用于“明确需要官方 Anthropic 上游原样转发”的场景

2. **回滚方式**
   - 如出现行为异常，不需要 migration 回滚
   - 直接将对应 provider 改回普通 `claude` / `claude-auth`，或禁用 / 删除该 provider 即可

## Critical Files

需要修改：
- `src/actions/providers.ts`
- `tests/unit/claude-passthrough.test.ts`
- `plan.v2.md`

建议参考但不必修改：
- `src/app/v1/_lib/proxy/forwarder.ts`
- `src/app/v1/_lib/proxy/response-handler.ts`
- `src/app/v1/_lib/proxy/provider-selector.ts`
- `src/app/v1/_lib/proxy/message-service.ts`
- `src/app/v1/_lib/proxy/session.ts`
- `src/lib/anthropic/provider-overrides.ts`
- `src/lib/provider-type-utils.tsx`
- `src/lib/validation/schemas.ts`
- `src/types/provider.ts`

## Existing Functions / Utilities To Reuse

- `isClaudeProviderType()` — `src/actions/providers.ts`
  - 直接在现有函数上补齐 provider type，而不是新建 helper

- `checkFormatProviderTypeCompatibility()` — `src/app/v1/_lib/proxy/provider-selector.ts`
  - 复用已有格式兼容校验逻辑做测试

- `ProxyResponseHandler.dispatch()` — `src/app/v1/_lib/proxy/response-handler.ts`
  - 复用现有 response bypass 逻辑做测试

- `buildPassthroughHeaders()` — `src/app/v1/_lib/proxy/forwarder.ts`
  - 复用现有透明转发 header 构造逻辑做测试

- `parseRequestBody()` — `src/app/v1/_lib/proxy/session.ts`
  - 该函数会同时产出 `requestMessage` 与 `requestBodyBuffer`，是 streaming 检测前提成立的关键依据

## Verification

### Automated
1. `bunx vitest run tests/unit/claude-passthrough.test.ts`
2. `bun run typecheck`
3. `bun run lint`
4. `bun run build`
5. `bun run test`

### Manual
创建一个 `claude-passthrough` provider，指向 `https://api.anthropic.com`，验证：
- 请求体中的 `_` 前缀字段原样到达上游
- 客户端自带 `anthropic-beta` / `anthropic-version` / `user-agent` 原样保留
- 认证头被替换为 provider.key
- 响应不经过 `ResponseFixer`
- Dashboard 用量记录仍正常
- 对该 provider 做 batch patch 时，Claude-only 字段不会被误删

## Security Boundary

`claude-passthrough` 的设计目标是“原样转发到官方 Anthropic 上游”，因此必须显式接受以下边界：
- 请求体按原始 buffer 透传，而不是按标准 Claude 流程重写后再发送
- 请求头按原始客户端头透传，仅认证头会被 provider.key 替换，`host` 会被改写为上游 host
- `_` 前缀私有参数不会被清理
- request filters、metadata 注入、Anthropic provider overrides、cache TTL override 不会执行

因此该 provider type 不应作为普通 Claude provider 的默认替代，只应用于“明确需要对官方 Anthropic 请求进行透明代理”的场景。

## Rollback

如上线后出现异常，不需要数据库 migration 或额外回滚脚本。

直接采用以下任一方式即可回退：
- 将对应 provider 的 `providerType` 改回 `claude` 或 `claude-auth`
- 在管理端禁用该 `claude-passthrough` provider
- 删除该 provider 并恢复到原有 Claude provider 配置

回滚本质上是配置切换，不涉及 schema 变更。

## Deliverable Shape

本文件 `plan.v2.md` 作为对原始 `plan.md` 的修正版与收尾实施说明，聚焦最小增量修复、测试补齐、设计边界固化与回滚指引，不引入额外架构扩张。
