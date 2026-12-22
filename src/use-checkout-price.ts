import { useState } from 'react'
import { CheckoutPriceChanged, type CheckoutQuote, type CheckoutRequest } from './api'
import { useContent } from './content-context'
import { dataStringAt } from './content-utils'
import { calculateCartTotals, type CartEntry } from './domain/money'

export type PriceReview = {
  previousTotal: number
  quote: CheckoutQuote
  lines: Array<{ productId: string; name: string; previousTotal: number; changed: boolean }>
}

export function useCheckoutPrice(input: {
  basketFingerprint: string
  entries: CartEntry[]
  discountBasisPoints: number
  taxBasisPoints: number
  totalMinor: number
}) {
  const { basketFingerprint, entries, discountBasisPoints, taxBasisPoints, totalMinor } = input
  const { model } = useContent()
  const [price, setPrice] = useState<{ basket: string; review: PriceReview; accepted: boolean } | null>(null)
  const current = price?.basket === basketFingerprint ? price : null
  const acceptedQuote = current?.accepted ? current.review.quote : null
  const displayedTotalMinor = acceptedQuote?.totalMinor ?? totalMinor
  const review = current?.accepted === false ? current.review : null

  function reviewConflict(error: unknown): boolean {
    if (!(error instanceof CheckoutPriceChanged)) return false
    const { quote } = error
    if (
      quote.lines.length !== entries.length ||
      quote.lines.some((line, index) => line.quantity !== entries[index].quantity)
    ) {
      return false
    }
    const lines = entries.map((entry, index) => {
      const previous = acceptedQuote?.lines[index] ?? calculateCartTotals([entry], discountBasisPoints, taxBasisPoints)
      const previousUnitPrice = acceptedQuote?.lines[index].unitPriceMinor ?? entry.product.unitPriceMinor
      const revised = quote.lines[index]
      return {
        productId: entry.product.id,
        name: dataStringAt(model, 'productLabels', entry.product.sku, 'name'),
        previousTotal: previous.totalMinor,
        changed: previousUnitPrice !== revised.unitPriceMinor || previous.totalMinor !== revised.totalMinor,
      }
    })
    setPrice({
      basket: basketFingerprint,
      review: { previousTotal: displayedTotalMinor, quote, lines },
      accepted: false,
    })
    return true
  }

  return {
    displayedTotalMinor,
    prepareSale(tenders: CheckoutRequest['tenders'], keyFor: (fingerprint: string) => string) {
      const payload: CheckoutRequest = {
        items: entries.map(({ product, quantity }) => ({ productId: product.id, quantity })),
        discountBasisPoints,
        quotedTotalMinor: displayedTotalMinor,
        tenders,
      }
      return { payload, idempotencyKey: keyFor(JSON.stringify(payload)), createdAt: new Date().toISOString() }
    },
    review,
    reviewConflict,
    accept: () => setPrice((previous) => previous && { ...previous, accepted: true }),
    clear: () => setPrice(null),
  }
}
