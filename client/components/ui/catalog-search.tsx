import { LoaderCircle, Search, X } from 'lucide-react';
import type { Ref } from 'react';

/** `count` (2026-11-29): a short match count shown inside the field while it holds a query, so the results below keep
 *  their place; the page announces the same count in its own status. */
export function CatalogSearch({ inputRef, label, value, onChange, placeholder, disabled, loading, toolbar, clear, count }: {
  inputRef: Ref<HTMLInputElement>; label: string; value: string; onChange: (value: string) => void; placeholder: string;
  disabled: boolean; loading?: boolean; toolbar?: boolean; clear?: { label: string; title: string; onClick: () => void }; count?: string;
}) {
  return <label className={`catalog-search control-field${toolbar ? ' deck-toolbar-search' : ''}`}>
    {loading ? <LoaderCircle size={20} className="spin" aria-hidden="true" /> : <Search size={toolbar ? 14 : 20} aria-hidden="true" />}
    <span className="visually-hidden">{label}</span>
    <input ref={inputRef} type="search" value={value} disabled={disabled} onChange={event => onChange(event.target.value)} placeholder={placeholder} />
    {value && count && <span className="catalog-search-count page-number" aria-hidden="true">{count}</span>}
    {value && clear && <button type="button" className="button-ghost" disabled={disabled} onClick={clear.onClick} aria-label={clear.label} title={clear.title}><X size={14} /></button>}
  </label>;
}
