// organisms/ContactForm/ContactForm.island.tsx — hydrated client:visible, so the
// form, its script and the Turnstile iframe cost nothing until the visitor
// scrolls to the contact section. Posts JSON to the Worker at /api/contact
// (worker/index.ts), which verifies the Turnstile token before sending mail.
// Hand-rolled field/button classes: a React island can't import the .astro atoms.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { SITE, TURNSTILE_SITEKEY } from '../../../lib/site';

interface TurnstileApi {
  render(
    el: HTMLElement,
    opts: {
      sitekey: string;
      action: string;
      theme: 'light' | 'dark';
      callback: (token: string) => void;
      'expired-callback': () => void;
      'error-callback': () => void;
      'timeout-callback': () => void;
      'unsupported-callback': () => void;
      'before-interactive-callback': () => void;
      'after-interactive-callback': () => void;
    },
  ): string;
  reset(id: string): void;
  remove(id: string): void;
}
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

// How long the widget may sit on screen without a token before we offer a way out.
const VERIFY_TIMEOUT_MS = 15_000;

// A retry needs its own URL: the browser would otherwise attach a new tag to the
// request that is still hanging instead of fetching again.
function loadTurnstile(attempt: number): Promise<TurnstileApi> {
  const src = attempt ? `${SCRIPT_SRC}&retry=${attempt}` : SCRIPT_SRC;
  return new Promise((resolve, reject) => {
    if (window.turnstile) return resolve(window.turnstile);
    let s = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
    if (!s) {
      s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.defer = true;
      document.head.appendChild(s);
    }
    s.addEventListener('load', () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile'))));
    s.addEventListener('error', () => {
      s.remove(); // a failed tag never fires again; drop it so a retry refetches
      reject(new Error('turnstile'));
    });
  });
}

type Status = 'idle' | 'sending' | 'sent' | 'error';

const label = 'text-label uppercase tracking-caps text-fg2';
const field =
  'mt-2 block w-full border border-bd bg-bg px-4 py-3 text-ui text-fg placeholder:text-fg3 ' +
  'transition-colors duration-200 focus:border-ac focus:outline focus:outline-1 focus:outline-offset-2 focus:outline-ac';

export default function ContactForm() {
  const widgetEl = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const [token, setToken] = useState('');
  const [captchaFailed, setCaptchaFailed] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [inView, setInView] = useState(false);
  const [interactive, setInteractive] = useState(false);
  // "send another" mounts a fresh form, which needs a fresh widget.
  const formShown = status !== 'sent';

  useEffect(() => {
    if (!formShown) return;
    let cancelled = false;
    loadTurnstile(attempt)
      .then((ts) => {
        if (cancelled || !widgetEl.current) return;
        widgetId.current = ts.render(widgetEl.current, {
          sitekey: TURNSTILE_SITEKEY,
          action: 'contact',
          theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
          callback: (t) => { setToken(t); setCaptchaFailed(false); },
          'expired-callback': () => setToken(''),
          'error-callback': () => { setToken(''); setCaptchaFailed(true); },
          'timeout-callback': () => { setToken(''); setCaptchaFailed(true); },
          'unsupported-callback': () => setCaptchaFailed(true),
          // A visitor solving a checkbox isn't a stall: pause the timer.
          'before-interactive-callback': () => setInteractive(true),
          'after-interactive-callback': () => setInteractive(false),
        });
      })
      .catch(() => !cancelled && setCaptchaFailed(true));
    return () => {
      cancelled = true;
      if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [attempt, formShown]);

  // The challenge can wait until the widget is visible, so only time it then.
  useEffect(() => {
    const el = widgetEl.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, [formShown]);

  // Covers a script or challenge that stalls without ever reporting an error.
  useEffect(() => {
    if (!inView || token || interactive || captchaFailed || !formShown) return;
    const timer = setTimeout(() => setCaptchaFailed(true), VERIFY_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [inView, token, interactive, captchaFailed, formShown, attempt]);

  function retry() {
    // A script still pending from the last attempt would block a new request.
    if (!window.turnstile) document.querySelectorAll(`script[src^="${SCRIPT_SRC}"]`).forEach((s) => s.remove());
    setToken('');
    setInteractive(false);
    setCaptchaFailed(false);
    setAttempt((n) => n + 1);
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token || status === 'sending') return;
    const form = e.currentTarget;
    const fd = new FormData(form);
    setStatus('sending');
    setError('');
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: fd.get('name'),
          email: fd.get('email'),
          message: fd.get('message'),
          website: fd.get('website'),
          token,
        }),
      });
      if (res.ok) {
        form.reset();
        setStatus('sent');
      } else {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(
          body.error === 'verification_failed'
            ? 'Verification failed. Please try again.'
            : body.error?.startsWith('invalid_')
              ? 'Please check your details and try again.'
              : 'Could not send your message. Please email me directly.',
        );
        setStatus('error');
      }
    } catch {
      setError('Could not reach the server. Please email me directly.');
      setStatus('error');
    }
    // Tokens are single-use: after any attempt, get a fresh one.
    setToken('');
    if (widgetId.current && window.turnstile) window.turnstile.reset(widgetId.current);
  }

  if (status === 'sent') {
    return (
      <div role="status" className="border border-bd border-l-[3px] border-l-ac bg-panel p-[22px]">
        <div className="text-label uppercase tracking-caps-wide text-ac">message sent</div>
        <p className="mt-3 text-body-sm leading-[1.8] text-fg2">
          Thanks. I read everything that comes in and will reply to the address you gave.
        </p>
        <button
          type="button"
          onClick={() => setStatus('idle')}
          className="mt-4 text-ui-sm uppercase tracking-caps text-ac hover:text-fg"
        >
          send another &rarr;
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-5 to-sm:grid-cols-1">
        <label className={label}>
          name
          <input name="name" type="text" required maxLength={100} autoComplete="name" className={field} />
        </label>
        <label className={label}>
          email
          <input name="email" type="email" required maxLength={254} autoComplete="email" className={field} />
        </label>
      </div>

      <label className={label}>
        message
        <textarea name="message" required minLength={10} maxLength={5000} rows={6} className={`${field} resize-y`} />
      </label>

      {/* Honeypot: invisible to people and screen readers, tempting to bots. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          website
          <input name="website" type="text" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <div ref={widgetEl} className="min-h-[65px]" />

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={!token || status === 'sending'}
          className="inline-flex items-center gap-[10px] border border-transparent bg-ac px-5 py-[14px] text-ui-sm font-medium uppercase tracking-caps text-acfg transition-[background-color,color] duration-200 hover:bg-fg hover:text-bg disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-ac disabled:hover:text-acfg"
        >
          {status === 'sending' ? 'sending…' : 'send message →'}
        </button>
        <span role="status" aria-live="polite" className="text-ui-sm text-fg2">
          {status === 'error'
            ? error
            : captchaFailed
              ? 'Verification did not finish.'
              : !token
                ? 'verifying…'
                : ''}
        </span>
        {captchaFailed && (
          <span className="flex gap-4 text-ui-sm uppercase tracking-caps">
            <button type="button" onClick={retry} className="text-ac hover:text-fg">
              retry
            </button>
            <a href={`mailto:${SITE.email}`} className="text-ac hover:text-fg">
              email me
            </a>
          </span>
        )}
      </div>
    </form>
  );
}
