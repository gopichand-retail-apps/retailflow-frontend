import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { bundleRetailFlowContent } from './content-model-plugin.ts'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), bundleRetailFlowContent()],
})
