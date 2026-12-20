# n8nforgithub backend

This Express service verifies GitHub deliveries, forwards events to signed-in editors and runs one approved issue or pull request labeling workflow. A SQLite worker runs even when the editor is closed. Automation and OpenAI requests are both off by default.

## Start the server

Use **Node.js 24.24 or newer** with `node:sqlite`. From the repository root, run the following.

```sh
cd backend
npm ci
npm test
cp .env.example .env
```

Skip the copy if you already have an `.env` file. Set the server variables below. Start with `npm start` for watch mode or `node src/index.js` for a single process.

| Variable | Server setting |
| --- | --- |
| `SUPABASE_URL` | URL of the Supabase project used by the editor |
| `SUPABASE_KEY` | Server credential that can read the approved row in `workflows` |
| `BACKEND_URL` | Externally reachable HTTPS origin without a trailing slash |
| `WEBHOOK_SECRET` | Random secret shared with the GitHub webhook |
| `PORT` | Optional HTTP port, defaults to `5000` |
| `WORKFLOW_DB_PATH` | SQLite file on a persistent local volume, defaults to `./data/workflows.sqlite` |

For new projects, [schema.sql](schema.sql) creates the editor tables and ownership policies. Run exactly **one backend process per queue file**. Keep the database, its journal and backups on a private volume. An ephemeral disk loses runs on redeployment.

## Run automatic issue triage

1. Create a label such as `needs triage` in a test repository. In the editor, connect **Issues → Add Label** or **Pull Request → Add PR Label**, then save. Copy the workflow ID from the saved workflow URL.
2. Confirm GitHub has a JSON webhook for the selected events pointing to `https://your-host/webhooks/<supabase-user-id>`. Use the workflow owner's Supabase user ID and the same secret as `WEBHOOK_SECRET`. The editor can register it using `POST /register-webhook` with `userId`, `owner`, `repo` and a token with webhook registration permission. This route requires the matching Supabase session as a bearer token.
3. Set the variables below on the server, restart, and open an issue or pull request. Keep GitHub write credentials out of the editor's environment.
4. Open **Runs** to see the result. `202 Workflow queued` means the server stored the delivery. A run completes only when GitHub returns the approved label. Clear `ISSUE_LABEL_WORKFLOW_ID` and restart to stop the worker. Stopping preview only closes the live view.

| Variable | Purpose |
| --- | --- |
| `ISSUE_LABEL_WORKFLOW_ID` | Approved saved workflow UUID. Setting this enables the queue. |
| `ISSUE_LABEL_REPOSITORY` | Exact GitHub full name, such as `octocat/example` |
| `ISSUE_LABEL_REPOSITORY_ID` | Numeric `repository.id` from the signed delivery |
| `ISSUE_LABEL_NAME` | Exact name of an existing label, such as `needs triage` |
| `ISSUE_LABEL_TOKEN` | Dedicated GitHub token scoped to that repository with label write permission |
| `ISSUE_LABEL_INSTALLATION_ID` | Leave unset for repository webhooks. For GitHub App deliveries, set the numeric `installation.id`. |
| `ISSUE_LABEL_OWNER_ID` | Recommended additional restriction to the Supabase user's UUID. The saved owner must always match the delivery path. |
| `ISSUE_LABEL_ACTOR_IDS` | Comma-separated numeric GitHub user IDs. Optional for deterministic rules, required for AI. With no list, all human authors can trigger deterministic rules. |

Only `issues.opened` and `pull_request.opened` enter the queue. The sender must be a GitHub user who authored the item. The server checks the repository name and numeric ID, installation, actor and pull request base repository. It verifies the workflow owner, repository, trigger, editing and pause flags before execution. Adding a label preserves other labels. The new label event does not trigger a second write.

## Conditions and AI match

Connect nodes in one chain. The server rejects disconnected nodes, cycles, branches, hidden steps, unsupported actions and changed labels. These rules also apply to graphs edited directly in Supabase.

| Stage | Behavior |
| --- | --- |
| Trigger | Choose **Issues** or **Pull Request**. |
| Conditions | Add up to eight. All must match. Fields include title, body, author login, label, PR base branch and draft status (`true` or `false`). Matching ignores case. |
| AI match | Optionally add one after all conditions. Only an approved match continues. |
| Final action | Use the trigger's **Add Label** action. The server chooses the label. |

A condition accepts 1–200 characters and supports equals, contains, starts with and does not contain. A positive label condition checks any label. A negative label condition passes only when none contain the text. For example, choose **Title starts with [bug]** and **Label does not contain duplicate**.

### Opt in to OpenAI

Set these variables **only after approving the content that may be shared**. Use a test repository and restrict `ISSUE_LABEL_ACTOR_IDS` before enabling a paid model.

| Variable | Purpose |
| --- | --- |
| `AI_MATCH_INSTRUCTION` | Exact approved criterion, 1–500 characters after trimming. Enter the same instruction in the canvas, for example `Does the report contain reproducible steps?` |
| `AI_MATCH_MODEL` | OpenAI model supporting Chat Completions with [structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs) |
| `AI_MATCH_OPENAI_KEY` | Server-only API key |
| `AI_MATCH_ALLOW_PRIVATE` | Default `false`. Set to `true` only to allow private and internal repository text. |

The server sends the instruction, title and first 4,000 body characters to OpenAI with `store: false`. That text may include sensitive details. The model has no tools. It can only return a boolean `match`. A false result skips the write. A refusal, invalid result or unavailable provider cannot approve a label. The worker checks the graph again before writing and remembers a positive match across GitHub retries.

## Delivery history and retries

The endpoint accepts uncompressed JSON up to 1 MB and verifies its original bytes. It rejects malformed deliveries and signatures. Each matching delivery is committed to SQLite before acknowledgement. The workflow and user scope deduplicates both GitHub delivery IDs and identical signed payloads. If storage fails, the server returns `503`. Redeliver from GitHub after restoring storage.

| Status | Meaning |
| --- | --- |
| `queued`, `running` | Persisted or currently executing |
| `retrying` | Temporary error. The worker waits 5 seconds and then 30 seconds, honoring longer numeric `Retry-After` delays. |
| `completed` | GitHub confirmed the configured label. |
| `skipped` | A filter failed, the graph was unsupported, the rule was paused, approval changed or the event expired. |
| `failed` | Permanent error or exhausted attempts. Check permissions, labels, AI settings and the issue before retrying. |

A run has up to three automatic attempts. Each attempt has a shared 30-second time limit. The owner can request **one manual retry** of an eligible failure within 24 hours of the original delivery. Changes to the approved policy invalidate queued work. After the worker reads a graph, changes to its action or filters invalidate retries. A restarted worker recovers interrupted attempts. A crash after GitHub accepts a request can repeat it. Label addition is idempotent while the label remains applied.

Both routes require `Authorization: Bearer <Supabase access token>` and check current workflow ownership.

| Route | Result |
| --- | --- |
| `GET /workflows/:id/runs` | Last 50 runs in `runs`, newest first. Excludes webhook content and credentials. |
| `POST /workflows/:id/runs/:runId/retry` | `202` when queued, `409` when no longer eligible. |

The database stores the item fields needed for conditions while work is pending. It clears the input on completion, skip or final manual failure. Failed inputs expire after 24 hours from receipt. History and duplicate protection expire after 30 days. Cleanup runs while the worker is active. SQLite journal files and backups may retain older data.

## Tests

Run `npm test` in `backend`. Tests exercise local HTTP and Socket.IO servers, real SQLite files, server restarts, verified signatures, actor and graph restrictions, AI input boundaries, response validation, backoff and manual retry. GitHub, Supabase and OpenAI requests are mocked. No test needs a real credential or modifies a GitHub repository.
