import { useMemo, useState, type FormEvent } from 'react';
import type { Transaction } from './types';
import { useStore } from './store';
import { Icon, Modal } from './ui';
import { isValidISO } from './dates';
import { parsePounds, penceToInput } from './money';

interface Props {
  title?: string;
  initialDate: string;
  initialAmount?: number | null;
  existing?: Transaction;
  onClose: () => void;
  onSaved?: () => void;
}

export function TransactionModal({ title, initialDate, initialAmount, existing, onClose, onSaved }: Props) {
  const { data, addTransaction, updateTransaction, notify } = useStore();

  const lastUsed = useMemo(() => {
    let best: Transaction | null = null;
    for (const t of data.transactions) if (!best || t.createdAt > best.createdAt) best = t;
    return best?.categoryId;
  }, [data.transactions]);

  const options = data.categories.filter((c) => !c.archived || c.id === existing?.categoryId);
  const fallback = options.find((c) => c.id === lastUsed)?.id ?? options[0]?.id ?? '';

  const [date, setDate] = useState(existing?.date ?? initialDate);
  const [amount, setAmount] = useState(
    existing ? penceToInput(existing.amount) : initialAmount ? penceToInput(initialAmount) : '',
  );
  const [categoryId, setCategoryId] = useState(existing?.categoryId ?? fallback);
  const [errors, setErrors] = useState<{ date?: string; amount?: string; category?: string }>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const pence = parsePounds(amount);
    const errs: typeof errors = {};
    if (!isValidISO(date)) errs.date = 'Enter a valid date.';
    if (pence === null || pence <= 0) errs.amount = 'Enter an amount greater than £0, e.g. 4.50.';
    else if (pence > 100_000_000) errs.amount = 'Amount is too large.';
    if (!categoryId) errs.category = 'Choose a category.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    const ok = existing
      ? await updateTransaction({ ...existing, date, amount: pence!, categoryId })
      : await addTransaction({ date, amount: pence!, categoryId });
    setBusy(false);
    if (ok) {
      notify(existing ? 'Purchase updated' : 'Purchase saved');
      onSaved?.();
      onClose();
    }
  }

  return (
    <Modal title={title ?? (existing ? 'Edit purchase' : 'Log purchase')} onClose={onClose}>
      <form onSubmit={submit} noValidate className="form">
        <div className="amount-hero">
          <span aria-hidden="true">£</span>
          <input
            aria-label="Amount in pounds"
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            style={{ width: `${Math.max(4, amount.length) + 0.15}ch` }}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
            aria-invalid={!!errors.amount}
          />
        </div>
        <div className="group-body">
          <label className="row">
            <span className="row-label">Date</span>
            <input className="row-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} required aria-invalid={!!errors.date} />
          </label>
          <label className="row">
            <span className="row-label">Category</span>
            <span className="row-select">
              <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} required aria-invalid={!!errors.category}>
                {options.length === 0 && <option value="">None – add one in Settings</option>}
                {options.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}{c.archived ? ' (archived)' : ''}
                  </option>
                ))}
              </select>
              <Icon name="updown" size={15} />
            </span>
          </label>
        </div>
        {(errors.amount || errors.date || errors.category) && (
          <p className="field-error" role="alert">{errors.amount ?? errors.date ?? errors.category}</p>
        )}
        <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
          {existing ? 'Save changes' : 'Save purchase'}
        </button>
      </form>
    </Modal>
  );
}
