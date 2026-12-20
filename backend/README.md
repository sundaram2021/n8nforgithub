# n8nforgithub backend

The Express server verifies GitHub webhooks, shows incoming events to signed-in editors, and runs approved issue and pull request labeling and comment workflows. A SQLite queue keeps accepted deliveries across restarts. **Automatic writes and model requests are off by default.**

[Operator setup](#start-the-server) · [Multiple workflows](#approve-multiple-workflows) · [Local inference](#local-or-custom-inference) · [Runs and retries](#delivery-history-and-retries)

## Start the server

Use Node.js 24.24 or newer with `node:sqlite`. From the repository root, run these commands.

```sh
cd backend
npm ci
npm test
cp -n .env.example .env
```

For a fresh Supabase project, [schema.sql](schema.sql) creates the editor tables and ownership policies. Configure the backend environment or edit the ignored `backend/.env`. Use `npm start` for development and `node src/index.js` to start without file watching.

| Variable | Purpose |
| --- | --- |
| `SUPABASE_URL` | Supabase project used by the editor |
| `SUPABASE_KEY` | Server credential with read access to approved `workflows` rows |
| `BACKEND_URL` | Externally reachable HTTPS origin without a trailing slash |
| `WEBHOOK_SECRET` | Random signing secret shared with GitHub |
| `PORT` | HTTP port, defaults to `5000` |
| `WORKFLOW_DB_PATH` | Persistent local SQLite file, defaults to `./data/workflows.sqlite` |
| `WORKFLOW_CONCURRENCY` | Parallel runs per process, 1–16, defaults to 2 |

## Run automatic issue triage

1. Create the labels you want to apply in a test repository. In the editor, connect **Issues → Add Label** or **Pull Request → Add Label**, then save. Copy the workflow ID from the saved workflow URL.
2. Check the repository's webhook settings. It should send JSON for issues and pull requests to `https://your-host/webhooks/<supabase-user-id>` using `WEBHOOK_SECRET`. The editor can register it through `POST /register-webhook` with `userId`, `owner`, `repo` and a token with webhook administration permission. This route requires the matching Supabase session as a bearer token.
3. Choose **either** the multiple workflow format or the single workflow variables below. Restart the backend and open a new issue or pull request.
4. Open **Runs** in the editor. `202 Workflow queued` confirms storage. Completion means GitHub confirmed every approved label or the approved comment. Closing preview leaves background execution active.

Only `issues.opened` and `pull_request.opened` are eligible. The sender must be the human GitHub user who authored the item. Checks include repository name and numeric ID, installation, allowed actors, and the base repository for pull requests. During execution, the worker verifies the saved workflow's owner, repository, trigger, pause and edit flags. Label additions preserve other labels. Subsequent `labeled` and comment events cannot trigger another write.

### Approve multiple workflows

Set `WORKFLOW_RULES` to a JSON array of up to 100 rules. This example runs two separate saved graphs for one repository. The second graph accepts only GitHub user `12345`. Replace every sample ID and provide `PROJECT_TOKEN` separately through the backend environment.

```dotenv
WORKFLOW_RULES='[{"id":"flow-a","ownerId":"user-id","repo":"octocat/example","repoId":42,"labels":["triage"],"tokenEnv":"PROJECT_TOKEN"},{"id":"flow-b","ownerId":"user-id","repo":"octocat/example","repoId":42,"labels":["bug","backend"],"tokenEnv":"PROJECT_TOKEN","actors":[12345]}]'
```

| JSON field | Meaning |
| --- | --- |
| `id`, `ownerId` | Unique saved workflow ID and Supabase owner ID |
| `repo`, `repoId` | Exact GitHub full name and numeric `repository.id` |
| `labels` | 1–20 distinct existing labels applied in one GitHub request. Omit for comments. |
| `tokenEnv` | Name of a server environment variable holding a scoped GitHub token with the required write permission |
| `installationId` | Optional numeric GitHub App installation ID. Omit for ordinary repository webhooks. |
| `actors` | Optional numeric GitHub user IDs. An empty list permits all human authors for deterministic workflows. AI requires a nonempty list. |
| `ai`, `instruction` | Set `ai` to `true` to permit the AI node. Optionally override the global criterion with an exact per-rule instruction. |

A matching delivery is committed for all eligible workflows together. One rule can skip while another completes. Each has independent retry state, credentials and history. Duplicate workflow IDs, unknown fields and missing token references fail startup. To disable a rule, remove it and restart every worker. To disable all automatic actions, leave both `WORKFLOW_RULES` and `ISSUE_LABEL_WORKFLOW_ID` empty.

### Approve comments

Save an **Acknowledge bug reports** template or connect **Issues → Condition → Add Comment**. Pull requests use **Add PR Comment**. Choose one final action per workflow. A separate rule can label the same item.

Use `WORKFLOW_RULES` with the exact saved comment, a nonempty allowlist of GitHub sender IDs and the numeric account ID of the commenting user. Keep `labels` absent. Set `REPLY_TOKEN` separately to a user token that can read the authenticated account and read and write comments in the test repository. Installation access tokens cannot satisfy this account check.

```dotenv
WORKFLOW_RULES='[{"id":"flow-c","ownerId":"user-id","repo":"octocat/example","repoId":42,"comment":"Thanks for the report. We will review the reproduction steps.","commentAuthorId":87654,"tokenEnv":"REPLY_TOKEN","actors":[12345]}]'
```

Comment text is static, with 1–1,000 characters. Mentions, HTML comment markers, surrounding whitespace and control characters other than newlines are rejected. No issue text or model output is interpolated. The worker verifies the authenticated account before submission and rechecks the workflow after reading past comments.

Each post includes a hidden marker derived from workflow ID, repository ID and item number. Only an exact response from the approved account confirms a write. The worker reads up to ten pages of 100 comments and stops if a complete scan would exceed that limit. It reserves the marker in SQLite before posting. A timeout or uncertain response leaves that reservation in place. Later attempts can confirm an existing comment without submitting it again. Explicit rejections such as a rate limit can release the reservation. A crash between reservation and submission can therefore require a human to check GitHub and handle a missed reply. Keep workers on the same SQLite file. A separate installation cannot coordinate the same write.

### Single workflow variables

The original label-only configuration remains supported. Leave `WORKFLOW_RULES` empty when using this format.

| Variable | Meaning |
| --- | --- |
| `ISSUE_LABEL_WORKFLOW_ID` | Saved workflow UUID |
| `ISSUE_LABEL_REPOSITORY`, `ISSUE_LABEL_REPOSITORY_ID` | Repository full name and numeric ID |
| `ISSUE_LABEL_NAME`, `ISSUE_LABEL_TOKEN` | Existing label and dedicated GitHub write token |
| `ISSUE_LABEL_INSTALLATION_ID` | Optional numeric GitHub App installation ID |
| `ISSUE_LABEL_OWNER_ID` | Recommended additional check for the Supabase owner UUID |
| `ISSUE_LABEL_ACTOR_IDS` | Comma-separated numeric GitHub user IDs. Required for AI. |

## Conditions and AI match

Connect one trigger, up to eight filters, at most one AI match, and one matching label or comment action in that order. The server rejects cycles, disconnected nodes, branching edges, hidden steps, unsupported actions and actions outside the approval.

Choose **all** or **any** on the trigger. All is the default. For example, two filters can accept a title starting with `[bug]` **or** an item labeled `defect`. AI remains an independent required match whenever an AI node is present. With no filters, matching proceeds directly to AI or the approved action.

Each condition accepts 1–200 characters. Comparisons ignore case and support equals, contains, starts with and does not contain. Fields include title, body, author login, labels, PR base branch and draft status (`true` or `false`). A positive label filter checks for any matching label. A negative filter passes only if no label contains the value.

### Opt in to OpenAI

Approve the content that may be shared before enabling a classifier. Use a test repository and restrict allowed actors. With `WORKFLOW_RULES`, explicitly enable `"ai":true` on each selected rule. The instruction saved in the editor must match the server's approved instruction after trimming.

| Variable | Meaning |
| --- | --- |
| `AI_MATCH_INSTRUCTION` | Approved criterion, 1–500 characters. For example, `Does the report contain reproducible steps?` |
| `AI_MATCH_MODEL` | Model served by the configured Chat Completions API |
| `AI_MATCH_OPENAI_KEY` | Server-only key for the default `https://api.openai.com/v1` endpoint |
| `AI_MATCH_ALLOW_PRIVATE` | Default `false`. Set to `true` only to permit private and internal repository text. |
| `AI_MATCH_BODY_LIMIT` | First 0–4,000 body characters sent with the title. Set to `0` for title only. |
| `AI_MATCH_TIMEOUT_MS` | Total attempt deadline, 5,000–300,000 ms. Defaults to 30 seconds for remote providers and 120 seconds for loopback. |

The model sees the approved criterion and selected issue or PR text. These can contain sensitive information. The default OpenAI request sets `store: false`. Review the provider's retention terms before use. The model has no tools and cannot choose credentials, URLs or labels. Refusals, malformed replies and truncated output cannot approve a write. The worker rechecks the graph after inference and remembers a confirmed match across GitHub retries.

### Local or custom inference

Start an OpenAI-compatible Chat Completions server separately. For example, configure a loopback server as follows, replacing the model name with the one served locally.

```dotenv
AI_MATCH_BASE_URL=http://127.0.0.1:11434/v1
AI_MATCH_MODEL=your-local-model
AI_MATCH_FORMAT=plain
AI_MATCH_INSTRUCTION=Does the report contain reproducible steps?
AI_MATCH_TIMEOUT_MS=120000
AI_MATCH_BODY_LIMIT=1200
```

The worker appends `/chat/completions` to the base URL. Configure `AI_MATCH_API_KEY` for custom services. It is optional only on loopback. The server never sends the default OpenAI credential to a custom host. Remote URLs must use HTTPS. Redirects, embedded credentials, query strings and fragments are rejected.

`AI_MATCH_FORMAT` supports `json_schema` (default), `json_object` or `plain`. The plain mode omits `response_format` for local servers without [structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs). Every mode requires the same JSON result with exactly one boolean field. A successful response looks like this.

```json
{"choices":[{"finish_reason":"stop","message":{"content":"{\"match\":true}"}}]}
```

## Delivery history and retries

The endpoint accepts uncompressed JSON up to 1 MB and verifies the original bytes. It rejects malformed deliveries and signatures. Each eligible delivery is deduplicated by delivery ID and by identical signed payload within the workflow and owner scope. If storage fails, the server returns `503`. Redeliver from GitHub after restoring storage.

| Status | Meaning |
| --- | --- |
| `queued`, `running` | Stored or executing |
| `retrying` | Temporary error. Automatic retries wait 5 seconds and then 30 seconds, honoring longer numeric `Retry-After` delays. |
| `completed` | GitHub confirmed all approved labels or the approved comment. |
| `skipped` | Filters failed, the graph was unsupported, the rule was paused, approval changed or the delivery expired. |
| `failed` | Permanent error or exhausted attempts. Check target labels, permissions and provider settings before retrying. |

Each run gets up to three automatic attempts. Owners can request one manual retry of an eligible failure within 24 hours of receipt. Changing the approved policy invalidates queued attempts. After the first successful graph read, changed filters, match mode or actions invalidate retries. Rotating a credential alone preserves the approval.

Both routes require `Authorization: Bearer <Supabase access token>` and verify current workflow ownership.

| Route | Result |
| --- | --- |
| `GET /workflows/:id/runs` | Latest 50 runs in `runs`, newest first. Approved owners also see `approval.labels`, `approval.ai` and any approved `approval.comment`. Excludes item text and credentials. |
| `POST /workflows/:id/runs/:runId/retry` | `202` when queued, `409` when no longer eligible |

## Workers and storage

Use a persistent **local** SQLite volume. Several processes on the same host can share the file. Give each process a distinct HTTP port and identical rules, secrets and database path. Prefer one HTTP server with `WORKFLOW_CONCURRENCY` for live preview because Socket.IO rooms are local to the receiving process. The Runs endpoint reads shared history in either deployment.

Stop older backend versions before upgrading. The first startup adds lease and confirmation columns to the existing database without replacing stored jobs. Workers claim runs atomically, renew 45-second leases every 15 seconds, and reject stale checkpoint updates. An expired lease allows another worker to recover the run. A confirmed GitHub write survives interruption before final status publication. If the process dies after GitHub accepts a label request but before the confirmation checkpoint, the next attempt can repeat the label request. Adding labels is idempotent while those labels remain applied.

The database stores item fields for pending work. It clears input on confirmation, skip or final manual failure. Eligible failed inputs expire after 24 hours. History, duplicate protection and comment reservations expire after 30 days. Cleanup runs while the worker is active. Protect SQLite files, journal files and backups as private data.

## Tests

[The local demo](../README.md#try-the-editor) starts a separate, loopback-only entry point with no production credentials. It uses signed requests to the same backend and checks duplicate delivery handling. The normal server never installs demo routes.

Run `npm test` in `backend`. Tests use local HTTP and Socket.IO servers, a loopback chat fixture, multiple worker processes, temporary SQLite files, crash recovery and simulated provider failures. GitHub and Supabase requests are mocked. No production credential is required.
