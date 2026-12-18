export const pages = {
  reception: { label: 'Recepção', path: '/' },
  clients: { label: 'Clientes', path: '/clientes' },
  cash: { label: 'Caixa', path: '/caixa' },
  quotes: { label: 'Orçamentos', path: '/orcamentos' },
  suppliers: { label: 'Fornecedores', path: '/fornecedores' },
  loyalty: { label: 'Fidelidade', path: '/fidelidade' },
  notifications: { label: 'Notificações', path: '/notificacoes' },
  marketing: { label: 'Marketing', path: '/marketing' },
} as const;

export type Page = keyof typeof pages;

export function pageFromPath(path: string): Page {
  const normalized = path.replace(/\/$/, '') || '/';
  return (Object.keys(pages) as Page[]).find(page => pages[page].path === normalized) ?? 'reception';
}
