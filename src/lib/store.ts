import { operations, reconcileLoyalty } from './operations';
import { useSyncExternalStore } from 'react';
import { createEmptyDatabase, services } from './data';
import type { Client, Database, RecurringExpense, ServiceType } from './types';
import { digits, normalizePlate } from './format';
import { clientsByPlate } from './business';
import { validateDatabase } from './database';
import { MARKETING_KEY, emptyMarketing, safePhoto, validateMarketing, validatePromotion, type MarketingData } from './marketing';
import { applyRecurring, EXPENSES_KEY, LEGACY_EXPENSES_KEY, LOGS_KEY, validateExpenses, validateLogs } from './recurring';

export const TRANSACTIONS_KEY = 'transacoes';
const INITIAL_BALANCE_KEY = 'wr_saldo_inicial';
const SERVICE_TYPES_KEY = 'wr_tipos_servicos';
const CLIENTS_KEY = 'wr_clientes';
export const STORAGE_KEY = 'wr-lava-rapido:v2';
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(listener => listener());
let snapshot: { db: Database; expenses: RecurringExpense[]; initialBalance: number; catalog: ServiceType[]; marketing: MarketingData; error: string | null };
const read = (key: string, fallback: unknown) => {
  const raw = localStorage.getItem(key);
  return raw === null ? fallback : JSON.parse(raw);
};
type StoredClient = {
  id: string;
  nome: string;
  telefone: string;
  veiculos: { placa: string; modelo: string }[];
};

function readClientVehicles(value: unknown): Client[] {
  if (!Array.isArray(value)) throw new Error('Cadastro de clientes inválido.');
  const vehicles = value.flatMap(entry => {
    if (!entry || typeof entry !== 'object') return [entry];
    if (!Object.hasOwn(entry, 'veiculos')) {
      return [{ name: entry.name ?? entry.nome, phone: typeof (entry.phone ?? entry.telefone) === 'string' ? digits(entry.phone ?? entry.telefone) : undefined,
        plate: entry.plate ?? entry.placa ?? '', model: entry.model ?? entry.modelo, visits: entry.visits ?? 0 }];
    }
    const client = entry as StoredClient;
    if (typeof client.id !== 'string' || !Array.isArray(client.veiculos)) throw new Error('Cadastro de clientes inválido.');
    if (!client.veiculos.length) return [{ name: client.nome, phone: client.telefone, model: '', plate: '', visits: 0 }];
    return client.veiculos.map(vehicle => ({
      name: client.nome, phone: client.telefone, plate: typeof vehicle?.placa === 'string' ? normalizePlate(vehicle.placa) : vehicle?.placa, model: vehicle?.modelo, visits: 0,
    }));
  });
  return validateDatabase({ ...createEmptyDatabase(), clientVehicles: vehicles }).clientVehicles ?? [];
}

function serializeClientRegistry(db: Database) {
  const registry = new Map<string, StoredClient>();
  for (const client of db.clients) {
    registry.set(client.phone, { id: client.phone, nome: client.name, telefone: client.phone, veiculos: [] });
  }
  for (const vehicle of clientsByPlate(db).values()) {
    registry.get(vehicle.phone)?.veiculos.push({ placa: vehicle.plate || 'Sem placa', modelo: vehicle.model });
  }
  return JSON.stringify([...registry.values()]);
}

function readDatabase(getItem: (key: string) => string | null = key => localStorage.getItem(key)) {
  const rawDatabase = getItem(STORAGE_KEY);
  const db = validateDatabase(rawDatabase === null ? createEmptyDatabase() : JSON.parse(rawDatabase));
  const transactions = JSON.parse(getItem(TRANSACTIONS_KEY) ?? 'null');
  const stored = readClientVehicles(JSON.parse(getItem(CLIENTS_KEY) ?? '[]'));
  const combined = validateDatabase({ ...db, transactions: transactions ?? db.transactions, clientVehicles: [...stored, ...(db.clientVehicles ?? [])] });
  const vehicles = [...clientsByPlate(combined).values()];
  const byPhone = new Map([...stored, ...vehicles].map(client => [client.phone, client]));
  for (const client of combined.clients) byPhone.set(client.phone, client);
  return { ...combined, clients: [...byPhone.values()], clientVehicles: vehicles };
}
const readExpenses = () => validateExpenses(read(EXPENSES_KEY, null) ?? read(LEGACY_EXPENSES_KEY, []));
const readLogs = () => validateLogs(read(LOGS_KEY, null) ?? []);
const save = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value));
function validateInitialBalance(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw new Error('Informe um saldo inicial válido.');
  return value;
}
export const readInitialBalance = () => validateInitialBalance(read(INITIAL_BALANCE_KEY, 0));
export function saveInitialBalance(value: number) {
  save(INITIAL_BALANCE_KEY, validateInitialBalance(value));
  refresh();
}
function validateCatalog(value: unknown): ServiceType[] {
  if (!Array.isArray(value) || !value.every(service => service && typeof service.id === 'string' && service.id
    && typeof service.name === 'string' && service.name.trim() && service.name.trim().length <= 100
    && (service.publicVisible === undefined || typeof service.publicVisible === 'boolean')
    && (service.category === undefined || (typeof service.category === 'string' && service.category.length <= 80))
    && (service.estimatedMinutes === undefined || (Number.isSafeInteger(service.estimatedMinutes) && service.estimatedMinutes > 0 && service.estimatedMinutes <= 1440))
    && (service.description === undefined || (typeof service.description === 'string' && service.description.length <= 1200))
    && (service.photo === undefined || safePhoto(service.photo))
    && (service.suggestedAmount === undefined || (Number.isSafeInteger(service.suggestedAmount) && service.suggestedAmount > 0)))
    || new Set(value.map(service => service.id)).size !== value.length) throw new Error('Catálogo de serviços inválido.');
  return value;
}
export const readCatalog = () => validateCatalog(read(SERVICE_TYPES_KEY, services));
export function updateCatalog(update: (current: ServiceType[]) => ServiceType[]) {
  const next = validateCatalog(update(readCatalog()));
  const names = next.map(service => service.name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR'));
  if (new Set(names).size !== names.length) throw new Error('Já existe um serviço com esse nome.');
  const marketing = validateMarketing(read(MARKETING_KEY, emptyMarketing()));
  for (const promotion of marketing.promotions.filter(item => item.active)) {
    if (promotion.serviceIds.some(id => !next.some(service => service.id === id))) {
      throw new Error(`Desative ou edite a promoção “${promotion.title}” antes de remover um dos seus serviços.`);
    }
    validatePromotion(promotion, next);
  }
  const removedIds = new Set(readCatalog().filter(service => !next.some(row => row.id === service.id)).map(service => service.id));
  if (removedIds.size && operations(readDatabase()).members.some(member => !member.archived
    && member.reward?.reward === 'free' && removedIds.has(member.reward.rewardService))) {
    throw new Error('Este serviço está vinculado a uma recompensa de fidelidade conquistada.');
  }
  save(SERVICE_TYPES_KEY, next);
  refresh();
}
export function updateMarketing(update: (current: MarketingData) => MarketingData) {
  const current = validateMarketing(read(MARKETING_KEY, emptyMarketing()));
  save(MARKETING_KEY, validateMarketing(update(current)));
  refresh();
}
function refresh() {
  try {
    const saved = readDatabase(), expenses = readExpenses();
    const db = reconcileLoyalty(saved);
    if (db !== saved) save(STORAGE_KEY, validateDatabase(db));
    readLogs();
    const catalog = readCatalog();
    const marketing = validateMarketing(read(MARKETING_KEY, emptyMarketing()));
    if (localStorage.getItem(SERVICE_TYPES_KEY) === null) save(SERVICE_TYPES_KEY, catalog);
    const registry = serializeClientRegistry(db);
    if (localStorage.getItem(CLIENTS_KEY) !== registry) localStorage.setItem(CLIENTS_KEY, registry);
    snapshot = { db, expenses, catalog, marketing, initialBalance: readInitialBalance(), error: null };
  } catch (error) {
    snapshot = { db: snapshot?.db ?? createEmptyDatabase(), expenses: snapshot?.expenses ?? [], catalog: snapshot?.catalog ?? services, marketing: snapshot?.marketing ?? emptyMarketing(), initialBalance: snapshot?.initialBalance ?? 0, error: error instanceof Error ? error.message : 'Não foi possível acessar os dados do navegador.' };
  }
  emit();
}
refresh();
window.addEventListener('storage', event => {
  if (event.key === null || [STORAGE_KEY, MARKETING_KEY, SERVICE_TYPES_KEY, INITIAL_BALANCE_KEY, CLIENTS_KEY, TRANSACTIONS_KEY, EXPENSES_KEY, LEGACY_EXPENSES_KEY, LOGS_KEY].includes(event.key)) refresh();
});
function subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
export const useDatabase = () => useSyncExternalStore(subscribe, () => snapshot);
// Synchronous multi-key saves restore the original values if a write fails.
function writeStorageBatch(entries: Record<string, string>) {
  const previous = Object.keys(entries).map(key => ({ key, value: localStorage.getItem(key) }));
  const written: typeof previous = [];
  try {
    for (const entry of previous) {
      if (entry.value === entries[entry.key]) continue;
      localStorage.setItem(entry.key, entries[entry.key]);
      written.push(entry);
    }
  } catch {
    try {
      for (const entry of written.reverse()) {
        if (entry.value === null) localStorage.removeItem(entry.key);
        else localStorage.setItem(entry.key, entry.value);
      }
    } catch {
      throw new Error('Falha de armazenamento e de recuperação. Exporte uma cópia dos dados antes de continuar.');
    }
    throw new Error('Não foi possível salvar. O armazenamento está cheio ou indisponível. Os dados anteriores foram preservados.');
  }
}
export function commitDatabase(update: (current: Database) => Database) {
  if (snapshot.error) throw new Error(snapshot.error);
  const current = readDatabase();
  const next = validateDatabase(reconcileLoyalty(update(current)));
  const entries: Record<string, string> = {
    [TRANSACTIONS_KEY]: JSON.stringify(next.transactions),
    [STORAGE_KEY]: JSON.stringify(next),
    [CLIENTS_KEY]: serializeClientRegistry(next),
  };
  // A removed or reassigned phone number must receive fresh consent.
  const oldPhones = new Set(current.clients.map(client => client.phone));
  const newPhones = new Set(next.clients.map(client => client.phone));
  const changedPhones = [...new Set([...oldPhones, ...newPhones])].filter(phone => oldPhones.has(phone) !== newPhones.has(phone));
  if (changedPhones.length) {
    const marketing = validateMarketing(read(MARKETING_KEY, emptyMarketing()));
    if (changedPhones.some(phone => Object.hasOwn(marketing.consent, phone))) {
      const consent = { ...marketing.consent };
      for (const phone of changedPhones) delete consent[phone];
      entries[MARKETING_KEY] = JSON.stringify({ ...marketing, consent });
    }
  }
  writeStorageBatch(entries);
  refresh();
}
export function processRecurring(period: string, today = new Date()) {
  const db = readDatabase();
  const storedLogs = JSON.parse(localStorage.getItem(LOGS_KEY) ?? 'null') ?? [];
  const logs = validateLogs(storedLogs);
  const expenses = validateExpenses(JSON.parse(localStorage.getItem(EXPENSES_KEY) ?? 'null')
    ?? JSON.parse(localStorage.getItem(LEGACY_EXPENSES_KEY) ?? 'null') ?? []);
  const next = applyRecurring(db, expenses, logs, period, today);
  if (localStorage.getItem(EXPENSES_KEY) === null && localStorage.getItem(LEGACY_EXPENSES_KEY) !== null) {
    save(EXPENSES_KEY, expenses);
  }
  const hasChanges = next.hasChanges || JSON.stringify(storedLogs) !== JSON.stringify(next.logs);
  if (hasChanges) {
    writeStorageBatch({
      [TRANSACTIONS_KEY]: JSON.stringify(next.db.transactions),
      [LOGS_KEY]: JSON.stringify(next.logs),
    });
    refresh();
  }
}

export function updateRecurring(update: (expenses: RecurringExpense[]) => RecurringExpense[]) {
  if (snapshot.error) throw new Error(snapshot.error);
  save(EXPENSES_KEY, validateExpenses(update(readExpenses())));
  refresh();
}

type StorageEntries = Record<string, string>;
export function exportBackup() {
  const storage = Object.fromEntries(Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index)!)
    .map(key => [key, localStorage.getItem(key)!]));
  return { format: 'wr-local-storage', exportedAt: new Date().toISOString(), storage } as const;
}
export function parseBackup(value: unknown): StorageEntries {
  const backup = value as { format?: unknown; storage?: unknown } | null;
  if (backup?.format !== 'wr-local-storage') return { [STORAGE_KEY]: JSON.stringify(validateDatabase(value)) };
  const storage = backup.storage;
  if (!storage || typeof storage !== 'object' || Array.isArray(storage) || !Object.values(storage).every(v => typeof v === 'string')) throw new Error('Backup inválido.');
  const entries = storage as StorageEntries;
  if (![STORAGE_KEY, TRANSACTIONS_KEY, CLIENTS_KEY, EXPENSES_KEY, LEGACY_EXPENSES_KEY, LOGS_KEY, INITIAL_BALANCE_KEY, SERVICE_TYPES_KEY, MARKETING_KEY]
    .some(key => Object.hasOwn(entries, key))) throw new Error('Nenhum dado do WR Lava Rápido encontrado no arquivo.');
  if (Object.hasOwn(entries, MARKETING_KEY)) validateMarketing(JSON.parse(entries[MARKETING_KEY]));
  if (Object.hasOwn(entries, SERVICE_TYPES_KEY)) validateCatalog(JSON.parse(entries[SERVICE_TYPES_KEY]));
  if (Object.hasOwn(entries, INITIAL_BALANCE_KEY)) validateInitialBalance(JSON.parse(entries[INITIAL_BALANCE_KEY]));
  if (Object.hasOwn(entries, STORAGE_KEY)) validateDatabase(JSON.parse(entries[STORAGE_KEY]));
  if (Object.hasOwn(entries, CLIENTS_KEY)) readClientVehicles(JSON.parse(entries[CLIENTS_KEY]));
  if (Object.hasOwn(entries, TRANSACTIONS_KEY)) validateDatabase({ ...createEmptyDatabase(), transactions: JSON.parse(entries[TRANSACTIONS_KEY]) });
  if (Object.hasOwn(entries, LEGACY_EXPENSES_KEY)) validateExpenses(JSON.parse(entries[LEGACY_EXPENSES_KEY]));
  if (Object.hasOwn(entries, EXPENSES_KEY)) validateExpenses(JSON.parse(entries[EXPENSES_KEY]));
  if (Object.hasOwn(entries, LOGS_KEY)) validateLogs(JSON.parse(entries[LOGS_KEY]));
  return entries;
}
export function backupCounts(entries: StorageEntries) {
  const db = readDatabase(key => entries[key] ?? null);
  return { clients: db.clients.length, yard: db.vehicles.length, transactions: db.transactions.length };
}
export function restoreBackup(entries: StorageEntries) {
  const previous = exportBackup().storage;
  const replace = (values: StorageEntries) => {
    localStorage.clear();
    for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
  };
  try {
    replace(entries);
    refresh();
    if (snapshot.error) throw new Error(snapshot.error);
  } catch (error) {
    replace(previous);
    refresh();
    throw error;
  }
}
export function exportDatabase() {
  if (snapshot.error) throw new Error(snapshot.error);
  return readDatabase();
}
