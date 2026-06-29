import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

// Vitest lives in the `frontend/` package (where the dependencies and the code
// under test are), but the tests themselves live in the repo-root `tests/`
// tree, mirroring the application's panels. The `@` alias lets those tests
// import production code as `@/components/...` regardless of how deep they sit.
export default defineConfig({
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
      // Component tests live outside this Vite root, so under the jsdom (web)
      // transform pipeline their own direct imports can't be resolved from the
      // tests/ directory. Pin the entry points the test files import directly to
      // the frontend's node_modules; everything those packages pull in (react,
      // react-dom, @mui, …) then resolves locally from inside node_modules, and
      // the component under test is loaded via the `@` alias (already inside
      // this root).
      'react/jsx-dev-runtime': resolve(__dirname, 'node_modules/react/jsx-dev-runtime.js'),
      'react/jsx-runtime': resolve(__dirname, 'node_modules/react/jsx-runtime.js'),
      '@testing-library/react': resolve(__dirname, 'node_modules/@testing-library/react'),
      '@testing-library/user-event': resolve(__dirname, 'node_modules/@testing-library/user-event'),
      // zenoh-ts ships wasm-bindgen WASM binaries that require a browser bundler to
      // initialise. Unit tests never invoke zenoh network calls, so redirect the
      // package to a lightweight stub that satisfies type-level imports only.
      '@eclipse-zenoh/zenoh-ts': resolve(__dirname, './__mocks__/zenoh-ts.ts'),
    },
  },
  // The tests live in the repo-root `tests/` tree, outside this Vite root
  // (`frontend/`). Allow Vite to serve those files (JSX transform is handled by
  // Vitest's built-in oxc transformer).
  server: {
    fs: {
      allow: [resolve(__dirname, '..')],
    },
  },
  test: {
    // vmForks uses worker threads (not child processes), which start fast enough
    // in WSL-on-Windows-filesystem to avoid the per-file jsdom startup timeout.
    pool: 'vmForks',
    // Default to `node` for fast pure-logic tests. Component tests opt into a DOM
    // per-file with a `// @vitest-environment jsdom` pragma at the top.
    environment: 'node',
    include: ['../tests/frontend/**/*.test.{ts,tsx}'],
    setupFiles: ['./vitest.setup.ts'],
    globals: true,
    coverage: {
      provider: 'v8',
      reportsDirectory: '../tests/coverage',
      reporter: ['text', 'html'],
      // Measure the application source, not the tests or generated/asset glue.
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.d.ts',
        'src/main.tsx',
        'src/theme.ts',
        'src/i18n/**',
        'src/generated/**',
        'src/**/*.module.css',
        'src/components/telemetry-view/rerun/wasm/**',
        'src/workers/**',
      ],
    },
  },
})
