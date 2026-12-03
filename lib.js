// Pure helpers (no DOM), covered by test.mjs.
export const DEFAULTS = {
  name: '', title: '',
  company: 'WFC Systems',
  intro: 'We provide AI solutions & AMR automation.',
  place: '',
  aiKey: '',
};

const OLD_INTRO = 'WFC Systems is a Malaysian automation company that helps manufacturers, warehouses and logistics operations improve material flow with reliable, customisable AI and Autonomous Mobile Robot (AMR) solutions, supported locally from planning through after-sales service.';

/** Saved settings over the defaults. A phone still holding the old long introduction gets the new one. */
export function withDefaults(saved) {
  const p = { ...DEFAULTS, ...saved };
  if (p.intro === OLD_INTRO) p.intro = DEFAULTS.intro;
  return p;
}

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

export const fmtDate = ms => new Date(ms).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const fmtTime = ms => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

/** Phone number as wa.me wants it. Local numbers are assumed Malaysian. */
export function waNumber(phone) {
  const raw = String(phone ?? '').trim().replace(/\(0\)/g, '');
  const d = raw.replace(/\D/g, '');
  if (d.startsWith('00')) return d.slice(2);
  if (d.startsWith('0')) return '60' + d.slice(1); // also covers cards misprinted "+012..."
  if (!raw.startsWith('+') && /^1[3-9]\d{9}$/.test(d)) return '86' + d; // China mobile printed without +86
  return d;
}

export function buildMessage(me, lead) {
  const p = withDefaults(me);
  const who = [p.name && `I'm ${p.name}`, p.title].filter(Boolean).join(', ');
  const appt = lead.when
    && ['We have made an appointment:', `Date: ${fmtDate(lead.when)}`, `Time: ${fmtTime(lead.when)}`, lead.place && `Venue: ${lead.place}`].filter(Boolean).join('\n');
  return [
    `Hi ${lead.name || 'there'},`,
    [`It was great meeting you!`, who && `${who} from ${p.company}.`, p.intro].filter(Boolean).join(' '),
    appt,
  ].filter(Boolean).join('\n\n');
}

const stamp = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const HOUR = 36e5;
const eventTitle = l => `Meeting: ${l.name || 'Client'}${l.company ? ` (${l.company})` : ''}`;
const eventNotes = l => [l.phone, l.email, l.notes].filter(Boolean).join('\n');

export function gcalUrl(lead) {
  return 'https://calendar.google.com/calendar/render?' + new URLSearchParams({
    action: 'TEMPLATE', text: eventTitle(lead), dates: `${stamp(lead.when)}/${stamp(lead.when + HOUR)}`,
    details: eventNotes(lead), location: lead.place || '',
  });
}

export function buildIcs(lead) {
  const t = s => String(s ?? '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
  const alarm = before => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${t(eventTitle(lead))}`, `TRIGGER:${before}`, 'END:VALARM'];
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//WFC Systems//Sales Tool//EN', 'BEGIN:VEVENT',
    `UID:${lead.id}@wfc-sales`, `DTSTAMP:${stamp(Date.now())}`, `DTSTART:${stamp(lead.when)}`, `DTEND:${stamp(lead.when + HOUR)}`,
    `SUMMARY:${t(eventTitle(lead))}`, `LOCATION:${t(lead.place)}`, `DESCRIPTION:${t(eventNotes(lead))}`,
    ...alarm('-P1D'), ...alarm('-PT1H'), 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}

export function toCsv(leads) {
  const cell = v => {
    let s = String(v ?? '');
    if (/^[=@\t\r]|^[+-](?![\d\s])/.test(s)) s = "'" + s; // spreadsheet formula injection
    return `"${s.replace(/"/g, '""')}"`;
  };
  const rows = leads.map(l => [l.name, l.jobTitle, l.company, l.phone, l.email,
    l.when ? `${fmtDate(l.when)} ${fmtTime(l.when)}` : '', l.place, l.done ? 'Done' : '', l.notes]);
  return [['Name', 'Title', 'Company', 'Phone', 'Email', 'Appointment', 'Venue', 'Status', 'Notes'], ...rows]
    .map(r => r.map(cell).join(',')).join('\r\n');
}

/** Same person already saved? Matched by email or phone. */
export function findDuplicate(leads, c) {
  const mail = c.email?.trim().toLowerCase(), num = waNumber(c.phone);
  return leads.find(l => l.id !== c.id && ((mail && l.email?.trim().toLowerCase() === mail) || (num.length > 7 && waNumber(l.phone) === num)));
}

const TITLE = /\b(manager|director|ceo|cto|cfo|coo|founder|executive|engineer|president|head|consultant|owner|officer|supervisor|partner|chairman|representative|specialist|assistant|advisor)\b/i;
const COMPANY = /(sdn\.?\s*bhd|\bberhad\b|\bbhd\b|\benterprise\b|\btrading\b|\bltd\b|\binc\b|\bllc\b|\bplt\b|\bpte\b|\bholdings\b|\bgroup\b|\bindustries\b|\bcorporation\b)/i;
const ADDRESS = /\b(jalan|jln|taman|lot|floor|street|road|selangor|malaysia|kuala|lumpur|johor|penang|pusat|seksyen)\b/i;

/** Best guess from plain OCR text. The user always reviews the result. */
export function parseCard(text) {
  const lines = String(text).split('\n').map(l => l.trim()).filter(Boolean);
  const email = text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/)?.[0] ?? '';
  const phones = lines.filter(l => !/\bfax\b|^f\s*[:.]/i.test(l))
    .flatMap(l => l.match(/\+?\(?\d[\d\s\-().]{6,}\d/g) ?? [])
    .filter(p => { const n = p.replace(/\D/g, '').length; return n >= 8 && n <= 15; });
  const phone = (phones.find(p => /^601/.test(waNumber(p))) ?? phones[0] ?? '').trim();
  const company = lines.find(l => COMPANY.test(l)) ?? '';
  const jobTitle = lines.find(l => TITLE.test(l) && l !== company && !l.includes('@')) ?? '';
  const names = lines.filter(l => /^[\p{L}][\p{L}.'/ -]{2,39}$/u.test(l) && l.split(/\s+/).length <= 6 && l.includes(' ')
    && l !== company && l !== jobTitle && !TITLE.test(l) && !ADDRESS.test(l));
  const user = email.split('@')[0].toLowerCase();
  let name = names.find(n => n.toLowerCase().split(/\s+/).some(w => w.length > 2 && user.includes(w))) ?? names[0] ?? '';
  if (name === name.toUpperCase()) name = name.toLowerCase().replace(/(^|[\s.'/-])\p{L}/gu, c => c.toUpperCase());
  return { name, jobTitle, company, phone, email };
}
