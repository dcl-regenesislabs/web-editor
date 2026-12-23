import { defineConfig } from 'vitest/config'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))

// Unit tests for the pure logic in the scene package (transform math, save diff,
// authored-scope predicates). These import @dcl/sdk/math + @dcl/sdk/ecs, which
// resolve under Vite the same way the UI build resolves them — no engine/runtime
// needed because the tested functions never call ~system ops. Run with `npm test`.
export default defineConfig({
  resolve: {
    alias: {
      '~system/Runtime': path.resolve(here, 'packages/ui/src/engine/system-stub.ts'),
      // same @scene seam the ui build uses (packages/ui/vite.config.ts)
      '@scene': path.resolve(here, 'packages/scene/src'),
      // the web target's own alias for the ui sources (packages/web/vite.config.ts)
      '@ui': path.resolve(here, 'packages/ui/src'),
      // the alias prefab scripts import the runtime through — mirrors
      // packages/kit/prefabs/tsconfig.json so a suite that loads a prefab
      // script resolves it to the same master module the suite imports directly
      '~runtime': path.resolve(here, 'packages/kit/runtime-modules')
    }
  },
  test: {
    environment: 'node',
    // scripts/ holds repo-level guard tests (file-size gate) next to the
    // config they check
    include: ['packages/**/src/**/*.test.ts', 'packages/web/validate/*.test.ts', 'scripts/*.test.mjs'],
    // the scene build (sdk-commands) and engine assets are not test inputs.
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      '**/bin/**'
    ]
  }
})
