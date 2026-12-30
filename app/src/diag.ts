// Remote eyes: on the Quest nobody sees the console, so errors and a few numbers about what is
// being drawn go to the Space as plain GET requests to /__diag. They 404, and that's fine: the
// Space's request log keeps the full address, which Bond reads with `sf logs edge`.
// Only this app's own state is sent: no camera images, no room data beyond counts.

const BUILD = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_BUILD ?? 'dev';
const id = Math.random().toString(36).slice(2, 8);
let sent = 0;

export function diag(kind: string, data: Record<string, unknown> = {}): void {
  if (sent > 80) return;
  sent++;
  let body = '';
  try { body = JSON.stringify({ b: BUILD, s: id, t: Math.round(performance.now()), ...data }); } catch { body = '{}'; }
  (window as unknown as { __diag?: string[] }).__diag ??= [];
  (window as unknown as { __diag: string[] }).__diag.push(`${kind} ${body}`);
  if (location.hostname === 'localhost') return;
  const url = `/__diag?k=${encodeURIComponent(kind)}&d=${encodeURIComponent(body.slice(0, 1800))}`;
  try { void fetch(url, { cache: 'no-store', keepalive: true }).catch(() => {}); } catch { /* offline */ }
}

const text = (v: unknown) => (v instanceof Error ? `${v.name}: ${v.message} @ ${(v.stack ?? '').split('\n').slice(0, 3).join(' | ')}` : String(v)).slice(0, 600);

export function installDiag(): void {
  diag('load', { ua: navigator.userAgent.slice(0, 120) });
  addEventListener('error', (e) => diag('error', { m: text(e.error ?? e.message), f: `${e.filename}:${e.lineno}` }));
  addEventListener('unhandledrejection', (e) => diag('reject', { m: text(e.reason) }));
  for (const level of ['error', 'warn'] as const) {
    const orig = console[level].bind(console);
    console[level] = (...args: unknown[]) => { diag(level, { m: args.map(text).join(' ').slice(0, 900) }); orig(...args); };
  }
}
