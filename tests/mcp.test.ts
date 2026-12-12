import { afterAll, beforeAll, expect, it } from 'vitest'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { createServer } from '../mcp/server.ts'

const server = createServer()
const client = new Client({ name: 'tokenscope-tests', version: '1' })
beforeAll(async () => {
  const [outer, inner] = InMemoryTransport.createLinkedPair()
  await server.connect(inner)
  await client.connect(outer)
  await client.listTools() // Enables SDK output schema validation on every subsequent call.
})
afterAll(async () => {
  await client.close()
  await server.close()
})

it('advertises only local, read-only analysis with input and output schemas', async () => {
  const { tools } = await client.listTools()
  expect(client.getServerVersion()?.version).toBe('1.1.0')
  expect(tools.map((t) => t.name).sort()).toEqual(['compare_prompts', 'count_tokens'])
  const count = tools.find((t) => t.name === 'count_tokens')
  expect(count?.inputSchema).toMatchObject({
    type: 'object',
    required: ['text'],
    properties: {
      text: { type: 'string' },
      encoding: { default: 'o200k_base' },
      budget: { type: 'integer', minimum: 0 },
      reserve: { type: 'integer', minimum: 0 },
    },
  })
  expect(count?.outputSchema?.required).not.toContain('reserve')
  expect(count?.outputSchema?.required).not.toContain('inputBudget')
  for (const tool of tools) {
    expect(tool.annotations).toMatchObject({ readOnlyHint: true, openWorldHint: false })
    expect(tool.inputSchema.required).not.toContain('encoding')
    expect(tool.outputSchema?.type).toBe('object')
  }
})

it('checks exact and zero budgets without echoing the input', async () => {
  for (const budget of [undefined, 0, 4]) {
    const result = await client.callTool({
      name: 'count_tokens',
      arguments: { text: '你好，世界！', budget },
    })
    const report = {
      encoding: 'o200k_base',
      tokens: 4,
      budget: budget ?? null,
      overBudget: budget === 0,
    }
    expect(result.structuredContent).toEqual(report)
    expect(result.content).toEqual([{ type: 'text', text: JSON.stringify(report) }])
  }
})

it.each([
  { text: '你好，世界！', tokens: 4, budget: 6, reserve: 2, inputBudget: 4, overBudget: false },
  { text: '你好，世界！', tokens: 4, budget: 6, reserve: 3, inputBudget: 3, overBudget: true },
  { text: '你好', tokens: 1, budget: 6, reserve: 6, inputBudget: 0, overBudget: true },
  { text: '', tokens: 0, budget: 0, reserve: 0, inputBudget: 0, overBudget: false },
])(
  'checks $tokens input tokens against budget $budget with reserve $reserve',
  async ({ text, ...expected }) => {
    const result = await client.callTool({
      name: 'count_tokens',
      arguments: { text, budget: expected.budget, reserve: expected.reserve },
    })
    expect(result.structuredContent).toEqual({ encoding: 'o200k_base', ...expected })
    expect(result.content).toEqual([{ type: 'text', text: JSON.stringify(result.structuredContent) }])
  },
)

it('uses the chosen vocabulary for both inputs and handles an empty baseline', async () => {
  const result = await client.callTool({
    name: 'compare_prompts',
    arguments: { encoding: 'cl100k_base', before: '你好，世界！', after: '🙂' },
  })
  expect(result.structuredContent).toEqual({
    encoding: 'cl100k_base',
    beforeTokens: 7,
    afterTokens: 2,
    delta: -5,
    changePercent: -71.43,
  })
  const empty = await client.callTool({
    name: 'compare_prompts',
    arguments: { encoding: 'p50k_base', before: '', after: '你好，世界！' },
  })
  expect(empty.structuredContent).toEqual({
    encoding: 'p50k_base',
    beforeTokens: 0,
    afterTokens: 14,
    delta: 14,
    changePercent: null,
  })
})

it('rejects invalid arguments and oversize text without returning the prompt', async () => {
  const text = 'private-draft'
  for (const args of [
    { text, encoding: 'unknown' },
    { text, budget: -1 },
    { text, budget: 1.5 },
    { text, reserve: 0 },
    { text, budget: 1, reserve: 2 },
    { text, budget: 1, reserve: -1 },
    { text, budget: 1, reserve: 0.5 },
    { text, path: 'irrelevant' },
    { text: text + '🙂'.repeat(50_000) },
  ]) {
    const result = await client.callTool({ name: 'count_tokens', arguments: args })
    expect(result.isError).toBe(true)
    expect(JSON.stringify(result)).not.toContain(text)
  }
  const result = await client.callTool({
    name: 'compare_prompts',
    arguments: { before: text, after: 'a'.repeat(100_001) },
  })
  expect(result.isError).toBe(true)
})
