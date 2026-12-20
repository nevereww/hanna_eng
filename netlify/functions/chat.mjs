// Серверная функция-прокси для Ханы (Netlify Functions).
// Ключ Anthropic берётся ТОЛЬКО из переменной окружения ANTHROPIC_API_KEY — во фронтенде его нет.
// Функция принимает от страницы только историю диалога и профиль генерации, всё остальное решает сама:
// модель, потолок длины ответа, лимиты размера и частоты запросов.

const API_URL = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2023-06-01';
const MODEL = process.env.HANA_MODEL || 'claude-sonnet-5-5';

const LIMITS = {
  maxTokens: 300,          // потолок длины ответа Ханы (1–3 короткие фразы + служебная строка)
  maxBodyBytes: 120_000,   // вся история урока с промптом укладывается с большим запасом
  maxMessages: 50,
  maxMessageChars: 40_000, // первое сообщение содержит системный промпт
  timeoutMs: 25_000,
  perIpWindowMs: 10 * 60_000,
  perIpRequests: 60,       // ~ 1 реплика каждые 10 секунд — с запасом для живого урока
};

// Профили генерации из ядра урока: на сервере только разрешённые значения
const PROFILES = {
  lesson:  { temperature: 0.4,  maxTokens: 220 },
  game:    { temperature: 0.35, maxTokens: 200 },
  side:    { temperature: 0.8,  maxTokens: 260 },
  support: { temperature: 0.3,  maxTokens: 220 },
};

// Простой лимит частоты на экземпляр функции (best effort: экземпляров может быть несколько)
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter(t => now - t < LIMITS.perIpWindowMs);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > LIMITS.perIpRequests;
}

let temperatureUnsupported = false;

export default async (req, context) => {
  if (req.method !== 'POST') return fail(405, 'method_not_allowed');

  const allowed = process.env.ALLOWED_ORIGIN; // необязательно: https://ваш-сайт.netlify.app
  const origin = req.headers.get('origin');
  if (allowed && origin && origin !== allowed) return fail(403, 'forbidden_origin');

  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return fail(500, 'not_configured');

  const ip = context?.ip || req.headers.get('x-nf-client-connection-ip') || 'unknown';
  if (rateLimited(ip)) return fail(429, 'rate_limited');

  const raw = await req.text();
  if (raw.length > LIMITS.maxBodyBytes) return fail(413, 'too_large');
  let body;
  try { body = JSON.parse(raw); } catch { return fail(400, 'bad_request'); }

  const messages = validMessages(body.messages);
  if (!messages) return fail(400, 'bad_request');

  const profile = PROFILES[body.profile] || PROFILES.lesson;
  const payload = {
    model: MODEL,
    max_tokens: Math.min(profile.maxTokens, LIMITS.maxTokens),
    messages,
  };
  if (!temperatureUnsupported) payload.temperature = profile.temperature;

  try {
    let r = await callClaude(key, payload);
    if (r.status === 400 && /temperature/i.test(r.message) && 'temperature' in payload) {
      temperatureUnsupported = true;
      delete payload.temperature;
      r = await callClaude(key, payload);
    }
    if (!r.ok) return fail(r.status, mapError(r.status, r.message));
    return json(200, { text: r.text });
  } catch (e) {
    return fail(504, e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'timeout' : 'network');
  }
};

async function callClaude(key, payload) {
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': API_VERSION },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(LIMITS.timeoutMs),
  });
  let data = null;
  try { data = await res.json(); } catch { /* пустой ответ */ }
  if (!res.ok) return { ok: false, status: res.status, message: data?.error?.message || '' };
  const text = (data?.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  return { ok: true, status: 200, text };
}

function validMessages(list) {
  if (!Array.isArray(list) || list.length === 0 || list.length > LIMITS.maxMessages) return null;
  const out = [];
  for (const m of list) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant')) return null;
    if (typeof m.content !== 'string' || !m.content || m.content.length > LIMITS.maxMessageChars) return null;
    out.push({ role: m.role, content: m.content });
  }
  if (out[0].role !== 'user' || out[out.length - 1].role !== 'user') return null;
  return out;
}

function mapError(status, message) {
  if (status === 401 || status === 403) return 'bad_key';
  if (status === 429) return 'rate_limited';
  if (status === 400 && /credit|balance/i.test(message)) return 'no_credits';
  if (status === 529 || status >= 500) return 'overloaded';
  return 'server';
}

const json = (status, obj) =>
  new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const fail = (status, code) => json(status, { error: { code } });

export const config = { path: '/api/chat' };
