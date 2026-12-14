import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AtSign, Building2, Check, ChevronsUpDown, Phone, Plus, Search, UserRound } from 'lucide-react';
import { ApiError, fieldErrors } from '../lib/api';
import { useSaveContact } from '../lib/queries';
import type { Contact, ContactInput, ContactRef } from '../lib/types';
import { isEmail } from './EmailListInput';
import { Modal } from './Modal';
import { useToast } from './Toast';
import { ErrorNote, Field, Spinner, cx } from './ui';

/* ---------- add / edit form ---------- */

export function ContactFormModal({
  open,
  onClose,
  contact,
  initialName = '',
  readOnly,
  onSaved,
  children,
}: {
  open: boolean;
  onClose: () => void;
  contact: Contact | null;
  initialName?: string;
  readOnly?: boolean;
  onSaved?: (c: Contact) => void;
  children?: ReactNode;
}) {
  const save = useSaveContact();
  const toast = useToast();
  const uid = useId();
  const [f, setF] = useState<Record<keyof ContactInput, string>>({ name: '', contactPerson: '', email: '', phone: '', notes: '' });
  const [local, setLocal] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setF({
      name: contact?.name ?? initialName,
      contactPerson: contact?.contactPerson ?? '',
      email: contact?.email ?? '',
      phone: contact?.phone ?? '',
      notes: contact?.notes ?? '',
    });
    setLocal({});
    save.reset();
  }, [open, contact, initialName]);

  const set = (k: keyof ContactInput, v: string) => setF((s) => ({ ...s, [k]: v }));
  const errs = { ...fieldErrors(save.error), ...local };
  const general = save.error instanceof ApiError && !save.error.fields.length ? save.error.message : null;
  const id = (k: string) => `${uid}-${k}`;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    const v: Record<string, string> = {};
    if (!f.name.trim()) v.name = 'Required';
    if (f.email.trim() && !isEmail(f.email.trim().toLowerCase())) v.email = 'Enter a valid e-mail';
    if (f.phone.trim() && !/^[0-9+()\-./\s]+$/.test(f.phone.trim())) v.phone = 'Only digits, spaces and + ( ) - . /';
    setLocal(v);
    if (Object.keys(v).length) return;
    try {
      const res = await save.mutateAsync({
        id: contact?.id,
        input: {
          name: f.name.trim(),
          contactPerson: f.contactPerson.trim() || null,
          email: f.email.trim().toLowerCase() || null,
          phone: f.phone.trim() || null,
          notes: f.notes.trim() || null,
        },
      });
      toast({ tone: 'success', title: contact ? 'Contact updated' : 'Contact added', message: res.contact.name });
      onSaved?.(res.contact);
      onClose();
    } catch {
      /* shown inline */
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={readOnly ? 'Contact' : contact ? 'Edit contact' : 'New contact'}
      subtitle={contact ? contact.name : 'A client you sell licenses to'}
      footer={
        readOnly ? (
          <button className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
        ) : (
          <>
            <button className="btn btn-ghost" type="button" onClick={onClose}>
              Cancel
            </button>
            <button className="btn btn-primary" type="submit" form={id('form')} disabled={save.isPending}>
              {save.isPending && <Spinner />} {contact ? 'Save changes' : 'Add contact'}
            </button>
          </>
        )
      }
    >
      <form id={id('form')} onSubmit={submit} noValidate>
        <fieldset disabled={readOnly} className="space-y-4">
          {general && <ErrorNote>{general}</ErrorNote>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Client / business name" error={errs.name} htmlFor={id('name')}>
              <input id={id('name')} className="input" value={f.name} onChange={(e) => set('name', e.target.value)} maxLength={200} aria-invalid={!!errs.name} data-autofocus />
            </Field>
            <Field label="Contact person" error={errs.contactPerson} htmlFor={id('person')}>
              <input id={id('person')} className="input" value={f.contactPerson} onChange={(e) => set('contactPerson', e.target.value)} maxLength={120} placeholder="Optional" />
            </Field>
            <Field label="E-mail" error={errs.email} hint="Used for renewal e-mails to this client" htmlFor={id('email')}>
              <input id={id('email')} className="input" type="email" inputMode="email" autoComplete="off" value={f.email} onChange={(e) => set('email', e.target.value)} maxLength={254} aria-invalid={!!errs.email} />
            </Field>
            <Field label="Phone" error={errs.phone} htmlFor={id('phone')}>
              <input id={id('phone')} className="input tabular" type="tel" inputMode="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} maxLength={40} aria-invalid={!!errs.phone} />
            </Field>
          </div>
          <Field label="Notes" error={errs.notes} htmlFor={id('notes')}>
            <textarea id={id('notes')} className="input min-h-20 resize-y" rows={3} value={f.notes} onChange={(e) => set('notes', e.target.value)} maxLength={2000} />
          </Field>
          {children}
        </fieldset>
      </form>
    </Modal>
  );
}

/* ---------- searchable picker ---------- */

type Option = { kind: 'contact'; contact: Contact } | { kind: 'new'; name: string };

/**
 * Combobox for choosing a client from the contact list, with "add new" at the
 * bottom. Keyboard: ↑ ↓ to move, Enter to choose, Esc to close.
 */
export function ContactPicker({
  id,
  contacts,
  value,
  onChange,
  onCreateNew,
  invalid,
  disabled,
}: {
  id: string;
  contacts: Contact[];
  value: string | null;
  onChange: (c: ContactRef) => void;
  onCreateNew?: (name: string) => void;
  invalid?: boolean;
  disabled?: boolean;
}) {
  const selected = contacts.find((c) => c.id === value) ?? null;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listId = `${id}-list`;

  const options = useMemo<Option[]>(() => {
    const q = query.trim().toLowerCase();
    const matches = contacts
      .filter((c) => !q || [c.name, c.contactPerson, c.email, c.phone].some((v) => v?.toLowerCase().includes(q)))
      .slice(0, 50)
      .map((contact): Option => ({ kind: 'contact', contact }));
    const exact = contacts.some((c) => c.name.toLowerCase() === q);
    if (onCreateNew && q && !exact) matches.push({ kind: 'new', name: query.trim() });
    return matches;
  }, [contacts, query, onCreateNew]);

  useEffect(() => setActive(0), [query, open]);

  const choose = (o: Option | undefined) => {
    if (!o) return;
    setOpen(false);
    setQuery('');
    if (o.kind === 'contact') onChange(o.contact);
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
          ref={input}
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && options[active] ? `${id}-opt-${active}` : undefined}
          aria-invalid={invalid}
          disabled={disabled}
          className="input pl-9 pr-9"
          placeholder={selected ? selected.name : 'Search your contacts…'}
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
          data-autofocus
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
            {options.length === 0 && <li className="px-3 py-2.5 text-sm text-fg-subtle">No contacts yet</li>}
            {options.map((o, i) => (
              <li
                key={o.kind === 'contact' ? o.contact.id : 'new'}
                id={`${id}-opt-${i}`}
                role="option"
                aria-selected={o.kind === 'contact' && o.contact.id === value}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(o)}
                className={cx('flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm', i === active ? 'bg-white/[0.08]' : '')}
              >
                {o.kind === 'contact' ? (
                  <>
                    <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-incoming/15 text-xs font-semibold text-fg">{o.contact.name.slice(0, 1).toUpperCase()}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-fg">{o.contact.name}</span>
                      <span className="block truncate text-xs text-fg-subtle">{[o.contact.contactPerson, o.contact.email, o.contact.phone].filter(Boolean).join(' · ') || 'No details yet'}</span>
                    </span>
                    {o.contact.id === value && <Check className="size-4 text-brand-blue" aria-hidden />}
                  </>
                ) : (
                  <>
                    <span className="grid size-7 shrink-0 place-items-center rounded-lg border border-dashed border-white/20 text-fg-muted">
                      <Plus className="size-4" />
                    </span>
                    <span className="text-fg">
                      Add <strong>“{o.name}”</strong> as a new contact
                    </span>
                  </>
                )}
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>

      {selected && (
        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-fg-subtle">
          {selected.contactPerson && (
            <span className="inline-flex items-center gap-1">
              <UserRound className="size-3.5" aria-hidden /> {selected.contactPerson}
            </span>
          )}
          {selected.email && (
            <span className="inline-flex items-center gap-1">
              <AtSign className="size-3.5" aria-hidden /> {selected.email}
            </span>
          )}
          {selected.phone && (
            <span className="inline-flex items-center gap-1">
              <Phone className="size-3.5" aria-hidden /> {selected.phone}
            </span>
          )}
          {!selected.contactPerson && !selected.email && !selected.phone && (
            <span className="inline-flex items-center gap-1">
              <Building2 className="size-3.5" aria-hidden /> No phone or e-mail yet: add them on the Contacts page
            </span>
          )}
        </div>
      )}
    </div>
  );
}
