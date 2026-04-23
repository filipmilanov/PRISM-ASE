import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import wasm from 'vite-plugin-wasm'

// https://vite.dev/config/
export default defineConfig({
  plugins: [wasm(), react()],
  optimizeDeps: {
    exclude: ['@eclipse-zenoh/zenoh-ts'], // Browser-only with WASM
    include: ['channel-ts'],
  },
  build: {
    target: 'esnext',
    rollupOptions: {
      onwarn(warning, warn) {
        if (
          warning.code === 'SOURCEMAP_ERROR' &&
          warning.message.includes('@eclipse-zenoh/zenoh-ts')
        ) {
          return
        }
        warn(warning)
      },
    },
  },
  worker: {
    format: 'es',
    plugins: () => [wasm()],
  },
})
