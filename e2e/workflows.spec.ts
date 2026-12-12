import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const tab = (page: Page, name: string) => page.getByRole('link', { name, exact: true })
async function exportJson(page: Page) {
  await button(page, '导出结果').click()
  const saving = page.waitForEvent('download')
  await button(page, '导出 JSON').click()
  return JSON.parse(await readFile(await (await saving).path(), 'utf8'))
}

test('独立计算选区，在对比页导入并修改实验室文本', async ({ page }) => {
  await page.goto('./')
  const input = page.getByRole('textbox', { name: '输入文本' })
  await input.fill('Hello, world!')
  await input.selectText()
  await expect(page.getByText('选区 13 字符 · 4 Tokens')).toBeVisible()
  await tab(page, '提示词对比').click()
  await button(page, '载入实验室文本').click()
  await expect(page.getByText('用量相同')).toBeVisible()
  const after = page.getByRole('textbox', { name: '版本 B' })
  await after.fill('Hello')
  await expect(page.getByText('节省 3 Tokens')).toBeVisible()
  await expect(page.getByTestId('diff').locator('.remove')).toHaveText(', world!')
  await button(page, '交换').click()
  await expect(page.getByText('增加 3 Tokens')).toBeVisible()
  expect(await exportJson(page)).toMatchObject({
    before: { text: 'Hello', count: 1 },
    after: { text: 'Hello, world!', count: 4 },
    delta: 3,
  })
  await page.goBack()
  await expect(input).toHaveValue('Hello, world!')
  await tab(page, '提示词对比').click()
  await expect(after).toHaveValue('Hello, world!')
  await button(page, '清空版本 A').click()
  await expect(page.getByText('增加 4 Tokens')).toBeVisible()
  await expect(page.locator('.percent')).toHaveCount(0)
  await button(page, '撤销上次操作').click()
  await expect(page.getByText('增加 3 Tokens')).toBeVisible()
  await button(page, '重置为示例').click()
  await expect(page.getByText('节省 47 Tokens')).toBeVisible()
  await button(page, '撤销上次操作').click()
  await expect(after).toHaveValue('Hello, world!')
})

test('独立统计批量文件，切换编码、移除错误文件、导出无原文报告', async ({ page }) => {
  await page.goto('./#batch')
  const mimeType = 'text/plain'
  await page.getByLabel('导入多个文件').setInputFiles([
    { name: 'a.md', buffer: Buffer.from('你好，世界！'), mimeType },
    { name: 'b.txt', buffer: Buffer.from('Hello, world!'), mimeType },
    { name: 'c.txt', buffer: Buffer.from([0xff]), mimeType },
  ])
  await expect(page.getByText('1 个文件分析失败，未计入合计。')).toBeVisible()
  await expect(page.locator('.batch-summary strong').first()).toHaveText('8')
  await button(page, '移除 c.txt').click()
  await button(page, '选择编码，当前 o200k_base').click()
  await page.getByRole('button', { name: /p50k_base.*Codex/ }).click()
  await expect(page.locator('.batch-summary strong').first()).toHaveText('18')
  const report = await exportJson(page)
  expect(report).toMatchObject({
    total: 18,
    errors: 0,
    files: [
      { name: 'a.md', count: 14 },
      { name: 'b.txt', count: 4 },
    ],
  })
  expect(JSON.stringify(report)).not.toContain('Hello')
  await button(page, '全部清空').click()
  await expect(button(page, '导出结果')).toBeDisabled()
})

test('窄屏和桌面下导航、工具、菜单均无横向溢出', async ({ page }) => {
  await page.goto('./')
  for (const width of [320, 390, 768, 1024, 1366]) {
    await page.setViewportSize({ width, height: 820 })
    for (const name of ['分词实验室', '提示词对比', '批量分析']) {
      await tab(page, name).click()
      await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
      await page.getByRole('button', { name: /^选择编码/ }).click()
      const menu = page.locator('.menu-list:visible')
      await expect(menu).toBeVisible()
      const bounds = await menu.boundingBox()
      expect(bounds!.x).toBeGreaterThanOrEqual(0)
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      await page.keyboard.press('Escape')
    }
  }
})

test('断网时单文件 HTML 独立显示三套词表与图标', async ({ page, context }) => {
  const requests: string[] = []
  context.on('request', (request) => {
    if (/^https?:/.test(request.url())) requests.push(request.url())
  })
  await context.setOffline(true)
  await page.setContent(await readFile('standalone/TokenScope.html', 'utf8'))
  await expect(page.getByTestId('total')).toHaveText('60')
  await expect(page.locator('.bar b')).toHaveText(['60', '70', '112'])
  expect(
    await page.locator('.logo img').evaluate((el) => (el as HTMLImageElement).naturalWidth),
  ).toBeGreaterThan(0)
  await tab(page, '提示词对比').click()
  await expect(page.getByText('节省 47 Tokens')).toBeVisible()
  expect(requests).toEqual([])
})
