# Money

A personal expense tracker that runs as a web app on iPhone. Add it to the home screen from Safari and it opens like a regular app.

- Quick add of expenses and income by category, plus transfers between accounts
- Overview with a spending chart, day / week / month / year / custom periods, and account filter
- Custom categories and accounts with your own names and line icons
- Recurring payments (weekly, monthly, yearly, or every N units) entered once and added automatically
- Transaction list by date or category, with search
- Optional automatic backup: encrypted on the phone, then sent to your own private Cloudflare server ([server/](server/))
- Backup and restore as a file (JSON, not encrypted) with an optional reminder, CSV export, follows the iPhone light or dark setting, works offline

All data is stored on the device (browser localStorage). If you turn on automatic backup, encrypted copies also go to your own server, which never receives the encryption password. No account, no tracking.

Plain HTML, CSS and JavaScript with no build step. Hosted on GitHub Pages. Browser tests are in [tests/](tests/) and run on every pull request.

Icons: [Lucide](https://lucide.dev) (ISC License).
