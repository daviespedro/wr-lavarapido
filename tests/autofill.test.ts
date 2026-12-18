import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clientsByPlate, registerVehicle } from '../src/lib/business';
import { matchesCustomer } from '../src/lib/customer-search';
import { createEmptyDatabase } from '../src/lib/data';
import { validateDatabase } from '../src/lib/database';
import { operations, purchaseTotal, validateOperations, type Supplier } from '../src/lib/operations';

const customer = { name: 'Álvaro', phone: '11966664444', document: '52998224725', address: 'Rua A', email: 'cliente@example.com', plate: '', model: '', visits: 0 };
const car = { ...customer, plate: 'ABC1A23', model: 'Uno', brand: 'Fiat', color: 'Azul', year: '2020' };

test('customer lookup matches accents, formatted document, phone, plate and vehicle model', () => {
  for (const query of ['alvaro', '529.982.247-25', '(11)96666-4444', 'abc-1a23', 'uno']) {
    assert.equal(matchesCustomer(query, customer, [car]), true, query);
  }
  assert.equal(matchesCustomer('ABC1A23', customer, []), false);
});

test('reception preserves customer and selected vehicle data and snapshots the catalog description', () => {
  const db = { ...createEmptyDatabase(), clients: [customer], clientVehicles: [car] };
  const catalog = [{ id: 'lavagem', name: 'Lavagem', description: 'Limpeza externa', estimatedMinutes: 25, suggestedAmount: 8000 }];
  const saved = registerVehicle(db, { ...car, serviceId: 'lavagem', amount: 8000 }, 'entry', '2026-11-26T15:00:00.000Z', catalog);
  const loaded = validateDatabase(JSON.parse(JSON.stringify(saved)));
  assert.equal(loaded.clients[0].document, customer.document);
  assert.equal(loaded.clients[0].email, customer.email);
  assert.equal(clientsByPlate(loaded).get(car.plate)?.brand, car.brand);
  assert.equal(loaded.vehicles[0].serviceDescription, catalog[0].description);
  assert.equal(loaded.vehicles[0].estimatedMinutes, 25);
});

test('purchase totals round once in cents and persistence rejects a mismatched total', () => {
  assert.equal(purchaseTotal(2.5, 1050), 2625);
  assert.equal(purchaseTotal(0.125, 1050), 131);
  assert.ok(Number.isNaN(purchaseTotal(0.0001, 1050)));
  const supplier = { id: 's', name: 'Fornecedor', category: 'Produtos', kind: 'Física', document: '52998224725' } as Supplier;
  const purchase = { id: 'p', supplierId: 's', date: '2026-11-26', due: '2026-11-26', description: 'Sabão', quantity: 2.5,
    unit: 'litro', unitPrice: 1050, amount: 2625 };
  const data = { ...operations(createEmptyDatabase()), suppliers: [supplier], purchases: [purchase] };
  assert.doesNotThrow(() => validateOperations(data));
  assert.throws(() => validateOperations({ ...data, purchases: [{ ...purchase, amount: 2626 }] }), /Compra inválida/);
});
