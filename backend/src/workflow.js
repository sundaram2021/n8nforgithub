import { createHash } from 'node:crypto';

const fields = ['title', 'body', 'author', 'label', 'base', 'draft'];
const operators = ['equals', 'contains', 'not_contains', 'starts_with'];
export const digest = value => createHash('sha256').update(value).digest('hex');
const validId = id => Number.isSafeInteger(id) && id > 0;

// This policy is set by the server operator. Saved graphs never supply a URL,
// credentials, a repository, or an arbitrary label.
export function labelConfig(env) {
  const id = env.ISSUE_LABEL_WORKFLOW_ID?.trim();
  if (!id) return null;
  const repo = env.ISSUE_LABEL_REPOSITORY?.trim();
  const repoId = Number(env.ISSUE_LABEL_REPOSITORY_ID);
  const installationId = env.ISSUE_LABEL_INSTALLATION_ID
    ? Number(env.ISSUE_LABEL_INSTALLATION_ID) : undefined;
  const label = env.ISSUE_LABEL_NAME?.trim();
  const token = env.ISSUE_LABEL_TOKEN?.trim();
  const actors = env.ISSUE_LABEL_ACTOR_IDS?.trim()
    ? env.ISSUE_LABEL_ACTOR_IDS.split(',').map(Number) : [];
  if (!validId(repoId) || (installationId !== undefined && !validId(installationId)) ||
      !actors.every(validId)) {
    throw new Error('Expected positive numeric IDs for the repository, actors and optional installation');
  }
  if (!repo || !/^[a-zA-Z0-9-]+\/[a-zA-Z0-9._-]+$/.test(repo) ||
      ['.', '..'].includes(repo.split('/')[1]) || !label || !token || !env.WEBHOOK_SECRET) {
    throw new Error('Issue labeling requires a repository, label, token and webhook secret');
  }
  const instruction = env.AI_MATCH_INSTRUCTION?.trim();
  const key = env.AI_MATCH_OPENAI_KEY?.trim();
  const model = env.AI_MATCH_MODEL?.trim();
  if ((instruction || key || model) && (!instruction || instruction.length > 500 ||
      !key || !model || !actors.length)) {
    throw new Error('AI matching requires an approved instruction, key, model and actor ID list');
  }
  const policy = {
    id, repo, repoId, label, actors, installationId, instruction, model,
    allowPrivateAI: env.AI_MATCH_ALLOW_PRIVATE === 'true',
    ownerId: env.ISSUE_LABEL_OWNER_ID?.trim() || undefined,
  };
  return { ...policy, token, key, approval: digest(JSON.stringify(policy)) };
}

// Store only the signed event fields the worker needs. No URLs, credentials,
// headers, whole webhook bodies or full author profiles enter the queue.
export function eventInput(event, payload, userId, config) {
  if (!config || !['issues', 'pull_request'].includes(event) ||
      payload.action !== 'opened' || payload.repository?.full_name !== config.repo ||
      payload.repository.id !== config.repoId || payload.installation?.id !== config.installationId ||
      (config.ownerId && userId !== config.ownerId)) return null;
  const target = event === 'issues' ? payload.issue : payload.pull_request;
  if (!validId(target?.number) || target.pull_request ||
      (event === 'pull_request' && target.base?.repo?.id !== config.repoId)) return null;
  const sender = payload.sender;
  if (!validId(sender?.id) || sender.type !== 'User' || target.user?.id !== sender.id ||
      (config.actors.length && !config.actors.includes(sender.id))) return null;
  return {
    number: target.number,
    title: typeof target.title === 'string' ? target.title : '',
    body: typeof target.body === 'string' ? target.body : '',
    author: target.user.login,
    label: Array.isArray(target.labels) ? target.labels.map(label => label?.name) : [],
    base: target.base?.ref,
    draft: typeof target.draft === 'boolean' ? String(target.draft) : undefined,
    private: payload.repository.private !== false || payload.repository.visibility === 'internal',
  };
}

function validCondition(config) {
  return fields.includes(config?.field) && operators.includes(config.operator) &&
    typeof config.value === 'string' && config.value.trim().length > 0 &&
    config.value.length <= 200;
}

export function matches(input, { field, operator, value }) {
  const needle = value.trim().toLowerCase();
  const candidates = [input[field]].flat();
  if (candidates.some(item => typeof item !== 'string')) return false;
  const present = candidates.some(item => {
    const text = item.toLowerCase();
    if (operator === 'equals') return text === needle;
    if (operator === 'starts_with') return text.startsWith(needle);
    return text.includes(needle);
  });
  return operator === 'not_contains' ? !present : present;
}

// Compile the entire graph before any network actions. Reject disconnected,
// branching or hidden paths rather than executing only the recognizable parts.
export function compile(workflow, run, config) {
  if (workflow?.id !== config.id || workflow.user_id !== run.userId ||
      workflow.repo_name !== config.repo || workflow.trigger_event !== run.event ||
      workflow.is_editing !== false || workflow.is_notification_stopped !== false) return null;
  const elements = workflow.elements;
  if (!Array.isArray(elements) || elements.length < 3 || elements.length > 21) return null;
  const nodes = new Map();
  const next = new Map();
  const incoming = new Set();
  for (const item of elements) {
    if (!item || typeof item !== 'object' || item.hidden) return null;
    if ('source' in item || 'target' in item) {
      if (!item.source || !item.target || item.data?.type ||
          next.has(item.source) || incoming.has(item.target)) return null;
      next.set(item.source, item.target);
      incoming.add(item.target);
    } else {
      if (typeof item.id !== 'string' || !item.id || !item.data || nodes.has(item.id)) return null;
      nodes.set(item.id, item);
    }
  }
  if (next.size !== nodes.size - 1) return null;
  const start = [...nodes.keys()].find(id => !incoming.has(id));
  const path = [];
  for (let id = start; id !== undefined; id = next.get(id)) {
    if (!nodes.has(id) || path.length >= nodes.size) return null;
    path.push(nodes.get(id));
  }
  if (path.length !== nodes.size || path.length < 2) return null;
  const trigger = path[0].data;
  const action = path.at(-1).data;
  const template = run.event === 'issues' ? 'add-issue-label' : 'add-pr-label';
  if (trigger.type !== 'trigger' || trigger.templateId !== run.event + '-trigger' ||
      action.type !== 'action' || action.templateId !== template ||
      (action.config?.label !== undefined && action.config.label !== config.label)) return null;
  let hasAgent = false;
  let conditions = 0;
  for (const { data } of path.slice(1, -1)) {
    if (data.type === 'condition' && data.templateId === 'condition' &&
        validCondition(data.config) && !hasAgent && ++conditions <= 8) continue;
    if (data.type !== 'agent' || data.templateId !== 'ai-match' || hasAgent ||
        !config.instruction || typeof data.config?.instruction !== 'string' ||
        data.config.instruction.trim() !== config.instruction ||
        (run.input.private && !config.allowPrivateAI)) return null;
    hasAgent = true;
  }
  return path.slice(1);
}
