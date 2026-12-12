import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'

/** Run after Vite emits the module worker and its lazy vocabulary chunks. */
export default function offline(): Plugin {
  return {
    name: 'tokenscope-offline',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const files = Object.keys(bundle).filter((name) => !name.endsWith('.map'))
        files.push('logo.svg', 'manifest.webmanifest', 'THIRD_PARTY_NOTICES.txt')
        const hash = createHash('sha256')
        for (const name of files.sort()) {
          const file = bundle[name]
          const content = file
            ? file.type === 'chunk'
              ? file.code
              : file.source
            : readFileSync(join(this.environment.config.publicDir, name))
          hash.update(name).update(content)
        }
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: worker(files, hash.digest('hex').slice(0, 16)),
        })
      },
    },
  }
}

// A new worker waits for the previous version's tabs to close. This keeps
// each open app paired with its own hashed worker and vocabulary files.
function worker(files: string[], version: string) {
  return `const scope = self.registration.scope
const prefix = 'tokenscope:' + encodeURIComponent(scope) + ':'
const cacheName = prefix + '${version}'
const index = scope + 'index.html'
const assets = new Set(${JSON.stringify(files)}.map(path => new URL(path, scope).href))

self.addEventListener('install', event => {
  const requests = Array.from(assets, url => new Request(url, {cache: 'reload', redirect: 'error'}))
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(requests)))
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys()
    await Promise.all(names.filter(name => name.startsWith(prefix) && name !== cacheName)
      .map(name => caches.delete(name)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET' || request.headers.has('range')) return
  let url = request.url
  // Only the two entry-page URLs may have arbitrary navigation parameters.
  // Keep query strings out of the cache and match all other assets exactly.
  if (request.mode === 'navigate') {
    const page = new URL(url)
    page.search = page.hash = ''
    if (page.href === scope || page.href === index) url = index
  }
  if (!assets.has(url)) return
  event.respondWith(caches.match(url, {cacheName}).then(hit => hit || fetch(request)))
})
`
}
