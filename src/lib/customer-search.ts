import { digits, normalizePlate } from './format';
import type { Client } from './types';

export const normalizeText = (value: string) => value.trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function matchesCustomer(query: string, client: Client, vehicles: Client[]) {
  const term = normalizeText(query);
  if (!term || normalizeText(client.name).includes(term)) return true;
  if (/^[+\d\s().-]+$/.test(term)) {
    const phone = digits(term);
    if (phone && (client.phone.includes(phone) || digits(client.document ?? '').includes(phone) || (phone.length > 11 && phone === '55' + client.phone))) return true;
  }
  const plate = normalizePlate(term);
  return vehicles.some(vehicle => normalizeText(vehicle.model).includes(term)
    || (!!plate && normalizePlate(vehicle.plate).includes(plate))
    || (!vehicle.plate && term === 'sem placa'));
}
