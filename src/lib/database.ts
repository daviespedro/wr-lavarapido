import { validateOperations } from './operations';
import { validPaymentParts } from './business';
import { normalizePlate } from './format';
import { paymentMethods, type Client, type Database, type Vehicle } from './types';
const isClient = (c: Client) => c && typeof c.phone === 'string' && /^\d{10,11}$/.test(c.phone) && typeof c.name === 'string' && typeof c.model === 'string' && typeof c.plate === 'string' && ['document', 'email', 'address', 'brand', 'color', 'year'].every(key => c[key as keyof Client] === undefined || typeof c[key as keyof Client] === 'string') && Number.isSafeInteger(c.visits) && c.visits >= 0;
const isDate = (value: string) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00`);
  return !Number.isNaN(date.getTime()) && date.getFullYear() === Number(value.slice(0, 4)) && date.getMonth() + 1 === Number(value.slice(5, 7)) && date.getDate() === Number(value.slice(8, 10));
};
const unique = (values: string[]) => new Set(values).size === values.length;
const isVehicle = (v: Vehicle) => v && typeof v.id === 'string' && v.id.length > 0 && Number.isSafeInteger(v.amount) && (v.amount > 0 || (v.amount === 0 && v.complimentary === true)) && (v.serviceDescription === undefined || typeof v.serviceDescription === 'string') && (v.loyaltyAt === undefined || (typeof v.loyaltyAt === 'string' && Number.isFinite(Date.parse(v.loyaltyAt)))) && (v.loyaltyCredits === undefined || (Number.isSafeInteger(v.loyaltyCredits) && v.loyaltyCredits >= 0)) && isClient(v.client) && (v.visitId === undefined || (typeof v.visitId === 'string' && !!v.visitId.trim())) && typeof v.serviceId === 'string' && !!v.serviceId && (v.serviceName === undefined || (typeof v.serviceName === 'string' && !!v.serviceName.trim())) && ['Aguardando', 'Em lavagem', 'Pronto', 'Finalizado'].includes(v.status) && typeof v.arrivedAt === 'string' && !Number.isNaN(Date.parse(v.arrivedAt)) && (v.finalizedAt === undefined || (typeof v.finalizedAt === 'string' && !Number.isNaN(Date.parse(v.finalizedAt))));
export function validateDatabase(value: unknown): Database {
  const db = value as Database;
  if (!db || db.version !== 2 || !Array.isArray(db.clients) || !Array.isArray(db.vehicles) || !Array.isArray(db.transactions)
    || !db.clients.every(isClient)
    || (db.removedClientVehicles !== undefined && (!Array.isArray(db.removedClientVehicles) || !db.removedClientVehicles.every(key => typeof key === 'string')))
    || (db.clientVehicles !== undefined && (!Array.isArray(db.clientVehicles) || !db.clientVehicles.every(isClient)))
    || !db.vehicles.every(isVehicle)
    || (db.completed !== undefined && (!Array.isArray(db.completed) || !db.completed.every(v => isVehicle(v) && v.status === 'Finalizado' && typeof v.completedAt === 'string' && !Number.isNaN(Date.parse(v.completedAt)))))
    || !db.transactions.every(t => t && typeof t.id === 'string' && t.id.length > 0 && isDate(t.date) && typeof t.description === 'string' && t.description.trim().length > 0 && (t.serviceClient === undefined || isClient(t.serviceClient)) && (t.vehicleId === undefined || typeof t.vehicleId === 'string') && (t.editedAt === undefined || (typeof t.editedAt === 'string' && !Number.isNaN(Date.parse(t.editedAt)))) && (t.paymentParts === undefined || (t.type === 'entrada' && validPaymentParts(t.amount, t.paymentParts))) && (t.payment === undefined || (t.type === 'entrada' && paymentMethods.includes(t.payment))) && ['entrada', 'saida'].includes(t.type) && Number.isSafeInteger(t.amount) && t.amount > 0 && typeof t.createdAt === 'string' && !Number.isNaN(Date.parse(t.createdAt)))) {
    throw new Error('Os dados salvos não puderam ser lidos. Preserve uma cópia do localStorage antes de restaurar o armazenamento.');
  }
  if (!unique(db.clients.map(c => c.phone)) || !unique([...db.vehicles, ...(db.completed ?? [])].map(v => v.id)) || !unique(db.vehicles.map(v => normalizePlate(v.client.plate)).filter(Boolean)) || !unique(db.transactions.map(t => t.id)) || !unique(db.transactions.filter(t => t.vehicleId !== undefined).map(t => t.vehicleId!))) {
    throw new Error('O arquivo contém registros duplicados e não pode ser restaurado.');
  }
  if (db.operations !== undefined) validateOperations(db.operations);
  return db.vehicles.some(v => (v.status as string) === 'Pronto')
    ? { ...db, vehicles: db.vehicles.map(v => (v.status as string) === 'Pronto' ? { ...v, status: 'Finalizado' } : v) }
    : db;
}
