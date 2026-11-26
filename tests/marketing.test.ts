import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyDatabase } from '../src/lib/data';
import { registerVehicle, finishVehicle } from '../src/lib/business';
import { saoPauloDay, emptyMarketing, promotionValid, servicePrice, savePromotion, promotionsOverlap, customerRanking, validateMarketing, publicCatalog, catalogLink, decodeCatalog, type Promotion } from '../src/lib/marketing';

const service = { id: 'lavagem', name: 'Lavagem Completa', suggestedAmount: 7000 };
const promotion: Promotion = {
  id: 'promo', title: 'Segunda a quarta', description: '', serviceIds: ['lavagem'],
  mode: 'price', value: 5000, weekdays: [1, 2, 3], start: '', end: '', active: true,
};
test('weekly promotions use Sao Paulo midnight and revert to original price on other days', () => {
  assert.equal(saoPauloDay(new Date('2026-11-26T02:59:59Z')), '2026-11-25');
  assert.equal(promotionValid(promotion, new Date('2026-11-26T02:59:59Z')), true);
  assert.equal(promotionValid(promotion, new Date('2026-11-26T03:00:00Z')), false);
  assert.equal(servicePrice(service, [promotion], new Date('2026-11-26T02:59:59Z')).price, 5000);
  assert.equal(servicePrice(service, [promotion], new Date('2026-11-26T03:00:00Z')).price, 7000);
  assert.equal(servicePrice(service, [{ ...promotion, mode: 'percent', value: 10 }], new Date('2026-11-25T15:00:00Z')).price, 6300);
});
test('promotion dates are inclusive and conflicting weekly windows are rejected', () => {
  const bounded = { ...promotion, start: '2026-11-23', end: '2026-11-25' };
  assert.equal(promotionValid(bounded, new Date('2026-11-25T15:00:00Z')), true);
  assert.equal(promotionsOverlap(bounded, { ...promotion, id: 'two', start: '2026-11-26' }), false);
  assert.equal(promotionsOverlap(bounded, { ...promotion, id: 'two', start: '2026-11-25' }), true);
  const data = savePromotion(emptyMarketing(), bounded, [service]);
  assert.throws(() => savePromotion(data, { ...promotion, id: 'two' }, [service]), /mesmos dias/);
  assert.throws(() => savePromotion(emptyMarketing(), { ...promotion, value: 8000 }, [service]), /menor/);
  assert.throws(() => savePromotion(emptyMarketing(), { ...promotion, mode: 'percent', value: 101 }, [service]), /100%/);
  assert.throws(() => savePromotion(emptyMarketing(), { ...promotion, start: '2026-02-31' }, [service]));
});
test('ranking includes only concluded records and differentiates services from explicitly grouped visits', () => {
  let db = createEmptyDatabase();
  const input = { name: 'Ana', phone: '11999999999', model: 'Uno', plate: 'ABC1D23', serviceId: 'lavagem', amount: 7000, visitId: 'same-visit' };
  const now = '2026-11-25T15:00:00Z';
  for (const id of ['one', 'two']) {
    db = registerVehicle(db, input, id, now);
    db.vehicles[0].status = 'Finalizado';
    db = finishVehicle(db, id, 'payment-' + id, now, '2026-11-25', 'Crédito');
  }
  db = registerVehicle(db, { ...input, visitId: 'pending' }, 'waiting', now);
  const row = customerRanking(db, '', '', '2026-11-26')[0];
  assert.equal(row.visits, 1);
  assert.equal(row.services, 2);
  assert.equal(row.spent, 14000);
  assert.equal(row.average, 14000);
  assert.equal(row.absent, 1);
  assert.equal(customerRanking(db, '2026-11-26', '2026-11-26')[0].services, 0);
  assert.equal(db.vehicles.length, 1);
});
test('marketing defaults never assume consent and public catalog contains only service and promotion fields', () => {
  const data = validateMarketing(emptyMarketing());
  assert.deepEqual(data.consent, {});
  const shared = publicCatalog([{ ...service, photo: undefined, description: 'Detalhes' }], [promotion]);
  assert.equal(Object.hasOwn(shared, 'clients'), false);
  assert.equal(Object.hasOwn(shared, 'campaigns'), false);
  assert.deepEqual(Object.keys(shared.services[0]).sort(), ['description', 'id', 'name', 'photo', 'suggestedAmount']);
});

test('marketing persistence and full backups preserve existing financial and customer records', async () => {
  const entries = new Map<string, string>();
  const db = createEmptyDatabase();
  db.clients.push({ name: 'Cliente existente', phone: '11999999999', model: 'Uno', plate: '', visits: 0 });
  entries.set('wr-lava-rapido:v2', JSON.stringify(db));
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => entries.set(key, value),
    key: (index: number) => [...entries.keys()][index] ?? null,
    get length() { return entries.size; },
    clear: () => entries.clear(),
  } });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: new EventTarget() });
  const store = await import('../src/lib/store');
  store.updateMarketing(data => ({ ...data, consent: { '11999999999': { allowed: true, updatedAt: new Date().toISOString() } } }));
  assert.equal(store.exportDatabase().clients[0].name, 'Cliente existente');
  const backup = store.exportBackup();
  const saved = store.parseBackup(backup);
  store.updateMarketing(data => ({ ...data, consent: {} }));
  store.restoreBackup(saved);
  assert.equal(JSON.parse(entries.get('wr_marketing:v1')!).consent['11999999999'].allowed, true);
  assert.equal(store.exportDatabase().transactions.length, 0);
  assert.throws(() => store.parseBackup({ ...backup, storage: { ...backup.storage, 'wr_marketing:v1': '{}' } }));
});

test('public catalog excludes hidden services and removes their promotion references', () => {
  const hidden = { ...service, publicVisible: false };
  const other = { id: 'simple', name: 'Lavagem Simples', suggestedAmount: 4000 };
  const shared = publicCatalog([hidden, other], [{ ...promotion, serviceIds: ['lavagem', 'simple'], mode: 'percent', value: 10 }]);
  assert.deepEqual(shared.services.map(item => item.id), ['simple']);
  assert.deepEqual(shared.promotions[0].serviceIds, ['simple']);
  assert.deepEqual(publicCatalog([hidden], [promotion]).promotions, []);
});

test('shared links restore built-in illustrations, keep custom photos optional and read legacy copies', t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: { origin: 'https://example.test' } } });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'window', previous);
    else Reflect.deleteProperty(globalThis, 'window');
  });
  const illustration = 'data:image/jpeg;base64,' + 'A'.repeat(9000);
  const custom = 'data:image/png;base64,AAAA';
  const images = { lavagem: illustration };
  const menu = [{ ...service, photo: illustration }, { id: 'extra', name: 'Serviço com foto', photo: custom }];
  const hash = (include: boolean) => new URL(catalogLink(menu, [promotion], images, include)).hash;
  assert.ok(hash(true).length < 1500);
  assert.deepEqual(decodeCatalog(hash(true), images), publicCatalog(menu, [promotion]));
  assert.deepEqual(decodeCatalog(hash(false), images).services.map(item => item.photo), [illustration, undefined]);
  const legacy = Buffer.from(JSON.stringify(publicCatalog(menu, [promotion]))).toString('base64');
  assert.deepEqual(decodeCatalog(legacy, images).services.map(item => item.photo), [illustration, custom]);
});
