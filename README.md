# Our Space 💕

A private two-person relationship web app built for **cPanel (Node.js + Phusion Passenger)** with PostgreSQL and persistent local media storage.

## Features
1. **Posts & Stories** — Share photos, videos, voice notes, text posts, and 24-hour stories with likes and comments.
2. **Private Chat** — Real-time messaging with photos, videos, voice notes, story replies, and read receipts.
3. **Financial Tracker** — Shared & personal income/expense tracking, zero-based budgeting, savings goals, charts, and receipt OCR scanner.
4. **Profile & Account Recovery** — Custom themes, profile pictures, per-user email, forgot-password email OTP recovery, and partner account recovery.
5. **Activity Log & Push Notifications** — Auto-logged timeline and Web Push / PWA notifications.

## Deployment on cPanel (Git™ Version Control)

See [CPANEL_DEPLOY.md](./CPANEL_DEPLOY.md) for the complete cPanel setup guide.

### Quick Update Workflow
1. Push your changes to `main` on GitHub.
2. In cPanel → **Git™ Version Control** → **Manage** → **Pull or Deploy**.
3. Click **Update from Remote**, then **Deploy HEAD Commit** (`.cpanel.yml` automatically ensures `./uploads` exists and restarts Passenger via `tmp/restart.txt`).

## Local Development & Testing

```bash
# Install dependencies
npm install && cd server && npm install && cd ../client && npm install

# Build frontend
npm run build

# Run automated end-to-end test suite
npm test

# Start server
npm start
```

Made with ♥ for two.
