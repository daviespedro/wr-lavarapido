import { useState } from 'react';
import type { Transaction } from '../lib/types';
import { commitDatabase } from '../lib/store';
import { editTransaction } from '../lib/business';
import { parseMoney } from '../lib/format';
import { PaymentFields, paymentDrafts, parsePaymentDrafts } from './PaymentFields';

export function TransactionEditor({ transaction, onClose }: { transaction: Transaction; onClose: () => void }) {
  const [amountText, setAmountText] = useState((transaction.amount / 100).toFixed(2));
  const [type, setType] = useState(transaction.type);
  const [drafts, setDrafts] = useState(() => paymentDrafts(transaction.amount, transaction.payment, transaction.paymentParts));
  const [error, setError] = useState('');
  const amount = parseMoney(amountText);
  return <form className="field-stack w-full" onSubmit={event => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    try {
      const payment = type === 'entrada' && drafts.some(part => part.method) ? parsePaymentDrafts(amount, drafts) : undefined;
      commitDatabase(db => editTransaction(db, transaction.id, {
        date: String(fields.get('date')), description: String(fields.get('description')), type, amount,
      }, payment));
      onClose();
    } catch (cause) { setError((cause as Error).message); }
  }}>
    <h3>Editar lançamento</h3>
    <label>Data do lançamento<input type="date" name="date" defaultValue={transaction.date} required/></label>
    <label>Descrição no Caixa<input name="description" defaultValue={transaction.description} maxLength={180} required/></label>
    <label>Tipo<select value={type} disabled={!!transaction.vehicleId} onChange={event => setType(event.target.value as Transaction['type'])}>
      <option value="entrada">Entrada</option><option value="saida">Saída</option>
    </select></label>
    <label>Valor bruto (R$)<input inputMode="decimal" value={amountText} onChange={event => setAmountText(event.target.value)} required/></label>
    {type === 'entrada' && <PaymentFields optional={!transaction.payment && !transaction.paymentParts} amount={amount} drafts={drafts} onChange={setDrafts}/>}
    <p className="muted">A data muda o período do Caixa. A data de realização do atendimento é preservada. O valor corrigido também atualiza histórico e recibo.</p>
    {error && <p role="alert" className="notice error">{error}</p>}
    <button className="primary">Salvar lançamento</button>
    <button className="secondary" type="button" onClick={onClose}>Cancelar edição</button>
  </form>;
}
