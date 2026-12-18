import { useId, useState } from 'react';
import { Search } from 'lucide-react';
import { normalizeText } from '../../lib/customer-search';

export function SearchPicker<T>({ label, placeholder, rows, keyOf, title, description, matches, onSelect, browse = false }: {
  label: string; placeholder?: string; rows: T[]; keyOf: (row: T) => string; title: (row: T) => string;
  description?: (row: T) => string; matches?: (query: string, row: T) => boolean;
  onSelect: (row: T) => void; browse?: boolean;
}) {
  const id = useId();
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(false);
  const results = expanded && (browse || query.trim()) ? rows.filter(row => matches ? matches(query, row)
    : normalizeText(title(row) + ' ' + (description?.(row) ?? '')).includes(normalizeText(query))).slice(0, 8) : [];
  function select(row: T) { onSelect(row); setExpanded(false); setQuery(''); }
  return <div className="record-picker" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setExpanded(false); }}>
    <label htmlFor={id}>{label}</label>
    <div className="record-search"><Search size={17} aria-hidden="true"/><input id={id} type="search" value={query} placeholder={placeholder}
      onFocus={() => setExpanded(true)} onChange={event => { setExpanded(true); setQuery(event.target.value); }}
      onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); setExpanded(false); }
        if (event.key === 'ArrowDown' && results.length) { event.preventDefault(); event.currentTarget.closest('.record-picker')?.querySelector('button')?.focus(); }
        if (event.key === 'Enter') { event.preventDefault(); if (results.length === 1) select(results[0]); }
      }}/></div>
    {expanded && (browse || !!query.trim()) && <ul className="record-options" aria-label={label + ' · resultados'}>
      {results.map(row => <li key={keyOf(row)}><button type="button" onClick={() => select(row)}><strong>{title(row)}</strong>{description && <small>{description(row)}</small>}</button></li>)}
      {!results.length && <li className="muted">Nenhum resultado.</li>}
    </ul>}
  </div>;
}
