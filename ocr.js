// Name card photo -> contact fields.
import { CLAUDE_MODEL } from './config.js';
import { parseCard } from './lib.js';

export async function shrink(file, max, quality) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', quality);
}

const PROMPT = `This is a photo of a business card. Extract the contact details.
Use "" for anything not on the card; never guess. For phone prefer the mobile number, never fax. Keep Chinese names in Chinese if no romanised name is printed.`;

const FIELDS = ['name', 'jobTitle', 'company', 'phone', 'email'];
const SCHEMA = { type: 'object', properties: Object.fromEntries(FIELDS.map(k => [k, { type: 'string' }])), required: FIELDS, additionalProperties: false };

async function claude(dataUrl, apiKey) {
  const { default: Anthropic } = await import('https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.16.0/+esm');
  // The key is the user's own, typed into Settings on their own phone, so calling from the browser is intended.
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, timeout: 60000, maxRetries: 1 });
  try {
    const res = await client.beta.messages.create({
      model: CLAUDE_MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: dataUrl.split(',')[1] } },
        { type: 'text', text: PROMPT },
      ] }],
    });
    if (res.stop_reason !== 'end_turn') throw new Error(`Claude stopped early (${res.stop_reason})`);
    return JSON.parse(res.content.filter(b => b.type === 'text').map(b => b.text).join(''));
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error('Claude did not accept the API key. Check it in Settings', { cause: e });
    if (e instanceof Anthropic.APIConnectionError) throw new Error('Could not reach Claude', { cause: e });
    if (e instanceof Anthropic.APIError) throw new Error(`Claude error ${e.status}: ${e.error?.error?.message ?? e.message}`, { cause: e });
    throw e;
  }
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
    try { return { fields: await claude(dataUrl, aiKey.trim()) }; }
    catch (e) { console.error(e); return { fields: await basic(dataUrl), warning: `${e.message}. Used the basic reader, please check each field.` }; }
  }
  return { fields: await basic(dataUrl), warning: 'Basic reader used. Please check each field.' };
}
