import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { AtSign, Building2, Phone, UserRound } from 'lucide-react';
import { ApiError, fieldErrors } from '../lib/api';
import { useSaveContact } from '../lib/queries';
import type { Contact, ContactInput, ContactRef } from '../lib/types';
import { isEmail } from './EmailListInput';
import { Modal } from './Modal';
import { SearchPicker } from './SearchPicker';
import { useToast } from './Toast';
import { ErrorNote, Field, Spinner } from './ui';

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

const matchesContact = (c: Contact, q: string) => [c.name, c.contactPerson, c.email, c.phone].some((v) => v?.toLowerCase().includes(q));

/** Chooses a client from the contact list, with "add new" at the bottom, and shows its details. */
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
  return (
    <div>
      <SearchPicker
        id={id}
        items={contacts}
        value={value}
        onChange={onChange}
        onCreateNew={onCreateNew}
        matches={matchesContact}
        placeholder="Search your contacts…"
        emptyText="No contacts yet"
        createText={(name) => (
          <>
            Add <strong>“{name}”</strong> as a new contact
          </>
        )}
        renderItem={(c) => (
          <>
            <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-incoming/15 text-xs font-semibold text-fg">{c.name.slice(0, 1).toUpperCase()}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-fg">{c.name}</span>
              <span className="block truncate text-xs text-fg-subtle">{[c.contactPerson, c.email, c.phone].filter(Boolean).join(' · ') || 'No details yet'}</span>
            </span>
          </>
        )}
        invalid={invalid}
        disabled={disabled}
        autoFocus
      />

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
