import { useEffect, useState } from 'react';
import { useStore } from './store';
import { HomePage } from './HomePage';
import { SpendingLogPage } from './SpendingLogPage';
import { SettingsPage } from './SettingsPage';
import { Icon } from './ui';
import { fmtDateLong } from './dates';
import iconUrl from './icon.svg';

type Route = 'home' | 'log' | 'settings';
const ROUTES: { id: Route; label: string; hash: string }[] = [
  { id: 'home', label: 'Home', hash: '#/' },
  { id: 'log', label: 'Spending Log', hash: '#/log' },
  { id: 'settings', label: 'Settings', hash: '#/settings' },
];

const routeFromHash = (): Route => (location.hash.startsWith('#/log') ? 'log' : location.hash.startsWith('#/settings') ? 'settings' : 'home');

export function App() {
  const [route, setRoute] = useState<Route>(routeFromHash);
  const { toasts, today, saveStatus } = useStore();

  useEffect(() => {
    const on = () => {
      setRoute(routeFromHash());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  // iOS moves fixed elements above the on-screen keyboard. Hide the bottom nav while typing
  // so it stays at the bottom of the screen and never floats over the form.
  useEffect(() => {
    const typing = (el: EventTarget | null) =>
      el instanceof HTMLElement &&
      (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' ||
        (el.tagName === 'INPUT' && !['checkbox', 'radio', 'file', 'color', 'button', 'submit'].includes((el as HTMLInputElement).type)));
    const onIn = (e: FocusEvent) => typing(e.target) && document.body.classList.add('keyboard-open');
    const onOut = () =>
      setTimeout(() => !typing(document.activeElement) && document.body.classList.remove('keyboard-open'), 50);
    document.addEventListener('focusin', onIn);
    document.addEventListener('focusout', onOut);
    return () => {
      document.removeEventListener('focusin', onIn);
      document.removeEventListener('focusout', onOut);
    };
  }, []);

  useEffect(() => {
    document.title = `${ROUTES.find((r) => r.id === route)!.label} · Margin`;
  }, [route]);

  const nav = (
    <>
      {ROUTES.map((r) => (
        <a key={r.id} href={r.hash} className="nav-link" aria-current={route === r.id ? 'page' : undefined}>
          <Icon name={r.id} size={20} />
          <span>{r.label}</span>
        </a>
      ))}
    </>
  );

  return (
    <div className="app">
      <a href="#main" className="skip-link" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <img className="brand-mark" src={iconUrl} alt="" width={24} height={24} />
            <span className="brand-name">{route === 'home' ? 'Margin' : ROUTES.find((r) => r.id === route)!.label}</span>
          </div>
          <nav className="nav-top" aria-label="Main">{nav}</nav>
          <span className="today">{fmtDateLong(today)}</span>
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        {route === 'home' && <HomePage />}
        {route === 'log' && <SpendingLogPage />}
        {route === 'settings' && <SettingsPage />}
      </main>
      <nav className="nav-bottom" aria-label="Main">{nav}</nav>
      <div className="toasts" aria-live="polite" aria-atomic="false">
        {saveStatus === 'error' && !toasts.length && <div className="toast toast-error">Changes are not being saved.</div>}
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind === 'error' ? 'toast-error' : ''}`} role={t.kind === 'error' ? 'alert' : 'status'}>
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}
