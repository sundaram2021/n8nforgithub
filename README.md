# n8n for GitHub

[![CI](https://github.com/sundaram2021/n8nforgithub/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/sundaram2021/n8nforgithub/actions/workflows/ci.yml)

Route new GitHub issues and pull requests with a visual workflow. Connect a trigger, filter reports by title, label or base branch, then apply labels or post an approved reply. See which conditions matched and follow each delivery through retries and restarts.

[Try a sample workflow](https://n8nforgithub.vercel.app/demo) · [Editor guide](frontend/README.md) · [Server guide](backend/README.md) · [Original walkthrough](https://www.loom.com/share/7acc117d8e17463aa852456caaf89ece)

## Try it in five minutes

Open the [browser demo](https://n8nforgithub.vercel.app/demo) and click **Run example**. Change the title to `Question about themes`. Run it again to see why the worker skipped the action. Switch to **Auto-reply** and change the approved text to see a reply blocked by policy. The hosted examples run entirely in your browser.

For a live local test of the HTTP webhook handler and SQLite worker, use Node.js 24.24 or newer and npm.

```sh
git clone https://github.com/sundaram2021/n8nforgithub.git
cd n8nforgithub
npm --prefix backend ci
npm --prefix frontend ci
npm --prefix frontend run demo
```

Visit [127.0.0.1:5050/demo](http://127.0.0.1:5050/demo). Each run signs a sample delivery, processes it through an isolated in-memory queue, then replays it to test duplicate protection. A local adapter simulates GitHub. No accounts, secrets or writes to GitHub are needed. Stop with Ctrl+C.

## Choose how a workflow runs

| Mode | How to start | Effect |
| --- | --- | --- |
| Preview | Register a webhook, save a workflow and select **Start Preview** | Inspect matching incoming events over an authenticated Socket.IO connection. |
| Manual action | Connect a tab-only token in the editor, choose an action and confirm **Run on GitHub** | Change the selected repository using the token’s permissions. |
| Automatic triage | An operator approves a specific workflow and repository in the [server configuration](backend/README.md#run-automatic-issue-triage) | The worker evaluates new issues or pull requests even when the editor is closed. Writes and inference are disabled by default. |

An automatic workflow follows one path. It can evaluate up to eight conditions, optionally check an approved AI instruction and apply up to 20 labels or one fixed comment. Other actions remain manual. The dashboard supports **Pause**, **Resume**, duplication and deletion. Stopping a preview or disconnecting a personal token leaves server rules active.

## Connect your own repository

1. **Prepare Supabase.** Enable GitHub sign-in and allow the editor’s `/dashboard` redirect. For a fresh project, run [schema.sql](backend/schema.sql) to create the owner-protected `workflows` table. See [upgrading](#upgrading-an-existing-installation) for existing projects.
2. **Configure both services.** Copy [backend/.env.example](backend/.env.example) to `backend/.env` and [frontend/.env.example](frontend/.env.example) to `frontend/.env.local`. Use one Supabase project. The browser needs its public key and the two service origins. Store the backend read credential and random webhook master secret only on the server.
3. **Start each service** in a separate terminal using the commands below. GitHub needs an HTTPS path to your backend, including during local development. Use that public origin as `BACKEND_URL`. Local browsers can reach the backend directly over loopback.
4. **Connect a test repository.** Sign in, choose **Create Workflow** and enter a short-lived fine-grained token for that repository. **Open editor** skips registration. **Register webhook** creates or updates the callback and requires Webhooks write access. See [token permissions](frontend/README.md#repository-access).
5. **Try a template.** Choose **Bug or regression**, give the workflow a name and save. Start preview and open a test issue. Before enabling automatic actions, check the delivery and review the approved labels or comment with the repository owner.

```sh
npm --prefix backend start
```

```sh
npm --prefix frontend run dev
```

The editor defaults to [localhost:8080](http://localhost:8080) and the backend to [localhost:5000](http://localhost:5000). The editor uses React Flow and Supabase. The Express API verifies signatures, checks workflow ownership and queues eligible deliveries. Workers reread the saved graph and enforce server policy before writing.

### Example with two workflows

Save **Bug or regression** with the `triage` label approved on the server. In the same repository, save **Bug reports** with `bug` and `backend` approved. Create those labels in the repository and configure both workflow IDs under [WORKFLOW_RULES](backend/README.md#approve-multiple-workflows).

| New issue title | Labels added |
| --- | --- |
| `[bug] Export fails` | `triage`, `bug`, `backend` |
| `Regression in the editor` | `triage` |
| `Question about themes` | None |

Open **Runs** to inspect the approved policy, outcomes and [retry history](backend/README.md#delivery-history-and-retries) for each workflow. For automatic replies, approve the [exact text, author and permitted senders](backend/README.md#approve-comments). After an uncertain comment response the worker checks for an existing reply before considering further action.

Optional classification can use a [local or compatible service](backend/README.md#local-or-custom-inference) or [OpenAI](backend/README.md#opt-in-to-openai). The provider receives the instruction, title and up to 4,000 body characters by default. Set `AI_MATCH_BODY_LIMIT=0` to omit the body. Private and internal repositories require explicit permission. Invalid or missing decisions block the write.

## Deployment checklist

- Deploy the frontend build and backend from the same revision. Serve `frontend/dist` over HTTPS with an SPA fallback and proxy WebSocket upgrades to a long-running Node process. Keep credentials and request bodies out of logs. Apply request and connection limits at the reverse proxy.
- Set `NODE_ENV=production`, exact HTTPS `EDITOR_ORIGINS`, `BACKEND_URL` and `SUPABASE_URL`, a server-only `SUPABASE_KEY` and a random `WEBHOOK_SECRET` of at least 32 characters. Generate the master secret with `openssl rand -hex 32`. Use a separate GitHub credential per approved repository. Never put these secrets in `VITE_*` variables.
- Use `GET /healthz` for process liveness and `GET /readyz` for Supabase workflow storage and configured queue availability. Readiness probes share results for five seconds. A successful probe does not verify GitHub permissions, live delivery or inference.
- Start on persistent local SQLite storage or use `WORKFLOW_POSTGRES_URL` for a shared queue. Back up the database and test a restore. Monitor failed deliveries and queue limits. Use the [worker guide](backend/README.md#workers-and-storage) before adding replicas. Multi-host preview requires `WORKFLOW_PG_PREVIEW=true`, a direct PostgreSQL connection and sticky Socket.IO polling sessions. Preview events are transient.
- Test an approved workflow on a disposable repository. Verify a matching event, a skip, duplicate delivery and a pause before enabling other rules. To stop automatic writes, clear both `WORKFLOW_RULES` and `ISSUE_LABEL_WORKFLOW_ID` and restart all workers. Requests already submitted can finish.

### Upgrading an existing installation

1. Plan a maintenance window, pause automations and back up the workflow and queue databases. Stop older workers before upgrading. Keep the same SQLite file when upgrading in place. Switching to a new PostgreSQL store requires a separate cutover. Drain pending work first.
2. Revoke any GitHub tokens saved by the previous browser-encryption flow. The old key was visible to browsers. Remove `VITE_ENCRYPTION_KEY` and run [retire-pat-storage.sql](backend/retire-pat-storage.sql) as the table owner. It revokes client access and preserves existing rows. Review backup retention and dispose of legacy data under your own retention policy.
3. Deploy both services. Re-register each repository from the owning account. The API updates matching legacy callbacks at the same backend origin and derives a signing secret per owner and numeric repository ID. Production rejects old shared-secret URLs. Repeat registration after rotating the master secret. Remove obsolete callbacks if the backend origin changed.
4. Check `/readyz`, verify a signed delivery, then resume approved workflows. If recovery is necessary, restore a consistent database backup and compatible service pair before re-enabling traffic.

## Testing and contributing

After installing both packages, run the checks from the repository root.

```sh
npm --prefix backend test
(cd frontend && node --test test/*.mjs && npm run lint && ./node_modules/.bin/tsc -p tsconfig.app.json --noEmit && npm run build)
```

The suites exercise signed HTTP requests, Socket.IO authentication, queue recovery, rule validation, tab-only access and demo parity. The [backend guide](backend/README.md#tests) covers isolated PostgreSQL tests. The [browser walkthrough](frontend/README.md#browser-test) uses intercepted requests and fixture identities. Live GitHub and Supabase setup needs its own deployment smoke test.

For a contribution, describe the user-visible behavior, include a regression test and update the guide for any new setting. Use synthetic fixtures. Keep tokens, personal event payloads and database files out of commits and public issues.
