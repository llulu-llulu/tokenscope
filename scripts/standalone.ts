import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import react from '@vitejs/plugin-react'
import { build } from 'vite'

const logo = 'data:image/svg+xml;base64,' + (await readFile('public/logo.svg', 'base64'))
const notices = await readFile('public/THIRD_PARTY_NOTICES.txt', 'utf8')
const template = await readFile('index.html', 'utf8')

// A Blob-backed classic worker also works on opaque origins where browsers
// reject module workers. Bundle the lazy dictionaries into the same Blob.
const result = await build({
  configFile: false,
  mode: 'standalone',
  publicDir: false,
  plugins: [react()],
  resolve: { alias: { './worker.ts?worker': './worker.ts?worker&inline' } },
  define: { 'import.meta.env.VITE_LOGO_URL': JSON.stringify(logo) },
  worker: { format: 'iife', rolldownOptions: { output: { codeSplitting: false } } },
  build: {
    write: false,
    cssCodeSplit: false,
    assetsInlineLimit: () => true,
    rolldownOptions: { input: 'src/main.tsx', output: { codeSplitting: false } },
  },
})
assert('output' in result)
const js = result.output.find((file) => file.type === 'chunk')
const css = result.output.find((file) => file.type === 'asset' && file.fileName.endsWith('.css'))
assert(js && css?.type === 'asset' && result.output.length === 2, 'Unexpected external assets')
assert(
  js.code.includes(logo) && !js.imports.length && !js.dynamicImports.length,
  'Incomplete standalone bundle',
)

// Vocabularies can contain literal HTML tokens. Base64 keeps them intact
// and prevents them from terminating or escaping the surrounding script.
const script = 'data:text/javascript;base64,' + Buffer.from(js.code).toString('base64')
const style = 'data:text/css;base64,' + Buffer.from(css.source).toString('base64')
const licenses = notices.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
assert(template.includes('href="./logo.svg"') && template.includes('src="/src/main.tsx"'))
const html = template
  .replace('href="./logo.svg"', `href="${logo}"`)
  .replace(/<link rel="manifest"[^>]*>/, `<link rel="stylesheet" href="${style}">`)
  .replace('src="/src/main.tsx"', `src="${script}"`)
  .replace(
    '</body>',
    () => `<template id="third-party-notices"><pre>${licenses}</pre></template>\n</body>`,
  )
assert(html.includes(style) && html.includes(licenses), 'Missing inline stylesheet or license notices')

await mkdir('standalone', { recursive: true })
await writeFile('standalone/TokenScope.html', html)
console.log(`standalone/TokenScope.html · ${(Buffer.byteLength(html) / 1e6).toFixed(2)} MB`)
