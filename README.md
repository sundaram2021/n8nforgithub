# n8n for GitHub

Build a visual workflow for a GitHub repository, inspect incoming events and run actions from the editor. The server can triage newly opened issues and pull requests while the browser is closed.

[Watch the original demo](https://www.loom.com/share/7acc117d8e17463aa852456caaf89ece) · [Editor setup](frontend/README.md) · [Webhook and automation setup](backend/README.md)

## What runs automatically?

| Mode | What happens | Where to control it |
| --- | --- | --- |
| Live preview | Signed GitHub events appear in the editor for the selected repository and trigger. | **Start Preview** and **Stop Preview** |
| Manual actions | A button in an action card sends a real request to GitHub, such as adding a label or leaving a comment. | **Run on GitHub** |
| Automatic triage | A durable worker checks conditions, optionally asks an AI classifier, and adds an approved label. | Server configuration. Disabled by default. |

Use **Pause** and **Resume** on the dashboard to control the saved rule. Closing the editor or stopping the preview leaves server automation active. Remove `ISSUE_LABEL_WORKFLOW_ID` and restart the backend to disable it.

## Test locally without credentials

Use Node.js 24.24 or newer and npm. From the repository root, install each package separately.

```sh
(cd backend && npm ci && npm test)
(cd frontend && npm ci && node --test test/*.mjs && npm run build)
```

The [backend tests](backend/test) use actual local HTTP and Socket.IO connections, signed fixtures, temporary SQLite files and mocked provider responses. They cover restart recovery, duplicate deliveries, filter and AI decisions, permissions and retry behavior. No test modifies a GitHub repository.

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

## Example workflow

Pick **AI issue triage** on an empty canvas or connect **Issues → Condition → AI match → Add Label**. Set the condition to **Title starts with [bug]** and the AI criterion to **Does the report contain reproducible steps?** Save the workflow. The server operator must approve its ID, target repository, label, allowed AI actors and exact AI criterion.

The server verifies and stores the signed delivery before acknowledging it. The worker checks all conditions before making an optional model call. A positive match allows the configured label. A skipped filter or invalid AI response cannot approve a write. To run without an AI provider, remove the AI node and leave its server settings empty.

Open **Runs** from the dashboard or editor to check recent deliveries, see why a rule skipped an item and retry eligible failures. The server deduplicates deliveries and retries transient errors with backoff. See [the backend guide](backend/README.md#delivery-history-and-retries) for recovery and retention details.

## Deployment notes

Update both services together. Webhook registration, live preview and run history require a Supabase session. The editor no longer stores the OAuth provider token in a database table. Existing records are untouched.

Run one backend process with a persistent local SQLite volume. The current automation scope is one approved, linear issue or PR labeling workflow per server. Other actions remain manual. Keep API keys, server credentials and webhook secrets out of browser settings. The current editor handles a personal access token in the browser, so use a trusted deployment with a scoped token.

AI matching is opt-in. When explicitly enabled, the server sends the approved instruction, title and up to 4,000 body characters to OpenAI. Private and internal repository content requires a separate opt-in. Review [the data controls](backend/README.md#opt-in-to-openai) before enabling a model.
