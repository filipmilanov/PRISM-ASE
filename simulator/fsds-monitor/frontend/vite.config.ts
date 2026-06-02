import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import wasm from 'vite-plugin-wasm'

export default defineConfig({
  plugins: [wasm(), react()],
  optimizeDeps: {
    exclude: ['@eclipse-zenoh/zenoh-ts'],
  },
  build: {
    target: 'esnext',
  },
  resolve: {
    alias: {
      '@protocol': resolve(__dirname, '../../../../ros2-dv-stack/contracts/protocol.json'),
      '@shared/parameterCatalog': resolve(__dirname, '../../../../frontend/src/lib/parameterCatalog.ts'),
    },
  },
})
