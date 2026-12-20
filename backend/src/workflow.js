import { validId } from './config.js';

const fields = ['title', 'body', 'author', 'label', 'base', 'draft'];
const operators = ['equals', 'contains', 'not_contains', 'starts_with'];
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
    private: payload.repository.private !== false || ['private', 'internal'].includes(payload.repository.visibility),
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
  const mode = trigger.config?.matchMode ?? 'all';
  if (!['all', 'any'].includes(mode)) return null;
  const action = path.at(-1).data;
  const template = (run.event === 'issues' ? 'add-issue-' : 'add-pr-') + (config.comment ? 'comment' : 'label');
  if (trigger.type !== 'trigger' || trigger.templateId !== run.event + '-trigger' ||
      action.type !== 'action' || action.templateId !== template ||
      action.config?.comment !== config.comment ||
      (action.config?.label !== undefined && (config.labels.length !== 1 || action.config.label !== config.label)) ||
      (action.config?.labels !== undefined && JSON.stringify(action.config.labels) !== JSON.stringify(config.labels))) return null;
  let hasAgent = false;
  let conditions = 0;
  for (const { data } of path.slice(1, -1)) {
    if (data.type === 'condition' && data.templateId === 'condition' &&
        validCondition(data.config) && !hasAgent && ++conditions <= 8) {
      if (run.event === 'issues' && ['base', 'draft'].includes(data.config.field)) return null;
      continue;
    }
    if (data.type !== 'agent' || data.templateId !== 'ai-match' || hasAgent ||
        !config.instruction || typeof data.config?.instruction !== 'string' ||
        data.config.instruction.trim() !== config.instruction ||
        (run.input.private && !config.allowPrivateAI)) return null;
    hasAgent = true;
  }
  return { mode, steps: path.slice(1) };
}
