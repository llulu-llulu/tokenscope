import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import type { Analysis } from '../src/engine/types'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const editor = (page: Page) => page.getByRole('textbox', { name: '输入文本' })

async function exportFile(page: Page, format: 'CSV' | 'JSON') {
  await button(page, '导出结果').click()
  const downloading = page.waitForEvent('download')
  await button(page, '导出 ' + format).click()
  return readFile(await (await downloading).path(), 'utf8')
}

test('切换三套词表，检查被拆开的 emoji、固定详情和键盘导航', async ({ page }) => {
  await page.goto('./')
  const total = page.getByTestId('total')
  const tokens = page.getByTestId('tokens').getByRole('button')
  await editor(page).fill('你好，世界！')
  await expect(total).toHaveText('4')
  await expect(tokens).toHaveText(['你好', '，', '世界', '！'])
  const colors = await tokens.evaluateAll((items) =>
    items.map((item) => getComputedStyle(item).backgroundColor),
  )
  expect(colors[0]).not.toEqual(colors[1])

  await page.getByRole('button', { name: /^p50k_base/ }).click()
  await expect(total).toHaveText('14')
  await page.getByRole('button', { name: /^选择编码/ }).click()
  await page.getByRole('button', { name: /cl100k_base.*GPT/ }).click()
  await expect(total).toHaveText('7')

  await editor(page).fill('🙂')
  await expect(tokens).toHaveText(['◌', '🙂'])
  await tokens.first().click()
  await tokens.last().hover()
  await expect(page.getByText('F0 9F', { exact: true })).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(tokens.last()).toBeFocused()
  await expect(tokens.last()).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('99 82', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button(page, '解除固定')).toHaveCount(0)
  await button(page, 'ID').click()
  await expect(tokens).toHaveText(['9468', '19044'])
  await button(page, '字节').click()
  await expect(tokens).toHaveText(['F0 9F', '99 82'])
  await button(page, '清空文本').click()
  await expect(total).toHaveText('0')
  await expect(tokens).toHaveCount(0)
  await expect(button(page, '导出结果')).toBeDisabled()
})

test('拒绝二进制文件，长文本只截断预览，保留完整 JSON 和 CSV', async ({ page }) => {
  await page.goto('./')
  const input = page.getByLabel('导入单个文件')
  const text = 'Hello, world!'.repeat(600)
  const file = { name: 'sample.txt', mimeType: 'text/plain' }
  await input.setInputFiles({ ...file, buffer: Buffer.from(text) })
  await expect(page.getByTestId('total')).toHaveText('2,400')
  await expect(page.getByTestId('tokens').locator('button')).toHaveCount(2000)
  await input.setInputFiles({ ...file, buffer: Buffer.from([0xff, 0]) })
  await expect(page.getByText('请使用 UTF-8 纯文本文件')).toBeVisible()
  await expect(editor(page)).toHaveValue(text)

  const report: Analysis = JSON.parse(await exportFile(page, 'JSON'))
  expect(report.count).toBe(2400)
  expect(report.tokens).toHaveLength(report.count)
  expect(report.tokens.map((token) => token.text).join('')).toBe(text)
  const csv = await exportFile(page, 'CSV')
  expect(csv.trimEnd().split(/\r?\n/)).toHaveLength(report.count + 1)
  expect(csv).toContain('2400,0,')
})

test('费用、预算和深色模式可恢复，输入仅保留在页面内', async ({ page, context }) => {
  const marker = 'PRIVATE_LOCAL_DRAFT_9a42'
  const unexpected: string[] = []
  context.on('request', (request) => {
    if (request.method() !== 'GET' || request.url().includes(marker)) unexpected.push(request.url())
  })
  await page.goto('./')
  await button(page, '设置上下文预算').click()
  await page.getByRole('spinbutton', { name: /上下文预算/ }).fill('2')
  await page.getByRole('spinbutton', { name: /单价/ }).fill('10')
  await button(page, '保存设置').click()
  await button(page, '切换深色模式').click()
  await editor(page).fill(marker)
  await expect(page.getByTestId('total')).toHaveText(/^\d+$/)
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(marker)
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(editor(page)).not.toHaveValue(marker)
  await editor(page).fill('Hello, world!')
  await expect(page.getByText('200%', { exact: true })).toBeVisible()
  await expect(page.getByText('$0.00004', { exact: true })).toBeVisible()
  expect(unexpected).toEqual([])
})

test('生产版安装 Service Worker 后断网刷新仍可加载分词线程与词表', async ({ page, context }) => {
  await page.goto('./')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
  await context.setOffline(true)
  const response = await page.reload()
  expect(response?.fromServiceWorker()).toBe(true)
  await editor(page).fill('你好，世界！')
  await expect(page.getByTestId('total')).toHaveText('4')
  await page.getByRole('button', { name: /^p50k_base/ }).click()
  await expect(page.getByTestId('total')).toHaveText('14')
})
