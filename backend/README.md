# n8nforgithub backend

This Express service registers GitHub webhooks and forwards verified events to the live editor over Socket.IO. It can also run **one saved Issues → Add Label workflow** without an open browser. Automatic writes are off by default.

## Start the server

Use Node.js 22 or newer. From the repository root, run the following commands.

```sh
cd backend
npm ci
npm test
```

Set the server variables below in the process environment or in the ignored `backend/.env` file. Start with `npm start` for watch mode or `node src/index.js` for a single process.

| Variable | Server setting |
| --- | --- |
| `SUPABASE_URL` | URL of the Supabase project used by the editor |
| `SUPABASE_KEY` | Server credential that can read the approved row in `workflows` |
| `BACKEND_URL` | Externally reachable HTTPS origin without a trailing slash, used when registering hooks |
| `WEBHOOK_SECRET` | Random secret shared with the GitHub webhook |
| `PORT` | Optional HTTP port, defaults to `5000` |

The editor saves a workflow in Supabase with `id`, `user_id`, `name`, `repo_name`, `trigger_event`, `elements`, `is_editing` and `is_notification_stopped`. The server reads that row on each matching delivery. For a new Supabase project, [schema.sql](schema.sql) creates the required tables and ownership policies.

## Run automatic issue triage

1. Create a label such as `needs triage` in a test repository. In the editor, drag **Issues** and **Add Label** onto the canvas, connect the trigger directly to the action, and save. Keep only these two nodes and their single edge. Copy the workflow ID from the saved workflow URL.
2. Check that GitHub has one JSON webhook for issue events pointing to `https://your-host/webhooks/<supabase-user-id>`. Use the workflow owner's Supabase user ID in the path and the same secret as `WEBHOOK_SECRET`. The existing `POST /register-webhook` route accepts `userId`, `owner`, `repo` and a token with webhook registration permission. It requires the matching Supabase session as a bearer token. Skip registration if the webhook is already present.
3. Set the additional variables below on the server and restart. Use a dedicated token limited to the target repository. Keep the token and webhook secret out of frontend settings.
4. Open an issue in that repository. Check the issue labels and the webhook delivery response. The server reports completion only if GitHub returns the configured label. The editor’s Start Preview and Stop Preview controls toggle the live view. To disable automatic labeling, remove `ISSUE_LABEL_WORKFLOW_ID` and restart the server.

| Variable | Example or purpose |
| --- | --- |
| `ISSUE_LABEL_WORKFLOW_ID` | Saved workflow UUID. Setting this enables automation. |
| `ISSUE_LABEL_REPOSITORY` | Exact GitHub full name, for example `octocat/example` |
| `ISSUE_LABEL_REPOSITORY_ID` | Numeric `repository.id` from a webhook delivery, retained across repository renames |
| `ISSUE_LABEL_NAME` | Exact name of an existing label, for example `needs triage` |
| `ISSUE_LABEL_TOKEN` | GitHub token with Issues read and write access to that repository |
| `ISSUE_LABEL_INSTALLATION_ID` | Leave unset for repository webhooks. For a GitHub App delivery, set the numeric `installation.id` to accept only that installation. |

Only `issues.opened` can add a label. Repository name and ID, any installation ID, the workflow owner and the graph must match. The backend skips workflows marked as being edited or with notifications stopped. Other verified deliveries still go to the preview. Adding a label preserves the other labels. The resulting `issues.labeled` event cannot trigger another write.

## Delivery results and limits

| Response | Meaning |
| --- | --- |
| `200 Issue labeled` | GitHub confirmed the label. |
| `200 Webhook received` | Preview only. The event did not trigger the rule. |
| `200 Workflow skipped` | The saved row or graph did not meet the rule. |
| `400` or `401` | Invalid JSON or payload, missing secret, or invalid signature. Verify the secret and ensure proxies keep the original body bytes. |
| `502` | Supabase lookup failed or GitHub did not confirm the write. Check the issue before manually redelivering. |

The handler accepts uncompressed JSON up to 1 MB and shares a seven-second timeout across the database read and GitHub request. There is no persistent queue, automatic retry, or delivery ledger. Replaying a delivery can reapply a label someone removed. The server does not run arbitrary graphs or generate AI content.

Use a trusted single-user environment for this version. The server verifies the Supabase session during the Socket.IO handshake and selects the user room itself. Use HTTPS and restrict access to the editor and backend when handling private data. Only the signed webhook endpoint needs to be reachable from GitHub.

## Tests

Run `npm test` from `backend`. The tests use Node's built-in runner, signed JSON fixtures, a fake workflow lookup, a recording socket and mocked GitHub responses. They require no credentials and make no live API calls.
