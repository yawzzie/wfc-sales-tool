// Paste the Firebase web config here to switch on Google sign-in and cloud backup (see README).
// These values are public identifiers, not secrets. Data is protected by firestore.rules.
export const firebaseConfig = {
  apiKey: 'AIzaSyBkNtzI_msTxE95e5wk7J6SelbLayfxWDM',
  authDomain: 'wfc-sales-tool.firebaseapp.com',
  projectId: 'wfc-sales-tool',
  storageBucket: 'wfc-sales-tool.firebasestorage.app',
  messagingSenderId: '750746584757',
  appId: '1:750746584757:web:d686a40b3432da5b5d60fc',
};

// Model used to read name cards when a Claude API key is saved in Settings.
// 'claude-haiku-5-5' costs far less per card if accuracy on your cards stays good enough.
export const CLAUDE_MODEL = 'claude-opus-5-5';
