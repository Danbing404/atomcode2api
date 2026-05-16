# 🚀 atomcode2api

<p align="center">
  <img src="https://img.shields.io/badge/Node.js-%3E%3D20-brightgreen" alt="Node.js >= 20">
  <img src="https://img.shields.io/badge/License-MIT-blue" alt="License: MIT">
  <img src="https://img.shields.io/badge/Express-5.1.0-orange" alt="Express: 5.1.0">
  <img src="https://img.shields.io/badge/OpenAI-Compatible-success" alt="OpenAI Compatible">
  <img src="https://img.shields.io/badge/Anthropic-Compatible-success" alt="Anthropic Compatible">
</p>

<p align="center">
  <b>A local API gateway that bridges AtomCode model capabilities to Claude Code, CC Switch, and OpenAI-compatible clients</b>
</p>

<p align="center">
  <a href="README.md">中文</a> | <a href="#features">Features</a> | <a href="#quick-start">Quick Start</a> | <a href="#operating-modes">Operating Modes</a> | <a href="#troubleshooting">Troubleshooting</a>
</p>

---

## 📋 Table of Contents

- [Features](#features)
- [Quick Start](#quick-start)
- [Operating Modes](#operating-modes)
  - [Upstream Proxy Mode](#upstream-proxy-mode)
  - [CLI Fallback Mode](#cli-fallback-mode)
- [Model Mapping](#model-mapping)
- [Environment Variables](#environment-variables)
- [CC Switch Configuration](#cc-switch-configuration)
- [Development & Testing](#development--testing)
- [Security Notes](#security-notes)
- [Troubleshooting](#troubleshooting)
- [Project Structure](#project-structure)
- [Acknowledgements](#acknowledgements)
- [License](#license)

## ✨ Features

| Feature | Description |
|---------|-------------|
| 🎯 **Claude Code Compatible** | Native support for `POST /v1/messages` Anthropic Messages API |
| 🤖 **OpenAI Compatible** | Full support for `POST /v1/chat/completions` OpenAI Chat Completions API |
| 🔄 **Dual Mode Operation** | Upstream proxy mode + CLI fallback mode for high availability |
| 🔌 **SSE Real-time Streaming** | OpenAI SSE passthrough and Anthropic SSE conversion |
| 🗺️ **Intelligent Model Mapping** | Claude model aliases automatically mapped to AtomCode models |
| 🛡️ **Secure Authentication** | Automatic `User-Agent` and `Authorization` header management |
| ⚙️ **CC Switch Integration** | One-click CC Switch provider configuration generation |
| 📊 **Health Monitoring** | Built-in `/health` endpoint for service health checks |
| 🧪 **Comprehensive Testing** | Unit tests, smoke tests, and GitHub Actions CI |

## 🚀 Quick Start

### Prerequisites

- Node.js >= 20
- [AtomCode CLI](https://atomcode.atomgit.com) installed and authenticated

### 1. Clone the Project

```bash
git clone https://github.com/Danbing404/atomcode2api.git
cd atomcode2api
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Verify AtomCode Login Status

```bash
atomcode status
```

If not logged in:

```bash
atomcode login
```

### 4. Start the Service

```bash
npm start
```

The service runs by default at:

```
http://127.0.0.1:15739
```

### 5. Quick Test

**Test OpenAI Chat Completions:**

```bash
curl http://127.0.0.1:15739/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"GLM-5.1","messages":[{"role":"user","content":"Reply with exactly: pong"}],"max_tokens":16}'
```

**Test Anthropic Messages:**

```bash
curl http://127.0.0.1:15739/v1/messages \
  -H "Content-Type: application/json" \
  -d '{"model":"claude-sonnet-4-5","messages":[{"role":"user","content":"Reply with exactly: pong"}],"max_tokens":16}'
```

### 6. Development Mode (Auto-reload)

```bash
npm run dev
```

## 🏗️ Operating Modes

### Upstream Proxy Mode

**Default mode.** Reads local AtomCode login credentials, forwards requests to AtomCode's OpenAI-compatible upstream, and performs protocol adaptation locally.

**Auto-read Configuration:**

| File | Purpose |
|------|---------|
| `~/.atomcode/auth.toml` | Retrieve `access_token` |
| `~/.atomcode/config.toml` | Retrieve default provider, model, and upstream URL |

**Auto-injected Headers:**

- `Authorization: Bearer <access_token>`
- `User-Agent: atomcode/4.22.2`

**API Endpoints:**

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/health` | Health check |
| `GET` | `/v1/models` | List available models |
| `POST` | `/v1/chat/completions` | OpenAI Chat Completions compatible API |
| `POST` | `/v1/messages` | Anthropic Messages compatible API |
| `POST` | `/v1/messages/count_tokens` | Local approximate token estimation |

### CLI Fallback Mode

**Backup mode.** When the upstream API is unavailable, requests are handled via the local `atomcode -p` command.

**How it works:**

```bash
atomcode -p <prompt> --max-turns 1 --disable-tools bash,web_fetch --no-telemetry
```

**API Endpoints:**

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/fallback/health` | Health check |
| `GET` | `/fallback/v1/models` | List available models |
| `POST` | `/fallback/v1/chat/completions` | OpenAI Chat Completions wrapper |
| `POST` | `/fallback/v1/responses` | OpenAI Responses wrapper |
| `POST` | `/fallback/v1/messages` | Anthropic Messages wrapper |

**Force fallback mode:**

- URL parameter: `?fallback=1`
- Request header: `x-atomcode-fallback: 1`

> **Note:** Non-streaming requests return standard JSON responses. Streaming requests return a single SSE stream ending with `data: [DONE]`.

## 🗺️ Model Mapping

| Client Model Name | AtomCode Model Name | Description |
|-------------------|---------------------|-------------|
| `claude-sonnet-4-5` | `GLM-5.1` | Claude Sonnet alias |
| `claude-opus-4-1` | `GLM-5.1` | Claude Opus alias |
| `claude-haiku-4-5` | `deepseek-v4-flash` | Claude Haiku alias |

**Directly Supported AtomCode Models:**

- `GLM-5.1`
- `deepseek-v4-flash`
- `Qwen/Qwen3.6-35B-A3B`

## ⚙️ Environment Variables

Copy `.env.example` and customize as needed:

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `15739` | HTTP server port |
| `BIND_HOST` | `127.0.0.1` | Server bind address |
| `API_KEY` | `atomcode-local` | Local gateway API key |
| `ATOMCODE_AUTH_PATH` | `~/.atomcode/auth.toml` | AtomCode token file path |
| `ATOMCODE_CONFIG_PATH` | `~/.atomcode/config.toml` | AtomCode config file path |
| `ATOMCODE_UPSTREAM_BASE_URL` | Value from config file | OpenAI-compatible upstream URL |
| `ATOMCODE_USER_AGENT` | `atomcode/4.22.2` | Required User-Agent for upstream model validation |
| `FALLBACK_API_KEY` | Empty | Optional Bearer key for CLI fallback endpoints |
| `ATOMCODE_FALLBACK_CONCURRENCY` | `1` | CLI queue concurrency limit |
| `ATOMCODE_FALLBACK_TIMEOUT_MS` | `300000` | CLI request timeout (milliseconds) |
| `ATOMCODE_FALLBACK_MODEL` | Empty | Default model for CLI fallback |
| `ATOMCODE_FALLBACK_PROVIDER` | Empty | Default provider for CLI fallback |
| `ATOMCODE_FALLBACK_COMMAND` | `atomcode` | AtomCode CLI command name |

## 🔌 CC Switch Configuration

### Recommended: Local Gateway Mode

**Step 1:** Start the local service

```bash
npm start
```

**Step 2:** Add a new Claude provider in CC Switch:

```
API Format: Anthropic Messages (Native)
Auth Field: ANTHROPIC_AUTH_TOKEN
ANTHROPIC_BASE_URL: http://127.0.0.1:15739
ANTHROPIC_AUTH_TOKEN: atomcode-local
Primary Model: GLM-5.1
Sonnet Default Model: GLM-5.1
Opus Default Model: GLM-5.1
Haiku Default Model: deepseek-v4-flash
```

**Quick config generation:**

```bash
npm run ccswitch:provider
```

### Alternative: Direct AtomCode Upstream

```bash
npm run ccswitch:direct
```

**Generated files:**

| File | Purpose |
|------|---------|
| `.atomcode/atomcode-direct-ccswitch-config-json.json` | Paste into CC Switch "Config JSON" box |
| `.atomcode/atomcode-direct-ccswitch-provider.json` | Complete provider record |
| `.atomcode/atomcode-direct-ccswitch-provider.env` | Environment variable format |
| `.atomcode/atomcode-direct-ccswitch-*.redacted.json` | Redacted preview |

**Direct connection UI settings:**

```
API Format: OpenAI Chat Completions
Auth Field: ANTHROPIC_API_KEY
```

> ⚠️ **Warning:** Direct AtomCode upstream connection may be limited by CC Switch's ability to set `User-Agent: atomcode/4.22.2`. If you encounter permission errors, use the local gateway configuration.

## 🧪 Development & Testing

### Code Linting

```bash
npm run check
```

### Unit Tests

```bash
npm test
```

### Smoke Tests

```bash
# Test upstream proxy mode (real requests to AtomCode upstream)
npm run smoke:ab

# Test CLI fallback mode (real calls to local atomcode -p)
npm run smoke:c
```

> **Note:** `smoke:c` may take longer due to rate limiting or first-time startup. CI runs linting and unit tests by default.

## 🔒 Security Notes

- ✅ `.atomcode/` output directory is included in `.gitignore`
- ❌ **DO NOT commit** `auth.toml`, direct provider JSON, env files, or any token screenshots
- 🔄 If a token is leaked, immediately execute:

```bash
atomcode logout
atomcode login
npm run ccswitch:direct
```

## 🐛 Troubleshooting

### Invalid API Key or Permission Denied

If using direct AtomCode upstream, ensure CC Switch is configured with:

```
API Format: OpenAI Chat Completions
Auth Field: ANTHROPIC_API_KEY
```

### AtomCode Exclusive Model Returns 429

AtomCode upstream requires `User-Agent: atomcode/4.22.2`. The local gateway adds this automatically; direct CC Switch connections may not.

### CLI Fallback Mode Is Slow

`atomcode -p` is a full CLI invocation, not a regular HTTP request. You can increase the timeout:

```bash
ATOMCODE_FALLBACK_TIMEOUT_MS=300000 npm start
```

## 📁 Project Structure

```
atomcode2api/
├── src/
│   ├── server.js          # Express app entry point
│   ├── anthropic.js       # Anthropic/OpenAI protocol conversion
│   ├── openai.js          # OpenAI Chat Completions proxy
│   ├── upstream.js        # AtomCode upstream requests
│   ├── config.js          # AtomCode TOML config parser
│   ├── fallback.js        # CLI fallback queue and execution
│   └── fallback-route.js  # CLI fallback API routes
├── scripts/
│   ├── smoke-ab.js        # Upstream proxy smoke test
│   ├── smoke-c.js         # CLI fallback smoke test
│   ├── check-js.js        # JavaScript syntax checker
│   ├── print-ccswitch-provider.js           # Generate CC Switch local config
│   └── export-atomcode-direct-ccswitch-provider.js  # Generate CC Switch direct config
├── test/
│   └── *.test.js          # Unit tests
├── .github/
│   └── workflows/         # GitHub Actions CI
├── docs/                  # Documentation
├── .env.example           # Environment variables template
├── package.json
└── README.md / README_EN.md
```

## 🙏 Acknowledgements

The design and implementation of this project were inspired by the following excellent open-source projects:

| Project | Author | Description |
|---------|--------|-------------|
| [OpenCode2API](https://github.com/TiaraBasori/opencode2api) | [@TiaraBasori](https://github.com/TiaraBasori) | OpenCode to OpenAI-compatible API gateway, providing core architecture reference for this project |
| [Sub2API](https://github.com/Wei-Shaw/sub2api) | [@Wei-Shaw](https://github.com/Wei-Shaw) | One-stop open-source AI API relay platform, inspiring the gateway design philosophy |
| [claude-code-gateway](https://github.com/enescingoz/claude-code-gateway) | [@enescingoz](https://github.com/enescingoz) | Claude Code CLI to OpenAI API Python gateway, providing reference for CLI wrapping mode |
| [claude-adapter](https://github.com/shantoislamdev/claude-adapter) | [@shantoislamdev](https://github.com/shantoislamdev) | OpenAI to Anthropic protocol adapter, providing reference for protocol conversion logic |
| [auth2api](https://github.com/AmazingAng/auth2api) | [@AmazingAng](https://github.com/AmazingAng) | Lightweight Claude OAuth to OpenAI-compatible API proxy, inspiring the auth proxy pattern |
| [agent-cli-to-api](https://github.com/xudaolong/agent-cli-to-api) | [@xudaolong](https://github.com/xudaolong) | Multi-agent CLI to OpenAI-compatible API unified gateway, providing reference for multi-mode proxy |

## 📄 License

MIT
