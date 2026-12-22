import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { vi } from 'vitest'
import { ContentProvider } from './content'

const contentModel = JSON.parse(readFileSync(resolve('public/retailflow-model.json'), 'utf8')) as unknown

export function stubRetailContentModel(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => contentModel,
    }),
  )
}

export function stubNativeDialogs(): void {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.setAttribute('open', '')
    },
  })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.removeAttribute('open')
      this.dispatchEvent(new Event('close'))
    },
  })
}

// `rerender(ui)` keeps the content provider mounted. The view under test mounts only after the content request
// resolves, which happens outside act(); a test that types into such a view must first call rerender() so React
// flushes the view's pending mount effects before the test interacts.
export function renderWithRetailContent(children: ReactNode) {
  const withContent = (ui: ReactNode) => (
    <ContentProvider appId="retailflow" modelUrl="/retailflow-model.json">
      {ui}
    </ContentProvider>
  )
  const view = render(withContent(children))
  return { ...view, rerender: (ui: ReactNode) => view.rerender(withContent(ui)) }
}
