# Spendlog frontend

The mobile-first Vue dashboard uses Vue 3, TypeScript, Pinia, PrimeVue and Chart.js. The frontend and backend are sibling projects.

## Run locally

In PowerShell, start Fastify:

~~~powershell
cd C:\projects\spendlog\backend
npm ci --ignore-scripts
npm run dev
~~~

In a second terminal, start Vue:

~~~powershell
cd C:\projects\spendlog\frontend
npm ci
npm run dev
~~~

Open the URL printed by Vite (usually http://localhost:5173). Vite forwards /api requests to Fastify at http://127.0.0.1:3002. To use a different backend port, set SPENDLOG_PORT for Fastify and SPENDLOG_API_URL for Vite before starting them.

## Use demo data

Run these commands in the backend folder with the previous Fastify process stopped:

~~~powershell
npm run seed
$env:SPENDLOG_DB_PATH = 'data/demo.sqlite'
npm run dev
~~~

In the same PowerShell session, stop Fastify and run Remove-Item Env:SPENDLOG_DB_PATH before restarting to use your personal database again.

## Record income

Open Transactions and choose Add income. Enter the amount and the date you received it. The dashboard totals the income recorded in each month, and the account balance includes income received on or after your opening date.

## Transfer data

In Settings, download a JSON export. On the destination laptop, choose the file, review the matching dates and confirm. The file replaces all transactions on matching dates and adds transactions on new dates. Other local dates stay. Spendlog saves a copy of the pre-import data in a backups folder next to the SQLite database.

## Structure

- src/App.vue — navigation and appearance
- src/DashboardView.vue — monthly figures, charts and budget health
- src/TransactionsView.vue — filters, quick entry and transaction management
- src/SettingsView.vue — opening balance and categories
- src/api.ts and src/store.ts — Fastify client and shared Pinia state
- src/components/ — forms, tables, picker and charts

Run npm run build to type-check and build. With Fastify running, npm run preview serves the built frontend locally.

