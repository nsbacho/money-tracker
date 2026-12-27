# Backup server

One Cloudflare Worker (`worker.js`) with one D1 database. It fits the free plan. It stores encrypted copies only and can't read them.

1. Create a D1 database, for example `money-backup`.
2. Create a Worker, for example `money-backup`, and replace its code with `worker.js`.
3. In the Worker's Bindings, add a D1 database binding named `DB` that points to the database.
4. In the Worker's Settings, add a Secret named `PASSCODE` with at least 12 characters. Never put it in this repository.
5. Open the Worker's address. It should say "Money backup server: ready."

If the app is served from another address, add a variable `ALLOWED_ORIGIN` with that address.

It keeps the 10 most recent copies, the last copy of each day for 30 days and the last copy of each month for 12 months. Ten wrong passcodes from one address lock that address out for 15 minutes. There is no way to delete copies through the server; use the Cloudflare dashboard.
