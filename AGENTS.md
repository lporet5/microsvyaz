# Project Guide

Микросвязь is a Russian-language, browser-based public messenger styled like a microwave control panel. Keep the UI copy in Russian and preserve the distinction between example conversations and live messages.

## Architecture

- `public/`: static site without a bundler. `index.html` defines the page, icons and dialogs; `styles.css` owns the responsive appliance design; `app.js` handles channel navigation, drafts, sending and polling. `rooms.js` is the catalog shared with the API.
- `netlify/server/index.ts`: Netlify Server request handler. Only `/api/*` is routed to the server; the CDN serves the frontend. No SPA rewrite is needed because channel links use the `channel` query parameter.
- `db/schema.ts` and `netlify/database/migrations/`: Drizzle schema and generated Netlify Database migrations. Generate new migrations for schema changes; keep applied migrations immutable.

## Conventions

- Use ESM, single quotes, and small named functions. Build message nodes with `textContent`, never HTML interpolation.
- The channels are public. The tab-scoped guest ID is only a presentation hint for styling the sender's own messages, not an authentication credential. The database is the source of truth; polling pauses in hidden tabs.
- The initial examples are client-only fixtures, never inserted into the database. A retried submission uses its original message ID to avoid duplicate inserts.
- Use Node.js 24+ and the Netlify CLI for local development. Netlify deploys the static publish directory and discovers the API entry point and database migrations separately.
