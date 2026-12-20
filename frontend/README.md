# GitHub workflow editor

Build a workflow with React Flow, watch GitHub deliveries and inspect server decisions. Workflows live in Supabase. The authenticated API handles webhook registration, live preview and run history.

[Try the browser demo](https://n8nforgithub.vercel.app/demo) · [Project quickstart](../README.md#try-it-in-five-minutes) · [API setup](../backend/README.md#start-the-server)

## Run locally

Use Node.js 24.24 or newer and npm. From `frontend/`, install the editor and server dependencies.

```sh
npm ci
npm --prefix ../backend ci
npm run demo
```

Visit [127.0.0.1:5050/demo](http://127.0.0.1:5050/demo) for signed samples processed through a local HTTP handler, SQLite worker and simulated GitHub responses. Try another title or base branch, switch between **All conditions** and **Any condition**, or edit the reply in **Auto-reply**. **Reset** restores the selected example. Stop the server with Ctrl+C.

For the browser-only demo, run `npm run dev` and open [localhost:8080/demo](http://localhost:8080/demo). With missing or invalid editor settings, authenticated routes show setup guidance while the demo remains available.

## Enable the editor

1. Configure [the backend](../backend/README.md#start-the-server) and [Supabase workflow table](../backend/schema.sql). Existing projects should follow [the upgrade steps](../README.md#upgrading-an-existing-installation).
2. In Supabase Auth, enable the GitHub provider. Use its OAuth callback URL for the GitHub application and allow `http://localhost:8080/dashboard` as an editor redirect. For a deployment, add the exact HTTPS URL of the editor with `/dashboard`. The client uses PKCE.
3. Copy [.env.example](.env.example) to `.env.local` and set the public values below. Rebuild or restart Vite after changing them.
4. Start the backend and run `npm run dev` in this directory. Sign in at [localhost:8080](http://localhost:8080). The editor and backend must use the same Supabase project.

| Browser setting | Example | Purpose |
| --- | --- | --- |
| `VITE_BACKEND_URL` | `http://localhost:5000` | API and Socket.IO origin. Set the backend's `EDITOR_ORIGINS` to allow this editor. |
| `VITE_SUPABASE_URL` | `https://example.supabase.co` | Supabase project origin. |
| `VITE_SUPABASE_ANON_KEY` | Public anon or publishable key | Enables browser access subject to row-level security. |

Use exact origins without paths, queries or embedded credentials. HTTP is limited to loopback. All `VITE_*` values are public. Keep API secrets, signing keys, database URLs, personal tokens and service-role credentials out of them.

## Repository access

Sign-in allows you to view and edit your saved workflows without entering a personal access token. Select **Create Workflow** to browse repositories. Use a short-lived [fine-grained GitHub token](https://github.com/settings/personal-access-tokens/new) limited to the repositories you need.

| Task | Access and effect |
| --- | --- |
| Browse and open | Start with metadata read access. **Open editor** creates no webhook. Repository search includes all fetched pages. |
| Register a webhook | Grant Webhooks read and write access and use an account authorized to manage hooks. **Register webhook** sends the token to the displayed backend for that request. It creates or updates this account’s callback. |
| Run a manual action | Grant the specific permission needed, such as Issues write for labeling an issue. Review the target and confirm **Run on GitHub**. |
| Run automatically | The backend uses separately approved [server rules and credentials](../backend/README.md#approve-multiple-workflows). Editor tokens are never used by the worker. |

The personal token stays in this tab’s JavaScript memory. Reloading, signing out, changing accounts or choosing **Disconnect token** clears it. Supabase keeps its own session in browser storage. The storage adapter removes GitHub OAuth provider credentials. Only use trusted deployments. Browser scripts can access credentials while the tab is active. Disconnecting a token leaves installed webhooks and approved automation in place.

## Build and review a workflow

Choose a template on an empty canvas, give the workflow a name and save. The resulting URL contains the workflow ID. Starting a preview displays signed events for the selected repository and trigger. **Stop Preview** leaves server execution active.

| Template | Condition | Final action |
| --- | --- | --- |
| **Bug reports** | Issue title starts with `[bug]` | Add Label |
| **Bug or regression** | Issue title contains either `bug` or `regression` | Add Label |
| **PRs targeting main** | Base branch equals `main` | Add PR Label |
| **Acknowledge bug reports** | Issue title starts with `[bug]` | Add Comment |
| **AI issue triage** | Issue title starts with `[bug]` and the report passes an AI check | Add Label |

For a custom automatic workflow, connect an issue or pull request trigger to up to eight **Condition** nodes, an optional **AI match** and one supported label or comment action. Conditions ignore case. The trigger's **Any condition** setting accepts one or more matching filters. AI matching always requires a positive decision. Keep secrets out of graph fields. An operator must approve [exact comment text](../backend/README.md#approve-comments) and [inference settings](../backend/README.md#conditions-and-ai-match) before use.

Open **Runs** to review the approved policy, attempts and outcomes. The panel refreshes every five seconds while open. **Retry** followed by **Confirm retry** can execute the approved action on GitHub. Use **Pause** to stop new actions. Already submitted requests may finish. A duplicate gets its own ID and requires separate server approval. Deleting a workflow keeps the repository's webhook in place.

## Deploy

Run `npm run build` and serve `dist/` over HTTPS. Use an SPA fallback to `index.html` for direct dashboard, OAuth and workflow links. The included [Vercel configuration](vercel.json) supplies this fallback. Deploy a matching, long-running backend separately, allow the editor's exact HTTPS origin, and support Socket.IO upgrades. For a frontend-only demo, omit all three public settings.

If preview stays offline, check the sign-in session, origin allowlist and Socket.IO proxy. If events never arrive, check GitHub delivery status, the callback repository ID, trigger and owning user. A saved workflow can receive preview events before a server rule is approved.

## Check changes

```sh
node --test test/*.mjs
npm run lint
./node_modules/.bin/tsc -p tsconfig.app.json --noEmit
npm run build
```

### Browser test

Use a Python virtual environment and a dedicated fixture build. The [Playwright script](e2e/editor.py) intercepts provider calls, seeds a test identity and checks route protection, duplication, confirmed deletion, pagination, token lifetime and opt-in registration. It starts and stops a local Vite preview on port 16100.

```sh
python -m pip install playwright
python -m playwright install chromium
VITE_BACKEND_URL=http://localhost:16101 \
VITE_SUPABASE_URL=http://localhost:16102 \
VITE_SUPABASE_ANON_KEY=localtest npm run build
python e2e/editor.py
```

Set `CHROMIUM_PATH` to use an existing Chromium binary. Rebuild with your deployment settings before publishing `dist/`.
