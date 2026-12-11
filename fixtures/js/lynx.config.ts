import { pluginReactLynx } from '@lynx-js/react-rsbuild-plugin'
import { defineConfig } from '@lynx-js/rspeedy'

export default defineConfig({
    source: { entry: { 'deep-links': './index.tsx' } },
    output: { filename: { bundle: '[name].lynx.bundle' } },
    plugins: [pluginReactLynx()],
})
