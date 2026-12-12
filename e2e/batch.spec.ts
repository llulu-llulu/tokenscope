import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const input = (page: Page) => page.getByLabel('导入多个文件')
const textFile = (name: string, text: string) => ({
  name,
  mimeType: 'text/plain',
  buffer: Buffer.from(text),
})
async function report(page: Page, format: 'JSON' | 'CSV') {
  await button(page, '导出结果').click()
  const download = page.waitForEvent('download')
  await button(page, '导出 ' + format).click()
  return readFile(await (await download).path(), 'utf8')
}

test('排序后勾选的文件决定总量、预算、价格和两种导出内容', async ({ page }) => {
  await page.goto('./#batch')
  await input(page).setInputFiles([
    textFile('b.md', 'Hello'),
    textFile('c.txt', 'Hello, world!'),
    textFile('a.txt', ''),
  ])
  const summary = page.locator('.batch-summary strong')
  await expect(summary.first()).toHaveText('5')
  await button(page, '设置单价与预算').click()
  await page.getByRole('spinbutton', { name: /上下文预算/ }).fill('10')
  await page.getByRole('spinbutton', { name: /预留/ }).fill('6')
  await page.getByRole('spinbutton', { name: /单价/ }).fill('10')
  await button(page, '保存设置').click()
  await expect(summary).toHaveText(['5', '125%', '$0.00005'])
  const sort = page.getByLabel('文件排序')
  const names = page.locator('.file-row .batch-check span')
  await sort.selectOption('desc')
  await expect(names).toHaveText(['c.txt', 'b.md', 'a.txt'])
  await page.getByLabel('选择 c.txt').uncheck()
  await expect(summary).toHaveText(['1', '25%', '$0.00001'])
  const all = page.getByLabel('全选文件')
  await expect(all).toHaveJSProperty('indeterminate', true)
  await sort.selectOption('name')
  await expect(names).toHaveText(['a.txt', 'b.md', 'c.txt'])
  await expect(page.getByLabel('选择 c.txt')).not.toBeChecked()
  const json = await report(page, 'JSON')
  expect(JSON.parse(json)).toMatchObject({
    total: 1,
    errors: 0,
    files: [
      { name: 'a.txt', count: 0 },
      { name: 'b.md', count: 1 },
    ],
  })
  const csv = await report(page, 'CSV')
  expect(csv).toContain('b.md')
  expect(csv + json).not.toMatch(/c\.txt|Hello/)
  await sort.selectOption('default')
  await expect(names).toHaveText(['b.md', 'c.txt', 'a.txt'])
  await all.click()
  await expect(summary.first()).toHaveText('5')
  await all.uncheck()
  await expect(summary).toHaveText(['0', '0%', '$0.00'])
  await expect(button(page, '导出结果')).toBeDisabled()
  await page.getByLabel('选择 a.txt').check()
  await expect(button(page, '导出结果')).toBeEnabled()
})

test('重复添加按字节去重，同名同大小同时间的不同内容仍保留', async ({ page }) => {
  await page.goto('./#batch')
  for (const value of ['Hello', 'Hello', 'world']) {
    await input(page).evaluate((el: HTMLInputElement, text) => {
      const transfer = new DataTransfer()
      transfer.items.add(new File([text], 'a.txt', { type: 'text/plain', lastModified: 1700000000000 }))
      el.files = transfer.files
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }, value)
    await expect(button(page, '导出结果')).toBeEnabled()
  }
  await expect(page.getByText('已跳过 1 个重复文件')).toBeVisible()
  await expect(page.locator('.file-row .batch-check')).toHaveCount(2)
  await expect(page.locator('.batch-summary strong').first()).toHaveText('2')
})

test('可重试读取失败项，窄屏长文件名不引起横向滚动', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 })
  await page.addInitScript(() => {
    const read = File.prototype.arrayBuffer
    let first = true
    File.prototype.arrayBuffer = async function () {
      if (first && this.name === 'broken.txt') {
        first = false
        throw new Error('Read interrupted')
      }
      return read.call(this)
    }
  })
  await page.goto('./#batch')
  await input(page).setInputFiles([
    textFile('broken.txt', 'Hello'),
    textFile('长文件名'.repeat(14) + '.md', 'Hello, world!'),
  ])
  await expect(page.locator('.batch-summary strong').first()).toHaveText('4')
  await page.getByLabel('选择 broken.txt').uncheck()
  expect(JSON.parse(await report(page, 'JSON'))).toMatchObject({ total: 4, errors: 0 })
  await page.getByLabel('选择 broken.txt').check()
  await button(page, '重试失败项').click()
  await expect(page.locator('.batch-summary strong').first()).toHaveText('5')
  await expect(button(page, '重试失败项')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('同一批文件也按元数据和原始字节去重，不合并不同文件名', async ({ page }) => {
  await page.goto('./#batch')
  await input(page).evaluate((el: HTMLInputElement) => {
    const list = new DataTransfer()
    for (const name of ['a.txt', 'a.txt', 'b.txt'])
      list.items.add(new File(['Hello'], name, { lastModified: 1700000000000 }))
    el.files = list.files
    el.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await expect(page.getByText('已跳过 1 个重复文件')).toBeVisible()
  await expect(page.locator('.file-row .batch-check span')).toHaveText(['a.txt', 'b.txt'])
  await expect(page.locator('.batch-summary strong').first()).toHaveText('2')
})
