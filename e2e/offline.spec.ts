import { expect, test } from '@playwright/test'
import { preview } from 'vite'

test('子目录部署允许带查询参数的离线页面，缓存仅含应用资源', async ({ page, context }) => {
  const server = await preview({
    configFile: false,
    base: '/tokenscope/',
    appType: 'mpa',
    preview: { host: '127.0.0.1', port: 0 },
  })
  try {
    const scope = server.resolvedUrls!.local[0]
    const url = scope + '?utm_source=test#compare'
    await page.goto(url)
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
    expect(await page.evaluate(async () => (await navigator.serviceWorker.ready).scope)).toBe(scope)

    await context.setOffline(true)
    expect((await page.reload())?.fromServiceWorker()).toBe(true)
    await expect(page).toHaveURL(url)
    await expect(page.getByText('节省 47 Tokens')).toBeVisible()

    const index = await page.goto(scope + 'index.html?campaign=local#lab')
    expect(index?.fromServiceWorker()).toBe(true)
    await page.getByRole('textbox', { name: '输入文本' }).fill('你好，世界！')
    await expect(page.getByTestId('total')).toHaveText('4')

    const urls = await page.evaluate(async () => {
      const cache = await caches.open((await caches.keys())[0])
      return (await cache.keys()).map((request) => request.url)
    })
    expect(urls).toContain(scope + 'index.html')
    expect(urls.every((url) => url.startsWith(scope) && !url.includes('?'))).toBe(true)
    await context.setOffline(false)
    const notice = await page.goto(scope + 'THIRD_PARTY_NOTICES.txt?utm_source=test')
    expect(notice?.fromServiceWorker()).toBe(false)
    expect(await notice?.text()).toContain('MIT License')
  } finally {
    await server.close()
  }
})
