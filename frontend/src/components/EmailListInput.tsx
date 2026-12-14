import { useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Plus, X } from 'lucide-react';
import { cx } from './ui';

const EMAIL = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]{2,}$/;
export const isEmail = (s: string) => EMAIL.test(s) && s.length <= 254;

/**
 * A list of e-mail addresses as removable chips. Type and press Enter, comma or
 * space, or paste several at once. Invalid addresses are refused with a hint.
 */
export function EmailListInput({
  id,
  value,
  onChange,
  placeholder = 'name@company.com',
  max = 10,
  invalid,
  suggestions = [],
  disabled,
}: {
  id?: string;
  value: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  max?: number;
  invalid?: boolean;
  /** Quick-add buttons shown under the field for addresses not in the list yet. */
  suggestions?: { email: string; label: string }[];
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState('');
  const [hint, setHint] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const add = (raw: string) => {
    const parts = raw.split(/[\s,;]+/).map((p) => p.trim().toLowerCase()).filter(Boolean);
    if (!parts.length) return true;
    const next = [...value];
    const bad: string[] = [];
    for (const p of parts) {
      if (!isEmail(p)) bad.push(p);
      else if (!next.includes(p)) {
        if (next.length >= max) {
          setHint(`At most ${max} addresses`);
          break;
        }
        next.push(p);
      }
    }
    if (next.length !== value.length) onChange(next);
    if (bad.length) {
      setHint(`Not a valid e-mail: ${bad[0]}`);
      setDraft(bad.join(' '));
      return false;
    }
    setHint(null);
    setDraft('');
    return true;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',' || e.key === ';' || (e.key === ' ' && draft.trim())) {
      e.preventDefault();
      add(draft);
    } else if (e.key === 'Backspace' && !draft && value.length) {
      onChange(value.slice(0, -1));
    }
  };

  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text');
    if (/[\s,;]/.test(text.trim())) {
      e.preventDefault();
      add(`${draft} ${text}`);
    }
  };

  const remaining = suggestions.filter((s) => !value.includes(s.email.toLowerCase()));

  return (
    <div>
      <div
        className={cx('input flex min-h-[42px] cursor-text flex-wrap items-center gap-1.5 py-1.5', disabled && 'pointer-events-none opacity-70')}
        aria-invalid={invalid || !!hint}
        onClick={() => input.current?.focus()}
      >
        <AnimatePresence initial={false}>
          {value.map((email) => (
            <motion.span
              key={email}
              layout
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85 }}
              transition={{ duration: 0.15 }}
              className="inline-flex max-w-full items-center gap-1 rounded-lg border border-brand-indigo/30 bg-brand-indigo/15 py-0.5 pl-2 pr-0.5 text-xs text-fg"
            >
              <span className="truncate">{email}</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onChange(value.filter((v) => v !== email));
                }}
                className="rounded-md p-0.5 text-fg-muted hover:bg-white/10 hover:text-fg"
                aria-label={`Remove ${email}`}
              >
                <X className="size-3.5" />
              </button>
            </motion.span>
          ))}
        </AnimatePresence>
        <input
          ref={input}
          id={id}
          type="email"
          inputMode="email"
          autoComplete="off"
          spellCheck={false}
          className="min-w-40 flex-1 bg-transparent py-1 text-sm text-fg outline-none placeholder:text-fg-subtle"
          placeholder={value.length ? 'Add another…' : placeholder}
          value={draft}
          disabled={disabled}
          onChange={(e) => {
            setDraft(e.target.value);
            if (hint) setHint(null);
          }}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onBlur={() => draft && add(draft)}
          maxLength={254 * 3}
        />
      </div>
      {hint && <p className="mt-1 text-xs text-[color-mix(in_oklab,var(--color-critical)_70%,white)]">{hint}</p>}
      {remaining.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {remaining.map((s) => (
            <button
              key={s.email}
              type="button"
              onClick={() => add(s.email)}
              className="inline-flex items-center gap-1 rounded-lg border border-dashed border-white/15 px-2 py-0.5 text-xs text-fg-muted transition-colors hover:border-white/30 hover:text-fg"
            >
              <Plus className="size-3" /> {s.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
