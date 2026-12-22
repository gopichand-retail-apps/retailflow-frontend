import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'

const moduleId = 'virtual:retailflow-content'
const resolvedId = `\0${moduleId}`
const modelPath = fileURLToPath(new URL('./public/retailflow-model.json', import.meta.url))

export function bundleRetailFlowContent(): Plugin {
  return {
    name: 'retailflow-content',
    resolveId(id) {
      return id === moduleId ? resolvedId : null
    },
    async load(id) {
      if (id !== resolvedId) return null
      this.addWatchFile(modelPath)
      const model: unknown = JSON.parse(await readFile(modelPath, 'utf8'))
      return `export default ${JSON.stringify(model)}`
    },
  }
}
