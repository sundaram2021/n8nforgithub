# n8n for GitHub

Build a visual workflow for a GitHub repository, inspect incoming events and run actions from the editor. The server can also label a newly opened issue while the browser is closed.

[Watch the original demo](https://www.loom.com/share/7acc117d8e17463aa852456caaf89ece) · [Editor setup](frontend/README.md) · [Webhook and automation setup](backend/README.md)

## What runs automatically?

| Mode | What happens | Where to control it |
| --- | --- | --- |
| Live preview | Signed GitHub events appear in the editor for the selected repository and trigger. | **Start Preview** and **Stop Preview** |
| Manual actions | A button in an action card sends a real request to GitHub, such as adding a label or leaving a comment. | **Run on GitHub** |
| Automatic issue labeling | The backend reads one approved, saved **Issues → Add Label** workflow and applies a configured label to a newly opened issue. | Backend configuration only. Disabled by default. |

Closing the editor or stopping the preview does not disable the server rule. Remove `ISSUE_LABEL_WORKFLOW_ID` and restart the backend to disable it.

## Test locally without credentials

Use Node.js 22 or newer and npm. From the repository root, install each package separately.

```sh
(cd backend && npm ci && npm test)
(cd frontend && npm ci && npm run build)
```

The [webhook tests](backend/test/webhook.test.js) use signed fixtures and mocked API responses. They cover successful labeling, ignored events, mismatched repositories, paused workflows, rejected requests and invalid signatures. No test modifies a repository.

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

## How an issue becomes a label

GitHub sends the original request body to Express. The server verifies the signature, forwards the event to the signed-in user's Socket.IO room and checks the configured repository and issue action. It loads the saved graph from Supabase and calls GitHub only for a matching, enabled two-node workflow. It reports completion after GitHub returns the requested label.

## Deployment notes

Update the frontend and backend together. Both webhook registration and live preview now require a Supabase session. The editor no longer stores the OAuth provider token in `github_tokens`. This change leaves existing records untouched.

Use a trusted test project. The current editor handles a personal access token in the browser. Browser configuration is visible to users. Keep the server key, automation token and webhook secret out of `VITE_*` variables. The next steps are server-side GitHub App credentials, durable deliveries and retry tracking. General background execution of arbitrary graphs is still unfinished.
