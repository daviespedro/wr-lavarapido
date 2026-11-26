import type { Client, Database, ServiceType, Vehicle } from './types';
import { clientsByPlate, visitKey } from './business';
import { serviceName, services as defaultServices } from './data';

export interface Promotion {
  id: string;
  title: string;
  description: string;
  serviceIds: string[];
  mode: 'price' | 'percent';
  value: number;
  weekdays: number[];
  start: string;
  end: string;
  active: boolean;
}
export interface Campaign {
  id: string;
  name: string;
  promotionId: string;
  promotionTitle: string;
  createdAt: string;
  message: string;
  audience: { phone: string; name: string; sentAt?: string }[];
}
export interface LoyaltySettings { frequentVisits: number; vipVisits: number; vipSpent: number; inactiveDays: number }
export interface MarketingData {
  version: 1;
  promotions: Promotion[];
  campaigns: Campaign[];
  consent: Record<string, { allowed: boolean; updatedAt: string }>;
  settings: LoyaltySettings;
}
export const MARKETING_KEY = 'wr_marketing:v1';
export const emptyMarketing = (): MarketingData => ({
  version: 1, promotions: [], campaigns: [], consent: {},
  settings: { frequentVisits: 3, vipVisits: 5, vipSpent: 50000, inactiveDays: 30 },
});
export function saoPauloDay(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)!.value).join('-');
}
export function validDay(day: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(day)) && new Date(day + 'T12:00:00Z').toISOString().slice(0, 10) === day;
}
export const daysBetween = (from: string, to: string) => Math.floor((Date.parse(to + 'T12:00:00Z') - Date.parse(from + 'T12:00:00Z')) / 86400000);
export function promotionValid(promotion: Promotion, date = new Date()) {
  const day = saoPauloDay(date);
  const weekday = new Date(day + 'T12:00:00Z').getUTCDay();
  return promotion.active && promotion.weekdays.includes(weekday) && (!promotion.start || day >= promotion.start) && (!promotion.end || day <= promotion.end);
}
export function promotionsOverlap(first: Promotion, second: Promotion) {
  if (!first.active || !second.active || !first.serviceIds.some(id => second.serviceIds.includes(id))) return false;
  const start = [first.start || '0001-01-01', second.start || '0001-01-01'].sort()[1];
  const end = [first.end || '9999-12-31', second.end || '9999-12-31'].sort()[0];
  if (start > end) return false;
  const commonDays = first.weekdays.filter(day => second.weekdays.includes(day));
  for (let offset = 0; offset < 7; offset++) {
    const date = new Date(start + 'T12:00:00Z');
    date.setUTCDate(date.getUTCDate() + offset);
    if (date.toISOString().slice(0, 10) > end) break;
    if (commonDays.includes(date.getUTCDay())) return true;
  }
  return false;
}
export function validatePromotion(promotion: Promotion, catalog: ServiceType[]) {
  if (!promotion.id || !promotion.title.trim() || promotion.title.length > 120 || promotion.description.length > 1200
    || !promotion.serviceIds.length || new Set(promotion.serviceIds).size !== promotion.serviceIds.length
    || !promotion.weekdays.length || !promotion.weekdays.every(day => Number.isInteger(day) && day >= 0 && day <= 6)
    || (promotion.start && !validDay(promotion.start)) || (promotion.end && !validDay(promotion.end))
    || (promotion.start && promotion.end && promotion.start > promotion.end)) throw new Error('Confira título, serviços, dias da semana e datas da promoção.');
  if (!Number.isFinite(promotion.value) || promotion.value <= 0
    || (promotion.mode === 'percent' ? promotion.value > 100 : !Number.isSafeInteger(promotion.value))) throw new Error('Informe um desconto de até 100% ou um preço positivo.');
  for (const id of promotion.serviceIds) {
    const service = catalog.find(item => item.id === id);
    if (!service?.suggestedAmount) throw new Error('Defina primeiro o preço original de todos os serviços participantes.');
    if (promotion.mode === 'price' && promotion.value >= service.suggestedAmount) throw new Error('O preço promocional deve ser menor que o preço original.');
  }
}
export function savePromotion(data: MarketingData, promotion: Promotion, catalog: ServiceType[]) {
  validatePromotion(promotion, catalog);
  if (data.promotions.some(other => other.id !== promotion.id && promotionsOverlap(other, promotion))) {
    throw new Error('Já existe uma promoção ativa para um dos serviços nos mesmos dias e datas.');
  }
  return { ...data, promotions: [...data.promotions.filter(item => item.id !== promotion.id), promotion] };
}
export function servicePrice(service: ServiceType, promotions: Promotion[], date = new Date()) {
  const promotion = promotions.find(item => item.serviceIds.includes(service.id) && promotionValid(item, date));
  const original = service.suggestedAmount;
  const price = original === undefined || !promotion ? original : promotion.mode === 'price'
    ? promotion.value : Math.round(original * (1 - promotion.value / 100));
  return { original, price, promotion: price !== undefined && original !== undefined && price < original ? promotion : undefined };
}
export function validateMarketing(value: unknown): MarketingData {
  const data = value as MarketingData;
  if (!data || data.version !== 1 || !Array.isArray(data.promotions) || !Array.isArray(data.campaigns)
    || !data.consent || typeof data.consent !== 'object' || Array.isArray(data.consent) || !data.settings) throw new Error('Dados de Marketing inválidos.');
  const unique = (ids: string[]) => new Set(ids).size === ids.length;
  if (!data.promotions.every(item => item && typeof item.id === 'string' && typeof item.title === 'string' && typeof item.description === 'string'
    && Array.isArray(item.serviceIds) && item.serviceIds.every(id => typeof id === 'string')
    && ['price', 'percent'].includes(item.mode) && Number.isFinite(item.value) && item.value > 0
    && (item.mode === 'percent' ? item.value <= 100 : Number.isSafeInteger(item.value))
    && Array.isArray(item.weekdays) && item.weekdays.length && item.weekdays.every(day => Number.isInteger(day) && day >= 0 && day <= 6)
    && typeof item.start === 'string' && (!item.start || validDay(item.start))
    && typeof item.end === 'string' && (!item.end || validDay(item.end))
    && (!item.start || !item.end || item.start <= item.end) && typeof item.active === 'boolean')
    || !unique(data.promotions.map(item => item.id))
    || !data.campaigns.every(item => item && typeof item.id === 'string' && typeof item.name === 'string'
      && typeof item.promotionId === 'string' && typeof item.promotionTitle === 'string'
      && typeof item.message === 'string' && !Number.isNaN(Date.parse(item.createdAt)) && Array.isArray(item.audience)
      && item.audience.every(contact => contact && /^\d{10,11}$/.test(contact.phone) && typeof contact.name === 'string'
        && (contact.sentAt === undefined || !Number.isNaN(Date.parse(contact.sentAt))))
      && unique(item.audience.map(contact => contact.phone)))
    || !unique(data.campaigns.map(item => item.id))
    || !Object.entries(data.consent).every(([phone, consent]) => /^\d{10,11}$/.test(phone) && consent
      && typeof consent.allowed === 'boolean' && !Number.isNaN(Date.parse(consent.updatedAt)))
    || !Object.values(data.settings).every(value => Number.isSafeInteger(value) && value > 0)
    || !['frequentVisits', 'vipVisits', 'vipSpent', 'inactiveDays'].every(key => Object.hasOwn(data.settings, key))) throw new Error('Dados de Marketing inválidos.');
  for (let index = 0; index < data.promotions.length; index++) {
    if (data.promotions.slice(index + 1).some(other => promotionsOverlap(data.promotions[index], other))) throw new Error('Promoções com períodos conflitantes.');
  }
  return data;
}
export interface CustomerRank {
  client: Client;
  vehicles: Client[];
  visits: number;
  services: number;
  spent: number;
  average: number;
  favorite: string;
  serviceIds: string[];
  last: string;
  first: string;
  absent: number | null;
}
export function customerRanking(db: Database, start = '', end = '', today = saoPauloDay(), catalog: ServiceType[] = defaultServices): CustomerRank[] {
  const registry = clientsByPlate(db);
  const all = [...(db.completed ?? []), ...db.vehicles.filter(vehicle => vehicle.status === 'Finalizado')];
  const known = new Set(all.map(vehicle => vehicle.id));
  const legacy = db.transactions.flatMap(transaction => {
    if (transaction.type !== 'entrada' || !transaction.vehicleId || known.has(transaction.vehicleId)) return [];
    const plate = / \(([A-Z]{3}\d[A-Z\d]\d{2})\)$/.exec(transaction.description)?.[1];
    const client = transaction.serviceClient ?? (plate ? registry.get(plate) : undefined);
    if (!client) return [];
    const name = transaction.description.split(' — ')[0];
    return [{ id: transaction.vehicleId, client, serviceId: catalog.find(service => service.name === name)?.id ?? '', serviceName: name,
      amount: transaction.amount, status: 'Finalizado', arrivedAt: transaction.date + 'T12:00:00-03:00', finalizedAt: transaction.date + 'T12:00:00-03:00' } as Vehicle];
  });
  const completed = [...all, ...legacy];
  return db.clients.map(client => {
    const owned = [...registry.values()].filter(vehicle => vehicle.phone === client.phone);
    const records = completed.filter(vehicle => vehicle.client.phone === client.phone);
    const dayOf = (vehicle: Vehicle) => saoPauloDay(new Date(vehicle.finalizedAt ?? ('completedAt' in vehicle ? String(vehicle.completedAt) : vehicle.arrivedAt)));
    const filtered = records.filter(vehicle => (!start || dayOf(vehicle) >= start) && (!end || dayOf(vehicle) <= end));
    const dates = records.map(dayOf).sort();
    // An explicit visit ID lets multiple services share one visit. Legacy entries remain separate.
    const visits = new Set(filtered.map(visitKey)).size;
    const spent = filtered.reduce((total, vehicle) => total + vehicle.amount, 0);
    const counts = new Map<string, number>();
    for (const vehicle of filtered) counts.set(serviceName(vehicle), (counts.get(serviceName(vehicle)) ?? 0) + 1);
    const last = dates.at(-1) ?? '';
    return { client, vehicles: owned, visits, services: filtered.length, spent, average: visits ? Math.round(spent / visits) : 0,
      favorite: [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '—', serviceIds: filtered.map(vehicle => vehicle.serviceId),
      last, first: dates[0] ?? '', absent: last ? daysBetween(last, today) : null };
  });
}
export interface PublicCatalog { version: 1; services: ServiceType[]; promotions: Promotion[] }
export function publicCatalog(catalog: ServiceType[], promotions: Promotion[]): PublicCatalog {
  const visible = catalog.filter(service => service.publicVisible !== false);
  const ids = new Set(visible.map(service => service.id));
  return { version: 1, services: visible.map(({ id, name, description, photo, suggestedAmount }) => ({ id, name, description, photo, suggestedAmount })),
    promotions: promotions.filter(item => item.active).map(({ id, title, description, serviceIds, mode, value, weekdays, start, end, active }) =>
      ({ id, title, description, serviceIds: serviceIds.filter(serviceId => ids.has(serviceId)), mode, value, weekdays: [...weekdays], start, end, active }))
      .filter(promotion => promotion.serviceIds.length > 0) };

}
export function catalogLink(catalog: ServiceType[], promotions: Promotion[], illustrations: Record<string, string>, includeCustomPhotos = true) {
  const snapshot = publicCatalog(catalog, promotions);
  const services = snapshot.services.map(({ photo, ...service }) => {
    if (photo && Object.hasOwn(illustrations, service.id) && photo === illustrations[service.id]) {
      return { ...service, illustration: 1 };
    }
    return { ...service, photo: includeCustomPhotos ? photo : undefined };
  });
  const json = JSON.stringify({ ...snapshot, services });
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return window.location.origin + '/catalogo#' + btoa(binary);
}
export function decodeCatalog(hash: string, illustrations: Record<string, string>): PublicCatalog {
  const bytes = Uint8Array.from(atob(hash.replace(/^#/, '')), char => char.charCodeAt(0));
  const data = JSON.parse(new TextDecoder().decode(bytes)) as PublicCatalog;
  if (!data || data.version !== 1 || !Array.isArray(data.services) || !data.services.every(service => service && typeof service.id === 'string'
    && typeof service.name === 'string' && (service.description === undefined || typeof service.description === 'string')
    && (service.photo === undefined || safePhoto(service.photo))
    && (service.suggestedAmount === undefined || (Number.isSafeInteger(service.suggestedAmount) && service.suggestedAmount > 0)))) throw new Error('Link de catálogo inválido.');
  validateMarketing({ ...emptyMarketing(), promotions: data.promotions });
  for (const promotion of data.promotions) validatePromotion(promotion, data.services);
  const services = data.services.map(service =>
    !service.photo && 'illustration' in service && service.illustration === 1 && Object.hasOwn(illustrations, service.id)
      ? { ...service, photo: illustrations[service.id] }
      : service);
  return publicCatalog(services, data.promotions);
}
export const safePhoto = (value: string) => typeof value === 'string' && /^data:image\/(?:jpeg|png|webp);base64,[a-zA-Z0-9+/=]+$/.test(value) && value.length <= 180000;
