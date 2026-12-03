// Data layer: this-phone storage until firebaseConfig is set, then Google sign-in + Firestore.
import { firebaseConfig } from './config.js';

const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };

function localStore(onChange) {
  const s = {
    cloud: false,
    user: localStorage.getItem('wfc_local') ? { name: '' } : null,
    ready: true, loaded: true,
    leads: read('wfc_leads', []),
    profile: read('wfc_profile', {}),
    signIn() { localStorage.setItem('wfc_local', '1'); s.user = { name: '' }; onChange(); },
    signOut() { localStorage.removeItem('wfc_local'); s.user = null; onChange(); },
    saveLead(lead) { write([...s.leads.filter(l => l.id !== lead.id), lead]); },
    removeLead(id) { write(s.leads.filter(l => l.id !== id)); },
    saveProfile(p) { localStorage.setItem('wfc_profile', JSON.stringify(p)); s.profile = p; onChange(); },
  };
  function write(leads) {
    localStorage.setItem('wfc_leads', JSON.stringify(leads)); // throws when full; caller reports it
    s.leads = leads;
    onChange();
  }
  return s;
}

async function cloudStore(onChange, onError) {
  const cdn = m => import(`https://www.gstatic.com/firebasejs/13.4.0/firebase-${m}.js`);
  const [{ initializeApp }, A, F] = await Promise.all([cdn('app'), cdn('auth'), cdn('firestore')]);
  const app = initializeApp(firebaseConfig);
  const auth = A.getAuth(app);
  // Offline cache: cards scanned on bad venue Wi-Fi sync later.
  const db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  let uid, stop = [];
  const leadDoc = id => F.doc(db, 'users', uid, 'leads', id);
  const profileDoc = () => F.doc(db, 'users', uid);
  const others = id => s.leads.filter(l => l.id !== id);
  const s = {
    cloud: true, user: null, ready: false, loaded: false, leads: [], profile: {},
    signIn: () => A.signInWithPopup(auth, new A.GoogleAuthProvider()),
    signOut: () => A.signOut(auth),
    // Memory is updated first so the next screen sees the change. Writes are not awaited:
    // Firestore resolves them only once the server confirms, which never happens offline.
    saveLead(lead) { s.leads = [...others(lead.id), lead]; F.setDoc(leadDoc(lead.id), lead).catch(onError); },
    removeLead(id) { s.leads = others(id); F.deleteDoc(leadDoc(id)).catch(onError); },
    saveProfile(p) { s.profile = p; F.setDoc(profileDoc(), p).catch(onError); },
  };
  A.onAuthStateChanged(auth, u => {
    stop.forEach(f => f()); stop = [];
    uid = u?.uid;
    Object.assign(s, { ready: true, loaded: false, leads: [], profile: {}, user: u ? { name: u.displayName ?? '', email: u.email } : null });
    if (u) {
      // Move anything saved on this phone before sign-in was switched on.
      // The phone copy is removed only after the server has accepted every write.
      const old = read('wfc_leads', []), oldProfile = read('wfc_profile', null);
      if (old.length || oldProfile) {
        Promise.all([...old.map(l => F.setDoc(leadDoc(l.id), l)), oldProfile && F.setDoc(profileDoc(), oldProfile)])
          .then(() => ['wfc_leads', 'wfc_profile', 'wfc_local'].forEach(k => localStorage.removeItem(k)))
          .catch(onError);
      }
      stop.push(F.onSnapshot(F.collection(db, 'users', uid, 'leads'), snap => { s.leads = snap.docs.map(d => d.data()); s.loaded = true; onChange(); }, onError));
      stop.push(F.onSnapshot(profileDoc(), d => { s.profile = d.data() ?? {}; onChange(); }, onError));
    }
    onChange();
  });
  return s;
}

export const createStore = (onChange, onError) => firebaseConfig ? cloudStore(onChange, onError) : localStore(onChange);
