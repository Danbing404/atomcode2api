# Security

`atomcode2api` 会读取本机 AtomCode 登录凭据，因此请按下面规则使用。

## 不要提交的文件

- `~/.atomcode/auth.toml`
- `.atomcode/atomcode-direct-ccswitch-provider.json`
- `.atomcode/atomcode-direct-ccswitch-config-json.json`
- `.atomcode/atomcode-direct-ccswitch-provider.env`
- 任何包含 `ANTHROPIC_API_KEY`、`ANTHROPIC_AUTH_TOKEN`、`access_token` 的文件或截图

## Token 泄露后

如果 token 出现在截图、日志或公开仓库中：

```bash
atomcode logout
atomcode login
npm run ccswitch:direct
```

然后删除旧配置。

## 监听地址

默认只监听：

```text
127.0.0.1
```

不要在不了解风险的情况下监听 `0.0.0.0`。
