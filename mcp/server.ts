import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import * as z from 'zod/v4'
import { analyzeDirect } from '../src/engine/direct.ts'
import { encodings, limit } from '../src/lib/data.ts'

const encoding = z.enum(encodings)
// JSON Schema maxLength counts code points. Enforce the editor's UTF-16 cap too.
const prompt = z
  .string()
  .max(limit)
  .refine((text) => text.length <= limit, 'Text exceeds 100,000 UTF-16 code units')
  .describe('Plain text, up to 100,000 UTF-16 code units.')
const count = z.int().nonnegative()
const annotations = { readOnlyHint: true, openWorldHint: false, idempotentHint: true }

function report(data: Record<string, string | number | boolean | null>): CallToolResult {
  return { structuredContent: data, content: [{ type: 'text', text: JSON.stringify(data) }] }
}

export function createServer() {
  const server = new McpServer({ name: 'tokenscope', version: '1.0.0' })
  server.registerTool(
    'count_tokens',
    {
      description:
        'Count input tokens in plain text, excluding message framing. Optionally check a budget.',
      annotations,
      inputSchema: z.strictObject({
        text: prompt,
        encoding: encoding.default('o200k_base'),
        budget: count.optional(),
      }),
      outputSchema: { encoding, tokens: count, budget: count.nullable(), overBudget: z.boolean() },
    },
    async ({ text, encoding, budget }) => {
      const { count: tokens } = await analyzeDirect(text, encoding, 0)
      return report({
        encoding,
        tokens,
        budget: budget ?? null,
        overBudget: budget != null && tokens > budget,
      })
    },
  )
  server.registerTool(
    'compare_prompts',
    {
      description:
        'Count two plain-text prompts. Delta is after minus before. Negative values mean fewer tokens.',
      annotations,
      inputSchema: z.strictObject({
        before: prompt,
        after: prompt,
        encoding: encoding.default('o200k_base'),
      }),
      outputSchema: {
        encoding,
        beforeTokens: count,
        afterTokens: count,
        delta: z.int(),
        changePercent: z
          .number()
          .nullable()
          .describe('Signed change relative to before, or null when before is empty.'),
      },
    },
    async ({ before, after, encoding }) => {
      const { count: beforeTokens } = await analyzeDirect(before, encoding, 0)
      const { count: afterTokens } = await analyzeDirect(after, encoding, 0)
      const delta = afterTokens - beforeTokens
      const changePercent = beforeTokens ? Number(((delta * 100) / beforeTokens).toFixed(2)) : null
      return report({ encoding, beforeTokens, afterTokens, delta, changePercent })
    },
  )
  return server
}
