# GitHub workflow editor

The React editor uses React Flow for the graph, Supabase for sign-in and saved workflows, and Socket.IO for live events. Start with [the project setup](../README.md) for the database and webhook service.

## Local setup

Use Node.js 22 or newer. From this directory, run

```sh
npm ci
cp .env.example .env.local
```

Fill in the local settings before running `npm run dev`.

| Setting | Value |
| --- | --- |
| `VITE_BACKEND_URL` | Backend origin reachable by the browser, typically `http://localhost:5000` |
| `VITE_SUPABASE_URL` | Project URL shared with the backend |
| `VITE_SUPABASE_ANON_KEY` | Supabase public client key |
| `VITE_ENCRYPTION_KEY` | 64 hex characters for the existing browser-side token format. Use a fresh value for a new test project. |

To generate a value for a new test project, run `node -p "require('node:crypto').randomBytes(32).toString('hex')"`. Changing this setting makes previously saved tokens unreadable. All Vite settings are accessible in the browser, including this value. Never put a privileged server credential here.

## Editor walkthrough

1. Open `http://localhost:8080` and sign in through GitHub. Allow `http://localhost:8080/dashboard` in the Supabase redirect settings.
2. Choose **Create Workflow** and enter a personal access token scoped to a repository you control. Repository selection uses this token to list repositories and register a webhook. Grant only the permissions required for that test.
3. Choose **Issues** as the trigger and connect it to **Add Label**. Enter a workflow name and save. The URL now contains the workflow ID.
4. Select **Start Preview** and open a test issue. Preview shows matching events. A manual action can change GitHub. **Stop Preview** only closes the live view.

The server rule uses a separate backend credential and an approved graph. See the [backend guide](../backend/README.md) to enable it.

## Check changes

```sh
npx tsc -p tsconfig.app.json --noEmit
npm run build
```

If the editor receives no events, check the webhook delivery result, the repository name, the trigger and the signed-in user. The server selects the socket room from the verified Supabase identity.
