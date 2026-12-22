import { useEffect, useRef, useState } from 'react'
import { Check, CreditCard, X } from 'lucide-react'
import { useContent } from '../content-context'
import { dataString } from '../content-utils'
import { formatMoneyInput, parseMoneyInput } from '../domain/money.js'
import type { PriceReview } from '../use-checkout-price'
import { CheckoutPriceReview } from './CheckoutPriceReview'
import { useDialog } from './use-dialog'

type TenderKind = 'cash' | 'sandbox'

interface CheckoutDialogProps {
  totalMinor: number
  busy: boolean
  online: boolean
  error: string | null
  /** The server may have recorded this sale; the next submit confirms it with the same key. */
  awaiting?: boolean
  priceReview?: PriceReview | null
  onAcceptPrice?: () => void
  onClose: () => void
  onSubmit: (tenders: Array<{ kind: TenderKind; amountMinor: number }>) => void
}

function checkoutSubmitLabel(state: { busy: boolean; awaiting: boolean; online: boolean }): string {
  if (state.busy) return 'checkout.recording'
  if (state.awaiting) return 'checkout.confirmStatus'
  return state.online ? 'checkout.completeSale' : 'checkout.saveDraft'
}

function canConfirmTender(busy: boolean, firstMinor: number | null, remainingMinor: number, split: boolean): boolean {
  return !busy && firstMinor !== null && firstMinor >= 1 && remainingMinor >= (split ? 1 : 0)
}

export function CheckoutDialog(props: CheckoutDialogProps) {
  const { totalMinor, busy, online, error, awaiting = false, priceReview, onAcceptPrice, onClose, onSubmit } = props
  const { model, t } = useContent()
  const formatMoney = (amountMinor: number) =>
    new Intl.NumberFormat(model.locale, {
      style: 'currency',
      currency: dataString(model, 'currency.code'),
    }).format(amountMinor / 100)
  const dialogRef = useDialog()
  const [split, setSplit] = useState(false)
  const [firstKind, setFirstKind] = useState<TenderKind>('cash')
  const [secondKind, setSecondKind] = useState<TenderKind>('sandbox')
  const [firstAmount, setFirstAmount] = useState(formatMoneyInput(totalMinor))
  const submitRef = useRef<HTMLButtonElement>(null)
  const focusAfterAccept = useRef(false)
  const firstMinor = parseMoneyInput(firstAmount)
  const remainingMinor = firstMinor === null ? -1 : totalMinor - firstMinor
  const canSubmit = canConfirmTender(busy, firstMinor, remainingMinor, split)

  useEffect(
    () => setFirstAmount(formatMoneyInput(split ? Math.floor(totalMinor / 2) : totalMinor)),
    [split, totalMinor],
  )
  useEffect(() => {
    if (!priceReview && canSubmit && focusAfterAccept.current) {
      submitRef.current?.focus()
      focusAfterAccept.current = false
    }
  }, [canSubmit, priceReview])

  function submit(): void {
    if (firstMinor === null || firstMinor < 1 || remainingMinor < (split ? 1 : 0)) return

    const tenders = split
      ? [
          { kind: firstKind, amountMinor: firstMinor },
          { kind: secondKind, amountMinor: remainingMinor },
        ]
      : [{ kind: firstKind, amountMinor: totalMinor }]
    onSubmit(tenders)
  }

  return (
    <dialog
      className="modal checkout-modal"
      ref={dialogRef}
      aria-labelledby="tender-heading"
      onClose={onClose}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <div className="modal-heading">
        <div className="modal-icon">
          <CreditCard size={19} aria-hidden="true" />
        </div>
        <div>
          <div className="eyebrow">{t('checkout.eyebrow')}</div>
          <h2 id="tender-heading">{t('checkout.title')}</h2>
        </div>
        <button className="icon-button modal-close" type="button" aria-label={t('checkout.close')} onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      {priceReview ? (
        <CheckoutPriceReview review={priceReview} formatMoney={formatMoney} />
      ) : (
        <>
          <div className="tender-total">
            <span>{t('checkout.amountDue')}</span>
            <strong>{formatMoney(totalMinor)}</strong>
          </div>
          <label className="field-label" htmlFor="tender-kind">
            {t('checkout.method')}
          </label>
          <select
            id="tender-kind"
            value={firstKind}
            disabled={awaiting}
            onChange={(event) => setFirstKind(event.target.value as TenderKind)}
          >
            <option value="cash">{t('checkout.cash')}</option>
            <option value="sandbox" disabled={!online}>
              {t('checkout.sandboxTender')}
            </option>
          </select>

          {split && (
            <>
              <label className="field-label" htmlFor="first-tender-amount">
                {t('checkout.firstAmount')}
              </label>
              <div className="money-input-wrap">
                <span>{dataString(model, 'currency.symbol')}</span>
                <input
                  id="first-tender-amount"
                  inputMode="decimal"
                  value={firstAmount}
                  disabled={awaiting}
                  onChange={(event) => setFirstAmount(event.target.value)}
                  aria-describedby="split-remainder"
                />
              </div>
              <label className="field-label" htmlFor="second-tender-kind">
                {t('checkout.remainingBalance')}
              </label>
              <div className="split-remainder" id="split-remainder">
                <select
                  id="second-tender-kind"
                  value={secondKind}
                  disabled={awaiting}
                  onChange={(event) => setSecondKind(event.target.value as TenderKind)}
                >
                  <option value="cash">{t('checkout.cash')}</option>
                  <option value="sandbox" disabled={!online}>
                    {t('checkout.sandboxTender')}
                  </option>
                </select>
                <strong>{remainingMinor >= 0 ? formatMoney(remainingMinor) : t('checkout.adjustAmount')}</strong>
              </div>
            </>
          )}

          <button className="split-toggle" type="button" disabled={awaiting} onClick={() => setSplit(!split)}>
            {split ? t('checkout.useOneTender') : t('checkout.splitTender')}
          </button>
          <p className="security-note">{online ? t('checkout.onlineSecurity') : t('checkout.offlineSecurity')}</p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {awaiting && (
            <p className="awaiting-note" role="status">
              {t('checkout.awaiting')}
            </p>
          )}
        </>
      )}
      <div className="modal-actions">
        <button className="secondary-button" type="button" onClick={onClose}>
          {t('checkout.back')}
        </button>
        <button
          ref={submitRef}
          className="primary-button"
          type="button"
          onClick={() => {
            if (priceReview) {
              focusAfterAccept.current = true
              onAcceptPrice?.()
              return
            }
            submit()
          }}
          disabled={priceReview ? busy || !onAcceptPrice : !canSubmit}
        >
          {t(priceReview ? 'checkout.acceptUpdatedTotal' : checkoutSubmitLabel({ busy, awaiting, online }))}
          <Check size={17} aria-hidden="true" />
        </button>
      </div>
    </dialog>
  )
}
