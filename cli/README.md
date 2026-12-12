# TokenScope CLI

在本地统计提示词、资料目录或代码的 Token 数。可以把预算检查放进 CI，让超限的改动在合并前被发现。命令只输出路径和统计数据，不发送原文，也不需要 API 密钥。

在仓库根目录运行 `npm ci` 后，用以下命令试一试。需要 Node.js 22.13 或更高版本。

```sh
# 管道输入，printf 不会追加换行
printf '你好' | npm run -s tokens -- --encoding cl100k_base

# 按 Token 数从多到少排列，检查所有文件的合计
npm run -s tokens -- --budget 8192 src/engine cli/README.md

# 把标准输入和文件作为两份独立文本进行统计
printf '请解释这段代码' | npm run -s tokens -- - src/engine/direct.ts

# 输出机器可读的报告，-s 用来关闭 npm 自己的日志
printf '你好' | npm run -s tokens -- --json --budget 1
```

最后一条命令生成下面的结果。这里用默认的 `o200k_base` 编码，换成 `cl100k_base` 时同一段文字会占用 2 个 Token。

```json
{
  "encoding": "o200k_base",
  "files": [{ "path": "<stdin>", "tokens": 1, "bytes": 6 }],
  "skipped": 0,
  "totalTokens": 1,
  "totalBytes": 6,
  "budget": 1,
  "overBudget": false
}
```

## 用于 CI

在安装依赖后添加一个步骤，例如在 GitHub Actions 中检查提示词目录 `prompts/`。请按实际路径和预算修改。

```yaml
- name: Check prompt budget
  run: npm run -s tokens -- --encoding o200k_base --budget 8192 prompts/
```

| 选项             | 作用                                                    |
| ---------------- | ------------------------------------------------------- |
| `-e, --encoding` | 选择 `o200k_base`（默认）、`cl100k_base` 或 `p50k_base` |
| `-b, --budget`   | 设置总预算，接受非负安全整数。等于上限时通过            |
| `-j, --json`     | 向标准输出写入一行 JSON。未设预算时 `budget` 为 `null`  |
| `-h, --help`     | 显示简要用法                                            |

**退出码**为 `0` 时检查通过，`2` 表示超出预算并保留完整报告，`1` 表示参数或输入有误，错误写到标准错误流。

## 统计范围

- 逐个输入独立编码，再把 Token 数相加。换行和空格计入，开头的 UTF-8 BOM 作为字符参与编码。合计不包含聊天模板、工具声明、分隔符或模型输出。需要计算拼接后的精确值时，请把最终文本通过管道传入。
- 可以同时指定多个文件和目录。重复路径按绝对路径去重。管道输入可省略路径，也可以用一次 `-` 与文件一起统计。
- 递归扫描常见文本、代码和配置文件，跳过符号链接、二进制数据、隐藏路径、常见密钥文件、依赖和生成目录。显式指定文件可读取非常见扩展名，但被排除的路径、无效 UTF-8 或二进制内容会报错。没有可统计文件的目录也会报错。
- `skipped` 记录扫描时跳过的目录项数，整个被排除的目录只记一次。过滤按[文件名和内容规则](./inputs.ts)执行，不解析 `.gitignore`，也无法识别所有敏感文件。共享报告前请检查其中的路径。
- 单个输入最多 1 MiB，候选文件合计最多 32 MiB，每次最多 2,000 个候选文件和 20,000 个扫描项。超限会终止统计，请缩小范围后重试。
