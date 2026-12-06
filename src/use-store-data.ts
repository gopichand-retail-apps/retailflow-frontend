import { useEffect, useState } from 'react'
import { api, type DemoUser, type Overview, type Product, type SaleSummary } from './api'
import { useContent } from './content-context'
import { EMPTY_OVERVIEW } from './domain/overview'
import { errorMessage } from './error-message'

export function useStoreData(user: DemoUser | null, notifyError: (message: string) => void) {
  const { model, t } = useContent()
  const [products, setProducts] = useState<Product[]>([])
  const [sales, setSales] = useState<SaleSummary[]>([])
  const [overview, setOverview] = useState<Overview>(EMPTY_OVERVIEW)
  const [taxBasisPoints, setTaxBasisPoints] = useState(825)
  const [dataLoading, setDataLoading] = useState(false)
  const [refreshVersion, setRefreshVersion] = useState(0)

  useEffect(() => {
    if (!user) return
    let active = true
    setDataLoading(true)
    Promise.all([api.products(), api.sales(), api.overview(), api.settings()])
      .then(([productResult, saleResult, overviewResult, settingsResult]) => {
        if (!active) return
        setProducts(productResult.products)
        setSales(saleResult.sales)
        setOverview(overviewResult)
        setTaxBasisPoints(settingsResult.settings.demoTaxBasisPoints)
      })
      .catch((error: unknown) => {
        if (active) notifyError(errorMessage(error, t, model.messages))
      })
      .finally(() => {
        if (active) setDataLoading(false)
      })
    return () => {
      active = false
    }
  }, [model.messages, notifyError, refreshVersion, t, user])

  return {
    products,
    sales,
    overview,
    taxBasisPoints,
    dataLoading,
    setSales,
    setOverview,
    setTaxBasisPoints,
    refresh: () => setRefreshVersion((version) => version + 1),
  }
}
