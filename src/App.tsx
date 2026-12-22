import { useEffect, useState } from 'react'
import { LoaderCircle, Boxes, Receipt, Settings, ShoppingBag } from 'lucide-react'
import { api, type CheckoutRequest, type DemoRole, type Product, type ReturnRequest, type SaleDetail } from './api'
import { useContent } from './content-context'
import { dataString, dataStringAt } from './content-utils'
import { StoreFooter, StoreHeader } from './components/AppChrome'
import { LoginScreen } from './components/LoginScreen'
import { formatStoreDate } from './date-utils'
import {
  DialogLayer,
  UnsavedCheckout,
  NoticeBanner,
  PendingBanner,
  SidebarNavigation,
  WorkspacePage,
  type ViewId,
} from './components/Workspace'
import { ReviewDraftsPanel } from './components/ReviewDrafts'
import { calculateCartTotals, formatMoney, type CartEntry } from './domain/money'
import { errorMessage } from './error-message'
import { useDemoSession } from './use-demo-session'
import { useCheckoutPrice } from './use-checkout-price'
import { useStoreData } from './use-store-data'
import type { PendingCheckout } from './domain/pending-queue'
import { useDraftQueue } from './use-draft-queue'
import { useWriteIntent } from './use-write-intent'
import { isMock } from './config'
import './App.css'

export default function App() {
  const { model, t } = useContent()
  const dataMode = isMock ? 'mock' : 'live'
  const { user, setUser, sessionLoading, roles, rolesLoading, rolesError } = useDemoSession(model, t)
  const [selectedSale, setSelectedSale] = useState<SaleDetail | null>(null)
  const [receipt, setReceipt] = useState<SaleDetail | null>(null)
  const [view, setView] = useState<ViewId>('checkout')
  const [basket, setBasket] = useState<Record<string, number>>({})
  const [discountBasisPoints, setDiscountBasisPoints] = useState(0)
  const storeName = dataString(model, 'store.name')
  const [busy, setBusy] = useState(false)
  const [unsaved, setUnsaved] = useState<Omit<PendingCheckout, 'owner'> | null>(null)
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [checkoutError, setCheckoutError] = useState<string | null>(null)
  const [returningSale, setReturningSale] = useState<SaleDetail | null>(null)
  const [returnError, setReturnError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [online, setOnline] = useState(navigator.onLine)
  const { products, sales, overview, taxBasisPoints, dataLoading, setSales, setOverview, setTaxBasisPoints, refresh } =
    useStoreData(user, setNotice)
  const checkoutIntent = useWriteIntent()
  const returnIntent = useWriteIntent()
  const discardCheckoutIntent = checkoutIntent.discard
  const drafts = useDraftQueue(user, online, {
    onSynced: (sale) => {
      setNotice(t('notice.offlineSynced', { receipt: sale.receiptNumber }))
      setSales((current) => [sale, ...current.filter((entry) => entry.id !== sale.id)])
      refresh()
    },
    onSyncFailed: (error) => setNotice(t('notice.offlineReview', { message: errorMessage(error, t, model.messages) })),
    onSaveFailed: () => setNotice(t('notice.offlineQueueSave')),
  })

  useEffect(() => {
    document.documentElement.dataset.mode = dataMode
    return () => {
      delete document.documentElement.dataset.mode
    }
  }, [dataMode])

  const cartEntries: CartEntry[] = products.flatMap((product) => {
    const quantity = basket[product.id] ?? 0
    return quantity > 0 ? [{ product, quantity }] : []
  })
  const totals = calculateCartTotals(cartEntries, discountBasisPoints, taxBasisPoints)
  const basketCount = cartEntries.reduce((sum, entry) => sum + entry.quantity, 0)
  const basketFingerprint = JSON.stringify([
    cartEntries.map(({ product, quantity }) => [product.id, quantity]),
    discountBasisPoints,
  ])
  const checkoutPrice = useCheckoutPrice({
    basketFingerprint,
    entries: cartEntries,
    discountBasisPoints,
    taxBasisPoints,
    totalMinor: totals.totalMinor,
  })

  // A changed basket is a new intent: drop any unconfirmed checkout key and its awaiting state.
  useEffect(() => discardCheckoutIntent(), [basketFingerprint, discardCheckoutIntent])

  useEffect(() => {
    const updateOnline = () => setOnline(navigator.onLine)
    window.addEventListener('online', updateOnline)
    window.addEventListener('offline', updateOnline)
    return () => {
      window.removeEventListener('online', updateOnline)
      window.removeEventListener('offline', updateOnline)
    }
  }, [])

  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => setNotice(null), 5200)
    return () => window.clearTimeout(timeout)
  }, [notice])

  async function login(role: DemoRole): Promise<void> {
    const result = await api.login(role)
    setUser(result.user)
    setView('checkout')
  }

  async function logout(): Promise<void> {
    try {
      await api.logout()
    } finally {
      resetCheckout()
      returnIntent.discard()
      setUser(null)
      setSelectedSale(null)
      setView('checkout')
    }
  }

  function addProduct(product: Product): void {
    checkoutPrice.clear()
    setBasket((current) => ({
      ...current,
      [product.id]: Math.min(product.stockQuantity, (current[product.id] ?? 0) + 1),
    }))
  }

  function scanProduct(value: string): void {
    const normalized = value.toLowerCase()
    const product = products.find((candidate) => {
      return candidate.barcode.toLowerCase() === normalized || candidate.sku.toLowerCase() === normalized
    })
    if (!product) {
      setNotice(t('notice.productNotFound'))
      return
    }
    addProduct(product)
    setNotice(
      t('notice.productAdded', {
        name: dataStringAt(model, 'productLabels', product.sku, 'name'),
      }),
    )
  }

  function changeQuantity(productId: string, quantity: number): void {
    checkoutPrice.clear()
    setBasket((current) => {
      const next = { ...current }
      if (quantity <= 0) delete next[productId]
      else next[productId] = quantity
      return next
    })
  }

  function resetCheckout() {
    setUnsaved(null)
    checkoutIntent.discard()
    checkoutPrice.clear()
    setBasket({})
    setDiscountBasisPoints(0)
    setCheckoutOpen(false)
  }

  function saveCashDraft(draft: Omit<PendingCheckout, 'owner'>) {
    if (!drafts.save(draft)) {
      if (unsaved) setCheckoutError(t('notice.offlineQueueSave'))
      setUnsaved(draft)
      return
    }
    resetCheckout()
    setNotice(t('notice.pendingDraft'))
  }

  async function completeCheckout(tenders: CheckoutRequest['tenders']): Promise<void> {
    if (!user || checkoutPrice.review || busy) return
    setBusy(true)
    setCheckoutError(null)
    const draft = unsaved ?? checkoutPrice.prepareSale(tenders, checkoutIntent.keyFor)
    const cashTender = draft.payload.tenders.every((tender) => tender.kind === 'cash')
    try {
      if (!navigator.onLine && cashTender) {
        throw new TypeError('NETWORK_UNAVAILABLE')
      }
      const result = await api.createSale(draft.payload, draft.idempotencyKey)
      resetCheckout()
      setSales((current) => [result.sale, ...current.filter((sale) => sale.id !== result.sale.id)])
      setOverview((current) => ({
        ...current,
        salesToday: current.salesToday + 1,
        grossMinor: current.grossMinor + result.sale.totalMinor,
      }))
      setSelectedSale(result.sale)
      setView('sales')
      setNotice(result.duplicate ? t('notice.duplicateSale') : t('notice.saleRecorded'))
      if (!result.duplicate) setReceipt(result.sale)
      refresh()
    } catch (error) {
      if (checkoutPrice.reviewConflict(error)) {
        // A rejected price cannot post. Require explicit review before starting a revised sale.
        setUnsaved(null)
        checkoutIntent.failed(error)
      } else if (cashTender && (!navigator.onLine || error instanceof TypeError)) {
        saveCashDraft(draft)
      } else {
        checkoutIntent.failed(error)
        setCheckoutError(errorMessage(error, t, model.messages))
      }
    } finally {
      setBusy(false)
    }
  }

  async function openSale(saleId: string): Promise<void> {
    try {
      const result = await api.sale(saleId)
      setSelectedSale(result.sale)
    } catch (error) {
      setNotice(errorMessage(error, t, model.messages))
    }
  }

  async function recordReturn(items: ReturnRequest['items'], reason: ReturnRequest['reason']): Promise<void> {
    if (!returningSale) return
    const saleId = returningSale.id
    setBusy(true)
    setReturnError(null)
    const request = { items, reason }
    const idempotencyKey = returnIntent.keyFor(JSON.stringify([saleId, request]))
    try {
      const result = await api.returnSale(saleId, request, idempotencyKey)
      returnIntent.discard()
      setReturningSale(null)
      setNotice(
        t('notice.refundRecorded', {
          amount: formatMoney(result.return.refundMinor, model.locale, dataString(model, 'currency.code')),
        }),
      )
      refresh()
      // The return is confirmed. A failed refresh must not invite a second return from stale data.
      const refreshed = await api.sale(saleId).catch(() => null)
      setSelectedSale(refreshed?.sale ?? null)
    } catch (error) {
      returnIntent.failed(error)
      setReturnError(errorMessage(error, t, model.messages))
    } finally {
      setBusy(false)
    }
  }

  async function adjustStock(productId: string, quantityDelta: number, reason: string): Promise<void> {
    try {
      await api.adjustStock(productId, { quantityDelta, reason })
      refresh()
      setNotice(t('notice.inventoryAdjusted'))
    } catch (error) {
      setNotice(errorMessage(error, t, model.messages))
    }
  }

  async function saveDemoRate(demoTaxBasisPoints: number): Promise<void> {
    setBusy(true)
    try {
      const result = await api.updateSettings(demoTaxBasisPoints)
      setTaxBasisPoints(result.settings.demoTaxBasisPoints)
      setNotice(t('notice.taxUpdated'))
    } catch (error) {
      setNotice(errorMessage(error, t, model.messages))
    } finally {
      setBusy(false)
    }
  }

  function setAsideDrafts(): void {
    if (!window.confirm(t('confirm.setAsideDrafts'))) return
    setNotice(t(drafts.setAside() ? 'notice.draftsSetAside' : 'notice.offlineQueueSave'))
  }

  function closeReturn(): void {
    returnIntent.discard()
    setReturningSale(null)
  }

  if (sessionLoading)
    return (
      <main className="loading-screen">
        <LoaderCircle className="spin" size={27} />
        <span>{t('loading.openStore')}</span>
      </main>
    )
  if (!user) {
    return <LoginScreen onLogin={login} roles={roles} rolesLoading={rolesLoading} rolesError={rolesError} />
  }

  const today = formatStoreDate(model.locale)
  const navItems: Array<{ id: ViewId; label: string; icon: typeof ShoppingBag; count?: number }> = [
    { id: 'checkout', label: t('navigation.checkout'), icon: ShoppingBag, count: basketCount || undefined },
    { id: 'sales', label: t('navigation.sales'), icon: Receipt },
    { id: 'inventory', label: t('navigation.inventory'), icon: Boxes, count: overview.lowStockCount || undefined },
    { id: 'settings', label: t('navigation.settings'), icon: Settings },
  ]

  const activeLabel = navItems.find((item) => item.id === view)?.label ?? t('navigation.checkout')

  return (
    <div className="retail-shell" data-mode={dataMode}>
      <SidebarNavigation user={user} view={view} items={navItems} onChange={setView} onLogout={() => void logout()} />
      <main className="main-panel">
        <StoreHeader
          activeLabel={activeLabel}
          today={today}
          online={online}
          onHelp={() => setNotice(t('help.description'))}
        />
        <NoticeBanner message={notice ?? ''} onDismiss={() => setNotice(null)} />
        <PendingBanner
          count={drafts.mine.length}
          online={online}
          syncing={drafts.syncing}
          onRetry={drafts.retry}
          onSetAside={setAsideDrafts}
        />
        <ReviewDraftsPanel drafts={drafts.review} />
        <WorkspacePage
          view={view}
          overview={overview}
          dataLoading={dataLoading}
          products={products}
          entries={cartEntries}
          totals={totals}
          sales={sales}
          selectedSale={selectedSale}
          user={user}
          storeName={storeName}
          taxBasisPoints={taxBasisPoints}
          discountBasisPoints={discountBasisPoints}
          busy={busy}
          onAdd={addProduct}
          onScan={scanProduct}
          onQuantityChange={changeQuantity}
          onDiscountChange={(discount) => {
            checkoutPrice.clear()
            setDiscountBasisPoints(discount)
          }}
          onCheckout={() => {
            setCheckoutError(null)
            setCheckoutOpen(true)
          }}
          onSaleSelect={(saleId) => void openSale(saleId)}
          onReturn={(sale) => {
            setReturnError(null)
            setReturningSale(sale)
          }}
          onAdjustStock={(id, delta, reason) => void adjustStock(id, delta, reason)}
          onSaveRate={(rate) => void saveDemoRate(rate)}
        />
        <StoreFooter />
      </main>
      {unsaved && (
        <UnsavedCheckout
          busy={busy}
          error={checkoutError}
          onSave={() => saveCashDraft(unsaved)}
          onRetry={() => void completeCheckout(unsaved.payload.tenders)}
        />
      )}
      <DialogLayer
        checkoutOpen={checkoutOpen && !unsaved}
        checkoutError={checkoutError}
        checkoutAwaiting={checkoutIntent.awaiting}
        returnAwaiting={returnIntent.awaiting}
        busy={busy}
        online={online}
        totalMinor={checkoutPrice.displayedTotalMinor}
        checkoutReview={checkoutPrice.review}
        onAcceptCheckoutPrice={checkoutPrice.accept}
        receipt={receipt}
        returningSale={returningSale}
        returnError={returnError}
        onCloseCheckout={() => {
          if (busy) return
          if (checkoutPrice.review) checkoutPrice.clear()
          setCheckoutOpen(false)
        }}
        onCheckout={(tenders) => void completeCheckout(tenders)}
        onCloseReceipt={() => setReceipt(null)}
        onCloseReturn={closeReturn}
        onReturn={(items, reason) => void recordReturn(items, reason)}
      />
    </div>
  )
}
