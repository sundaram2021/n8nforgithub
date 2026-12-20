import { createHash } from 'node:crypto';

export const digest = value => createHash('sha256').update(value).digest('hex');
export const validId = id => Number.isSafeInteger(id) && id > 0;
const text = input => typeof input === 'string' ? input.trim() : '';
const OPENAI = 'https://api.openai.com/v1';

function integer(input, fallback, min, max) {
  const value = text(input) ? Number(input) : fallback;
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`Expected an integer from ${min} through ${max}`);
  }
  return value;
}

function aiSettings(env, actors, enabled, approvedInstruction) {
  if (!enabled) return {};
  const instruction = text(approvedInstruction ?? env.AI_MATCH_INSTRUCTION);
  const model = text(env.AI_MATCH_MODEL);
  if (!instruction || instruction.length > 500 || !model || !actors.length) {
    throw new Error('AI matching requires an approved instruction, model and actor ID list');
  }
  let url;
  try { url = new URL(text(env.AI_MATCH_BASE_URL) || OPENAI); }
  catch { throw new Error('Invalid AI_MATCH_BASE_URL'); }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash ||
      !(url.protocol === 'https:' || (local && url.protocol === 'http:'))) {
    throw new Error('AI endpoint requires HTTPS or loopback HTTP without credentials, queries or fragments');
  }
  const base = url.href.replace(/\/+$/, '');
  // Never forward an OpenAI credential to a custom inference endpoint.
  const key = base === OPENAI ? text(env.AI_MATCH_OPENAI_KEY) : text(env.AI_MATCH_API_KEY);
  if (!key && !local) throw new Error('Remote inference requires a provider-specific API key');
  const format = text(env.AI_MATCH_FORMAT) || 'json_schema';
  if (!['json_schema', 'json_object', 'plain'].includes(format)) throw new Error('Invalid AI_MATCH_FORMAT');
  return {
    instruction, model, key, base, format,
    custom: base !== OPENAI,
    allowPrivateAI: env.AI_MATCH_ALLOW_PRIVATE === 'true',
    bodyLimit: integer(env.AI_MATCH_BODY_LIMIT, 4000, 0, 4000),
    timeout: integer(env.AI_MATCH_TIMEOUT_MS, local ? 120000 : 30000, 5000, 300000),
  };
}

function buildRule(env, rule) {
  const { id, repo, repoId, installationId, actors = [], ownerId, tokenEnv, labels = [], comment, commentAuthorId, ai = false } = rule;
  if (!text(id) || id !== id.trim() || !text(repo) || !/^[a-zA-Z0-9-]+\/[a-zA-Z0-9._-]+$/.test(repo) ||
      ['.', '..'].includes(repo.split('/')[1]) || !text(env.WEBHOOK_SECRET)) {
    throw new Error('Workflow ID, valid repository and webhook secret are required');
  }
  if (!validId(repoId) || (installationId !== undefined && !validId(installationId)) ||
      !Array.isArray(actors) || !actors.every(validId)) {
    throw new Error('Expected positive numeric IDs for the repository, actors and optional installation');
  }
  if (comment !== undefined || commentAuthorId !== undefined) {
    if (rule.labels !== undefined || !validId(commentAuthorId) || !actors.length ||
        !text(comment) || text(comment) !== comment || comment.length > 1000 ||
        /@|<!--|[\u0000-\u0009\u000b-\u001f]/.test(comment)) {
      throw new Error('Approve one plain comment with a numeric author and allowed actors, without labels or mentions');
    }
  } else if (!Array.isArray(labels) || labels.length < 1 || labels.length > 20 ||
      labels.some(label => !text(label) || text(label) !== label || label.length > 50) ||
      new Set(labels.map(label => label.toLowerCase())).size !== labels.length) {
    throw new Error('Choose one to twenty distinct, nonempty labels');
  }
  if (!text(tokenEnv) || !/^[A-Z_][A-Z0-9_]*$/.test(tokenEnv) || !text(env[tokenEnv])) {
    throw new Error('Each workflow requires a GitHub token environment variable');
  }
  if (typeof ai !== 'boolean' || (rule.instruction !== undefined && (!ai || !text(rule.instruction)))) {
    throw new Error('AI instructions require an explicit boolean opt-in');
  }
  const options = aiSettings(env, actors, ai, rule.instruction);
  // Preserve the previous single-label policy digest through the migration.
  // Config changes should invalidate pending jobs. Credential rotation should not.
  const policy = {
    id, repo, repoId, label: labels[0], actors, installationId,
    instruction: options.instruction, model: options.model,
    allowPrivateAI: options.allowPrivateAI === true, ownerId,
    labels: labels.length > 1 ? labels : undefined,
    comment, commentAuthorId,
    endpoint: options.custom ? options.base : undefined,
    format: options.format === 'json_schema' ? undefined : options.format,
    bodyLimit: options.bodyLimit === 4000 ? undefined : options.bodyLimit,
  };
  return { ...policy, ...options, labels, token: text(env[tokenEnv]), approval: digest(JSON.stringify(policy)) };
}

export function labelConfig(env) {
  const id = text(env.ISSUE_LABEL_WORKFLOW_ID);
  if (!id) return null;
  return buildRule(env, {
    id, ownerId: text(env.ISSUE_LABEL_OWNER_ID) || undefined,
    repo: text(env.ISSUE_LABEL_REPOSITORY), repoId: Number(env.ISSUE_LABEL_REPOSITORY_ID),
    installationId: env.ISSUE_LABEL_INSTALLATION_ID ? Number(env.ISSUE_LABEL_INSTALLATION_ID) : undefined,
    labels: [text(env.ISSUE_LABEL_NAME)], tokenEnv: 'ISSUE_LABEL_TOKEN',
    actors: text(env.ISSUE_LABEL_ACTOR_IDS) ? env.ISSUE_LABEL_ACTOR_IDS.split(',').map(Number) : [],
    ai: Boolean(env.AI_MATCH_INSTRUCTION || env.AI_MATCH_MODEL || env.AI_MATCH_OPENAI_KEY || env.AI_MATCH_API_KEY),
  });
}

export function workflowRules(env) {
  const source = text(env.WORKFLOW_RULES);
  if (!source) {
    const single = labelConfig(env);
    return single ? [single] : [];
  }
  if (text(env.ISSUE_LABEL_WORKFLOW_ID)) throw new Error('Choose WORKFLOW_RULES or a single workflow ID');
  let rules;
  try { rules = JSON.parse(source); }
  catch { throw new Error('WORKFLOW_RULES must be valid JSON'); }
  if (!Array.isArray(rules) || rules.length > 100) throw new Error('Expected an array of up to 100 workflows');
  const allowed = new Set(['id','ownerId','repo','repoId','labels','comment','commentAuthorId','tokenEnv','actors','installationId','ai','instruction']);
  const ids = new Set();
  return rules.map(rule => {
    if (!text(rule?.ownerId) || rule.ownerId !== rule.ownerId.trim() || ids.has(rule.id) ||
        Object.keys(rule).some(key => !allowed.has(key))) {
      throw new Error('Check workflow owner, duplicate IDs and unsupported rule fields');
    }
    ids.add(rule.id);
    return buildRule(env, rule);
  });
}
