# OpenFront World

OpenFront World is a browser-based strategy game with solo play, private multiplayer matches, account profiles, Plutonium, an Armory shop, challenges, and an owner-only live admin panel.

## Deploy on Render with Neon PostgreSQL

The server stores accounts in PostgreSQL. Render's local filesystem is ephemeral, so the Neon database is the persistent source of truth for account credentials, Plutonium, cosmetics, Armory unlocks, challenges, and the owner role.

### 1. Create a Neon database

Create a Neon project and copy its pooled connection string. Keep the connection string private.

### 2. Configure Render

Create a Render Web Service connected to this repository.

- Build command: `npm install && npm run build`
- Start command: `npm start`
- Runtime: Node
- Do not set a fixed port; the server reads Render's `PORT`.

Add these environment variables in Render:

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | Your Neon pooled connection string |
| `SESSION_SECRET` | A long random secret (at least 32 random bytes, encoded as hex) |
| `OWNER_SETUP_KEY` | A separate long random secret used only once to claim the owner account |
| `NODE_ENV` | `production` (Render normally sets this for production services) |

Never commit these values to Git or paste them into public chats. If a secret has been shared, rotate it before deployment.

### 3. Claim the owner account

1. Make sure `OWNER_SETUP_KEY` is set in Render and redeploy.
2. Open the deployed game and choose **Create Account**.
3. Register the exact username `Pumpkin`, entering your password and the owner setup key in the field shown for that username.
4. The server validates the key and assigns the owner role to that account. The database permits only one owner account.
5. After registration, the key is not needed again. Keep it private; do not reuse it elsewhere.

The owner role is stored in PostgreSQL and checked by the server for both the admin API and live multiplayer admin actions. Merely registering the name `Pumpkin` without the correct setup key does not grant admin access.

### 4. Account persistence

New accounts start with 5,000 Plutonium. Passwords are stored as salted scrypt hashes; raw passwords are never stored. Account balances, unlocked colors/items, challenge progress, and owner privileges persist in Neon across Render restarts and redeploys.

This deployment starts with a fresh Neon account table. Existing local `.data/accounts.json` accounts are not imported automatically.

## Run locally

Prerequisites: Node.js 20+ and a PostgreSQL database.

1. Install dependencies: `npm install`
2. Set `DATABASE_URL`, `SESSION_SECRET`, and `OWNER_SETUP_KEY` in your local environment.
3. Start the development server: `npm run dev`
