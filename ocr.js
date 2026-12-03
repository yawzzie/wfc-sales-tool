// Name card photo -> contact fields.
import { GEMINI_MODEL } from './config.js';
import { parseCard } from './lib.js';

export async function shrink(file, max, quality) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', quality);
}

const PROMPT = `This is a photo of a business card. Reply with JSON only, with string keys name, jobTitle, company, phone, email.
Use "" for anything not on the card; never guess. For phone prefer the mobile number, never fax. Keep Chinese names in Chinese if no romanised name is printed.`;

async function gemini(dataUrl, key) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents: [{ parts: [{ inline_data: { mime_type: 'image/jpeg', data: dataUrl.split(',')[1] } }, { text: PROMPT }] }],
      generationConfig: { responseMimeType: 'application/json' },
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`AI reader error ${res.status}`);
  const parts = (await res.json()).candidates?.[0]?.content?.parts ?? [];
  const out = JSON.parse(parts.filter(p => !p.thought).map(p => p.text ?? '').join(''));
  const card = Array.isArray(out) ? out[0] : out;
  return Object.fromEntries(['name', 'jobTitle', 'company', 'phone', 'email'].map(k => [k, String(card?.[k] ?? '')]));
}

async function basic(dataUrl) {
  const { default: T } = await import('https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.esm.min.js');
  const worker = await T.createWorker('eng');
  try { return parseCard((await worker.recognize(dataUrl)).data.text); }
  finally { await worker.terminate(); }
}

/** Returns { fields, warning }. */
export async function readCard(dataUrl, aiKey) {
  if (aiKey) {
    try { return { fields: await gemini(dataUrl, aiKey) }; }
    catch (e) { console.error(e); return { fields: await basic(dataUrl), warning: `${e.message}. Used the basic reader, please check each field.` }; }
  }
  return { fields: await basic(dataUrl), warning: 'Basic reader used. Please check each field.' };
}
