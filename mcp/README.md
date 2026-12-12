# 在编辑器里统计 Token

TokenScope 通过本机标准输入和输出提供两个只读 MCP 工具。服务端只分析调用时传入的文本，不读取指定路径，不监听网络端口，不需要 API 密钥。工具只返回统计数据，不记录提示词。编辑器或模型服务本身仍可能保留调用参数，处理敏感内容前请检查客户端配置。

## 接入客户端

使用 Node.js 22.13 或更新版本，在仓库根目录执行 `npm ci`。把下面的路径换成本机仓库的绝对路径，再将配置合并到客户端已有的 MCP 配置中。客户端会自动启动服务进程。

```json
{
  "mcpServers": {
    "tokenscope": {
      "command": "npm",
      "args": ["--prefix", "/path/to/tokenscope", "run", "-s", "mcp"]
    }
  }
}
```

使用 VS Code 的 `.vscode/mcp.json` 时，配置形式如下。

```json
{
  "servers": {
    "tokenscope": {
      "type": "stdio",
      "command": "npm",
      "args": ["--prefix", "/path/to/tokenscope", "run", "-s", "mcp"]
    }
  }
}
```

保留 `-s` 以关闭 npm 的启动提示，避免干扰 JSON-RPC。若编辑器无法找到 npm，可将 `command` 换成 npm 的绝对路径。

## 工具参数

两种工具都支持可选的 `encoding`，默认使用 `o200k_base`，也可指定 `cl100k_base` 和 `p50k_base`。每段文本最多 100,000 个 UTF-16 代码单元，空白符计入。统计只覆盖传入的正文，不包含系统消息、聊天模板、工具定义和模型回复。

| 工具              | 输入示例                                   | 解读                                                                                        |
| ----------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------- |
| `count_tokens`    | `{"text":"你好，世界！","budget":3}`       | 共 4 个 Token，`overBudget` 为 `true`。预算可省略，必须为非负安全整数，恰好达到预算时通过。 |
| `compare_prompts` | `{"before":"你好，世界！","after":"你好"}` | 从 4 个降至 1 个，`delta` 为 -3，`changePercent` 为 -75。                                   |

`count_tokens` 的可选参数 `budget` 表示总预算，`reserve` 表示为输出预留的 Token 数。两者都必须是非负安全整数。传入 `reserve` 时必须同时提供 `budget`，且预留量不能超过总预算。服务会返回 `reserve` 和剩余输入预算 `inputBudget`，后者等于 `budget - reserve`。只有输入 Token 数超过剩余预算，`overBudget` 才为 `true`。省略 `reserve` 时沿用原有返回格式，使用全部预算检查输入。

`delta` 等于修改后减去修改前的 Token 数。`changePercent` 以修改前为基准，四舍五入到两位小数。修改前为空时返回 `null`。同一结果会同时出现在 `structuredContent` 和 JSON 文本中。

## 本机验证

在仓库根目录运行 `npm exec -- vitest run tests/mcp.test.ts` 可以验证协议与工具行为。也可以使用 Bash 直接向服务进程发送以下请求。

```sh
npm run -s mcp <<'JSON'
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"example","version":"1"}}}
{"jsonrpc":"2.0","method":"notifications/initialized"}
{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"count_tokens","arguments":{"text":"你好，世界！","budget":6,"reserve":3}}}
JSON
```

编号为 2 的响应应包含以下 `structuredContent`。

```json
{
  "encoding": "o200k_base",
  "tokens": 4,
  "budget": 6,
  "overBudget": true,
  "reserve": 3,
  "inputBudget": 3
}
```
