# GitHub workflow editor

The React editor uses React Flow for the graph, Supabase for sign-in and saved workflows, and Socket.IO for live events. Start with [the project setup](../README.md) for the database and webhook service.

## Try the editor without an account

Open `/demo` on the hosted app to simulate a workflow entirely in the browser. For the [signed webhook version](../README.md#try-the-editor), install both packages and run `npm run demo` here. Open `http://127.0.0.1:5050/demo`. The local editor uses a fresh queue per run and simulated GitHub responses. The history panel shows the latest five examples for the selected template. Reset restores its original graph.

## Local setup

Use Node.js 24.24 or newer for the editor and its tests. From this directory, run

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

## Build a triage workflow

On an empty canvas, choose a template. You can change any field before saving. Templates are drafts. A server operator must separately approve each workflow and its action.

| Template | Condition | Final action |
| --- | --- | --- |
| **Bug reports** | Issue title starts with `[bug]` | Add Label |
| **Bug or regression** | Issue title contains either `bug` or `regression` | Add Label |
| **PRs targeting main** | Base branch equals `main` | Add PR Label |
| **Acknowledge bug reports** | Issue title starts with `[bug]` | Add Comment |
| **AI issue triage** | Issue title starts with `[bug]` and the report passes the AI check | Add Label |

For a custom rule, drag the trigger onto the canvas, then select **View Issues Actions** or **View Pull Request Actions**. Connect up to eight **Condition** nodes in sequence, optionally add **AI match**, and connect the matching label or comment action. For a comment, enter the exact [server-approved text](../backend/README.md#approve-comments). Conditions ignore case. On the trigger, choose **All conditions** to require every filter or **Any condition** to accept one or more. An AI match is always required when its node is present.

The backend can use [a local classifier](../backend/README.md#local-or-custom-inference) or a remote provider. The AI instruction must match the [server setting](../backend/README.md#opt-in-to-openai) exactly. Keep credentials out of node text. Only approved actors can trigger model calls.

## Review a delivery

Open **Runs** from the dashboard or the saved workflow. For an approved workflow, the panel lists the approved labels or comment and AI permission. It refreshes every five seconds while open and shows the latest 50 runs with their attempts, outcomes and scheduled retries. For an eligible failed delivery, select **Retry** and then **Confirm retry**. This can run the approved action on GitHub. Other workflows keep their own history and retry state.

Choose **Pause** on the dashboard to stop the worker from starting new actions for this workflow. Already submitted requests can finish. Saving edits preserves the pause. **Resume** allows the server to process eligible deliveries again. Paused deliveries that were already skipped stay skipped.

## Check changes

```sh
node --test test/*.mjs
npx tsc -p tsconfig.app.json --noEmit
npm run build
```

If the editor receives no events, check the webhook delivery result, the repository name, the trigger and the signed-in user. The server selects the socket room from the verified Supabase identity.
