# CC Switch 配置指南

## 推荐方案：本地网关

先启动：

```bash
npm start
```

在 CC Switch 中新增 Claude provider：

```text
API 格式: Anthropic Messages（原生）
认证字段: ANTHROPIC_AUTH_TOKEN
Base URL: http://127.0.0.1:15739
Token: atomcode-local
主模型: GLM-5.1
Sonnet 默认模型: GLM-5.1
Opus 默认模型: GLM-5.1
Haiku 默认模型: deepseek-v4-flash
```

## 直连上游

生成配置：

```bash
npm run ccswitch:direct
```

把下面文件内容粘到 CC Switch 的“配置 JSON”编辑框：

```text
.atomcode/atomcode-direct-ccswitch-config-json.json
```

UI 字段：

```text
API 格式: OpenAI Chat Completions
认证字段: ANTHROPIC_API_KEY
```

注意：AtomCode 上游独享模型需要 `User-Agent: atomcode/4.22.2`。如果 CC Switch 直连无法设置该 header，请使用本地网关方案。
