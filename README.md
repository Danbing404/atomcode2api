# atomcode2api

`atomcode2api` 是一个本地 API 网关，用来把 AtomCode 的模型能力暴露成 Claude Code、CC Switch 和 OpenAI 兼容客户端可直接使用的 HTTP API。

项目提供两种运行模式：

- **上游代理模式**：读取本机 AtomCode 登录凭据，请求 AtomCode 的 OpenAI 兼容上游，并在本地完成 Anthropic Messages / OpenAI Chat Completions 协议适配。
- **CLI 回退模式**：在上游接口不可用时，通过本地 `atomcode -p` 命令完成请求，并包装成标准 API 响应。

> 本项目会读取本机 `~/.atomcode/auth.toml` 中的 AtomCode token。不要公开 `.atomcode/` 输出文件、直连配置、环境变量文件或任何包含 token 的截图。

## 功能特性

- Claude Code 可用的 `POST /v1/messages`
- OpenAI 兼容的 `POST /v1/chat/completions`
- OpenAI Responses 风格接口：`POST /fallback/v1/responses`
- OpenAI SSE 透传
- Anthropic SSE 转换
- Claude 模型别名映射到 AtomCode 模型
- AtomCode 上游请求自动携带 `User-Agent: atomcode/4.22.2`
- CC Switch provider 配置生成
- 本地 CLI 队列、超时控制、可选 API key、统一错误响应
- Node 内置测试和 GitHub Actions CI

## 快速开始

### 1. 登录 AtomCode

```bash
atomcode status
```

如果尚未登录：

```bash
atomcode login
```

### 2. 安装依赖

```bash
npm install
```

### 3. 启动服务

```bash
npm start
```

默认地址：

```text
http://127.0.0.1:15739
```

### 4. 测试 OpenAI Chat Completions

```bash
curl http://127.0.0.1:15739/v1/chat/completions ^
  -H "Content-Type: application/json" ^
  -d "{\"model\":\"GLM-5.1\",\"messages\":[{\"role\":\"user\",\"content\":\"Reply with exactly: pong\"}],\"max_tokens\":16}"
```

### 5. 测试 Anthropic Messages

```bash
curl http://127.0.0.1:15739/v1/messages ^
  -H "Content-Type: application/json" ^
  -d "{\"model\":\"claude-sonnet-4-5\",\"messages\":[{\"role\":\"user\",\"content\":\"Reply with exactly: pong\"}],\"max_tokens\":16}"
```

## 上游代理模式

服务会读取：

- `~/.atomcode/auth.toml`：获取 `access_token`
- `~/.atomcode/config.toml`：获取默认 provider、模型和上游地址

请求 AtomCode 上游时会自动带上：

- `Authorization: Bearer <access_token>`
- `User-Agent: atomcode/4.22.2`

支持端点：

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/health` | 健康检查 |
| GET | `/v1/models` | 模型列表 |
| POST | `/v1/chat/completions` | OpenAI Chat Completions 兼容接口 |
| POST | `/v1/messages` | Anthropic Messages 兼容接口 |
| POST | `/v1/messages/count_tokens` | 本地近似 token 估算 |

## CLI 回退模式

回退模式会把 API 请求转换为 prompt，然后调用本地 AtomCode CLI：

```bash
atomcode -p <prompt> --max-turns 1 --disable-tools bash,web_fetch --no-telemetry
```

支持端点：

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/fallback/health` | 健康检查 |
| GET | `/fallback/v1/models` | 模型列表 |
| POST | `/fallback/v1/chat/completions` | OpenAI Chat Completions 包装 |
| POST | `/fallback/v1/responses` | OpenAI Responses 包装 |
| POST | `/fallback/v1/messages` | Anthropic Messages 包装 |

主接口也可以强制使用 CLI 回退模式：

```text
?fallback=1
```

或：

```text
x-atomcode-fallback: 1
```

非流式请求会返回标准 JSON 响应。流式请求会返回一次性 SSE，并以 `data: [DONE]` 结束。

## 模型映射

| 客户端模型名 | AtomCode 模型名 |
|---|---|
| `claude-sonnet-4-5` | `GLM-5.1` |
| `claude-opus-4-1` | `GLM-5.1` |
| `claude-haiku-4-5` | `deepseek-v4-flash` |

也可以直接使用 AtomCode 模型名：

- `GLM-5.1`
- `deepseek-v4-flash`
- `Qwen/Qwen3.6-35B-A3B`

## 环境变量

可以复制 `.env.example` 后按需配置。

| 变量 | 默认值 | 说明 |
|---|---|---|
| `PORT` | `15739` | HTTP 端口 |
| `BIND_HOST` | `127.0.0.1` | 监听地址 |
| `API_KEY` | `atomcode-local` | 本地网关 key |
| `ATOMCODE_AUTH_PATH` | `~/.atomcode/auth.toml` | AtomCode token 文件 |
| `ATOMCODE_CONFIG_PATH` | `~/.atomcode/config.toml` | AtomCode 配置文件 |
| `ATOMCODE_UPSTREAM_BASE_URL` | 配置文件中的值 | OpenAI 兼容上游地址 |
| `ATOMCODE_USER_AGENT` | `atomcode/4.22.2` | 上游模型校验所需 User-Agent |
| `FALLBACK_API_KEY` | 空 | CLI 回退接口的可选 Bearer key |
| `ATOMCODE_FALLBACK_CONCURRENCY` | `1` | CLI 队列并发数 |
| `ATOMCODE_FALLBACK_TIMEOUT_MS` | `300000` | CLI 请求超时 |
| `ATOMCODE_FALLBACK_MODEL` | 空 | CLI 默认模型 |
| `ATOMCODE_FALLBACK_PROVIDER` | 空 | CLI 默认 provider |
| `ATOMCODE_FALLBACK_COMMAND` | `atomcode` | AtomCode CLI 命令 |

## CC Switch 配置

### 推荐配置：本地网关

先启动服务：

```bash
npm start
```

在 CC Switch 中新增 Claude provider：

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

生成本地网关 provider 配置：

```bash
npm run ccswitch:provider
```

### 直连 AtomCode 上游

如果希望把 AtomCode token 直接配置到 CC Switch：

```bash
npm run ccswitch:direct
```

会生成：

- `.atomcode/atomcode-direct-ccswitch-config-json.json`：粘到 CC Switch 的“配置 JSON”框
- `.atomcode/atomcode-direct-ccswitch-provider.json`：完整 provider 记录
- `.atomcode/atomcode-direct-ccswitch-provider.env`：env 格式
- `.atomcode/atomcode-direct-ccswitch-*.redacted.json`：脱敏预览

直连时 UI 应选择：

```text
API 格式: OpenAI Chat Completions
认证字段: ANTHROPIC_API_KEY
```

> 直连 AtomCode 上游可能受限于 CC Switch 是否能设置 `User-Agent: atomcode/4.22.2`。如果直连报无权限，请使用本地网关配置。

## 开发与测试

语法检查和单元测试：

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
- 如果 token 已经出现在截图、日志或公开仓库中，建议立即执行：

```bash
atomcode logout
atomcode login
npm run ccswitch:direct
```

## 故障排查

### API Key 无效或无权限

如果使用直连 AtomCode 上游，请确认 CC Switch 中选择的是：

```text
API 格式: OpenAI Chat Completions
认证字段: ANTHROPIC_API_KEY
```

### AtomCode 独享模型返回 429

AtomCode 上游需要 `User-Agent: atomcode/4.22.2`。本地网关会自动添加；直连 CC Switch 时不一定能添加。

### CLI 回退模式很慢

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
  fallback-route.js  # CLI 回退 API
  server.js          # Express app
scripts/
  smoke-ab.js
  smoke-c.js
  install-ccswitch-provider.js
  export-atomcode-direct-ccswitch-provider.js
test/
  *.test.js
```

## 许可证

MIT
