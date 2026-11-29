import { useMemo, useRef, useState, type ReactNode } from 'react';
import type { Category, Transaction } from './types';
import { useStore } from './store';
import { CSV_TEMPLATE, buildExport, downloadText, parseImport, type ParsedRow } from './csv';
import { CATEGORY_PALETTE, uid } from './defaults';
import { fmtDate, isValidISO } from './dates';
import { fmt } from './money';
import { Field, Group, Icon, Modal, Section } from './ui';

const NEW = '__new__';

export function ImportExport() {
  const { data, model, updateSettings, notify } = useStore();
  const [exporting, setExporting] = useState(false);
  const earliest = data.transactions.reduce((m, t) => (t.date < m ? t.date : m), model.today);
  const [from, setFrom] = useState(earliest);
  const [to, setTo] = useState(model.today);
  const rangeErr = !isValidISO(from) || !isValidISO(to) ? 'Choose both dates.' : from > to ? 'The start date must be before the end date.' : null;
  const selected = rangeErr ? [] : data.transactions.filter((t) => t.date >= from && t.date <= to);

  const openExport = () => {
    setFrom(earliest);
    setTo(model.today);
    setExporting(true);
  };

  const doExport = async () => {
    if (!selected.length) return notify('There is no expenditure in that date range.', 'error');
    downloadText(`expenditure-${from}-to-${to}.csv`, buildExport(selected, model.catById));
    await updateSettings({ lastExportAt: model.today });
    notify(`Exported ${selected.length} purchase${selected.length === 1 ? '' : 's'}`);
    setExporting(false);
  };

  return (
    <>
      <Importer
        exportButton={
          <button type="button" className="row row-button row-action" onClick={openExport}>
            <span className="row-icon"><Icon name="upload" size={17} /></span>
            <span className="row-label">Export CSV</span>
            <Icon name="right" size={17} />
          </button>
        }
        templateButton={
          <button type="button" className="row row-button row-action" onClick={() => downloadText('expenditure-template.csv', CSV_TEMPLATE)}>
            <span className="row-icon icon-orange"><Icon name="file" size={17} /></span>
            <span className="row-label">Download template</span>
            <Icon name="right" size={17} />
          </button>
        }
      />
      {exporting && (
        <Modal
          title="Export expenditure"
          onClose={() => setExporting(false)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setExporting(false)}>Cancel</button>
              <button type="button" className="btn btn-primary" disabled={!!rangeErr || !selected.length} onClick={doExport}>Export CSV</button>
            </>
          }
        >
          <div className="form">
            <div className="group-body">
              <label className="row">
                <span className="row-label">From</span>
                <input className="row-input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
              </label>
              <label className="row">
                <span className="row-label">To</span>
                <input className="row-input" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
              </label>
            </div>
            {rangeErr && <p className="field-error" role="alert">{rangeErr}</p>}
            <p className="muted small" aria-live="polite">
              {rangeErr ? '' : `${selected.length} purchase${selected.length === 1 ? '' : 's'} · ${fmt(selected.reduce((a, t) => a + t.amount, 0))}`}
            </p>
          </div>
        </Modal>
      )}
    </>
  );
}

function Importer({ exportButton, templateButton }: { exportButton: ReactNode; templateButton: ReactNode }) {
  const { data, importBatch, notify } = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<ParsedRow[] | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [includeDup, setIncludeDup] = useState<Set<number>>(new Set());
  const [covStart, setCovStart] = useState('');
  const [covEnd, setCovEnd] = useState('');
  const [covConfirmed, setCovConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setRows(null); setFileName(''); setFileError(null); setMapping({}); setIncludeDup(new Set()); setCovConfirmed(false);
    if (fileRef.current) fileRef.current.value = '';
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setFileName(file.name);
    const text = await file.text();
    const res = parseImport(text);
    setFileError(res.error);
    if (res.error) return setRows(null);
    setRows(res.rows);
    const map: Record<string, string> = {};
    for (const r of res.rows) {
      if (!r.category) continue;
      const key = r.category.toLowerCase();
      if (map[key]) continue;
      const match = data.categories.find((c) => c.name.trim().toLowerCase() === key);
      map[key] = match ? match.id : NEW;
    }
    setMapping(map);
    const dates = res.rows.map((r) => r.date).filter(Boolean).sort() as string[];
    setCovStart(dates[0] ?? '');
    setCovEnd(dates[dates.length - 1] ?? '');
    setIncludeDup(new Set());
    setCovConfirmed(false);
  };

  // Rows matching existing records (same date, amount and mapped category) are flagged.
  // Identical purchases are only flagged as many times as matching records already exist.
  const analysis = useMemo(() => {
    if (!rows) return null;
    const existing = new Map<string, number>();
    for (const t of data.transactions) {
      const k = `${t.date}|${t.amount}|${t.categoryId}`;
      existing.set(k, (existing.get(k) ?? 0) + 1);
    }
    const dup = new Set<number>();
    const valid = rows.filter((r) => r.errors.length === 0);
    for (const r of valid) {
      const cat = mapping[r.category.toLowerCase()];
      if (!cat || cat === NEW) continue;
      const k = `${r.date}|${r.amount}|${cat}`;
      const n = existing.get(k) ?? 0;
      if (n > 0) { dup.add(r.line); existing.set(k, n - 1); }
    }
    const toImport = valid.filter((r) => !dup.has(r.line) || includeDup.has(r.line));
    return { valid, invalid: rows.length - valid.length, dup, toImport, total: toImport.reduce((s, r) => s + r.amount!, 0) };
  }, [rows, mapping, includeDup, data.transactions]);

  const newNames = Object.entries(mapping).filter(([, v]) => v === NEW).map(([k]) => k);
  const covError = covConfirmed && (!isValidISO(covStart) || !isValidISO(covEnd) || covStart > covEnd) ? 'Enter a valid date range.' : null;

  const runImport = async () => {
    if (!rows || !analysis || covError) return;
    setBusy(true);
    let order = Math.max(-1, ...data.categories.map((c) => c.order)) + 1;
    const created: Category[] = [];
    const resolved: Record<string, string> = { ...mapping };
    for (const key of newNames) {
      const original = rows.find((r) => r.category.toLowerCase() === key)!.category;
      const cat: Category = { id: uid(), name: original, color: CATEGORY_PALETTE[order % CATEGORY_PALETTE.length], archived: false, excludeFromNoSpend: false, excludeFromBudget: false, order: order++ };
      created.push(cat);
      resolved[key] = cat.id;
    }
    const now = Date.now();
    const txns: Transaction[] = analysis.toImport.map((r, i) => ({
      id: uid(), date: r.date!, amount: r.amount!, categoryId: resolved[r.category.toLowerCase()], createdAt: now + i,
    }));
    const coverage = covConfirmed ? [...data.coverage, { id: uid(), start: covStart, end: covEnd, source: 'import' as const }] : data.coverage;
    const ok = await importBatch(txns, created, coverage);
    setBusy(false);
    if (ok) {
      notify(`Imported ${txns.length} purchase${txns.length === 1 ? '' : 's'}`);
      reset();
    }
  };

  return (
    <>
      <Group header="Data" footer="CSV files use the columns Date, Amount and Category. They contain purchases only, not settings.">
        {exportButton}
        <label htmlFor="csv-file" className="row row-button row-action">
          <span className="row-icon icon-green"><Icon name="download" size={17} /></span>
          <span className="row-label">Import CSV</span>
          <Icon name="right" size={17} />
        </label>
        {templateButton}
        <input ref={fileRef} id="csv-file" className="sr-only" type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.target.files?.[0])} />
      </Group>
      {fileError && <p className="field-error group-error" role="alert">{fileError}</p>}

      {rows && analysis && (
        <Section title="Import preview" icon="download" aside={fileName} className="import-preview">
          <ul className="import-summary">
            <li><strong>{analysis.valid.length}</strong> valid row{analysis.valid.length === 1 ? '' : 's'}</li>
            <li className={analysis.invalid ? 'tone-bad' : ''}><strong>{analysis.invalid}</strong> invalid (skipped)</li>
            <li className={analysis.dup.size ? 'tone-warn' : ''}><strong>{analysis.dup.size}</strong> potential duplicate{analysis.dup.size === 1 ? '' : 's'}</li>
            <li><strong>{analysis.toImport.length}</strong> to import · {fmt(analysis.total)}</li>
          </ul>

          {Object.keys(mapping).length > 0 && (
            <>
              <h4 className="mini-head">Category mapping</h4>
              <div className="mapping">
                {Object.keys(mapping).map((key) => {
                  const original = rows.find((r) => r.category.toLowerCase() === key)!.category;
                  return (
                    <div className="map-row" key={key}>
                      <label htmlFor={`map-${key}`}>{original}</label>
                      <select id={`map-${key}`} value={mapping[key]} onChange={(e) => setMapping({ ...mapping, [key]: e.target.value })}>
                        <option value={NEW}>Create new category “{original}”</option>
                        {data.categories.map((c) => (
                          <option key={c.id} value={c.id}>{c.name}{c.archived ? ' (archived)' : ''}</option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          <h4 className="mini-head">Preview</h4>
          {analysis.dup.size > 0 && (
            <div className="btn-row">
              <span className="muted small">Duplicates match an existing purchase and are skipped unless ticked.</span>
              <button type="button" className="btn btn-small" onClick={() => setIncludeDup(includeDup.size === analysis.dup.size ? new Set() : new Set(analysis.dup))}>
                {includeDup.size === analysis.dup.size ? 'Skip all duplicates' : 'Include all duplicates'}
              </button>
            </div>
          )}
          <div className="table-wrap">
            <table className="preview-table">
              <thead>
                <tr><th scope="col">Row</th><th scope="col">Date</th><th scope="col">Amount</th><th scope="col">Category</th><th scope="col">Status</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const isDup = analysis.dup.has(r.line);
                  return (
                    <tr key={r.line} className={r.errors.length ? 'row-invalid' : isDup ? 'row-dup' : ''}>
                      <td>{r.line}</td>
                      <td>{r.date ? fmtDate(r.date) : r.raw[0]}</td>
                      <td className="num">{r.amount !== null ? fmt(r.amount) : r.raw[1]}</td>
                      <td>{r.category || r.raw[2]}</td>
                      <td>
                        {r.errors.length ? (
                          <span className="tone-bad">{r.errors.join('; ')}</span>
                        ) : isDup ? (
                          <label className="check check-small">
                            <input
                              type="checkbox"
                              checked={includeDup.has(r.line)}
                              onChange={(e) => { const n = new Set(includeDup); e.target.checked ? n.add(r.line) : n.delete(r.line); setIncludeDup(n); }}
                            />
                            Possible duplicate – import anyway
                          </label>
                        ) : (
                          <span className="muted">Ready</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <h4 className="mini-head">Data coverage</h4>
          <p className="note">Confirm the period this file fully covers. Days in that period without purchases will count as no-spend days.</p>
          <div className="inline-form">
            <Field label="Covers from">{(id) => <input id={id} type="date" value={covStart} onChange={(e) => setCovStart(e.target.value)} />}</Field>
            <Field label="Covers to" error={covError}>{(id) => <input id={id} type="date" value={covEnd} onChange={(e) => setCovEnd(e.target.value)} />}</Field>
          </div>
          <label className="check">
            <input type="checkbox" checked={covConfirmed} onChange={(e) => setCovConfirmed(e.target.checked)} />
            This file includes all of my expenditure between these dates
          </label>

          <div className="btn-row">
            <button type="button" className="btn btn-primary" disabled={busy || analysis.toImport.length === 0 || !!covError} onClick={runImport}>
              Import {analysis.toImport.length} purchase{analysis.toImport.length === 1 ? '' : 's'}
            </button>
            <button type="button" className="btn" onClick={reset}>Cancel</button>
          </div>
        </Section>
      )}
    </>
  );
}
