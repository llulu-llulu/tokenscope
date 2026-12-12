import { expect, test } from '@playwright/test'

test('10 万个 UTF-16 单元的文本可跳到末尾，替换和取消长任务不会展示旧结果', async ({ page }) => {
  test.setTimeout(60_000)
  await page.goto('./')
  const source = 'Hello, world!'.repeat(7692) + 'test'
  expect(source.length).toBe(100000)
  const file = { name: 'large.txt', mimeType: 'text/plain' }
  const input = page.getByLabel('导入单个文件')
  await input.setInputFiles({ ...file, buffer: Buffer.from(source) })
  await expect(page.getByTestId('total')).toHaveText('30,769', { timeout: 15000 })
  const ordinal = page.getByRole('spinbutton', { name: 'Token 序号' })
  await ordinal.fill('30769')
  await ordinal.press('Enter')
  await expect(page.getByTestId('tokens').locator('button[aria-pressed=true]')).toHaveText('test')
  await input.setInputFiles({ ...file, buffer: Buffer.from(source + '?') })
  await expect(page.getByText(/文本超过 100,000/)).toBeVisible()
  await expect(page.getByTestId('total')).toHaveText('30,769')
  const editor = page.getByRole('textbox', { name: '输入文本' })
  await editor.fill('a'.repeat(100000))
  await expect(page.getByTestId('total')).toHaveText('—')
  await editor.fill('你好，世界！')
  await expect(page.locator('.bar b')).toHaveText(['4', '7', '14'])
  await expect(page.getByTestId('tokens').locator('button')).toHaveText(['你好', '，', '世界', '！'])
})

test('批量处理 50 个文件并拒绝第 51 个，筛选不改变文件集', async ({ page }) => {
  test.setTimeout(60_000)
  await page.goto('./#batch')
  const files = Array.from({ length: 50 }, (_, i) => ({
    name: 'chapter-' + (i + 1) + '.md',
    mimeType: 'text/plain',
    buffer: Buffer.from('Hello, world!'.repeat(7692)),
  }))
  const input = page.getByLabel('导入多个文件')
  await input.setInputFiles(files)
  await expect(page.locator('.batch-summary strong').first()).toHaveText('1,538,400', { timeout: 40000 })
  await input.setInputFiles({ ...files[0], name: 'chapter-51.md' })
  await expect(page.getByText(/最多分析 50 个文件/)).toBeVisible()
  await page.getByLabel('选择 chapter-50.md').uncheck()
  await expect(page.locator('.batch-summary strong').first()).toHaveText('1,507,632')
  await expect(page.locator('.file-row .batch-check')).toHaveCount(50)
})
