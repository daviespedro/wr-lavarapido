import { useState } from 'react';
import { useDatabase, updateRecurring } from '../lib/store';
import { currency, parseMoney } from '../lib/format';
import type { RecurringExpense } from '../lib/types';
import { Notice } from './Layout';

export function RecurringExpenses({ onRegistered }: { onRegistered: () => void }) {
  const { expenses, error } = useDatabase();
  const [editing, setEditing] = useState<RecurringExpense | null>(null);
  const [notice, setNotice] = useState<{ message: string; error?: boolean } | null>(null);
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget, data = new FormData(form);
    try {
      const expense: RecurringExpense = {
        id: editing?.id ?? crypto.randomUUID(), descricao: String(data.get('description')).trim(),
        valor: parseMoney(String(data.get('amount'))), diaVencimento: Number(data.get('day')), active: editing?.active ?? true,
      };
      updateRecurring(current => {
        if (editing && !current.some(item => item.id === editing.id)) throw new Error('Despesa removida em outra aba.');
        return editing ? current.map(item => item.id === editing.id ? expense : item) : [...current, expense];
      });
      onRegistered();
      setEditing(null);
      form.reset();
      setNotice({ message: 'Despesa salva. Os lançamentos já existentes são preservados; corrija-os em Gerenciar Lançamentos, se necessário.' });
    } catch (cause) { setNotice({ message: (cause as Error).message, error: true }); }
  }
  return <section className="transaction-panel panel no-print" aria-labelledby="recurring-title">
    <h2 id="recurring-title">Despesas recorrentes</h2>
    <p className="muted">Uma saída por mês na data do vencimento. Alterar ou pausar não modifica lançamentos já processados.</p>
    {notice && <Notice {...notice} onClose={() => setNotice(null)}/>}
    <form key={editing?.id ?? 'new'} className="recurring-form" onSubmit={submit}>
      <label className="field">Descrição<input name="description" maxLength={180} defaultValue={editing?.descricao ?? ''} required/></label>
      <label className="field">Valor (R$)<input name="amount" inputMode="decimal" defaultValue={editing ? (editing.valor / 100).toFixed(2) : ''} required/></label>
      <label className="field">Dia do vencimento<input name="day" type="number" min="1" max="31" step="1" defaultValue={editing?.diaVencimento ?? ''} required/></label>
      <button className="primary" disabled={!!error}>{editing ? 'Salvar despesa' : 'Cadastrar despesa'}</button>
      {editing && <button type="button" className="secondary" onClick={() => setEditing(null)}>Cancelar edição</button>}
    </form>
    {expenses.length > 0 && <ul className="record-list">{expenses.map(expense => <li key={expense.id}>
      <span>{expense.descricao} · dia {expense.diaVencimento} · {currency(expense.valor)}{expense.active === false && ' · Pausada'}</span>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="secondary" disabled={!!error} onClick={() => setEditing(expense)}>Editar</button>
        <button type="button" className="secondary" disabled={!!error} onClick={() => {
          try {
            updateRecurring(current => current.map(item => item.id === expense.id ? { ...item, active: item.active === false } : item));
            onRegistered(); setNotice({ message: 'Status da despesa atualizado.' });
          } catch (cause) { setNotice({ message: (cause as Error).message, error: true }); }
        }}>{expense.active === false ? 'Retomar' : 'Pausar'}</button>
        <button type="button" className="secondary danger-outline" disabled={!!error} aria-label={`Remover ${expense.descricao} dos lançamentos automáticos`} onClick={() => {
          if (!confirm('Remover esta despesa recorrente? As saídas já lançadas serão preservadas.')) return;
          try {
            updateRecurring(current => current.filter(item => item.id !== expense.id));
            if (editing?.id === expense.id) setEditing(null);
            setNotice({ message: 'Despesa removida dos próximos lançamentos.' });
          } catch (cause) { setNotice({ message: (cause as Error).message, error: true }); }
        }}>Remover</button>
      </div>
    </li>)}</ul>}
  </section>;
}
