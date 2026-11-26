import { currency } from '../lib/format';
import { summarizePayments } from '../lib/payment-summary';
import type { Transaction } from '../lib/types';

export function PaymentSummary({ transactions }: { transactions: Transaction[] }) {
  const rows = summarizePayments(transactions);
  if (!rows.length) return null;
  return <div className="table-scroll payment-summary">
    <table>
      <caption>Entradas por forma de pagamento</caption>
      <thead><tr><th scope="col">Forma</th><th className="numeric" scope="col">Bruto</th>
        <th className="numeric" scope="col">Taxa</th><th className="numeric" scope="col">Líquido</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.method}><th scope="row">{row.method}</th>
        <td className="numeric">{currency(row.gross)}</td><td className="numeric">{row.fee ? '−' : ''}{currency(row.fee)}</td>
        <td className="numeric">{currency(row.net)}</td></tr>)}</tbody>
    </table>
  </div>;
}
