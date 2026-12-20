# n8nforgithub backend

The Express server verifies GitHub webhooks, shows incoming events to signed-in editors, and runs approved issue and pull request labeling and comment workflows. Choose SQLite for a single host or PostgreSQL for shared workers and live preview across hosts. Both queues keep accepted deliveries across restarts. **Automatic writes and model requests are off by default.**

[Operator setup](#start-the-server) · [Multiple workflows](#approve-multiple-workflows) · [Local inference](#local-or-custom-inference) · [Runs and retries](#delivery-history-and-retries) · [Deployment](#workers-and-storage) · [Testing](#tests)

## Start the server

Use Node.js 24.24 or newer with `node:sqlite`. From the repository root, run these commands.

```sh
cd backend
npm ci
npm test
cp -n .env.example .env
```

For a fresh Supabase project, [schema.sql](schema.sql) creates the editor tables and ownership policies. Configure the backend environment or edit the ignored `backend/.env`. Run `npm run dev` to watch for changes or `npm start` for a normal server.

For deployments, set `NODE_ENV=production` and the required origins and secrets below. Serve HTTPS through a reverse proxy that supports WebSocket upgrades. A missing origin allowlist, insecure service URL or missing credential prevents startup. The browser must only receive the public Supabase configuration. Keep all keys in the backend environment.

| Variable | Purpose |
| --- | --- |
| `SUPABASE_URL` | HTTPS origin of the Supabase project used by the editor |
| `EDITOR_ORIGINS` | Comma-separated list of exact editor HTTPS origins, such as `https://editor.example.org`. Loopback HTTP is available in development. |
| `SUPABASE_KEY` | Server credential with read access to approved `workflows` rows |
| `BACKEND_URL` | Externally reachable HTTPS origin without a trailing slash |
| `WEBHOOK_SECRET` | Server-only master secret. Generate with `openssl rand -hex 32`. Production requires at least 32 characters. |
| `HOST` | Bind address, defaults to `127.0.0.1` in development and `0.0.0.0` in production |
| `PORT` | HTTP port, defaults to `5000` |
| `WORKFLOW_DB_PATH` | Persistent local SQLite file, defaults to `./data/workflows.sqlite` |
| `WORKFLOW_POSTGRES_URL` | Optional PostgreSQL URL. When set, supersedes `WORKFLOW_DB_PATH`. |
| `WORKFLOW_PG_PREVIEW` | Set to `true` for encrypted live preview across PostgreSQL hosts. Defaults to `false`. |
| `WORKFLOW_CONCURRENCY` | Parallel runs per process, 1–16, defaults to 2 |
| `WORKFLOW_MAX_PENDING` | Shared limit on queued, retrying and running jobs, 1–1,000,000, defaults to 10,000 |

Use `GET /healthz` for liveness and `GET /readyz` for traffic routing. Readiness checks Supabase access, the configured queue and any enabled preview subscription. Probes share a result for up to five seconds. A `503` means the server cannot serve requests reliably. Send `SIGTERM` to close connections and drain active attempts. The process gives shutdown up to 30 seconds.

**Upgrading an existing editor?** Revoke legacy personal access tokens in GitHub, deploy the new editor and follow [retire-pat-storage.sql](retire-pat-storage.sql) to remove browser access to previously stored tokens. Re-register each repository in the editor to migrate the webhook before routing production traffic. Re-registration also refreshes the webhook after you rotate `WEBHOOK_SECRET` on all instances.

## Run automatic issue triage

1. Create the labels you want to apply in a test repository. In the editor, connect **Issues → Add Label** or **Pull Request → Add Label**, then save. Copy the workflow ID from the saved workflow URL.
2. Register the webhook from the editor with a token that can administer repository webhooks. The editor calls `POST /register-webhook` with `userId`, `owner`, `repo`, `token` and a matching Supabase bearer session. Check that GitHub sends JSON to `https://your-host/webhooks/<supabase-user-id>/<repository-id>`. The backend derives a separate signing secret for each user and repository. The old user-only URL accepts the shared secret only outside production.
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

Each post includes a hidden marker derived from workflow ID, repository ID and item number. Only an exact response from the approved account confirms a write. The worker reads up to ten pages of 100 comments and stops if a complete scan would exceed that limit. It reserves the marker in the shared queue before posting. A timeout or uncertain response leaves that reservation in place. Later attempts can confirm an existing comment without submitting it again. Explicit rejections such as a rate limit can release the reservation. A crash between reservation and submission can therefore require a human to check GitHub and handle a missed reply. Keep every worker on the same queue so it can see existing reservations.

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

The endpoint accepts uncompressed JSON up to 1 MB and verifies the original bytes. It rejects malformed deliveries and signatures. Each eligible delivery is deduplicated by delivery ID and by identical signed payload within the workflow and owner scope. If storage fails or a delivery would exceed `WORKFLOW_MAX_PENDING`, the server rolls back the entire batch and returns `503`. Already committed duplicates still receive `200` at capacity. After restoring service or draining the backlog, redeliver failed requests from GitHub.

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

Run the same release with identical rules, credentials and limits on all hosts. Each server polls for work and processes at most `WORKFLOW_CONCURRENCY` concurrent runs. The Runs panel reads durable history from the shared queue, even when a different host receives a delivery.

### SQLite on one host

Leave `WORKFLOW_POSTGRES_URL` empty. Mount `WORKFLOW_DB_PATH` on persistent local storage. Multiple processes can share the file on the same machine using separate HTTP ports. Keep the database, WAL files and backups private. Stop older versions before upgrading. The first startup migrates existing jobs in place.

### PostgreSQL across hosts

Create a dedicated database and a non-superuser role with permission to connect and create its own schema. Use a direct PostgreSQL connection. Configure the same URL on all servers, percent-encoding credentials that contain special characters.

```dotenv
WORKFLOW_POSTGRES_URL=postgresql://worker:password@db.example.org/triage?sslmode=verify-full
WORKFLOW_CONCURRENCY=2
WORKFLOW_MAX_PENDING=10000
```

The first process creates the private `workflow_queue` schema, tables and indexes. Remote connections require verified TLS. For a private certificate authority, configure `NODE_EXTRA_CA_CERTS`. Only loopback supports `sslmode=disable`. The URL accepts only the optional `sslmode` parameter. A server that cannot initialize PostgreSQL fails startup without switching to local storage.

Each instance uses up to `WORKFLOW_CONCURRENCY + 2` PostgreSQL connections, plus one when shared preview is enabled. Leave capacity for migrations, monitoring and administrative access. Workers use database time and row locks with `SKIP LOCKED` to prevent two processes claiming the same job. Configure a persistent, backed-up primary and test restores before enabling writes.

**Switching stores** starts a separate history and duplicate ledger. To switch safely, pause incoming webhook deliveries, drain the old queue, review ambiguous comment submissions, then stop every old worker. Back up the queue and bring the new instances online together. Re-enable deliveries and redeliver only events that were never accepted. There is no automatic transfer between stores.

### Live preview across hosts

By default, Socket.IO events stay on the server that receives them. To relay previews and workflow progress between hosts, set `WORKFLOW_PG_PREVIEW=true` on each instance. Use the same `WEBHOOK_SECRET` of at least 32 characters and a PostgreSQL endpoint supporting session-level `LISTEN`. Configure sticky routing for Socket.IO polling. Preview also works without any approved automatic actions.

PostgreSQL notifications carry opaque references. The relay stores encrypted events in an unlogged table and ignores them after 30 seconds. Active hosts clean up expired entries every ten seconds. Live events may be dropped during reconnects or overload. The Runs panel is the durable record of workflow progress.

### Recovery and retention

- Workers renew 45-second leases every 15 seconds. A replacement worker can recover an expired lease. Late results from the old owner cannot overwrite current state.
- A confirmed GitHub write survives interruption before final status publication. A crash after GitHub accepts a label and before the confirmation checkpoint may repeat the label request. Adding the same labels is idempotent while they remain applied. Comments use a separate [reservation and verification step](#approve-comments).
- Pending inputs contain selected issue or pull request fields. Confirmation, skip or final manual failure clears the input. Queued work and failed inputs expire after 24 hours. History, duplicate protection and comment reservations expire after 30 days. Cleanup runs while workers are active. Restrict access to files, database roles and backups.

## Tests

Run `npm test` from `backend`. The suite uses local HTTP and Socket.IO servers, a loopback chat fixture, independent worker processes, temporary SQLite files and simulated provider failures. GitHub and Supabase calls use test doubles. [The local demo](../README.md#try-it-in-five-minutes) runs signed requests through the backend without production credentials.

The PostgreSQL integration tests require an **empty, disposable test database**. They create queue tables, manipulate test leases and disconnect the test listeners to exercise automatic recovery. Keep the test URL separate from production.

```sh
WORKFLOW_TEST_POSTGRES='postgresql://tester:password@127.0.0.1/triage_test?sslmode=disable' npm test
```

With this variable unset, only PostgreSQL integration cases are skipped. CI runs them against a PostgreSQL service.
