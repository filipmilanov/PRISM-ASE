import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import wasm from 'vite-plugin-wasm'
import { gltfCompressPlugin } from './vite-plugin-gltf-compress'

const PROTOCOL_SOURCE = resolve(__dirname, '../ros2-dv-stack/contracts/protocol.json')

function protocolPlugin(): Plugin {
  return {
    name: 'protocol-contract',
    configureServer(server) {
      server.middlewares.use('/contracts/protocol.json', (_req, res) => {
        const json = readFileSync(PROTOCOL_SOURCE, 'utf-8')
        res.setHeader('Content-Type', 'application/json')
        res.end(json)
      })
    },
    configurePreviewServer(server) {
      server.middlewares.use('/contracts/protocol.json', (_req, res) => {
        const json = readFileSync(PROTOCOL_SOURCE, 'utf-8')
        res.setHeader('Content-Type', 'application/json')
        res.end(json)
      })
    },
    generateBundle() {
      const json = readFileSync(PROTOCOL_SOURCE, 'utf-8')
      this.emitFile({
        type: 'asset',
        fileName: 'contracts/protocol.json',
        source: json,
      })
    },
  }
}

function suppressSourcemapWarningsPlugin(): Plugin {
  return {
    name: 'suppress-sourcemap-warnings',
    configResolved(config) {
      const origWarn = config.logger.warn
      config.logger.warn = (msg, options) => {
        if (
          typeof msg === 'string' &&
          msg.includes('Sourcemap for') &&
          msg.includes('points to missing source files')
        ) {
          return
        }
        origWarn(msg, options)
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  server: {
    host: '0.0.0.0',
  },
  plugins: [
    wasm(),
    react(),
    protocolPlugin(),
    suppressSourcemapWarningsPlugin(),
    gltfCompressPlugin(),
  ],
  optimizeDeps: {
    exclude: ['@eclipse-zenoh/zenoh-ts'], // Browser-only with WASM
    include: ['channel-ts'],
  },
  build: {
    target: 'esnext',
  },
})
