import { useEffect, useRef } from 'react'
import type { CheckoutQuote } from '../api'
import { useContent } from '../content-context'

export type PriceReview = {
  previousTotal: number
  quote: CheckoutQuote
  lines: Array<{ productId: string; name: string; previousTotal: number; changed: boolean }>
}

export function CheckoutPriceReview({
  review,
  formatMoney,
}: {
  review: PriceReview
  formatMoney: (amountMinor: number) => string
}) {
  const { t } = useContent()
  const firstLine = useRef<HTMLLIElement>(null)
  const firstChanged = review.lines.findIndex(({ changed }) => changed)
  useEffect(() => {
    firstLine.current?.focus()
  }, [review])

  return (
    <div className="quote-review">
      <p role="status">{t('checkout.priceChanged')}</p>
      <ul>
        {review.lines.map((line, index) => (
          <li key={line.productId} tabIndex={-1} ref={index === Math.max(firstChanged, 0) ? firstLine : undefined}>
            {t('checkout.priceReviewLine', {
              name: line.name,
              quantity: review.quote.lines[index].quantity,
              previous: formatMoney(line.previousTotal),
              revised: formatMoney(review.quote.lines[index].totalMinor),
            })}
          </li>
        ))}
      </ul>
      <dl>
        <div>
          <dt>{t('checkout.previousTotal')}</dt>
          <dd>{formatMoney(review.previousTotal)}</dd>
        </div>
        <div>
          <dt>{t('checkout.amountDue')}</dt>
          <dd>{formatMoney(review.quote.totalMinor)}</dd>
        </div>
      </dl>
    </div>
  )
}
