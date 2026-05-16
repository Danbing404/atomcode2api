# API Reference

本文档描述 `atomcode2api` 暴露的本地 HTTP API。

默认地址：

```text
http://127.0.0.1:15739
```

## GET /health

健康检查。

响应：

```json
{
  "ok": true,
  "service": "atomcode2api",
  "upstream": "https://llm-api.atomgit.com/v1"
}
```

## GET /v1/models

返回 AtomCode 上游模型列表。带 `anthropic-version` 请求头或 `?format=anthropic` 时返回 Anthropic 风格模型列表。

## POST /v1/chat/completions

OpenAI Chat Completions 兼容接口。

示例：

```json
{
  "model": "GLM-5.1",
  "messages": [
    {
      "role": "user",
      "content": "Reply with exactly: pong"
    }
  ],
  "max_tokens": 16,
  "stream": false
}
```

流式请求会透传 OpenAI SSE。

## POST /v1/messages

Anthropic Messages 兼容接口。

示例：

```json
{
  "model": "claude-sonnet-4-5",
  "messages": [
    {
      "role": "user",
      "content": "Reply with exactly: pong"
    }
  ],
  "max_tokens": 16,
  "stream": false
}
```

服务会把请求转换为 OpenAI Chat Completions，再把响应转换回 Anthropic Messages。

## POST /v1/messages/count_tokens

本地近似 token 估算。该接口用于兼容 Claude Code，不调用上游。

## Fallback API

Fallback API 挂载在 `/fallback` 下。

### GET /fallback/health

返回 fallback 子网关状态。

### GET /fallback/v1/models

返回 fallback 模型列表。

### POST /fallback/v1/chat/completions

把 OpenAI Chat 请求拼成 prompt，调用 `atomcode -p`，再包装成 OpenAI Chat Completions 响应。

### POST /fallback/v1/responses

把 OpenAI Responses 请求拼成 prompt，调用 `atomcode -p`，再包装成 Responses 响应。

### POST /fallback/v1/messages

把 Anthropic Messages 请求拼成 prompt，调用 `atomcode -p`，再包装成 Anthropic Messages 响应。

## 强制 fallback

主端点支持强制 fallback：

```text
POST /v1/messages?fallback=1
POST /v1/chat/completions?fallback=1
```

也可以使用请求头：

```text
x-atomcode-fallback: 1
```
