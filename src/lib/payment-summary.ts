import { cardFee } from './business';
import { paymentMethods, type PaymentMethod, type Transaction } from './types';

export function summarizePayments(transactions: Transaction[]) {
  const totals = new Map<PaymentMethod | undefined, { gross: number; fee: number }>();
  for (const transaction of transactions) {
    if (transaction.type !== 'entrada') continue;
    const parts = transaction.paymentParts ?? [{ method: transaction.payment, amount: transaction.amount }];
    for (const part of parts) {
      const total = totals.get(part.method) ?? { gross: 0, fee: 0 };
      total.gross += part.amount;
      total.fee += cardFee(part.amount, part.method);
      totals.set(part.method, total);
    }
  }
  return [...paymentMethods, undefined].flatMap(method => {
    const total = totals.get(method);
    return total ? [{ method: method ?? 'Não informada', ...total, net: total.gross - total.fee }] : [];
  });
}
