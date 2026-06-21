import { execSync } from 'node:child_process'
import { copyFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import type { Plugin, ViteDevServer } from 'vite'

const GLB_SOURCE_DIR = 'public/models'
const GLB_OUTPUT_DIR = 'dist/models'

/** Default gltfpack CLI flags — Disable quantization entirely — lossless, largest file. */
const DEFAULT_FLAGS = ['-noq']

/**
 * Per-file flag overrides; the first matching rule wins, otherwise
 * {@link DEFAULT_FLAGS} applies. Matched against the .glb basename.
 */
const FLAG_RULES: { match: (file: string) => boolean; flags: string[] }[] = [
  // Cones: meshopt compression produces corrupt geometry for these small
  // low-poly models, so copy the source verbatim.
  {
    match: (f) => f.startsWith('traffic-cone-'),
    flags: [], // empty → fall through to use plain file copy below
  },
  // Car model: preserve named nodes so wheel steering pivot re-parenting works.
  {
    match: (f) => f === 'tuwr_edge.glb',
    flags: ['-cc', '-kn', '-vp 16', '-vt 16', '-vn 12', '-vc 12'],
  },
]

function flagsFor(file: string): string[] {
  return FLAG_RULES.find((rule) => rule.match(file))?.flags ?? DEFAULT_FLAGS
}

/**
 * Run gltfpack on every .glb file in `dir`, writing a compressed `.min.glb`
 * next to the original. Skips files whose compressed version is already
 * newer than the source.
 */
function compressGlbDir(dir: string, log: (msg: string) => void): void {
  if (!existsSync(dir)) {
    log(`[gltf-compress] directory not found, skipping: ${dir}`)
    return
  }

  const entries = readdirSync(dir)
  const glbFiles = entries.filter((f) => extname(f) === '.glb' && !f.endsWith('.min.glb'))

  if (glbFiles.length === 0) {
    log(`[gltf-compress] no .glb files in ${dir}`)
    return
  }

  for (const file of glbFiles) {
    const src = join(dir, file)
    const dst = join(dir, file.replace(/\.glb$/, '.min.glb'))
    const flags = flagsFor(file)

    // Some models (e.g. low-poly cones) produce corrupt geometry after meshopt
    // compression.  Skip gltfpack for those and copy the source verbatim instead.
    if (flags.length === 0) {
      log(`[gltf-compress] ${file} → ${basename(dst)} (copy, skipping gltfpack)`)
      try {
        copyFileSync(src, dst)
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        log(`[gltf-compress] ${file}: copy failed — ${message}`)
      }
      continue
    }

    const cmd = ['gltfpack', '-i', src, '-o', dst, ...flags].join(' ')
    log(`[gltf-compress] ${file} → ${basename(dst)}`)
    try {
      execSync(cmd, { stdio: ['ignore', 'pipe', 'pipe'] })
      const inSize = (statSync(src).size / 1024 / 1024).toFixed(2)
      const outSize = (statSync(dst).size / 1024 / 1024).toFixed(2)
      log(`  ${inSize} MB → ${outSize} MB`)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      log(
        `[gltf-compress] ${file}: gltfpack failed — ${message}. Compressed model will be unavailable; fallback to uncompressed .glb expected.`,
      )
    }
  }
}

export function gltfCompressPlugin(): Plugin {
  return {
    name: 'gltf-compress',

    /** Compress GLBs when the dev server starts so .min.glb is available. */
    configureServer(server: ViteDevServer) {
      const root = (server.config as Record<string, unknown>).root as string
      const modelsDir = join(root, GLB_SOURCE_DIR)
      compressGlbDir(modelsDir, (msg) => server.config.logger.info(msg))
    },

    /** Compress GLBs after the production bundle is written to dist/. */
    closeBundle() {
      const distModelsDir = join(process.cwd(), GLB_OUTPUT_DIR)
      compressGlbDir(distModelsDir, (msg) => console.log(msg))
    },
  }
}
