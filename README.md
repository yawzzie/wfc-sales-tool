# WFC Sales Tool

Scan a name card, book the appointment, send the introduction by WhatsApp or email. Installable on a phone home screen. Plain HTML/CSS/JS, no build step.

## Use on your phone

1. Open the hosted link.
2. iPhone (Safari): Share, then **Add to Home Screen**. Android (Chrome): menu, then **Add to Home screen**.
3. Open it from the icon, go to Settings (top right) and fill in your name, title and phone.

## Switch on Google sign-in and cloud backup

Until this is done, data is saved only on the one phone.

1. [console.firebase.google.com](https://console.firebase.google.com): create a project.
2. **Authentication**: Get started, enable **Google**. Under Settings, Authorized domains, add the domain the app is hosted on (for GitHub Pages: `<account>.github.io`).
3. **Firestore Database**: create it (region `asia-southeast1`), open **Rules**, paste `firestore.rules`, Publish.
4. Project settings, Your apps, add a **Web app**. Copy the `firebaseConfig` object into `config.js`, then commit and push.

Anything already saved on the phone moves to the account at first sign-in.

## Better card reading (optional)

Create a Claude API key at [platform.claude.com](https://platform.claude.com/settings/keys) and paste it into the app's Settings. Without a key the built-in basic reader is used (English only, less accurate). With a key the card photo is sent to Anthropic to be read and each scan is billed to that key. Use a separate key with a spend limit, since it is stored on the phone. The model is set in `config.js`.

## Reminders

The app alerts 1 hour before while it is open. When it is closed, the reminder comes from your calendar: tap **Google Calendar** or **Phone calendar** after booking (the phone calendar file includes 1 day and 1 hour alerts).

## Develop

    node serve.js     # http://localhost:5180
    node test.mjs

Hosted by GitHub Pages from the `main` branch; push to update.
