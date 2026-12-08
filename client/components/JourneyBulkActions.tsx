import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { ChevronDown, Copy, Link2, Trash2, X } from 'lucide-react';
import { Button } from './ui/button.tsx';
import { defineText, englishPlural, formatNumber, russianPlural, useText } from '../i18n.ts';
import { shortcutDisplay } from '../shortcut-format.ts';
import '../journey-editor.css';

const text = defineText({
  count: (count: number) => formatNumber(count, 3, 'en'),
  selected: (count: number): string => englishPlural(count, ' step selected', ' steps selected'),
  selectAll: 'Select all',
  chain: 'Dependency Chain',
  duplicate: 'Duplicate',
  duplicateInJourney: (count: number) => `Duplicate ${formatNumber(count, 3, 'en')} ${englishPlural(count, 'step', 'steps')} in Journey`,
  delete: 'Delete',
  actions: 'Selected step actions',
  selectedTitle: (count: number, total: number) => `${formatNumber(count, 3, 'en')} of ${formatNumber(total, 3, 'en')} ${englishPlural(total, 'step', 'steps')} selected`,
  selectAllTitle: 'Select all steps',
  selectAllKeys: 'Ctrl/Cmd+A', escapeKey: 'Escape',
  selectionActions: 'Selection actions',
  chainTitle: 'Chain the selected steps in their listed order',
  duplicateTitle: 'Duplicate the selected steps into this or another Journey',
  deleteTitle: 'Delete selected steps',
  clear: 'Clear selection',
}, {
  count: (count: number) => formatNumber(count, 3, 'ru'),
  selected: (count: number): string => russianPlural(count, ' шаг выбран', ' шага выбраны', ' шагов выбрано'),
  selectAll: 'Выбрать все',
  chain: 'Цепочка зависимостей',
  duplicate: 'Дублировать',
  duplicateInJourney: (count: number) => `Дублировать ${formatNumber(count, 3, 'ru')} ${russianPlural(count, 'шаг', 'шага', 'шагов')} в Journey`,
  delete: 'Удалить',
  actions: 'Действия с выбранными шагами',
  selectedTitle: (count: number, total: number) => `Выбрано ${formatNumber(count, 3, 'ru')} из ${formatNumber(total, 3, 'ru')} ${russianPlural(total, 'шага', 'шагов', 'шагов')}`,
  selectAllTitle: 'Выбрать все шаги',
  selectAllKeys: 'Ctrl/Cmd+A', escapeKey: 'Escape',
  selectionActions: 'Действия с выделением',
  chainTitle: 'Выстроить зависимости выбранных шагов по порядку следования',
  duplicateTitle: 'Дублировать выбранные шаги в этот или другой Journey',
  deleteTitle: 'Удалить выбранные шаги',
  clear: 'Снять выбор',
});

// The Journey bulk toolbar occupies the same 48px header slot as the normal toolbar.
// JourneyEditor handles dependencies, duplication and deletion; targets include the current Journey.
// JourneyEditor also warns when duplication removes external dependencies.
export function JourneyBulkActions(props: {
  count: number; total: number; disabled: boolean; targets: { id: string; title: string; disabled?: boolean }[];
  onSelectAll: () => void; onClear: () => void; onChain: () => void; onDuplicate: (journeyId: string) => void; onDelete: () => void;
}) {
  const { count, total, disabled, targets, onSelectAll, onClear, onChain, onDuplicate, onDelete } = props;
  const t = useText(text);
  if (count <= 0) return null;
  const duplicateBlocked = disabled || targets.length === 0 || targets.every(target => target.disabled);
  return <header className="journey-bulk-heading" aria-label={t.actions} aria-busy={disabled}>
    <strong className="journey-bulk-count" aria-live="polite" title={t.selectedTitle(count, total)}><span>{t.count(count)}</span>{t.selected(count)}</strong>
    <Button variant="ghost" size="sm" disabled={disabled || count >= total} onClick={onSelectAll} aria-keyshortcuts="Control+A Meta+A" title={`${t.selectAllTitle} · ${shortcutDisplay({ key: 'KeyA', modifiers: ['primary'] }, t.selectAllKeys)}`}>{t.selectAll}</Button>
    <span className="journey-bulk-divider" aria-hidden="true" />
    <div className="journey-bulk-buttons" role="group" aria-label={t.selectionActions}>
      {count >= 2 && <Button variant="ghost" size="sm" disabled={disabled} onClick={onChain} title={t.chainTitle}><Link2 size={14} />{t.chain}</Button>}
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild><Button variant="ghost" size="sm" disabled={duplicateBlocked} title={t.duplicateTitle}><Copy size={13} />{t.duplicate}<ChevronDown size={13} /></Button></DropdownMenu.Trigger>
        <DropdownMenu.Portal><DropdownMenu.Content className="journey-editor-menu" align="end" sideOffset={6}>
          <DropdownMenu.Label className="journey-editor-menu-label">{t.duplicateInJourney(count)}</DropdownMenu.Label>
          {targets.map(target => <DropdownMenu.Item key={target.id} disabled={target.disabled} onSelect={() => onDuplicate(target.id)}><Copy size={13} />{target.title}</DropdownMenu.Item>)}
        </DropdownMenu.Content></DropdownMenu.Portal>
      </DropdownMenu.Root>
      <Button variant="ghost" size="sm" className="journey-bulk-delete" disabled={disabled} onClick={onDelete} title={t.deleteTitle}><Trash2 size={13} />{t.delete}</Button>
      <span className="journey-bulk-divider" aria-hidden="true" />
      <Button variant="ghost" size="icon" className="journey-bulk-clear" disabled={disabled} onClick={onClear} aria-label={t.clear} title={`${t.clear} · ${shortcutDisplay({ key: 'Escape' }, t.escapeKey)}`}><X size={18} /></Button>
    </div>
  </header>;
}
