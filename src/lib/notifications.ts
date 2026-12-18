import { localDate } from './format';
import { loyaltyCard, operations, quoteStatus, type Alert } from './operations';
import type { Database, RecurringExpense } from './types';

export function pendingAlerts(db: Database, expenses: RecurringExpense[], now = new Date()): Alert[] {
  const data = operations(db);
  const known = new Set(data.alerts.map(row => row.id));
  const alerts: Alert[] = [];
  const at = now.toISOString();
  const today = localDate(now);
  const daysAhead = new Date(now);
  daysAhead.setDate(now.getDate() + data.preferences.days);
  const horizon = localDate(daysAhead);
  function add(id: string, type: Alert['type'], title: string, description: string, href: string, time = at) {
    if (known.has(id) || !data.preferences.enabled.includes(type)) return;
    alerts.push({ id, type, title, description, href, at: time, priority: data.preferences.priority.includes(type) });
    known.add(id);
  }
  for (const quote of data.quotes) {
    const href = '/orcamentos#' + quote.id;
    const label = '#' + quote.number + ' · ' + quote.name;
    const status = quoteStatus(quote, today);
    if (status === 'Vencido') add('quote:expired:' + quote.id + ':' + quote.until, 'Orçamentos', 'Orçamento vencido', label, href);
    if (['Pendente', 'Enviado'].includes(status)) {
      if (quote.until <= horizon) add('quote:due:' + quote.id + ':' + quote.until, 'Orçamentos', 'Orçamento próximo do vencimento', label, href);
      const last = quote.history.at(-1)?.at;
      if (last && now.getTime() - Date.parse(last) >= data.preferences.days * 86400000) add('quote:return:' + quote.id + ':' + last, 'Orçamentos', 'Orçamento aguardando retorno', label, href);
    }
    for (const entry of quote.history) if (['Aprovado', 'Recusado'].includes(entry.status)) {
      add('quote:' + quote.id + ':' + entry.status + ':' + entry.at, 'Orçamentos', 'Orçamento ' + entry.status.toLowerCase(), label, href, entry.at);
    }
  }
  for (const member of data.members) {
    if (member.archived) continue;
    const client = db.clients.find(row => row.phone === member.phone);
    if (!client) continue;
    const card = loyaltyCard(db, member, now);
    const href = '/fidelidade#' + member.id;
    const cycle = card.used.length;
    if (card.ready && data.program.notify !== false) add('loyalty:ready:' + (member.reward?.id ?? member.id + ':' + cycle), 'Fidelidade', 'Cliente completou o cartão fidelidade!', client.name + ' completou a meta de ' + card.goal + ' créditos e tem uma recompensa disponível.', href);
    else if (card.balance === data.program.goal - 1 && card.balance > 0) add('loyalty:close:' + member.id + ':' + cycle, 'Fidelidade', 'Cliente a um crédito da recompensa', client.name, href);
    if (card.nextExpiration <= daysAhead.getTime()) add('loyalty:expire:' + member.id + ':' + card.nextExpiration, 'Fidelidade', 'Créditos próximos do vencimento', client.name, href);
    for (const row of card.used) add('loyalty:used:' + row.id, 'Fidelidade', 'Recompensa resgatada', client.name + ' · ' + row.service, href, row.at);
  }
  for (const buy of data.purchases) if (!buy.paidAt) {
    const href = '/fornecedores#' + buy.supplierId;
    add('purchase:pending:' + buy.id, 'Fornecedores', 'Compra com pagamento pendente', buy.description, href);
    if (buy.due <= horizon) add('purchase:due:' + buy.id + ':' + (buy.due < today ? 'late' : 'near'), 'Fornecedores',
      buy.due < today ? 'Pagamento de fornecedor atrasado' : 'Pagamento de fornecedor próximo do vencimento', buy.description, href);
  }
  for (const buy of data.purchases) if (buy.deliveryDate && !buy.receivedAt && buy.deliveryDate <= horizon) {
    const late = buy.deliveryDate < today;
    add('purchase:delivery:' + buy.id + ':' + (late ? 'late' : 'near'), 'Fornecedores',
      late ? 'Entrega de fornecedor atrasada' : 'Entrega de fornecedor próxima', buy.description, '/fornecedores#' + buy.supplierId);
  }
  for (const row of db.vehicles) {
    const label = row.client.name + ' · ' + row.client.model;
    if (row.status === 'Finalizado') add('yard:ready:' + row.id, 'Operação', 'Veículo pronto para retirada', label, '/#yard-title', row.finalizedAt ?? at);
    else if (localDate(new Date(row.arrivedAt)) < today) add('yard:pending:' + row.id, 'Operação', 'Atendimento pendente no pátio', label, '/#yard-title');
  }
  for (const row of db.completed ?? []) add('yard:completed:' + row.id, 'Operação', 'Atendimento concluído', row.client.name + ' · ' + row.client.model, '/clientes', row.completedAt);
  for (const expense of expenses.filter(row => row.active !== false)) {
    for (const date of [now, daysAhead]) {
      const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
      const due = localDate(new Date(date.getFullYear(), date.getMonth(), Math.min(last, expense.diaVencimento)));
      if (due >= today && due <= horizon) add('expense:' + expense.id + ':' + due, 'Operação', 'Despesa recorrente próxima do vencimento', expense.descricao, '/caixa');
    }
  }
  return alerts;
}
