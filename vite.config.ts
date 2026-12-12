import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import offline from './build/offline.ts'
export default defineConfig({
  plugins: [react(), offline()],
  base: './',
  worker: { format: 'es' },
})
