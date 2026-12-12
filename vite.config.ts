import { defineConfig } from 'vite'
import { signalling } from './server/signalling.ts'

export default defineConfig({
  plugins: [signalling()],
  build: {
    rolldownOptions: {
      output: {
        // A gameplay change should not invalidate the cached renderer or GLB decoders.
        codeSplitting: {
          groups: [
            { name: 'three-core', test: /\/three\/build\/three\.core\.js$/ },
            { name: 'three-webgl', test: /\/three\/build\/three\.module\.js$/ },
            { name: 'three-loaders', test: /\/three\/examples\// },
          ],
        },
      },
    },
  },
})
