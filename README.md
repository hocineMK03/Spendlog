# Spendlog

A local personal finance tracker with a Fastify API, a Vue frontend, and a SQLite database.

## Run locally

From the repository root, install dependencies:

~~~sh
npm --prefix backend ci --ignore-scripts
npm --prefix frontend ci
~~~

The backend uses the native SQLite binary bundled with better-sqlite3. The backend install flag prevents npm from unnecessarily invoking node-gyp. Use the regular install command for the frontend.

In one terminal, start the backend:

~~~sh
npm --prefix backend run dev
~~~

In a second terminal, start the frontend:

~~~sh
npm --prefix frontend run dev
~~~

Open the URL Vite prints, usually http://localhost:5173. It forwards API requests to the backend at http://127.0.0.1:3002.

## Move your data

Spendlog creates its local database in backend/data/ on first startup. Git ignores this folder and its backups. Use Settings > Export and import to carry your data to another laptop. Store the exported JSON privately.
