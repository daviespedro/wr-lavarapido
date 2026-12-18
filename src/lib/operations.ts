import { digits, localDate } from './format';
import type { Client, Database, ServiceType, Vehicle } from './types';

export const quoteStatuses = ['Rascunho', 'Pendente', 'Enviado', 'Aprovado', 'Recusado', 'Vencido', 'Cancelado', 'Convertido em ordem de serviço'] as const;
export type QuoteStatus = typeof quoteStatuses[number];
export interface QuoteItem {
  name: string; description: string; quantity: number; price: number; discount: number; serviceId?: string; category?: string; estimatedMinutes?: number;
}
export interface Quote {
  id: string; number: number; name: string; phone: string; document: string; email: string; address: string;
  brand: string; model: string; plate: string; color: string; year: string;
  issued: string; until: string; execution: string; responsible: string; payment: string; terms: string; notes: string;
  status: QuoteStatus; history: { status: QuoteStatus; at: string }[]; orderId?: string;
  items: QuoteItem[]; discount: number; percent: boolean; surcharge: number;
}
export interface Supplier {
  id: string; created: string; updated: string; active: boolean; kind: string;
  name: string; legalName: string; document: string; stateRegistration: string; category: string;
  contact: string; phone: string; whatsapp: string; email: string; website: string;
  zip: string; street: string; number: string; complement: string; district: string; city: string; state: string;
  products: string; payments: string; delivery: string; terms: string; notes: string;
}
export interface Purchase {
  id: string; supplierId: string; date: string; description: string; amount: number; due: string; paidAt?: string; quantity?: number; unitPrice?: number; unit?: string; deliveryDate?: string; receivedAt?: string;
}
export interface Program {
  name: string; enabled: boolean; goal: number; serviceIds: string[]; reward: 'free' | 'fixed' | 'percent';
  rewardService: string; value: number; days: number; rules: string; repeat: boolean; points?: number; notify?: boolean;
}
export interface Member { id: string; phone: string; joined: string; archived?: boolean; reward?: EarnedReward }
export interface EarnedReward {
  id: string; goal: number; reward: Program['reward']; rewardService: string; value: number; days: number;
}
export interface Adjustment { id: string; memberId: string; at: string; amount: number; reason: string; responsible: string }
export interface Redemption {
  id: string; memberId: string; vehicleId: string; at: string; service: string; responsible: string;
  discount: number; credits: number; reward?: EarnedReward;
}
export const notificationTypes = ['Orçamentos', 'Fidelidade', 'Fornecedores', 'Operação'] as const;
export type NotificationType = typeof notificationTypes[number];
export interface Alert {
  id: string; title: string; description: string; type: NotificationType; at: string; priority: boolean;
  href: string; read?: boolean; archived?: boolean;
}
export const templateDefaults = {
  quote: 'Olá, [nome_cliente]! Segue o orçamento nº [numero_orcamento]. Total: [valor_total]. Válido até [data_validade].',
  ready: 'Olá, [nome_cliente]! Seu veículo já está pronto para retirada no WR Lava Rápido.',
  loyalty: 'Olá, [nome_cliente]! Você tem [creditos] de [meta] créditos. Faltam [restantes] para a recompensa.',
  reward: 'Parabéns, [nome_cliente]! Você já tem uma recompensa disponível no WR Lava Rápido.',
  appointment: 'Olá, [nome_cliente]! Lembramos do seu agendamento em [data], às [horario].',
};
export interface Operations {
  version: 1; sequence: number; quoteValidityDays?: number; quotes: Quote[]; suppliers: Supplier[]; categories: string[]; purchases: Purchase[];
  program: Program; members: Member[]; adjustments: Adjustment[]; redemptions: Redemption[];
  alerts: Alert[]; preferences: { enabled: NotificationType[]; priority: NotificationType[]; days: number };
  templates: typeof templateDefaults; company: { name: string; document: string; address: string; contact: string };
}
export function operations(db: Database): Operations {
  return db.operations ?? {
    version: 1, sequence: 0, quotes: [], suppliers: [], categories: [], purchases: [],
    program: { name: 'Fidelidade WR', enabled: true, goal: 10, serviceIds: ['lavagem', 'lavagem-simples'], reward: 'free', rewardService: 'lavagem', value: 0, days: 0, rules: '', repeat: true },
    members: [], adjustments: [], redemptions: [], alerts: [],
    preferences: { enabled: [...notificationTypes], priority: ['Orçamentos'], days: 3 },
    templates: { ...templateDefaults }, company: { name: 'WR Lava Rápido', document: '', address: '', contact: '' },
  };
}
export const validPhone = (value: string) => /^\d{10,11}$/.test(digits(value));
export function validDocument(value: string, length?: number) {
  const n = digits(value);
  if ((length ? n.length !== length : ![11, 14].includes(n.length)) || /^(\d)\1+$/.test(n)) return false;
  if (n.length === 11) return [9, 10].every(size => {
    const sum = [...n.slice(0, size)].reduce((acc, digit, i) => acc + Number(digit) * (size + 1 - i), 0);
    return (sum * 10 % 11) % 10 === Number(n[size]);
  });
  return [12, 13].every(size => {
    const sum = [...n.slice(0, size)].reduce((acc, digit, i) => acc + Number(digit) * ((size - 1 - i) % 8 + 2), 0);
    return (sum % 11 < 2 ? 0 : 11 - sum % 11) === Number(n[size]);
  });
}
export const dateValid = (value: string) => /^\d{4}-\d\d-\d\d$/.test(value)
  && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
export const moneyValid = (value: number) => Number.isSafeInteger(value) && value >= 0 && value <= 100_000_000_000;
export function quoteTotal(quote: Pick<Quote, 'items' | 'discount' | 'percent' | 'surcharge'>) {
  let gross = 0, itemDiscount = 0;
  for (const item of quote.items) {
    const line = item.price * item.quantity;
    if (!item.name.trim() || !Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 1000000
      || !moneyValid(line) || !moneyValid(item.price) || !moneyValid(item.discount) || item.discount > line) {
      throw new Error('Confira nome, quantidade, valor e desconto de cada serviço.');
    }
    gross += line;
    itemDiscount += item.discount;
  }
  const base = gross - itemDiscount;
  // Percentage discounts use hundredths of a percent.
  const discount = quote.percent ? Math.round(base * quote.discount / 10000) : quote.discount;
  const total = base - discount + quote.surcharge;
  if (!moneyValid(gross) || !moneyValid(quote.discount) || (quote.percent && quote.discount > 10000)
    || discount > base || !moneyValid(quote.surcharge) || !moneyValid(total)) throw new Error('Confira o desconto geral e os acréscimos.');
  return { gross, itemDiscount, discount, total };
}
export function quoteStatus(quote: Quote, day = localDate()): QuoteStatus {
  return ['Pendente', 'Enviado'].includes(quote.status) && quote.until < day ? 'Vencido' : quote.status;
}
export function validateQuote(quote: Quote) {
  const values = quoteTotal(quote);
  if (!quote.name.trim() || !validPhone(quote.phone) || (quote.document && !validDocument(quote.document))
    || !quote.items.length || !dateValid(quote.issued) || !dateValid(quote.until) || quote.until < quote.issued
    || (quote.execution && !dateValid(quote.execution)) || !quoteStatuses.includes(quote.status)) {
    throw new Error('Confira cliente, telefone, CPF/CNPJ, serviços e datas do orçamento.');
  }
  return values;
}
export function transitionQuote(quote: Quote, status: QuoteStatus, at: string) {
  if (quote.status === 'Convertido em ordem de serviço' || quote.status === 'Cancelado') throw new Error('Orçamento encerrado.');
  if (quote.status === status) return quote;
  return { ...quote, status, history: [...quote.history, { status, at }] };
}

export function loyaltyCard(db: Database, member: Member, now = new Date()) {
  const op = operations(db);
  const receipts = new Map(db.transactions.filter(t => t.type === 'entrada' && t.vehicleId).map(t => [t.vehicleId!, t]));
  const redeemedVehicles = new Set(op.redemptions.map(row => row.vehicleId));
  const credit = [...(db.completed ?? []), ...db.vehicles.filter(row => row.status === 'Finalizado')].flatMap(vehicle => {
    const receipt = receipts.get(vehicle.id);
    const amount = vehicle.loyaltyCredits ?? Number(!!vehicle.loyaltyEligible);
    const at = vehicle.loyaltyAt ?? receipt?.createdAt;
    if (!at || vehicle.client.phone !== member.phone || !amount
      || redeemedVehicles.has(vehicle.id) || at < member.joined) return [];
    return [{ id: vehicle.id, at, service: vehicle.serviceName ?? vehicle.serviceId, amount }];
  });
  const activeOrders = new Set([...db.vehicles, ...(db.completed ?? [])].map(vehicle => vehicle.id));
  const used = op.redemptions.filter(entry => entry.memberId === member.id && activeOrders.has(entry.vehicleId));
  const adjustments = op.adjustments.filter(entry => entry.memberId === member.id);
  const days = member.reward?.days ?? op.program.days;
  const expires = (at: string, validity = days) => validity ? Date.parse(at) + validity * 86400000 : Infinity;
  // Replay oldest credits first. A spent credit cannot return when another credit expires.
  const lots: { at: string; amount: number }[] = [];
  let debt = 0;
  const events = [
    ...credit.map(row => ({ at: row.at, amount: row.amount, validity: days })),
    ...adjustments.map(row => ({ at: row.at, amount: row.amount, validity: days })),
    ...used.map(row => ({ at: row.at, amount: -row.credits, validity: row.reward?.days ?? days })),
  ].sort((a, b) => a.at.localeCompare(b.at) || b.amount - a.amount);
  for (const event of events) {
    if (event.amount > 0) {
      const paidDebt = Math.min(debt, event.amount);
      debt -= paidDebt;
      lots.push({ at: event.at, amount: event.amount - paidDebt });
    } else {
      let need = -event.amount;
      for (const lot of lots) {
        if (expires(lot.at, event.validity) <= Date.parse(event.at)) continue;
        const consumed = Math.min(lot.amount, need);
        lot.amount -= consumed;
        need -= consumed;
      }
      debt += need;
    }
  }
  const live = lots.filter(lot => lot.amount && expires(lot.at) > now.getTime());
  const balance = live.reduce((sum, lot) => sum + lot.amount, 0) - debt;
  const goal = member.reward?.goal ?? op.program.goal;
  const ready = balance >= goal && (!!member.reward || (op.program.enabled && (op.program.repeat || !used.length)));
  return { balance, goal, ready, credit, used, adjustments, nextExpiration: Math.min(...live.map(lot => expires(lot.at)), Infinity) };
}
export function applyReward(db: Database, vehicleId: string, responsible: string, at: string): Database {
  const op = operations(db);
  const vehicle = db.vehicles.find(row => row.id === vehicleId);
  const member = op.members.find(row => !row.archived && row.phone === vehicle?.client.phone);
  if (!vehicle || !member || !responsible.trim() || !loyaltyCard(db, member, new Date(at)).ready
    || db.transactions.some(row => row.vehicleId === vehicleId) || op.redemptions.some(row => row.vehicleId === vehicleId)) {
    throw new Error('Recompensa indisponível para este atendimento.');
  }
  const program = member.reward ?? op.program;
  if (program.reward === 'free' && vehicle.serviceId !== program.rewardService) throw new Error('Selecione o serviço configurado como recompensa.');
  const discount = rewardDiscount(vehicle.amount, program);
  if (discount <= 0) throw new Error('O benefício precisa ter valor positivo.');
  const redemption = { id: crypto.randomUUID(), memberId: member.id, vehicleId, at, service: vehicle.serviceName ?? vehicle.serviceId,
    responsible: responsible.trim(), discount, credits: program.goal, reward: member.reward };
  return { ...db, vehicles: db.vehicles.map(row => row.id === vehicleId ? { ...row, amount: row.amount - discount, complimentary: row.amount === discount } : row),
    operations: { ...op, members: op.members.map(row => row.id === member.id ? { ...row, reward: undefined } : row), redemptions: [...op.redemptions, redemption] } };
}
export function validateProgram(program: Program, catalog?: ServiceType[]) {
  if (!program.name.trim() || !Number.isSafeInteger(program.goal) || program.goal < 1 || program.goal > 100
    || (program.points !== undefined && (!Number.isSafeInteger(program.points) || program.points < 1 || program.points > 100))
    || !Number.isSafeInteger(program.days) || program.days < 0 || program.days > 3650
    || !['free', 'fixed', 'percent'].includes(program.reward)
    || (program.enabled && (!program.serviceIds.length || (catalog && program.serviceIds.some(id => !catalog.some(s => s.id === id)))
      || (program.reward === 'free' ? !program.rewardService || (catalog && !catalog.some(s => s.id === program.rewardService))
        : !moneyValid(program.value) || !program.value || (program.reward === 'percent' && program.value > 10000))))) {
    throw new Error('Confira meta, serviços elegíveis, validade e recompensa.');
  }
}
export function expandTemplate(template: string, values: Record<string, string>) {
  return template.replace(/\[([a-z_]+)\]/g, (match, key: string) => values[key] ?? match);
}

export function validateOperations(value: Operations) {
  const lists = [value?.quotes, value?.suppliers, value?.categories, value?.purchases, value?.members,
    value?.adjustments, value?.redemptions, value?.alerts];
  if (value?.version !== 1 || !Number.isSafeInteger(value.sequence) || value.sequence < 0
    || (value.quoteValidityDays !== undefined && (!Number.isSafeInteger(value.quoteValidityDays) || value.quoteValidityDays < 1 || value.quoteValidityDays > 365))
    || lists.some(list => !Array.isArray(list)) || !value.program || !value.preferences || !value.company || !value.templates) {
    throw new Error('Dados dos módulos operacionais inválidos.');
  }
  const unique = (list: { id: string }[]) => list.every(row => row && typeof row.id === 'string' && row.id)
    && new Set(list.map(row => row.id)).size === list.length;
  if (![value.quotes, value.suppliers, value.purchases, value.members, value.adjustments, value.redemptions, value.alerts].every(unique)
    || new Set(value.quotes.map(q => q.number)).size !== value.quotes.length
    || new Set(value.redemptions.map(r => r.vehicleId)).size !== value.redemptions.length
    || new Set(value.members.filter(m => !m.archived).map(m => m.phone)).size !== value.members.filter(m => !m.archived).length) throw new Error('Registros operacionais duplicados.');
  if (!Array.isArray(value.program.serviceIds) || !Array.isArray(value.preferences.enabled)
    || !Array.isArray(value.preferences.priority) || !Number.isInteger(value.preferences.days)
    || value.preferences.days < 0 || value.preferences.days > 30
    || [...value.preferences.enabled, ...value.preferences.priority].some(type => !notificationTypes.includes(type))
    || !Object.keys(templateDefaults).every(key => typeof value.templates[key as keyof typeof templateDefaults] === 'string')
    || !['name', 'document', 'address', 'contact'].every(key => typeof value.company[key as keyof Operations['company']] === 'string')
    || !value.alerts.every(alert => notificationTypes.includes(alert.type)
      && typeof alert.title === 'string' && typeof alert.description === 'string'
      && /^\/(?:orcamentos|fornecedores|fidelidade|caixa|clientes)?(?:#[\w-]+)?$/.test(alert.href)
      && Number.isFinite(Date.parse(alert.at)))
    || !value.members.every(member => validPhone(member.phone) && Number.isFinite(Date.parse(member.joined))
      && (!member.reward || (typeof member.reward.id === 'string' && Number.isSafeInteger(member.reward.goal)
        && member.reward.goal > 0 && member.reward.goal <= 100 && ['free', 'fixed', 'percent'].includes(member.reward.reward)
        && typeof member.reward.rewardService === 'string' && moneyValid(member.reward.value) && Number.isSafeInteger(member.reward.days)
        && member.reward.days >= 0)))
    || !value.adjustments.every(row => value.members.some(member => member.id === row.memberId) && Number.isSafeInteger(row.amount)
      && row.amount !== 0 && row.reason.trim() && row.responsible.trim() && Number.isFinite(Date.parse(row.at)))
    || !value.redemptions.every(row => value.members.some(member => member.id === row.memberId) && row.vehicleId
      && moneyValid(row.discount) && row.discount > 0 && Number.isSafeInteger(row.credits) && row.credits > 0
      && row.responsible.trim() && Number.isFinite(Date.parse(row.at)))) throw new Error('Configurações ou movimentos operacionais inválidos.');
  validateProgram(value.program);
  for (const quote of value.quotes) {
    validateQuote(quote);
    if (!Number.isSafeInteger(quote.number) || quote.number < 1 || quote.number > value.sequence
      || !Array.isArray(quote.history) || !quote.history.every(row => quoteStatuses.includes(row.status) && Number.isFinite(Date.parse(row.at)))) throw new Error('Histórico do orçamento inválido.');
  }
  for (const supplier of value.suppliers) validateSupplier(supplier);
  for (const purchase of value.purchases) {
    if (!value.suppliers.some(s => s.id === purchase.supplierId) || !dateValid(purchase.date)
      || !dateValid(purchase.due) || (!!purchase.deliveryDate && !dateValid(purchase.deliveryDate)) || !moneyValid(purchase.amount) || !purchase.amount || !purchase.description.trim() || (purchase.unitPrice !== undefined && (!moneyValid(purchase.unitPrice) || !purchase.quantity || purchaseTotal(purchase.quantity, purchase.unitPrice) !== purchase.amount || !purchase.unit?.trim()))) throw new Error('Compra inválida.');
  }
}

export function validateSupplier(supplier: Supplier) {
  if (!supplier.name.trim() || !supplier.category.trim()
    || !['Física', 'Jurídica'].includes(supplier.kind)
    || !validDocument(supplier.document, supplier.kind === 'Física' ? 11 : 14)
    || (supplier.zip && digits(supplier.zip).length !== 8)
    || (supplier.state && !/^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/.test(supplier.state))
    || [supplier.phone, supplier.whatsapp].some(phone => phone && !validPhone(phone))) throw new Error('Confira nome, categoria, documento, telefones, CEP e UF.');
}

export function quoteOrder(db: Database, quote: Quote, at: string): { vehicle: Vehicle; client: Client } {
  if (quote.status !== 'Aprovado' || quote.orderId) throw new Error('Somente um orçamento aprovado pode ser convertido.');
  const { total } = validateQuote(quote);
  const phone = digits(quote.phone);
  const existing = db.clients.find(row => row.phone === phone);
  const id = crypto.randomUUID();
  return { client: { name: quote.name, phone, model: quote.model, plate: quote.plate, visits: (existing?.visits ?? 0) + 1 },
    vehicle: {
      id, client: { name: quote.name, phone, model: quote.model || 'Atendimento sem veículo', plate: quote.plate, visits: (existing?.visits ?? 0) + 1 },
      amount: total, complimentary: total === 0, quoteId: quote.id, arrivedAt: at, status: 'Aguardando',
      serviceId: quote.items.length === 1 ? quote.items[0].serviceId ?? 'quote' : 'quote',
      serviceName: 'Orçamento nº ' + quote.number,
    },
  };
}

export const localOperator = 'Operador local';

export function reconcileLoyalty(db: Database, now = new Date()): Database {
  if (!db.operations && !db.clients.length) return db;
  const op = operations(db);
  const known = new Set(op.members.filter(row => !row.archived).map(row => row.phone));
  const members: Member[] = [...op.members, ...db.clients.filter(row => !known.has(row.phone)).map(row => ({
    id: crypto.randomUUID(), phone: row.phone, joined: now.toISOString(),
  }))];
  const legacyDefault = !op.program.enabled && !op.program.serviceIds.length && !op.program.rewardService && op.program.points === undefined;
  const program = legacyDefault ? { ...op.program, enabled: true, serviceIds: ['lavagem', 'lavagem-simples'], rewardService: 'lavagem', points: 1 } : op.program;
  const updated = { ...db, operations: { ...op, program, members } };
  let changed = !db.operations || legacyDefault || members.length !== op.members.length;
  updated.operations.members = members.map(member => {
    if (member.archived) return member;
    const card = loyaltyCard(updated, member, now);
    if (card.ready && !member.reward) {
      changed = true;
      return { ...member, reward: { id: crypto.randomUUID(), goal: program.goal, reward: program.reward,
        rewardService: program.rewardService, value: program.value, days: program.days } };
    }
    return member;
  });
  return changed ? updated : db;
}

export function rewardApplies(db: Database, phone: string, serviceId: string) {
  const op = operations(db);
  const member = op.members.find(row => !row.archived && row.phone === phone);
  if (!member || !loyaltyCard(db, member).ready) return false;
  const reward = member.reward ?? op.program;
  return reward.reward !== 'free' || reward.rewardService === serviceId;
}

export function purchaseTotal(quantity: number, unitPrice: number) {
  const thousandths = Math.round(quantity * 1000);
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000
    || Math.abs(quantity * 1000 - thousandths) > 0.00001 || !moneyValid(unitPrice) || unitPrice <= 0) return NaN;
  const subtotal = thousandths * unitPrice;
  if (!Number.isSafeInteger(subtotal)) return NaN;
  const total = Math.round(subtotal / 1000);
  return moneyValid(total) ? total : NaN;
}

export function rewardDiscount(amount: number, terms: Pick<Program, 'reward' | 'value'>) {
  return Math.min(amount, terms.reward === 'free' ? amount
    : terms.reward === 'fixed' ? terms.value : Math.round(amount * terms.value / 10000));
}
