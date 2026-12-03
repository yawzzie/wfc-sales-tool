// Run: node test.mjs
import assert from 'node:assert/strict';
import { DEFAULTS, withDefaults, waNumber, parseCard, buildMessage, buildIcs, gcalUrl, toCsv, findDuplicate, esc } from './lib.js';

assert.equal(waNumber('012-345 6789'), '60123456789');
assert.equal(waNumber('+60 (0)12 345 6789'), '60123456789');
assert.equal(waNumber('+65 9123 4567'), '6591234567');
assert.equal(waNumber('60123456789'), '60123456789');
assert.equal(waNumber('+012-345 6789'), '60123456789');
assert.equal(waNumber('13800138000'), '8613800138000');
assert.equal(waNumber('+60 (12) 345 6789'), '60123456789');

const card = parseCard(`AI SOLUTIONS | AMR AUTOMATION
TAN MEI LING
Operations Manager
Contoh Packaging Sdn Bhd
Tel: 03-8888 1234   Fax: 03-8888 1235
H/P: +6012 345 6789
meiling@contoh.example
No 1, Jalan Contoh, 43300 Selangor`);
assert.deepEqual(card, { name: 'Tan Mei Ling', jobTitle: 'Operations Manager', company: 'Contoh Packaging Sdn Bhd', phone: '+6012 345 6789', email: 'meiling@contoh.example' });

const lead = { id: 'a', name: 'Mei Ling', company: 'Contoh, Sdn', phone: '012 345 6789', place: 'Their office', when: Date.UTC(2026, 11, 10, 2, 0), createdAt: 1 };
const msg = buildMessage({ name: 'Alex', title: 'Manager' }, lead);
assert.match(msg, /Hi Mei Ling,/);
assert.match(msg, /I'm Alex, Manager from WFC Systems/);
assert.match(msg, /We provide AI solutions & AMR automation\.\n\nWe have made an appointment:\nDate: .*December 2026\nTime: .*\nVenue: Their office$/);
assert.match(buildMessage({}, { ...lead, place: '' }), /\nTime: [^\n]*$/);
assert.equal(buildMessage({}, { name: 'X' }), 'Hi X,\n\nIt was great meeting you! We provide AI solutions & AMR automation.');
assert.equal(withDefaults({ intro: 'My own words.' }).intro, 'My own words.');
assert.equal(withDefaults({ intro: 'WFC Systems is a Malaysian automation company that helps manufacturers, warehouses and logistics operations improve material flow with reliable, customisable AI and Autonomous Mobile Robot (AMR) solutions, supported locally from planning through after-sales service.' }).intro, DEFAULTS.intro);

assert.match(buildIcs(lead), /DTSTART:20261210T020000Z[\s\S]*Contoh\\, Sdn[\s\S]*TRIGGER:-PT1H/);
assert.match(gcalUrl(lead), /dates=20261210T020000Z%2F20261210T030000Z/);
assert.match(toCsv([{ name: '=HYPERLINK("x")', phone: '+60123' }]), /"'=HYPERLINK\(""x""\)",.*"\+60123"/);
assert.equal(findDuplicate([lead], { id: 'b', phone: '+60 12-345 6789' }), lead);
assert.equal(findDuplicate([lead], { id: 'b', phone: '', email: '' }), undefined);
assert.equal(esc('<img onerror="x">'), '&#60;img onerror=&#34;x&#34;&#62;');
console.log('all tests passed');
