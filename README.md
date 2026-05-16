# atomcode2api

把 AtomCode 的模型能力暴露成 Claude Code / CC Switch / OpenAI 兼容 API 的本地网关。

`atomcode2api` 有两条可用路线：

- **AB 路直连**：读取 AtomCode 登录 token，直接请求 AtomCode 上游 `https://llm-api.atomgit.com/v1`，并转换 Claude Code 需要的 Anthropic Messages 协议。
- **C 路保底**：参考 Sub2API / OpenCode2API 的本地网关形态，把 `atomcode -p` 包装成标准 API，适合直连上游不可用时兜底。

> 注意：本项目会读取本机 `~/.atomcode/auth.toml` 中的 AtomCode token。不要把生成的直连配置、`.atomcode/` 输出文件或 token 截图公开。

## 功能特性

- Claude Code 可用的 `POST /v1/messages`
- OpenAI 兼容的 `POST /v1/chat/completions`
- OpenAI Responses 风格 fallback：`POST /fallback/v1/responses`
- OpenAI SSE 透传和 Anthropic SSE 转换
- AtomCode 独享模型直连所需的 `User-Agent: atomcode/4.22.2`
- Claude 模型别名映射到 AtomCode 模型
- CC Switch provider 生成脚本
- C 路 fallback 串行队列、可选 API key、一次性 SSE、友好错误
- Node 内置测试和 GitHub Actions CI

## 快速开始

### 1. 准备 AtomCode

先确保本机已经安装并登录 AtomCode：

```bash
atomcode status
```

如果未登录：

```bash
atomcode login
```

### 2. 安装依赖

```bash
npm install
```

### 3. 启动本地网关

```bash
npm start
```

默认监听：

```text
http://127.0.0.1:15739
```

### 4. 测试 OpenAI Chat 接口

```bash
curl http://127.0.0.1:15739/v1/chat/completions ^
  -H "Content-Type: application/json" ^
  -d "{\"model\":\"GLM-5.1\",\"messages\":[{\"role\":\"user\",\"content\":\"Reply with exactly: pong\"}],\"max_tokens\":16}"
```

### 5. 测试 Claude Code / Anthropic Messages 接口

```bash
curl http://127.0.0.1:15739/v1/messages ^
  -H "Content-Type: application/json" ^
  -d "{\"model\":\"claude-sonnet-4-5\",\"messages\":[{\"role\":\"user\",\"content\":\"Reply with exactly: pong\"}],\"max_tokens\":16}"
```

## 路线说明

### AB 路：直连 AtomCode 上游

AB 路会读取：

- `~/.atomcode/auth.toml`：获取 `access_token`
- `~/.atomcode/config.toml`：获取默认 provider、模型和上游地址

请求上游时会自动带上：

- `Authorization: Bearer <access_token>`
- `User-Agent: atomcode/4.22.2`

支持端点：

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/health` | 健康检查 |
| GET | `/v1/models` | 代理 AtomCode 上游模型列表 |
| POST | `/v1/chat/completions` | OpenAI Chat Completions 兼容接口 |
| POST | `/v1/messages` | Anthropic Messages 兼容接口 |
| POST | `/v1/messages/count_tokens` | 本地近似 token 估算 |

### C 路：`atomcode -p` fallback

C 路参考 Sub2API 和 OpenCode2API 的网关设计：对外暴露标准 API，对内串行调度本地 CLI 任务，并把错误包装成 OpenAI 风格 JSON。

支持端点：

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/fallback/health` | fallback 健康检查 |
| GET | `/fallback/v1/models` | fallback 模型列表 |
| POST | `/fallback/v1/chat/completions` | OpenAI Chat Completions 包装 |
| POST | `/fallback/v1/responses` | OpenAI Responses 包装 |
| POST | `/fallback/v1/messages` | Anthropic Messages 包装 |

主端点也可以强制走 C 路：

```text
?fallback=1
```

或：

```text
x-atomcode-fallback: 1
```

C 路实际执行：

```bash
atomcode -p <prompt> --max-turns 1 --disable-tools bash,web_fetch --no-telemetry
```

## 模型映射

默认别名：

| Claude Code 模型名 | AtomCode 模型名 |
|---|---|
| `claude-sonnet-4-5` | `GLM-5.1` |
| `claude-opus-4-1` | `GLM-5.1` |
| `claude-haiku-4-5` | `deepseek-v4-flash` |

也可以直接传 AtomCode 模型名，例如：

- `GLM-5.1`
- `deepseek-v4-flash`
- `Qwen/Qwen3.6-35B-A3B`

## 环境变量

复制 `.env.example` 后按需设置。

| 变量 | 默认值 | 说明 |
|---|---|---|
| `PORT` | `15739` | HTTP 端口 |
| `BIND_HOST` | `127.0.0.1` | 监听地址 |
| `API_KEY` | `atomcode-local` | 本地网关 key；当前主路由允许无鉴权请求，fallback 设置时会校验 |
| `ATOMCODE_AUTH_PATH` | `~/.atomcode/auth.toml` | AtomCode 登录 token 文件 |
| `ATOMCODE_CONFIG_PATH` | `~/.atomcode/config.toml` | AtomCode 配置文件 |
| `ATOMCODE_UPSTREAM_BASE_URL` | AtomCode 配置值 | 上游 OpenAI 兼容 base URL |
| `ATOMCODE_USER_AGENT` | `atomcode/4.22.2` | AtomCode 独享模型校验需要 |
| `FALLBACK_API_KEY` | 空 | C 路 fallback 可选 Bearer key |
| `ATOMCODE_FALLBACK_CONCURRENCY` | `1` | C 路 CLI 队列并发 |
| `ATOMCODE_FALLBACK_TIMEOUT_MS` | `300000` | C 路超时 |
| `ATOMCODE_FALLBACK_MODEL` | 空 | C 路默认模型 |
| `ATOMCODE_FALLBACK_PROVIDER` | 空 | C 路默认 provider |
| `ATOMCODE_FALLBACK_COMMAND` | `atomcode` | AtomCode CLI 命令 |

## CC Switch 配置

### 推荐：本地网关 provider

适合 Claude Code 和 CC Switch，稳定性最好。

```text
API 格式: Anthropic Messages（原生）
认证字段: ANTHROPIC_AUTH_TOKEN
ANTHROPIC_BASE_URL: http://127.0.0.1:15739
ANTHROPIC_AUTH_TOKEN: atomcode-local
主模型: GLM-5.1
Sonnet 默认模型: GLM-5.1
Opus 默认模型: GLM-5.1
Haiku 默认模型: deepseek-v4-flash
```

生成本地网关 provider：

```bash
npm run ccswitch:provider
```

### 直连上游 provider

如果想把 AtomCode token 直接配置进 CC Switch：

```bash
npm run ccswitch:direct
```

会生成：

- `.atomcode/atomcode-direct-ccswitch-config-json.json`：粘到 CC Switch 的“配置 JSON”框
- `.atomcode/atomcode-direct-ccswitch-provider.json`：完整 provider 记录
- `.atomcode/atomcode-direct-ccswitch-provider.env`：env 格式
- `.atomcode/atomcode-direct-ccswitch-*.redacted.json`：脱敏预览

直连上游时 UI 应选择：

```text
API 格式: OpenAI Chat Completions
认证字段: ANTHROPIC_API_KEY
```

> 直连路线可能受限于 CC Switch 是否能设置 `User-Agent: atomcode/4.22.2`。如果直连仍然报无权限，请使用本地网关 provider。

## 开发与测试

```bash
npm run check
npm test
```

真实 smoke 测试：

```bash
npm run smoke:ab
npm run smoke:c
```

说明：

- `smoke:ab` 会真实请求 AtomCode 上游。
- `smoke:c` 会真实调用本地 `atomcode -p`，可能因为限流或首次启动而耗时较久。
- CI 默认只跑语法检查和单元测试，不跑真实 smoke。

## 安全说明

- `.atomcode/` 输出目录已加入 `.gitignore`。
- 不要提交 `auth.toml`、直连 provider JSON、env 文件或任何 token 截图。
- 如果 token 已经出现在截图或公开仓库中，建议立即执行：

```bash
atomcode logout
atomcode login
npm run ccswitch:direct
```

## 故障排查

### API Key 无效或无权限

检查是否把直连上游配置成了 Anthropic 原生格式。直连上游应使用：

```text
API 格式: OpenAI Chat Completions
认证字段: ANTHROPIC_API_KEY
```

### AtomCode 独享模型返回 429

AtomCode 上游需要 `User-Agent: atomcode/4.22.2`。本地网关会自动加；直连 CC Switch 不一定能加。

### C 路 fallback 很慢

`atomcode -p` 是完整 CLI 调用，不是普通 HTTP 请求。可以适当调大：

```text
ATOMCODE_FALLBACK_TIMEOUT_MS=300000
```

## 项目结构

```text
src/
  anthropic.js       # Anthropic/OpenAI 协议转换
  config.js          # AtomCode TOML 解析
  upstream.js        # AtomCode 上游请求
  openai.js          # OpenAI Chat proxy
  fallback.js        # atomcode -p 队列和执行
  fallback-route.js  # C 路 fallback API
  server.js          # Express app
scripts/
  smoke-ab.js
  smoke-c.js
  install-ccswitch-provider.js
  export-atomcode-direct-ccswitch-provider.js
test/
  *.test.js
```

## 致谢

项目接口形态参考了：

- Sub2API：网关、API key、任务调度和部署说明的组织方式
- OpenCode2API：本地编码 CLI 转 OpenAI-compatible API 的端点与文档组织方式

## 许可证

MIT
