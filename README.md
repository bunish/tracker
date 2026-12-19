# My Tracker

Tasks, Expenses and Gym tracker. Static site for GitHub Pages. Data lives in your own private Google Sheet.

## Try the demo
Open `index.html` through a local server (e.g. `python -m http.server 8080`, then http://localhost:8080). With `config.js` empty it runs in demo mode: data is stored in your browser only.

## Connect your private Google Sheet
Use a **personal** Google account (not a work one).

1. Create a new Google Sheet. Keep it private. Copy the ID from its URL (`/d/<SHEET_ID>/edit`). The app creates the Tasks, Expenses and Gym tabs itself.
2. Go to https://console.cloud.google.com, create a project, and enable the **Google Sheets API**.
3. **APIs & Services > OAuth consent screen**: External, keep it in **Testing**, add only your own Google account under Test users.
4. **Credentials > Create credentials > OAuth client ID > Web application**. Under Authorized JavaScript origins add `http://localhost:8080` and `https://<your-github-username>.github.io`.
5. Put the Client ID and Sheet ID in `config.js`.
6. Push to a GitHub repo, then Settings > Pages > deploy from the main branch.
7. Open the page on your phone, tap Sign in, then "Add to Home Screen".

## Privacy notes
- Client ID and Sheet ID are public by design and give no access without your Google login.
- Never put a client secret, API key with sheet access, or service-account key in this repo.
- The token is held in sessionStorage and lasts about an hour. You will re-tap Sign in periodically.
