import { useEffect, useState } from 'react';
import { Layout } from './components/Layout';
import { Reception } from './pages/Reception';
import { Cash } from './pages/Cash';
import { Quotes } from './pages/Quotes';
import { Suppliers } from './pages/Suppliers';
import { Loyalty } from './pages/Loyalty';
import { Notifications } from './pages/Notifications';
import { operations, loyaltyCard, quoteStatus, quoteTotal } from './lib/operations';
import { pendingAlerts } from './lib/notifications';
import { currency } from './lib/format';
import { commitDatabase, useDatabase } from './lib/store';
import { BackupControls } from './components/BackupControls';
import { Marketing } from './pages/Marketing';
import { Clients } from './pages/Clients';
import { localDate } from './lib/format';
import { pageFromPath, pages, type Page } from './lib/navigation';

const currentPage = () => pageFromPath(window.location.pathname);
const views = { reception: Reception, clients: Clients, marketing: Marketing, quotes: Quotes, suppliers: Suppliers, loyalty: Loyalty, notifications: Notifications };
export default function App() {
  const [page, setPage] = useState<Page>(currentPage);
  const { db, expenses, error } = useDatabase();
  const [clock, setClock] = useState(() => new Date());
  const [alertError, setAlertError] = useState('');
  useEffect(() => {
    const timer = setInterval(() => setClock(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (error || !pendingAlerts(db, expenses, clock).length) return;
    try {
      commitDatabase(current => {
        const data = operations(current);
        return { ...current, operations: { ...data, alerts: [...data.alerts, ...pendingAlerts(current, expenses, clock)] } };
      });
      setAlertError('');
    } catch (cause) { setAlertError((cause as Error).message); }
  }, [db, expenses, clock, error]);
  const op = operations(db);
  const unread = op.alerts.filter(row => !row.read && !row.archived).length;
  const pending = op.quotes.filter(row => ['Pendente', 'Enviado'].includes(quoteStatus(row)));
  const [month, setMonth] = useState(() => localDate().slice(0, 7));
  useEffect(() => { const onPop = () => setPage(currentPage()); window.addEventListener('popstate', onPop); return () => window.removeEventListener('popstate', onPop); }, []);
  useEffect(() => { document.title = `${pages[page].label} — WR Lava Rápido`; }, [page]);
  function navigate(next: Page) { if (next === page) return; history.pushState(null, '', pages[next].path); setPage(next); window.scrollTo(0, 0); }
  const View = page === 'cash' ? null : views[page];
  return <Layout page={page} unread={unread} yardCount={error ? null : db.vehicles.length} onNavigate={navigate}>{error && <div role="alert" className="notice error mb-6 no-print">{error} As alterações estão bloqueadas para preservar seus registros.</div>}{alertError && <p role="alert">{alertError}</p>}{page === 'reception' && !error && <nav aria-label="Atalhos da operação" className="flex flex-wrap gap-2 mb-4">
    <a className="secondary" href="/orcamentos?novo">Novo orçamento</a>
    <a className="secondary" href="/fornecedores?novo">Novo fornecedor</a>
    <button className="secondary" onClick={() => navigate('quotes')}>Orçamentos · {pending.length} aguardando · {currency(pending.reduce((sum, row) => sum + quoteTotal(row).total, 0))}</button>
    <button className="secondary" onClick={() => navigate('suppliers')}>Fornecedores · {op.suppliers.filter(row => row.active).length} ativos</button>
    <button className="secondary" onClick={() => navigate('loyalty')}>Fidelidade · {op.members.filter(row => !row.archived && loyaltyCard(db, row, clock).ready).length} recompensas</button>
    <button className="secondary" onClick={() => navigate('notifications')}>Notificações · {unread} não lidas</button>
  </nav>}{page === 'cash' ? <Cash month={month} setMonth={setMonth}/> : View && <View/>}{page === 'cash' && <BackupControls/>}</Layout>;
}
