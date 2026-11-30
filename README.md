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

<<<<<<< HEAD
Prerequisite: Node.js 20 or newer. PostgreSQL is optional for local play.

1. Install dependencies: `npm install`
2. Start the local server: `npm run dev`
3. Open [http://localhost:3000](http://localhost:3000).

If port 3000 is already in use, choose another port before starting. In PowerShell, for example: `$env:PORT='3100'; npm run dev` (then open `http://localhost:3100`).

Without `DATABASE_URL`, local accounts are saved in `.data/accounts.json` and a private session secret is created in `.data/session-secret`. The default owner setup key is `local-owner-setup` (enter it only when registering the username `Pumpkin`). Keep `.data` private; it contains account data. To use PostgreSQL locally instead, configure `DATABASE_URL`, `SESSION_SECRET`, and `OWNER_SETUP_KEY` as environment variables.

For a production build, run `npm run build`. To serve that build, set `NODE_ENV=production` and the production variables above, then run `npm start`.
=======
Prerequisites: Node.js 20+ and a PostgreSQL database.

1. Install dependencies: `npm install`
2. Set `DATABASE_URL`, `SESSION_SECRET`, and `OWNER_SETUP_KEY` in your local environment.
3. Start the development server: `npm run dev`
>>>>>>> 579ac6bfabed47dac9f22f43c745841a5275764e
