# n8n for GitHub

Build a visual workflow for a GitHub repository, inspect incoming events and run actions from the editor. When a new issue or pull request arrives, the server can run several saved workflows, check their conditions and apply the approved labels while the editor is closed.

[Watch the original demo](https://www.loom.com/share/7acc117d8e17463aa852456caaf89ece) · [Editor setup](frontend/README.md) · [Webhook and automation setup](backend/README.md)

## What runs automatically?

| Mode | What happens | Where to control it |
| --- | --- | --- |
| Live preview | Signed GitHub events appear in the editor for the selected repository and trigger. | **Start Preview** and **Stop Preview** |
| Manual actions | A button in an action card sends a real request to GitHub, such as adding a label or leaving a comment. | **Run on GitHub** |
| Automatic triage | Workers check conditions, optionally call a classifier and apply up to 20 approved labels per workflow. | Server configuration. Disabled by default. |

Use **Pause** and **Resume** on the dashboard to control each workflow independently. Closing the editor or stopping the preview leaves server automation active. Clear both `WORKFLOW_RULES` and `ISSUE_LABEL_WORKFLOW_ID` and restart all workers to disable automatic actions.

## Test locally without credentials

Use Node.js 24.24 or newer and npm. From the repository root, install each package separately.

```sh
(cd backend && npm ci && npm test)
(cd frontend && npm ci && node --test test/*.mjs && npm run build)
```

The [backend tests](backend/test) use actual local HTTP and Socket.IO connections, signed fixtures, temporary SQLite files and mocked provider responses. They cover concurrent workers, recovery after a crash, duplicate deliveries, label approvals, owner permissions and AI decisions. The editor tests compile the starter templates with the backend validator. No test modifies a GitHub repository.

## Connect a test repository

1. **Prepare Supabase.** Enable GitHub sign-in, allow the editor's `/dashboard` redirect and use [schema.sql](backend/schema.sql) for a new project. It creates user-owned `workflows` and `github_pat` tables with row-level security. Existing installations should compare their schema first.
2. **Configure the two services.** Copy [the backend example](backend/.env.example) to `backend/.env` and [the frontend example](frontend/.env.example) to `frontend/.env.local`. Both must refer to the same Supabase project. See the linked setup guides for the variables.
3. **Run the services.** Use the two terminal commands below. The editor listens on port 8080 and the backend on 5000 by default. GitHub needs an HTTPS route to the backend's webhook endpoint.
4. **Create a workflow.** Sign in, provide a token scoped to a disposable repository and select the repo. Connecting it registers a webhook. Drag **Issues** and **Add Label** onto the canvas, connect them, name the workflow and save.
5. **Choose how to run it.** Start a preview to watch incoming events. For unattended labeling, follow [the opt-in rule setup](backend/README.md#run-automatic-issue-triage).

```sh
cd backend && npm start
```

```sh
cd frontend && npm run dev
```

## Try two workflows on one repository

1. Choose **Bug or regression** on an empty canvas. The Issues trigger uses **Any condition**. A title containing either word passes. Save this workflow and approve the `triage` label on the server.
2. Create a second workflow from **Bug reports**. Keep **Title starts with [bug]**, save it and approve the labels `bug` and `backend`.
3. Add both saved IDs to [`WORKFLOW_RULES`](backend/README.md#approve-multiple-workflows) with their repository, owner and token references. Create the three labels in the test repository before starting the backend.

| New issue title | Labels added |
| --- | --- |
| `[bug] Export fails` | `triage`, `bug`, `backend` |
| `Regression in the editor` | `triage` |
| `Question about themes` | None |

Open **Runs** from the dashboard or editor to see the approved labels, AI permission, the latest attempts and reasons for skipped items. A signed delivery is saved for every eligible workflow together. Each workflow has its own [retry history](backend/README.md#delivery-history-and-retries). Retrying one leaves the others alone.

### Optional AI check

Choose **AI issue triage** to require a match after the filters pass. The operator must approve the instruction and allowed actors. Use [a local model or compatible provider](backend/README.md#local-or-custom-inference) or [OpenAI](backend/README.md#opt-in-to-openai). The model receives the approved instruction, title and up to 4,000 body characters. Set `AI_MATCH_BODY_LIMIT=0` to send only the title with the instruction. Private and internal repositories require a separate opt-in. The model cannot select labels. A missing or invalid decision blocks the write.

## Deployment notes

- Deploy the editor and backend together. Stop the previous backend before upgrading. The first startup migrates the existing SQLite queue. Keep the file on persistent local storage.
- Start with one HTTP process and `WORKFLOW_CONCURRENCY=2`. Workers on the same host can share the database. Live preview uses process-local Socket.IO connections. Read [worker recovery and storage](backend/README.md#workers-and-storage) before adding processes.
- Approve up to 100 workflows. The worker supports linear issue and pull request labeling. Other actions remain manual. Existing single-workflow settings still work.
- Webhook registration, preview and history require a Supabase session. Keep API keys, server credentials and webhook secrets out of browser settings. The editor handles a personal access token in the browser, so use a trusted deployment with a scoped token.
