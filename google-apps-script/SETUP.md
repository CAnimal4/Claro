# Claro email sender (Google Apps Script)

This free sender sends teacher alerts from the Google account that owns the script. It does not need a custom email domain. Consumer Google accounts currently have a quota of 100 email recipients per day; Workspace quotas differ.

## One-time Google setup

1. Sign in to the Google account you want Claro email to come from. A dedicated Claro Gmail account is preferable if you have one.
2. Open https://script.google.com/create, name the project **Claro email sender**, and replace the starter code in Code.gs with the contents of this folder's Code.gs.
3. In **Project Settings → Script Properties**, add **CLARO_EMAIL_SECRET** with a long, random secret. Keep it private; do not put it in the script source or send it in chat.
4. Choose **Deploy → New deployment → Web app**. Set **Execute as** to **Me** and **Who has access** to **Anyone** (the Vercel server calls it without a Google sign-in; the script secret authorizes the request).
5. Deploy and accept Google's MailApp authorization prompt. Copy the web app URL ending in **/exec**.

## Connect it to Vercel

In the Claro Vercel project, open **Settings → Environment Variables** and add these for **Production**:

- **CLARO_APPS_SCRIPT_URL** — the web app /exec URL
- **CLARO_APPS_SCRIPT_SECRET** — the exact same value as the Script Property

Redeploy Claro after saving both values. Keep the secret only in Script Properties and Vercel; never add it to client JavaScript or commit it.

Then sign in to /teacher and open **Settings** to choose email alerts. Use **Send test email** to verify delivery to your own signed-in account address. The dashboard notifications continue to work whether email is configured or not.

If Google does not offer **Anyone** in the web app access menu, the account's Workspace administrator has restricted anonymous web apps; use a personal Gmail account for the sender instead.
