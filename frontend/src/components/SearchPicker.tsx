import { useEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronsUpDown, Plus, Search } from 'lucide-react';
import { cx } from './ui';

type Option<T> = { kind: 'item'; item: T } | { kind: 'new'; name: string };

const byName = (item: { name: string }, q: string) => item.name.toLowerCase().includes(q);

/**
 * Combobox for choosing one entry of a list (contacts, products), with "add
 * new" at the bottom when the search matches no name exactly.
 * Keyboard: ↑ ↓ to move, Enter to choose, Esc to close.
 */
export function SearchPicker<T extends { id: string; name: string }>({
  id,
  items,
  value,
  onChange,
  onCreateNew,
  matches = byName,
  renderItem,
  placeholder,
  emptyText,
  createText,
  invalid,
  disabled,
  autoFocus,
}: {
  id: string;
  items: T[];
  value: string | null;
  onChange: (item: T) => void;
  onCreateNew?: (name: string) => void;
  /** Whether `item` matches the lower-cased search text `q`. */
  matches?: (item: T, q: string) => boolean;
  /** Everything in an option row left of the check mark. */
  renderItem: (item: T) => ReactNode;
  placeholder: string;
  emptyText: string;
  /** The "add new" row's text for the typed name. */
  createText: (name: string) => ReactNode;
  invalid?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  const selected = items.find((i) => i.id === value) ?? null;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listId = `${id}-list`;

  const options = useMemo<Option<T>[]>(() => {
    const q = query.trim().toLowerCase();
    const list = items
      .filter((item) => !q || matches(item, q))
      .slice(0, 50)
      .map((item): Option<T> => ({ kind: 'item', item }));
    const exact = items.some((i) => i.name.toLowerCase() === q);
    if (onCreateNew && q && !exact) list.push({ kind: 'new', name: query.trim() });
    return list;
  }, [items, query, onCreateNew, matches]);

  useEffect(() => setActive(0), [query, open]);

  const choose = (o: Option<T> | undefined) => {
    if (!o) return;
    setOpen(false);
    setQuery('');
    if (o.kind === 'item') onChange(o.item);
    else onCreateNew?.(o.name);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) setOpen(true);
      else setActive((a) => Math.min(a + 1, options.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      if (open) {
        e.preventDefault();
        choose(options[active]);
      }
    } else if (e.key === 'Escape' && open) {
      e.stopPropagation();
      e.nativeEvent.stopImmediatePropagation();
      setOpen(false);
    }
  };

  return (
    <div className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
        <input
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && options[active] ? `${id}-opt-${active}` : undefined}
          aria-invalid={invalid}
          disabled={disabled}
          className="input pl-9 pr-9"
          placeholder={selected ? selected.name : placeholder}
          value={open ? query : (selected?.name ?? '')}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          autoComplete="off"
          data-autofocus={autoFocus ? true : undefined}
        />
        <ChevronsUpDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
      </div>

      <AnimatePresence>
        {open && (
          <motion.ul
            id={listId}
            role="listbox"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.12 }}
            className="glass-strong absolute inset-x-0 top-full z-20 mt-1.5 max-h-64 overflow-y-auto rounded-xl p-1 shadow-[0_20px_50px_-15px_rgba(0,0,0,0.9)]"
          >
            {options.length === 0 && <li className="px-3 py-2.5 text-sm text-fg-subtle">{emptyText}</li>}
            {options.map((o, i) => (
              <li
                key={o.kind === 'item' ? o.item.id : 'new'}
                id={`${id}-opt-${i}`}
                role="option"
                aria-selected={o.kind === 'item' && o.item.id === value}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(o)}
                className={cx('flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm', i === active ? 'bg-white/[0.08]' : '')}
              >
                {o.kind === 'item' ? (
                  <>
                    {renderItem(o.item)}
                    {o.item.id === value && <Check className="size-4 shrink-0 text-brand-blue" aria-hidden />}
                  </>
                ) : (
                  <>
                    <span className="grid size-7 shrink-0 place-items-center rounded-lg border border-dashed border-white/20 text-fg-muted">
                      <Plus className="size-4" />
                    </span>
                    <span className="text-fg">{createText(o.name)}</span>
                  </>
                )}
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
