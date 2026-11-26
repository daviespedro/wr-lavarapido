import { paymentMethods, type PaymentMethod, type PaymentPart } from '../lib/types';
import { currency, parseMoney } from '../lib/format';
import { validPaymentParts } from '../lib/business';

export interface PaymentDraft { method: PaymentMethod | ''; value: string }
export const paymentDrafts = (amount: number, payment?: PaymentMethod, parts?: PaymentPart[]): PaymentDraft[] =>
  parts?.map(part => ({ method: part.method, value: (part.amount / 100).toFixed(2) }))
  ?? [{ method: payment ?? '', value: (amount / 100).toFixed(2) }];
export function parsePaymentDrafts(amount: number, drafts: PaymentDraft[]): PaymentPart[] {
  return drafts.map(draft => ({ method: draft.method as PaymentMethod, amount: drafts.length === 1 ? amount : parseMoney(draft.value) }));
}
export function PaymentFields({ amount, drafts, onChange, optional = false }: { optional?: boolean; amount: number; drafts: PaymentDraft[]; onChange: (drafts: PaymentDraft[]) => void }) {
  const parts = parsePaymentDrafts(amount, drafts);
  const total = parts.reduce((sum, part) => sum + (Number.isSafeInteger(part.amount) ? part.amount : 0), 0);
  return <fieldset className="field-stack">
    <legend>Forma de pagamento{optional && ' (opcional)'}</legend>
    {drafts.map((draft, index) => <div className="payment-row" key={index}>
      <label>{drafts.length === 1 ? 'Pagamento' : `Parcela ${index + 1}`}
        <select required={!optional || drafts.length > 1} value={draft.method} onChange={event => onChange(drafts.map((part, i) => i === index ? { ...part, method: event.target.value as PaymentMethod } : part))}>
          <option value="">Selecione</option>{paymentMethods.map(method => <option key={method}>{method}</option>)}
        </select>
      </label>
      {drafts.length > 1 && <>
        <label>Valor da parcela (R$)<input required inputMode="decimal" value={draft.value} onChange={event => onChange(drafts.map((part, i) => i === index ? { ...part, value: event.target.value } : part))}/></label>
        <button className="secondary" type="button" aria-label={`Remover parcela ${index + 1}`} onClick={() => onChange(drafts.filter((_, i) => i !== index))}>Remover</button>
      </>}
    </div>)}
    <button className="secondary" type="button" disabled={!Number.isSafeInteger(amount) || amount <= 0} onClick={() => onChange([...drafts, { method: '', value: '' }])}>+ Dividir pagamento</button>
    {drafts.length > 1 && <p role="status" className={validPaymentParts(amount, parts) ? 'income' : 'muted'}>
      Total informado {currency(total)} · {total > amount ? 'Excedente' : 'Restante'} {Number.isSafeInteger(amount) ? currency(Math.abs(amount - total)) : 'Informe um valor válido'}
    </p>}
  </fieldset>;
}
