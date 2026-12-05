// Live Prices – product recognition proxy (Cloudflare Worker)
// Keeps the Anthropic API key secret. The key is stored as the
// Worker secret ANTHROPIC_API_KEY and never appears in this code.

const ALLOWED_ORIGINS = [
  'https://yestrin31-boop.github.io',
];
const MODEL = 'claude-haiku-5-5';
const MAX_IMAGE_BYTES = 4_000_000; // ~3 MB image after base64

const PROMPT = `You identify retail products from a single photo taken in a store or at home in Israel.
Answer with ONLY one JSON object and nothing else. No comments, no markdown.
Keys:
found: true if any product or object is visible, false only if the photo is empty or completely unclear.
name_he: short product name in Hebrew.
name_en: short product name in English.
brand: brand name, or "" if unknown.
model: model, size or volume if visible, or "".
category: one of electronics, appliance, perfume, cosmetics, food, drink, clothing, shoes, home, toys, other.
confidence: number from 0 to 1.
search_query: best query to search this product's price online.
Read any visible text, logos and labels. If you are not sure of the exact product, still give your best guess with a lower confidence. Do not invent a model number you cannot see.`;

// Pull the first JSON object out of the model's answer, tolerating code fences and comments.
function readJson(text) {
  const start = text.indexOf('{'), end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  const body = text.slice(start, end + 1);
  try { return JSON.parse(body); } catch {}
  try { return JSON.parse(body.replace(/\/\/[^\n"]*$/gm, '').replace(/,\s*([}\]])/g, '$1')); } catch {}
  return null;
}

function cors(origin) {
  const ok = ALLOWED_ORIGINS.includes(origin);
  return {
    'Access-Control-Allow-Origin': ok ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin',
  };
}

function json(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors(origin) },
  });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';

    if (request.method === 'OPTIONS') return new Response(null, { headers: cors(origin) });
    if (request.method !== 'POST') return json({ error: 'POST only' }, 405, origin);
    if (!ALLOWED_ORIGINS.includes(origin)) return json({ error: 'origin not allowed' }, 403, origin);
    if (!env.ANTHROPIC_API_KEY) return json({ error: 'server key missing' }, 500, origin);

    let image, mediaType;
    try {
      const body = await request.json();
      image = String(body.image || '');
      mediaType = body.media_type === 'image/png' ? 'image/png' : 'image/jpeg';
    } catch {
      return json({ error: 'bad request' }, 400, origin);
    }
    if (!image || image.length > MAX_IMAGE_BYTES) return json({ error: 'image missing or too large' }, 400, origin);

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 400,
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: mediaType, data: image } },
            { type: 'text', text: PROMPT },
          ],
        }],
      }),
    });

    if (!res.ok) {
      const detail = await res.text();
      return json({ error: 'recognition failed', status: res.status, detail: detail.slice(0, 300) }, 502, origin);
    }

    const data = await res.json();
    const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
    const parsed = readJson(text);
    if (parsed) return json(parsed, 200, origin);
    return json({ found: false, error: 'could not read result', raw: text.slice(0, 300) }, 200, origin);
  },
};
