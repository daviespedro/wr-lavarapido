import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyDatabase } from '../src/lib/data';
import { deleteService, deleteTransaction, finishVehicle, registerVehicle, loyaltyCompletion, editYardService, reassignWash } from '../src/lib/business';
import { validateDatabase } from '../src/lib/database';
import { applyReward, loyaltyCard, operations, reconcileLoyalty, quoteOrder, quoteStatus, quoteTotal, transitionQuote, validDocument, type Quote, type Supplier } from '../src/lib/operations';
import { pendingAlerts } from '../src/lib/notifications';

const now = '2026-11-26T15:00:00.000Z';
const item = { name: 'Lavagem', description: 'Limpeza externa', quantity: 2, price: 8000, discount: 2000 };
const quote: Quote = { id: 'q', number: 1, name: 'Ana', phone: '11922223333', document: '', email: '', address: '',
  brand: '', model: '', plate: '', color: '', year: '', issued: '2026-11-25', until: '2026-11-26', execution: '',
  responsible: 'Teste', payment: 'PIX', terms: 'Na entrega', notes: '', status: 'Aprovado', history: [{ status: 'Aprovado', at: now }],
  items: [item, { ...item, price: 5000, quantity: 1, discount: 0 }], discount: 1000, percent: true, surcharge: 400 };

test('quote computes item and overall discounts in cents and converts without posting revenue', () => {
  assert.deepEqual(quoteTotal(quote), { gross: 21000, itemDiscount: 2000, discount: 1900, total: 17500 });
  assert.throws(() => quoteTotal({ ...quote, discount: 10100 }), /desconto geral/);
  const db = createEmptyDatabase();
  const order = quoteOrder(db, quote, now);
  assert.equal(order.vehicle.amount, 17500);
  assert.equal(order.vehicle.status, 'Aguardando');
  assert.equal(db.transactions.length, 0);
  const converted = { ...transitionQuote(quote, 'Convertido em ordem de serviço', now), orderId: order.vehicle.id };
  assert.throws(() => quoteOrder(db, converted, now), /aprovado/);
});

test('notifications derive expiration and persist the event only once', () => {
  assert.equal(quoteStatus({ ...quote, status: 'Enviado' }, '2026-11-27'), 'Vencido');
  const db = createEmptyDatabase();
  db.operations = { ...operations(db), sequence: 1, quotes: [{ ...quote, status: 'Enviado', history: [] }] };
  const clock = new Date('2026-11-27T15:00:00Z');
  const alerts = pendingAlerts(db, [], clock);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].title, 'Orçamento vencido');
  db.operations.alerts = alerts;
  assert.equal(pendingAlerts(db, [], clock).length, 0);
  validateDatabase(db);
});

test('one paid eligible service earns one credit and removing a reward restores it', () => {
  const base = createEmptyDatabase();
  const member = { id: 'member', phone: quote.phone, joined: '2026-11-25T12:00:00.000Z' };
  const data = operations(base);
  base.operations = { ...data, members: [member], program: { ...data.program, enabled: true, goal: 1, serviceIds: ['lavagem'], rewardService: 'lavagem' } };
  const form = { phone: quote.phone, name: quote.name, model: 'Uno', plate: '', serviceId: 'lavagem', amount: 8000 };
  let db = registerVehicle(base, form, 'v1', now);
  db.vehicles[0].status = 'Finalizado';
  assert.equal(loyaltyCard(db, member, new Date(now)).balance, 0);
  db = finishVehicle(db, 'v1', 'entry', now, '2026-11-26', 'PIX');
  assert.equal(loyaltyCard(db, member, new Date(now)).balance, 1);
  assert.throws(() => finishVehicle(db, 'v1', 'duplicate', now, '2026-11-26', 'PIX'));
  db = registerVehicle(db, form, 'v2', now);
  db = applyReward(db, 'v2', 'Paulo', now);
  assert.throws(() => applyReward(db, 'v2', 'Paulo', now), /indisponível/);
  db.vehicles[0].status = 'Finalizado';
  db = finishVehicle(db, 'v2', 'free', now, '2026-11-26', []);
  validateDatabase(db);
  assert.equal(db.transactions.length, 1);
  assert.equal(loyaltyCard(db, member, new Date(now)).balance, 0);
  db = deleteService(db, 'v2');
  assert.equal(loyaltyCard(db, member, new Date(now)).balance, 1);
  db = deleteTransaction(db, 'entry');
  assert.equal(loyaltyCard(db, member, new Date(now)).balance, 0);
});

test('supplier documents validate check digits and deleting a cash payment reopens the purchase', () => {
  assert.equal(validDocument('529.982.247-25', 11), true);
  assert.equal(validDocument('04.252.011/0001-10', 14), true);
  assert.equal(validDocument('04.252.011/0001-11', 14), false);
  const db = createEmptyDatabase();
  db.operations = { ...operations(db), suppliers: [{ id: 's' } as Supplier],
    purchases: [{ id: 'buy', supplierId: 's', description: 'Compra', amount: 10000, date: '2026-11-26', due: '2026-11-26', paidAt: '2026-11-26' }] };
  db.transactions.push({ id: 'purchase-buy', date: '2026-11-26', type: 'saida', createdAt: now, description: 'Compra', amount: 10000 });
  assert.equal(deleteTransaction(db, 'purchase-buy').operations?.purchases[0].paidAt, undefined);
});

test('a paid converted quote earns one credit regardless of items or quantities', () => {
  const base = createEmptyDatabase();
  const member = { id: 'm', phone: quote.phone, joined: '2026-11-25T12:00:00.000Z' };
  const setup = operations(base);
  const proposal = { ...quote, items: [
    { ...item, serviceId: 'lavagem' },
    { ...item, quantity: 1, serviceId: 'lavagem', discount: item.price },
    { ...item, quantity: 1, serviceId: 'outros' },
  ] };
  const order = quoteOrder(base, proposal, now);
  base.vehicles.push({ ...order.vehicle, status: 'Finalizado' });
  base.operations = { ...setup, sequence: 1, quotes: [{ ...proposal, status: 'Convertido em ordem de serviço', orderId: order.vehicle.id }],
    members: [member], program: { ...setup.program, enabled: true, serviceIds: ['lavagem'], rewardService: 'lavagem' } };
  const paid = finishVehicle(base, order.vehicle.id, 'cash', now, '2026-11-26', 'PIX');
  validateDatabase(paid);
  assert.equal(loyaltyCard(paid, member, new Date(now)).balance, 1);
});


test('automatic cards start at zero, keep old cards, and credit only finalized washes', () => {
  const form = { name: 'Ana', phone: quote.phone, model: 'Uno', plate: '', serviceId: 'lavagem', amount: 8000 };
  const legacy = registerVehicle(createEmptyDatabase(), form, 'legacy', '2026-11-01T10:00:00Z');
  legacy.vehicles[0].status = 'Finalizado';
  let db = finishVehicle(legacy, 'legacy', 'paid-legacy', '2026-11-01T11:00:00Z', '2026-11-01', 'PIX');
  db = reconcileLoyalty(db, new Date(now));
  const member = db.operations!.members[0];
  assert.equal(loyaltyCard(db, member).balance, 0);
  assert.equal(reconcileLoyalty(db, new Date(now)), db);
  db = reconcileLoyalty(registerVehicle(db, { ...form, phone: '11999998888' }, 'other', now), new Date(now));
  const other = db.operations!.members.find(row => row.id !== member.id)!;
  assert.equal(loyaltyCard(db, other).balance, 0);
  db = registerVehicle(db, form, 'first', now);
  assert.equal(loyaltyCard(db, member).balance, 0);
  db.vehicles = db.vehicles.map(row => row.id === 'first' ? { ...row, status: 'Finalizado', ...loyaltyCompletion(db, row, now) } : row);
  assert.equal(loyaltyCard(db, member).balance, 1);
  db = editYardService(db, 'first', 'lavagem', 9000);
  db = finishVehicle(db, 'first', 'paid-first', now, '2026-11-26', 'PIX');
  db = validateDatabase(JSON.parse(JSON.stringify(db)));
  assert.equal(loyaltyCard(db, member).balance, 1);
  db = reassignWash(db, 'first', other.phone);
  assert.equal(loyaltyCard(db, other).balance, 1);
  assert.equal(loyaltyCard(db, member).balance, 0);
  db = deleteService(db, 'first');
  assert.equal(loyaltyCard(db, other).balance, 0);
});

test('ten finalized washes across two vehicles earn one alert and a preserved redeemable reward', () => {
  const form = { name: 'Ana', phone: quote.phone, model: 'Uno', plate: 'ABC1A23', serviceId: 'lavagem', amount: 8000 };
  let db = reconcileLoyalty(registerVehicle(createEmptyDatabase(), form, 'v0', now), new Date(now));
  for (let i = 0; i < 11; i++) {
    const id = 'v' + i;
    if (i) db = registerVehicle(db, i % 2 ? { ...form, model: 'Gol', plate: 'ABC1B23' } : form, id, now);
    db.vehicles[0].status = 'Finalizado';
    db = reconcileLoyalty(finishVehicle(db, id, 't' + i, now, '2026-11-26', 'PIX'), new Date(now));
  }
  const earned = db.operations!.members[0].reward!;
  assert.equal(earned.goal, 10);
  const clock = new Date(now);
  const alerts = pendingAlerts(db, [], clock).filter(row => row.title === 'Cliente completou o cartão fidelidade!');
  assert.equal(alerts.length, 1);
  db.operations!.alerts = alerts;
  db.operations!.program = { ...db.operations!.program, goal: 20, rewardService: 'lavagem-simples' };
  assert.equal(pendingAlerts(db, [], clock).filter(row => row.id === alerts[0].id).length, 0);
  db = registerVehicle(db, form, 'free', now);
  db = applyReward(db, 'free', 'Operador local', now);
  assert.throws(() => applyReward(db, 'free', 'Operador local', now));
  db.vehicles[0].status = 'Finalizado';
  db = finishVehicle(db, 'free', 'free-transaction', now, '2026-11-26', []);
  assert.equal(db.transactions.length, 11);
  assert.equal(loyaltyCard(db, db.operations!.members[0], clock).balance, 1);
  db = reconcileLoyalty(deleteService(db, 'free'), clock);
  assert.equal(db.operations!.members[0].reward?.id, earned.id);
  assert.equal(loyaltyCard(db, db.operations!.members[0], clock).balance, 11);
});
