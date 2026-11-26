import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyDatabase } from '../src/lib/data';
import { countHistoryVisits, dailyLedger, deleteService, editTransaction, editYardService, finishVehicle, registerVehicle, serviceHistory, transactionFee, updateClientDetails } from '../src/lib/business';
import { applyRecurring } from '../src/lib/recurring';
import { validateDatabase } from '../src/lib/database';

const now = '2026-11-26T15:00:00Z';
const input = { name: 'Ana', phone: '11999999999', model: 'Uno', plate: 'ABC1D23', serviceId: 'lavagem', amount: 10000 };

test('mixed payments tax only card portions and corrections update receipt amounts and later balances', () => {
  let db = registerVehicle(createEmptyDatabase(), input, 'v', now);
  db.vehicles[0].status = 'Finalizado';
  db = finishVehicle(db, 'v', 'income', now, '2026-11-26', [{ method: 'Dinheiro', amount: 4000 }, { method: 'Crédito', amount: 6000 }]);
  assert.equal(transactionFee(db.transactions[0]), 180);
  assert.equal(dailyLedger(db.transactions, '2026-11-26').balance, 9820);
  db = editTransaction(db, 'income', { date: '2026-11-25', type: 'entrada', description: 'Lavagem corrigida', amount: 12000 }, [
    { method: 'PIX', amount: 2000 }, { method: 'Débito', amount: 10000 },
  ]);
  validateDatabase(db);
  assert.equal(db.completed?.[0].amount, 12000);
  assert.equal(db.clients[0].visits, 1);
  assert.equal(transactionFee(db.transactions[0]), 300);
  assert.equal(dailyLedger(db.transactions, '2026-11-26').previousBalance, 11700);
  assert.throws(() => editTransaction(db, 'income', { date: '2026-11-25', type: 'entrada', description: 'Erro', amount: 12000 }, [{ method: 'PIX', amount: 100 }]), /somar exatamente/);
});

test('yard corrections preserve attendance identity and cannot silently change a previously paid service', () => {
  let db = registerVehicle(createEmptyDatabase(), input, 'v', now);
  db = editYardService(db, 'v', 'polimento', 25000);
  assert.equal(db.vehicles[0].serviceName, 'Polimento Técnico');
  assert.equal(db.clients[0].visits, 1);
  db.vehicles[0].status = 'Finalizado';
  db = finishVehicle(db, 'v', 'paid', now, '2026-11-26', 'PIX');
  assert.match(db.transactions[0].description, /Polimento Técnico/);
  assert.equal(db.transactions[0].amount, 25000);
  assert.throws(() => editYardService(db, 'v', 'lavagem', 10000), /não encontrado/);
});

test('grouped attendance counts one visit and removing one of its services does not remove the visit', () => {
  let db = registerVehicle(createEmptyDatabase(), { ...input, visitId: 'same' }, 'v1', now);
  db.vehicles[0].status = 'Finalizado';
  db = finishVehicle(db, 'v1', 't1', now, '2026-11-26', 'PIX');
  db = registerVehicle(db, { ...input, visitId: 'same' }, 'v2', now);
  db.vehicles[0].status = 'Finalizado';
  assert.equal(countHistoryVisits(db, serviceHistory(db)), 1);
  assert.equal(db.clients[0].visits, 1);
  db = deleteService(db, 'v1');
  assert.equal(db.clients[0].visits, 1);
  db = deleteService(db, 'v2');
  assert.equal(db.clients[0].visits, 0);
});

test('paused recurring expenses do not charge, and editing does not alter already processed months', () => {
  const expense = { id: 'water', descricao: 'Água', valor: 1000, diaVencimento: 10, active: false };
  const first = applyRecurring(createEmptyDatabase(), [expense], [], '2026-11', new Date(now));
  assert.equal(first.db.transactions.length, 0);
  const second = applyRecurring(first.db, [{ ...expense, active: true }], first.logs, '2026-11', new Date(now));
  const edited = applyRecurring(second.db, [{ ...expense, active: true, valor: 5000 }], second.logs, '2026-11', new Date(now));
  assert.equal(edited.db.transactions[0].amount, 1000);
  assert.equal(edited.db.transactions.length, 1);
});

test('failure on a later Local Storage key rolls back earlier writes, including recurring logs', async () => {
  const entries = new Map<string, string>();
  const db = createEmptyDatabase();
  entries.set('wr-lava-rapido:v2', JSON.stringify(db));
  let failedKey = '';
  Object.defineProperty(globalThis, 'window', { configurable: true, value: new EventTarget() });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (key === failedKey) throw new Error('Quota exceeded');
      entries.set(key, value);
    },
    removeItem: (key: string) => entries.delete(key),
  } });
  const store = await import('../src/lib/store');
  const before = new Map(entries);
  failedKey = 'wr-lava-rapido:v2';
  assert.throws(() => store.commitDatabase(current => registerVehicle(current, input, 'v', now)), /preservados/);
  assert.deepEqual(entries, before);
  failedKey = '';
  store.updateRecurring(() => [{ id: 'water', descricao: 'Água', valor: 1000, diaVencimento: 10 }]);
  const beforeRecurring = new Map(entries);
  failedKey = 'processed_recurring_logs';
  assert.throws(() => store.processRecurring('2026-11', new Date(now)), /preservados/);
  assert.deepEqual(entries, beforeRecurring);
  failedKey = '';
  store.processRecurring('2026-11', new Date(now));
  assert.equal(store.exportDatabase().transactions.length, 1);
  store.commitDatabase(current => registerVehicle(current, input, 'v', now));
  store.updateMarketing(data => ({ ...data, consent: { [input.phone]: { allowed: true, updatedAt: now } } }));
  const changePhone = () => store.commitDatabase(current => updateClientDetails(current, input.phone, input.name, '21988887777'));
  failedKey = 'wr_marketing:v1';
  const beforeChange = new Map(entries);
  assert.throws(changePhone, /preservados/);
  assert.deepEqual(entries, beforeChange);
  failedKey = '';
  changePhone();
  assert.deepEqual(JSON.parse(entries.get('wr_marketing:v1')!).consent, {});
  const backup = { wr_clientes: JSON.stringify([{ id: 'crm', telefone: input.phone, nome: input.name, veiculos: [] }]) };
  assert.deepEqual(store.backupCounts(backup), { clients: 1, yard: 0, transactions: 0 });
  assert.throws(() => store.parseBackup({ format: 'wr-local-storage', storage: { unrelated: 'something' } }), /Nenhum dado/);
});

test('correcting an older payment description preserves its service and customer link', () => {
  let db = registerVehicle(createEmptyDatabase(), input, 'old', now);
  db = { ...db, vehicles: [], transactions: [{
    id: 'old-income', vehicleId: 'old', type: 'entrada', amount: 10000, date: '2026-11-26',
    description: 'Lavagem — Uno (ABC1D23)', createdAt: now,
  }] };
  db = editTransaction(db, 'old-income', { type: 'entrada', amount: 9000, date: '2026-11-26', description: 'Valor corrigido' });
  assert.equal(db.transactions[0].serviceClient?.phone, input.phone);
  db = deleteService(db, 'old');
  assert.equal(db.transactions.length, 0);
  assert.equal(db.clients[0].visits, 0);
});
