import { expect, test } from '@playwright/test'

test('导入混合换行文本后按原文计算全选和局部选区，编辑后按新文本计数', async ({ page }) => {
  await page.goto('./')
  const input = page.getByRole('textbox', { name: '输入文本' })
  const total = page.getByTestId('total')
  await page.getByLabel('导入单个文件').setInputFiles({
    name: 'mixed.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('A\r\n🙂\r\nB\rC\nD'),
  })
  await expect(input).toHaveValue('A\n🙂\nB\nC\nD')
  // p50k encodes CRLF and LF differently for this fixture.
  await page.getByRole('button', { name: /^p50k_base/ }).click()
  await expect(total).toHaveText('12')
  await input.press('ControlOrMeta+a')
  await expect(page.getByText('选区 11 字符 · 12 Tokens')).toBeVisible()

  await input.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(2, 6))
  await expect(page.getByText('选区 4 字符 · 5 Tokens')).toBeVisible()
  await expect(input).toHaveJSProperty('selectionEnd', 6)
  await input.press('ControlOrMeta+End')
  await input.press('!')
  await expect(total).toHaveText('11')
  await input.selectText()
  await expect(page.getByText('选区 10 字符 · 11 Tokens')).toBeVisible()
})
