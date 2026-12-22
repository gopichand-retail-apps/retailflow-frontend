import { useEffect, useMemo, useState, type ReactNode } from 'react'
import bundledJson from 'virtual:retailflow-content'
import { ContentContext } from './content-context'
import type { ContentContextValue } from './content-context'
import { contentModelSchema, type ContentModel } from './content-schema'

type ContentProviderProps = { appId: string; modelUrl: string; children: ReactNode }

function containsModelData(value: unknown, expected: unknown): boolean {
  if (typeof expected === 'string') return typeof value === 'string'
  if (!expected || typeof expected !== 'object' || !value || typeof value !== 'object') return false
  return Object.entries(expected).every(
    ([key, field]) => Object.hasOwn(value, key) && containsModelData((value as Record<string, unknown>)[key], field),
  )
}

function readModel(payload: unknown, appId: string): ContentModel {
  const model = contentModelSchema.parse(payload)
  if (
    model.appId !== appId ||
    !containsModelData(model.data, bundledJson.data) ||
    !Object.keys(bundledJson.messages).every((key) => model.messages[key]?.trim())
  ) {
    throw new Error('CONTENT_MODEL_INVALID')
  }
  return model
}

const bundledModel = readModel(bundledJson, bundledJson.appId)

function applyMetadata(model: ContentModel): void {
  document.documentElement.lang = model.locale
  document.title = model.messages['meta.title']
  let description = document.querySelector<HTMLMetaElement>('meta[name="description"]')
  if (!description) {
    description = document.createElement('meta')
    description.name = 'description'
    document.head.append(description)
  }
  description.content = model.messages['meta.description']
}

export function ContentProvider({ appId, modelUrl, children }: ContentProviderProps) {
  const [model, setModel] = useState<ContentModel | null>(null)
  const [retryNumber, setRetryNumber] = useState(0)
  const [retrying, setRetrying] = useState(false)

  useEffect(() => {
    const controller = new AbortController()

    void fetch(modelUrl, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('CONTENT_MODEL_REQUEST_FAILED')
        return readModel(await response.json(), appId)
      })
      .catch(() => bundledModel)
      .then((contentModel) => {
        if (controller.signal.aborted) return
        applyMetadata(contentModel)
        setModel(contentModel)
        setRetrying(false)
      })

    return () => controller.abort()
  }, [appId, modelUrl, retryNumber])

  const value = useMemo<ContentContextValue | null>(() => {
    if (!model) return null
    return {
      model,
      t: (key, values = {}) => {
        const template = model.messages[key]
        if (template === undefined) throw new Error(`CONTENT_KEY_MISSING:${key}`)
        return template.replace(/\{\{([A-Za-z0-9_]+)\}\}/g, (_match, name: string) => {
          const replacement = values[name]
          if (replacement === undefined) throw new Error(`CONTENT_VALUE_MISSING:${name}`)
          return String(replacement)
        })
      },
    }
  }, [model])

  if (!value) {
    return (
      <main className="content-model-state" role="status" aria-busy="true">
        <span className="content-model-spinner" aria-hidden="true" />
      </main>
    )
  }

  return (
    <ContentContext.Provider value={value}>
      {value.model === bundledModel && (
        <aside className="content-model-notice">
          <p role="status">{value.t('content.fallback')}</p>
          <button
            className="secondary-button"
            type="button"
            disabled={retrying}
            onClick={() => {
              setRetrying(true)
              setRetryNumber((current) => current + 1)
            }}
          >
            {value.t(retrying ? 'content.retrying' : 'content.retry')}
          </button>
        </aside>
      )}
      {children}
    </ContentContext.Provider>
  )
}
