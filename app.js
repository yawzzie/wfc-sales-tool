import { DEFAULTS, esc, fmtDate, fmtTime, waNumber, buildMessage, buildIcs, gcalUrl, toCsv, findDuplicate } from './lib.js';
import { createStore } from './store.js';
import { readCard, shrink } from './ocr.js';

const $ = s => document.querySelector(s);
const view = $('#view');
const HOUR = 36e5, DAY = 864e5;
let store, draft = null, waiting = true;

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('on');
  clearTimeout(t.timer); t.timer = setTimeout(() => t.classList.remove('on'), 4000);
}
const fail = e => { console.error(e); toast(e?.name === 'QuotaExceededError' ? 'Phone storage is full. Export, then delete old clients.' : `Something went wrong: ${e?.code || e?.message || e}`); };
const go = hash => { if (location.hash === hash) render(); else location.hash = hash; };
const me = () => ({ ...DEFAULTS, name: store.user?.name ?? '', ...store.profile });
const lead = id => store.leads.find(l => l.id === id);
function save(l) { try { store.saveLead(l); return true; } catch (e) { fail(e); return false; } }

const midnight = (ms = Date.now()) => new Date(ms).setHours(0, 0, 0, 0);
const dayLabel = ms => {
  const d = Math.round((midnight(ms) - midnight()) / DAY);
  return d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : new Date(ms).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
};
const until = ms => {
  const m = Math.round((ms - Date.now()) / 6e4);
  if (m < -1) return 'Started';
  if (m <= 1) return 'Now';
  if (m < 60) return `In ${m} minutes`;
  if (m < 1440) return `In ${Math.floor(m / 60)} h ${m % 60} min`;
  return `${dayLabel(ms)}`;
};
const upcoming = () => store.leads.filter(l => l.when && !l.done && l.when > Date.now() - HOUR).sort((a, b) => a.when - b.when);
const overdue = () => store.leads.filter(l => l.when && !l.done && l.when <= Date.now() - HOUR).sort((a, b) => b.when - a.when);
const initials = n => (n || '?').split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();

const apptRow = l => `<a class="row" href="#client/${esc(l.id)}">
  <span class="when">${esc(dayLabel(l.when).replace(/^\w{3},? /, ''))}<b>${esc(fmtTime(l.when))}</b></span>
  <div><strong>${esc(l.name || 'No name')}</strong><span class="line">${esc([l.company, l.place].filter(Boolean).join(' · '))}</span></div>
  ${l.sentAt ? '' : '<span class="badge">Not sent</span>'}</a>`;
const clientRow = l => `<a class="row" href="#client/${esc(l.id)}">
  <span class="avatar">${esc(initials(l.name))}</span>
  <div><strong>${esc(l.name || 'No name')}</strong><span class="line">${esc(l.company || l.phone || l.email)}</span></div>
  ${l.done ? '<span class="badge ok">Met</span>' : l.when ? `<span class="badge ok">${esc(dayLabel(l.when))}</span>` : '<span class="badge">No date</span>'}</a>`;

const field = (label, name, value, attrs = '') => `<label>${label}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
const formData = f => Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, v.trim()]));

const pages = {
  home() {
    const up = upcoming(), late = overdue(), next = up[0];
    const today = up.filter(l => midnight(l.when) === midnight()).length;
    const hour = new Date().getHours();
    const who = me().name.split(' ')[0];
    const days = Object.groupBy ? Object.groupBy(up, l => dayLabel(l.when)) : up.reduce((a, l) => ((a[dayLabel(l.when)] ??= []).push(l), a), {});
    view.innerHTML = `
      <h1>Good ${hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}${who ? `, ${esc(who)}` : ''}</h1>
      <p class="sub">${esc(fmtDate(Date.now()))}</p>
      ${me().name && me().phone ? '' : '<p class="note">Add your name and phone so they appear in your messages. <a href="#settings">Set up now</a></p>'}
      <div class="stats">
        <a href="#home"><b>${today}</b>Today</a><a href="#home"><b>${up.length}</b>Upcoming</a><a href="#clients"><b>${store.leads.length}</b>Clients</a>
      </div>
      ${next && next.when - Date.now() < DAY ? `<a class="hero" href="#client/${esc(next.id)}"><small>${esc(until(next.when))}</small><strong>${esc(next.name || 'Client')}</strong>${esc([fmtTime(next.when), next.company, next.place].filter(Boolean).join(' · '))}</a>` : ''}
      ${up.length ? Object.entries(days).map(([d, list]) => `<h2>${esc(d)}</h2>${list.map(apptRow).join('')}`).join('')
        : `<div class="empty">No upcoming appointments yet.<a class="btn" href="#scan">Scan a name card</a></div>`}
      ${late.length ? `<h2>Past, needs follow-up</h2>${late.map(apptRow).join('')}` : ''}`;
  },

  clients() {
    const all = [...store.leads].sort((a, b) => b.createdAt - a.createdAt);
    view.innerHTML = `<h1>Clients</h1><p class="sub">${all.length} saved</p>
      <input type="search" id="q" placeholder="Search name, company, phone" aria-label="Search clients"><div id="list" style="margin-top:14px"></div>`;
    const show = q => {
      const hit = all.filter(l => [l.name, l.company, l.phone, l.email].join(' ').toLowerCase().includes(q.toLowerCase()));
      $('#list').innerHTML = hit.map(clientRow).join('') || '<p class="empty">No clients found.</p>';
    };
    $('#q').oninput = e => show(e.target.value);
    show('');
  },

  scan() {
    view.innerHTML = `<h1>Scan name card</h1><p class="sub">Place the card flat, fill the frame, avoid glare.</p>
      <div class="card drop" id="drop">
        <svg viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="8" cy="11" r="2"/><path d="M5 16c1-3 5-3 6 0M14 10h5M14 14h4"/></svg>
        <label class="btn">Take photo<input type="file" accept="image/*" capture="environment" hidden></label>
        <label class="btn ghost">Choose from gallery<input type="file" accept="image/*" hidden></label>
        <button class="ghost" id="manual">Type it in instead</button>
      </div>`;
    $('#manual').onclick = () => { draft = {}; go('#edit/new'); };
    view.querySelectorAll('input[type=file]').forEach(i => i.onchange = () => i.files[0] && scanFile(i.files[0]));
  },

  edit(id) {
    const l = id === 'new' ? draft : lead(id);
    if (!l) return go('#scan');
    view.innerHTML = `<h1>${id === 'new' ? 'Check details' : 'Edit client'}</h1><p class="sub">Correct anything that was read wrongly.</p>
      ${l.card ? `<img class="photo" src="${esc(l.card)}" alt="Scanned name card">` : ''}
      ${l.warning ? `<p class="note">${esc(l.warning)}</p>` : ''}
      <form>
        ${field('Name', 'name', l.name, 'required autocomplete="off"')}
        ${field('Company', 'company', l.company, 'autocomplete="off"')}
        ${field('Job title', 'jobTitle', l.jobTitle, 'autocomplete="off"')}
        ${field('Mobile number', 'phone', l.phone, 'type="tel" inputmode="tel" autocomplete="off"')}
        ${field('Email', 'email', l.email, 'type="email" autocomplete="off"')}
        <label>Notes<textarea name="notes" rows="2" placeholder="What they are interested in">${esc(l.notes)}</textarea></label>
        <button>${id === 'new' ? 'Next: pick date and time' : 'Save changes'}</button>
      </form>`;
    view.querySelector('form').onsubmit = e => {
      e.preventDefault();
      const { warning, ...base } = l;
      let next = { ...base, ...formData(e.target) };
      next.id ??= crypto.randomUUID();
      next.createdAt ??= Date.now();
      const dup = id === 'new' && findDuplicate(store.leads, next);
      if (dup && confirm(`${dup.name || 'This contact'} is already saved. Update that record instead of adding a new one?`)) {
        const filled = Object.fromEntries(Object.entries(next).filter(([k, v]) => v && k !== 'id' && k !== 'createdAt'));
        next = { ...dup, ...filled };
      }
      if (!save(next)) return;
      draft = null;
      location.replace(id === 'new' ? `#book/${next.id}` : `#client/${next.id}`);
    };
  },

  book(id) {
    const l = lead(id);
    if (!l) return missing();
    const iso = ms => new Date(ms - new Date(ms).getTimezoneOffset() * 6e4).toISOString();
    const days = [0, 1, 2, 3, 4, 5, 6, 7].map(n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getTime(); });
    const times = ['09:00', '10:00', '11:00', '12:00', '14:00', '15:00', '16:00', '17:00'];
    view.innerHTML = `<h1>Pick date and time</h1><p class="sub">${esc([l.name, l.company].filter(Boolean).join(' · '))}</p>
      <form>
        <div class="chips" id="days">${days.map((ms, n) => `<button type="button" data-v="${iso(ms).slice(0, 10)}">${n === 0 ? 'Today' : n === 1 ? 'Tmrw' : new Date(ms).toLocaleDateString('en-GB', { weekday: 'short' })}<small>${esc(new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))}</small></button>`).join('')}</div>
        ${field('Date', 'date', l.when ? iso(l.when).slice(0, 10) : '', `type="date" required min="${iso(Date.now()).slice(0, 10)}"`)}
        <div class="chips" id="times">${times.map(t => `<button type="button" data-v="${t}">${esc(fmtTime(new Date(`2000-01-01T${t}`).getTime()))}<small></small></button>`).join('')}</div>
        ${field('Time', 'time', l.when ? iso(l.when).slice(11, 16) : '', 'type="time" required')}
        <p class="note" id="clash" hidden></p>
        ${field('Venue', 'place', l.place ?? me().place, 'placeholder="Their office, our office, Google Meet…"')}
        <button>Confirm appointment</button>
        <button type="button" class="ghost" id="skip">No date yet, just send introduction</button>
      </form>`;
    const form = view.querySelector('form'), { date, time } = form.elements;
    const others = store.leads.filter(o => o.id !== id && o.when && !o.done);
    const near = ms => others.find(o => Math.abs(o.when - ms) < HOUR);
    const sync = () => {
      for (const [box, input] of [['#days', date], ['#times', time]])
        view.querySelectorAll(`${box} button`).forEach(b => b.classList.toggle('on', b.dataset.v === input.value));
      view.querySelectorAll('#times button').forEach(b => b.querySelector('small').textContent = date.value && near(new Date(`${date.value}T${b.dataset.v}`).getTime()) ? 'Busy' : '');
      const hit = date.value && time.value && near(new Date(`${date.value}T${time.value}`).getTime());
      $('#clash').hidden = !hit;
      if (hit) $('#clash').textContent = `You already meet ${hit.name || 'a client'} at ${fmtTime(hit.when)} that day.`;
    };
    for (const [box, input] of [['#days', date], ['#times', time]])
      view.querySelector(box).onclick = e => { const b = e.target.closest('button'); if (b) { input.value = b.dataset.v; sync(); } };
    date.oninput = time.oninput = sync;
    sync();
    form.onsubmit = e => {
      e.preventDefault();
      const f = formData(form), when = new Date(`${f.date}T${f.time}`).getTime();
      if (!(when > Date.now())) return toast('Please choose a time in the future.');
      const moved = when !== l.when || f.place !== (l.place ?? '');
      if (save({ ...l, when, place: f.place, done: false, sentAt: moved ? null : l.sentAt ?? null })) location.replace(`#send/${id}`);
    };
    $('#skip').onclick = () => location.replace(`#send/${id}`);
  },

  send(id) {
    const l = lead(id);
    if (!l) return missing();
    const subject = l.when ? `Our appointment on ${fmtDate(l.when)} - ${me().company}` : `Nice meeting you - ${me().company}`;
    view.innerHTML = `<h1>${l.when ? 'Appointment saved' : 'Send introduction'}</h1>
      <p class="sub">${esc(l.when ? `${l.name} · ${fmtDate(l.when)}, ${fmtTime(l.when)}` : l.name)}</p>
      <label>Message <span class="hint">You can edit before sending.</span><textarea id="msg" rows="14">${esc(buildMessage(me(), l))}</textarea></label>
      ${l.phone ? '<a class="btn wa" id="wa" target="_blank" rel="noopener">Send by WhatsApp</a>' : ''}
      ${l.email ? '<a class="btn" id="mail">Send by email</a>' : ''}
      ${l.phone || l.email ? '' : `<p class="note">No phone or email saved. <a href="#edit/${esc(id)}">Add one</a></p>`}
      ${l.when ? `<h2>Remind me</h2><div class="pair"><a class="btn ghost" target="_blank" rel="noopener" href="${esc(gcalUrl(l))}">Google Calendar</a><button class="ghost" id="ics">Phone calendar</button></div>` : ''}
      <h2>Next</h2><a class="btn" href="#scan">Scan next card</a><a class="btn ghost" href="#home">Back to home</a>`;
    const links = () => {
      const text = $('#msg').value;
      if ($('#wa')) $('#wa').href = `https://wa.me/${waNumber(l.phone)}?text=${encodeURIComponent(text)}`;
      if ($('#mail')) $('#mail').href = `mailto:${encodeURIComponent(l.email).replace('%40', '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text.replace(/\n/g, '\r\n'))}`;
    };
    $('#msg').oninput = links; links();
    for (const a of [$('#wa'), $('#mail')]) a?.addEventListener('click', () => setTimeout(() => save({ ...lead(id), sentAt: Date.now() })));
    $('#ics')?.addEventListener('click', () => download('appointment.ics', 'text/calendar', buildIcs(l)));
  },

  client(id) {
    const l = lead(id);
    if (!l) return missing();
    view.innerHTML = `<h1>${esc(l.name || 'No name')}</h1><p class="sub">${esc([l.jobTitle, l.company].filter(Boolean).join(' · '))}</p>
      <div class="card">
        ${l.when ? `<strong>${esc(fmtDate(l.when))}, ${esc(fmtTime(l.when))}</strong><br>${esc(l.place)}<br><span class="badge ${l.done || l.sentAt ? 'ok' : ''}">${l.done ? 'Met' : l.sentAt ? 'Message sent' : 'Message not sent'}</span>` : 'No appointment yet.'}
        <a class="btn" href="#book/${esc(id)}">${l.when ? 'Change date and time' : 'Make appointment'}</a>
        <a class="btn ghost" href="#send/${esc(id)}">Message and reminders</a>
        ${l.when && !l.done ? '<button class="ghost" id="done">Mark as met</button>' : ''}
      </div>
      <div class="card">
        ${l.phone ? `<a href="tel:${esc(l.phone.replace(/[^\d+]/g, '').replace(/^\+0/, '0'))}">${esc(l.phone)}</a><br>` : ''}
        ${l.email ? `<a href="mailto:${esc(l.email)}">${esc(l.email)}</a><br>` : ''}
        ${l.notes ? `<p class="sub" style="margin:10px 0 0;white-space:pre-wrap">${esc(l.notes)}</p>` : ''}
        <a class="btn ghost" href="#edit/${esc(id)}">Edit details</a>
      </div>
      ${l.card ? `<img class="photo" src="${esc(l.card)}" alt="Name card of ${esc(l.name)}">` : ''}
      <button class="danger" id="del">Delete client</button>`;
    $('#done')?.addEventListener('click', () => { save({ ...l, done: true }); render(); });
    $('#del').onclick = () => { if (confirm(`Delete ${l.name || 'this client'}? This cannot be undone.`)) { store.removeLead(id); location.replace('#clients'); } };
  },

  settings() {
    const p = me();
    const alerts = !('Notification' in window) ? 'Add the app to your home screen to enable alerts.' : Notification.permission === 'granted' ? 'Alerts are on.' : '';
    view.innerHTML = `<h1>Settings</h1><p class="sub">${esc(store.cloud ? `Signed in as ${store.user.email}` : 'Saved on this phone only')}</p>
      <form>
        ${field('Your name', 'name', p.name, 'required')}
        ${field('Your job title', 'title', p.title, 'placeholder="BD & Project Manager"')}
        ${field('Your phone', 'phone', p.phone, 'type="tel"')}
        ${field('Company', 'company', p.company)}
        ${field('Website', 'website', p.website)}
        <label>Short company introduction<textarea name="intro" rows="6">${esc(p.intro)}</textarea></label>
        ${field('Usual venue', 'place', p.place, 'placeholder="Optional"')}
        <label>Claude API key (card reader)<input name="aiKey" type="password" value="${esc(p.aiKey)}" autocomplete="off"><span class="hint">Optional, much more accurate. Create a key at <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener">platform.claude.com</a> and paste it here.</span></label>
        <button>Save settings</button>
      </form>
      <h2>Reminders</h2>
      <p class="sub">${esc(alerts || 'Get an alert 1 hour before while the app is open. For alerts when it is closed, add each appointment to your calendar.')}</p>
      ${alerts ? '' : '<button class="ghost" id="notify">Turn on alerts</button>'}
      <h2>Data</h2>
      <button class="ghost" id="csv">Export clients to Excel (CSV)</button>
      <button class="danger" id="out">Sign out</button>`;
    view.querySelector('form').onsubmit = e => {
      e.preventDefault();
      try { store.saveProfile(formData(e.target)); toast('Settings saved'); go('#home'); } catch (x) { fail(x); }
    };
    $('#notify')?.addEventListener('click', () => Notification.requestPermission().then(() => { render(); remind(); }));
    $('#csv').onclick = () => download('wfc-clients.csv', 'text/csv', '﻿' + toCsv(store.leads));
    $('#out').onclick = () => { if (confirm('Sign out?')) store.signOut(); };
  },
};

function missing() {
  if (!store.loaded) { waiting = true; view.innerHTML = '<p class="empty">Loading…</p>'; }
  else location.replace('#home');
}

function login() {
  view.innerHTML = `<div class="login"><img src="icons/logo.png" alt="WFC Systems. Where Flow Connects.">
    <h1>Sales Tool</h1><p class="sub">Scan a card. Book the meeting. Say see you soon.</p>
    <button id="in">${store.cloud ? 'Sign in with Google' : 'Start on this phone'}</button>
    ${store.cloud ? '' : '<p class="hint">Google sign-in is not connected yet. Data stays on this device.</p>'}</div>`;
  $('#in').onclick = async () => { try { await store.signIn(); } catch (e) { if (e?.code !== 'auth/popup-closed-by-user') fail(e); } };
}

async function scanFile(file) {
  view.innerHTML = '<h1>Reading card…</h1><div class="spin"></div><p class="empty">This takes a few seconds.</p>';
  const here = location.hash;
  let card;
  try { card = await shrink(file, 700, .7); } catch (e) { fail(e); return render(); }
  let result;
  try { result = await readCard(await shrink(file, 1600, .85), me().aiKey); }
  catch (e) { console.error(e); result = { fields: {}, warning: 'Could not read the card. Please type the details.' }; }
  if (location.hash !== here) return; // user moved on
  draft = { ...result.fields, warning: result.warning, card };
  go('#edit/new');
}

function download(name, type, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

function render() {
  if (!store?.ready) return;
  const [name, id] = location.hash.slice(1).split('/');
  const page = pages[name] ? name : 'home';
  $('#top').hidden = $('#tabs').hidden = !store.user;
  waiting = !store.user;
  if (!store.user) return login();
  document.querySelectorAll('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === page));
  pages[page](id);
}

// Data changes redraw read-only pages only, so typing in a form is never wiped.
function onData() {
  if (!store) return;
  const page = location.hash.slice(1).split('/')[0] || 'home';
  if (waiting || !store.user || ['home', 'client', 'clients'].includes(page)) {
    if (page === 'clients' && $('#q')?.value) return;
    render();
  }
}

async function remind() {
  if (!store?.user || !('Notification' in window) || Notification.permission !== 'granted') return;
  const reg = await navigator.serviceWorker?.getRegistration();
  if (!reg) return;
  const seen = JSON.parse(localStorage.getItem('wfc_notified') || '[]');
  for (const l of upcoming()) {
    const key = `${l.id}@${l.when}`, left = l.when - Date.now();
    if (left > HOUR || left < 0 || seen.includes(key)) continue;
    reg.showNotification(`${until(l.when)}: ${l.name || 'Client'}`, { body: [fmtTime(l.when), l.company, l.place].filter(Boolean).join(' · '), icon: 'icons/icon-192.png', tag: key });
    seen.push(key);
  }
  localStorage.setItem('wfc_notified', JSON.stringify(seen.slice(-200)));
}

function tick() {
  remind().catch(console.error);
  if (['', '#home'].includes(location.hash)) onData();
}

window.addEventListener('hashchange', () => { scrollTo(0, 0); render(); });
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && store && tick());
setInterval(() => store && tick(), 60000);
navigator.serviceWorker?.register('sw.js').catch(console.error);

try {
  store = await createStore(onData, fail);
  render();
  remind().catch(console.error);
} catch (e) {
  console.error(e);
  view.innerHTML = '<p class="empty">Could not start. Check your internet connection and reopen the app.</p>';
}
