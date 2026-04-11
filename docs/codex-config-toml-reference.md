# Codex CLI config.toml 配置参考

> 最后更新：2026-03-20

## 文件位置

```
~/.codex/config.toml
```

**注意**：Codex CLI 使用 **TOML 格式**（不是 JSON）

---

## 完整配置模板

```toml
# ================================
# Codex CLI 主配置
# ================================

# 模型配置
model = "gpt-5-codex"
model_provider = "openai"
model_context_window = 200000
model_max_output_tokens = 100000

# 推理配置
model_reasoning_effort = "high"
model_reasoning_summary = "auto"
model_verbosity = "medium"

# 权限和安全配置（重要！）
approval_policy = "on-request"
sandbox_mode = "workspace-write"

# 响应存储
disable_response_storage = false

# 文件打开器
file_opener = "vscode"

# 认证配置
preferred_auth_method = "apikey"

# 激活的配置集
profile = "default"

# 额外系统指令
instructions = "You are a helpful coding assistant."

# ================================
# 工具配置
# ================================
[tools]
web_search = true

# ================================
# Shell 环境策略
# ================================
[shell_environment_policy]
inherit = "all"
ignore_default_excludes = false
exclude = ["AWS_*", "AZURE_*"]

# ================================
# 沙盒工作区写入配置
# ================================
[sandbox_workspace_write]
writable_roots = ["/additional/writable/path"]
network_access = false

# ================================
# 历史记录配置
# ================================
[history]
persistence = "save-all"
max_bytes = 10485760

# ================================
# 模型提供商配置
# ================================
[model_providers.openai]
name = "OpenAI"
base_url = "https://api.openai.com/v1"
wire_api = "responses"
env_key = "OPENAI_API_KEY"

# ================================
# 配置集（Profiles）
# ================================
[profiles.default]
model = "gpt-5-codex"
approval_policy = "on-request"
sandbox_mode = "workspace-write"

[profiles.safe]
model = "gpt-5-codex"
approval_policy = "untrusted"
sandbox_mode = "read-only"

[profiles.danger]
model = "gpt-5-codex"
approval_policy = "never"
sandbox_mode = "danger-full-access"
```

---

## 核心配置项

### Sandbox Mode（沙盒模式）

| 值 | 文件访问 | 网络访问 | 适用场景 |
|---|---------|---------|---------|
| `read-only` | 只读 | 禁止 | 代码审查 |
| `workspace-write` | 工作区可写 | 可配置 | 日常开发（推荐） |
| `danger-full-access` | 完全访问 | 完全访问 | 危险操作 |

### Approval Policy（审批策略）

| 值 | 说明 |
|---|------|
| `untrusted` | 所有操作都需要审批 |
| `on-failure` | 仅在沙盒拒绝时请求审批 |
| `on-request` | 危险操作请求审批 |
| `never` | 从不请求审批（危险！） |

---

## 避免权限冲突配置

```toml
approval_policy = "on-request"
sandbox_mode = "workspace-write"

[sandbox_workspace_write]
network_access = false
writable_roots = ["/your/project"]
```

---

## 使用 Profiles

```bash
codex                    # 默认配置
codex --profile safe     # 安全模式
codex --profile danger   # 完全访问
```
