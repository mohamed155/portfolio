// Contact-form backend. Runs only for /api/* (wrangler.jsonc: run_worker_first);
// everything else is served straight from ./dist and never reaches this file.
//
// POST /api/contact  { name, email, message, token, website }
//   1. cheap shape checks (size, content type, origin, honeypot)
//   2. Cloudflare Turnstile siteverify — token, action and hostname must all match
//   3. send the message to CONTACT_TO through the Email Routing binding
//
// Secrets and config: see wrangler.jsonc and .dev.vars.example.
import { EmailMessage } from 'cloudflare:email';

interface Env {
  /** wrangler secret put TURNSTILE_SECRET */
  TURNSTILE_SECRET: string;
  /** Comma-separated hostnames a valid token may have been issued for. */
  TURNSTILE_HOSTNAMES: string;
  CONTACT_TO: string;
  CONTACT_FROM: string;
  CONTACT_EMAIL: { send(message: EmailMessage): Promise<void> };
}

const ACTION = 'contact';
const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const MAX_BODY_BYTES = 16_384;

const EMAIL_RE = /^[^\s@<>"',;:\\]+@[^\s@<>"',;:\\]+\.[^\s@<>"',;:\\]+$/;

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...extra },
  });
}

const forbidden = () => json({ error: 'verification_failed' }, 403);

function allowedHostnames(env: Env): string[] {
  return (env.TURNSTILE_HOSTNAMES ?? '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
}

/** Origin must be one of our hostnames. Blocks cross-site form posts from other pages. */
function originAllowed(request: Request, hosts: string[]): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    return hosts.includes(new URL(origin).hostname.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * Returns null when the token is valid, otherwise a short reason code. The
 * client only ever sees a generic 403; the reason goes to the Worker logs
 * (wrangler tail / dashboard) so a misconfiguration is diagnosable. Reasons
 * never contain the secret or the token.
 */
async function verifyTurnstile(token: unknown, request: Request, env: Env, hosts: string[]): Promise<string | null> {
  if (typeof token !== 'string' || token.length === 0 || token.length > 2048) return 'bad_token_shape';
  // An empty allowlist means "reject", never "allow anything".
  if (hosts.length === 0) return 'empty_hostname_allowlist';
  if (!env.TURNSTILE_SECRET) return 'secret_not_configured';

  const form = new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token });
  const ip = request.headers.get('cf-connecting-ip');
  if (ip) form.set('remoteip', ip);

  try {
    const res = await fetch(SITEVERIFY, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return `siteverify_http_${res.status}`;
    const out = (await res.json()) as {
      success?: boolean;
      action?: string;
      hostname?: string;
      'error-codes'?: string[];
    };
    if (out.success !== true) return `rejected_by_cloudflare:${(out['error-codes'] ?? []).join(',') || 'no_code'}`;
    if (out.action !== ACTION) return `action_mismatch:${out.action ?? 'none'}`;
    if (typeof out.hostname !== 'string' || !hosts.includes(out.hostname.toLowerCase())) {
      return `hostname_not_allowed:${out.hostname ?? 'none'}`;
    }
    return null;
  } catch {
    return 'siteverify_unreachable';
  }
}

// --- MIME helpers -----------------------------------------------------------

/** Remove control characters (CR/LF in particular) so a field can never add a header. */
const oneLine = (s: string) => s.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();

function base64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

const wrap76 = (s: string) => s.match(/.{1,76}/g)?.join('\r\n') ?? '';

/** RFC 2047 encoded-word, so non-ASCII names and subjects survive. */
const encodedWord = (s: string) => `=?UTF-8?B?${base64Utf8(s)}?=`;

function buildEmail(env: Env, name: string, replyTo: string, message: string): string {
  const fromDomain = env.CONTACT_FROM.split('@')[1] ?? 'localhost';
  const body =
    `New message from the portfolio contact form.\r\n\r\n` +
    `Name:  ${name}\r\nEmail: ${replyTo}\r\n\r\n${message.replace(/\r?\n/g, '\r\n')}\r\n`;

  return [
    `From: ${encodedWord('Portfolio contact')} <${env.CONTACT_FROM}>`,
    `To: <${env.CONTACT_TO}>`,
    `Reply-To: ${encodedWord(name)} <${replyTo}>`,
    `Subject: ${encodedWord(`Portfolio contact: ${name}`)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@${fromDomain}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    wrap76(base64Utf8(body)),
    '',
  ].join('\r\n');
}

// --- handler ------------------------------------------------------------------

async function handleContact(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, { allow: 'POST' });

  const hosts = allowedHostnames(env);
  if (!originAllowed(request, hosts)) {
    console.warn('contact rejected: origin_not_allowed', request.headers.get('origin') ?? 'none');
    return forbidden();
  }
  if (!(request.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) {
    return json({ error: 'bad_request' }, 415);
  }

  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > MAX_BODY_BYTES) return json({ error: 'too_large' }, 413);
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return json({ error: 'too_large' }, 413);

  let data: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error();
    data = parsed as Record<string, unknown>;
  } catch {
    return json({ error: 'bad_request' }, 400);
  }

  // Honeypot: a real visitor never sees or fills this. Pretend it worked.
  if (typeof data.website === 'string' && data.website.trim() !== '') return json({ ok: true });

  // Turnstile first, so unverified traffic never gets as far as validation detail.
  const failure = await verifyTurnstile(data.token, request, env, hosts);
  if (failure) {
    console.warn('contact rejected: turnstile', failure);
    return forbidden();
  }

  const name = typeof data.name === 'string' ? oneLine(data.name) : '';
  const email = typeof data.email === 'string' ? data.email.trim() : '';
  const message = typeof data.message === 'string' ? data.message.replace(/\u0000/g, '').trim() : '';

  if (name.length < 1 || name.length > 100) return json({ error: 'invalid_name' }, 400);
  if (email.length > 254 || !EMAIL_RE.test(email)) return json({ error: 'invalid_email' }, 400);
  if (message.length < 10 || message.length > 5000) return json({ error: 'invalid_message' }, 400);

  try {
    await env.CONTACT_EMAIL.send(new EmailMessage(env.CONTACT_FROM, env.CONTACT_TO, buildEmail(env, name, email, message)));
  } catch (err) {
    // Server-side only: the visitor just sees a generic error. The message
    // names the Email Routing problem (unverified destination, domain not
    // onboarded, sender not on the domain).
    console.error('contact send failed:', err instanceof Error ? err.message : String(err));
    return json({ error: 'send_failed' }, 502);
  }
  return json({ ok: true });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/contact') return handleContact(request, env);
    return json({ error: 'not_found' }, 404);
  },
};
