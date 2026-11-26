import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dailyLedger } from '../src/lib/business';
import { summarizePayments } from '../src/lib/payment-summary';
import type { Transaction } from '../src/lib/types';

test('payment breakdown reconciles with the ledger including split, unclassified, and rounded card payments', () => {
  const common = { description: 'Teste', date: '2026-11-20', createdAt: '2026-11-20T12:00:00Z' };
  const transactions: Transaction[] = [
    { ...common, id: 'split', type: 'entrada', amount: 20034, paymentParts: [
      { method: 'PIX', amount: 10000 }, { method: 'Crédito', amount: 10017 }, { method: 'Crédito', amount: 17 },
    ] },
    { ...common, id: 'legacy', type: 'entrada', amount: 100 },
    { ...common, id: 'pix', type: 'entrada', amount: 50, payment: 'PIX' },
    { ...common, id: 'expense', type: 'saida', amount: 80 },
  ];
  const ledger = dailyLedger(transactions, common.date);
  const summary = summarizePayments(ledger.rows);
  assert.deepEqual(summary, [
    { method: 'PIX', gross: 10050, fee: 0, net: 10050 },
    { method: 'Crédito', gross: 10034, fee: 302, net: 9732 },
    { method: 'Não informada', gross: 100, fee: 0, net: 100 },
  ]);
  assert.equal(summary.reduce((sum, item) => sum + item.net, 0), ledger.netIncome);
  assert.equal(summary.reduce((sum, item) => sum + item.fee, 0), ledger.fees);
});
