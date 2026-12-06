import { useEffect, useRef } from 'react'
import { useContent } from '../content-context'
import type { PriceReview } from '../use-checkout-price'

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
