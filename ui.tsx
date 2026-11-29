import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  BarChart3, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronsUpDown, Clock, Download, FileText, Hourglass, House, LineChart,
  ListOrdered, Pencil, PiggyBank, Plus, RotateCcw, Settings2, Sparkles, Target, Trash2, Upload, Wallet, X, type LucideIcon,
} from 'lucide-react';

/** Widget-style card with a tinted title row, like Apple Health / Fitness summaries. */
export function Section({ title, icon, aside, children, id, className }: { title: string; icon?: IconName; aside?: ReactNode; children: ReactNode; id?: string; className?: string }) {
  const hid = useId();
  return (
    <section className={`card${className ? ` ${className}` : ''}`} aria-labelledby={id ?? hid}>
      <div className="card-head">
        <h2 id={id ?? hid} className="card-title">
          {icon && <Icon name={icon} size={17} />}
          {title}
        </h2>
        {aside && <div className="card-aside">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

/** Large iOS-style page title that scrolls with the content. */
export function PageHeader({ title, eyebrow, accessory }: { title: string; eyebrow?: string; accessory?: ReactNode }) {
  return (
    <header className="large-title">
      <div>
        {eyebrow && <p className="lt-eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
      </div>
      {accessory && <div className="lt-accessory">{accessory}</div>}
    </header>
  );
}

/** iOS inset grouped list. */
export function Group({ header, footer, children }: { header?: string; footer?: ReactNode; children: ReactNode }) {
  return (
    <section className="group">
      {header && <h2 className="group-header">{header}</h2>}
      <div className="group-body">{children}</div>
      {footer && <div className="group-footer">{footer}</div>}
    </section>
  );
}

export function Tile({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'good' | 'bad' }) {
  return (
    <div className={`tile${tone ? ` tone-${tone}` : ''}`}>
      <span className="tile-label">{label}</span>
      <span className="tile-value">{value}</span>
      {sub !== undefined && <span className="tile-sub">{sub || '\u00a0'}</span>}
    </div>
  );
}

/** Label/value list row used for read-only figures. */
export function KV({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'good' | 'bad' }) {
  return (
    <div className="kv-row">
      <dt>{label}</dt>
      <dd className={tone ? `tone-${tone}` : undefined}>
        <span className="kv-value">{value}</span>
        {sub && <span className="kv-sub">{sub}</span>}
      </dd>
    </div>
  );
}

export function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  const titleId = useId();

  // Keep the pop-up centred in the visible area, so it rises above the on-screen keyboard.
  useEffect(() => {
    const vv = window.visualViewport;
    const el = backdrop.current;
    if (!vv || !el) return;
    const fit = () => {
      el.style.top = `${vv.offsetTop}px`;
      el.style.height = `${vv.height}px`;
      el.classList.toggle('kb', window.innerHeight - vv.height > 120);
    };
    fit();
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    return () => {
      vv.removeEventListener('resize', fit);
      vv.removeEventListener('scroll', fit);
    };
  }, []);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const first = el?.querySelector<HTMLElement>('input, select, button:not(.modal-close), [tabindex]');
    (first ?? el)?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
      if (e.key === 'Tab' && el) {
        const f = [...el.querySelectorAll<HTMLElement>('button, input, select, a[href], [tabindex]:not([tabindex="-1"])')].filter((x) => !x.hasAttribute('disabled'));
        if (!f.length) return;
        const a = f[0], z = f[f.length - 1];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
        else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.classList.add('modal-open');
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('modal-open');
      prev?.focus?.({ preventScroll: true });
    };
  }, [onClose]);

  return createPortal(
    <div className="modal-backdrop" ref={backdrop} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={ref} tabIndex={-1}>
        <header className="modal-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="icon-btn modal-close" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

export function Confirm({
  title, message, confirmLabel, danger, onConfirm, onCancel,
}: { title: string; message: ReactNode; confirmLabel: string; danger?: boolean; onConfirm: () => void; onCancel: () => void }) {
  return (
    <Modal
      title={title}
      onClose={onCancel}
      footer={
        <>
          <button type="button" className="btn" onClick={onCancel}>Cancel</button>
          <button type="button" className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm}>{confirmLabel}</button>
        </>
      }
    >
      <div className="confirm-msg">{message}</div>
    </Modal>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange, label, full }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string; full?: boolean }) {
  return (
    <div className={`segmented${full ? ' segmented-full' : ''}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, children, hint, error }: { label: string; children: (id: string) => ReactNode; hint?: ReactNode; error?: string | null }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {error ? <p className="field-error" role="alert">{error}</p> : hint ? <p className="field-hint">{hint}</p> : null}
    </div>
  );
}

const ICONS: Record<string, LucideIcon> = {
  home: House,
  log: CalendarDays,
  settings: Settings2,
  close: X,
  left: ChevronLeft,
  right: ChevronRight,
  check: Check,
  plus: Plus,
  edit: Pencil,
  trash: Trash2,
  clock: Clock,
  hourglass: Hourglass,
  wallet: Wallet,
  target: Target,
  sparkles: Sparkles,
  bars: BarChart3,
  line: LineChart,
  list: ListOrdered,
  piggy: PiggyBank,
  download: Download,
  upload: Upload,
  file: FileText,
  updown: ChevronsUpDown,
  down: ChevronDown,
  reset: RotateCcw,
};

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 20, stroke = 1.9 }: { name: IconName; size?: number; stroke?: number }) {
  const C = ICONS[name];
  return <C size={size} strokeWidth={stroke} aria-hidden="true" />;
}

export function Swatch({ color }: { color: string }) {
  return <span className="swatch" style={{ background: color }} aria-hidden="true" />;
}
