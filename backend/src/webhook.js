import { createHmac, timingSafeEqual } from 'node:crypto';

// One explicitly approved workflow per server. The canvas cannot supply a URL,
// a credential, a target repository or an arbitrary label.
export function labelConfig(env) {
  const id = env.ISSUE_LABEL_WORKFLOW_ID?.trim();
  if (!id) return null;
  const repo = env.ISSUE_LABEL_REPOSITORY?.trim();
  const repoId = Number(env.ISSUE_LABEL_REPOSITORY_ID);
  const installationId = env.ISSUE_LABEL_INSTALLATION_ID
    ? Number(env.ISSUE_LABEL_INSTALLATION_ID) : undefined;
  const label = env.ISSUE_LABEL_NAME?.trim();
  const token = env.ISSUE_LABEL_TOKEN?.trim();
  if (!Number.isSafeInteger(repoId) || repoId <= 0 ||
      (installationId !== undefined && (!Number.isSafeInteger(installationId) || installationId <= 0))) {
    throw new Error('Expected positive numeric IDs for the repository and optional installation');
  }
  if (!repo || !/^[a-zA-Z0-9-]+\/[a-zA-Z0-9._-]+$/.test(repo) ||
      ['.', '..'].includes(repo.split('/')[1]) || !label || !token || !env.WEBHOOK_SECRET) {
    throw new Error('Issue labeling requires a repository, label, token and webhook secret');
  }
  return { id, repo, repoId, installationId, label, token };
}

function validSignature(body, signature, secret) {
  if (!secret || !Buffer.isBuffer(body) || typeof signature !== 'string' ||
      !/^sha256=[a-f0-9]{64}$/.test(signature)) return false;
  const digest = createHmac('sha256', secret).update(body).digest();
  return timingSafeEqual(digest, Buffer.from(signature.slice(7), 'hex'));
}

// Only accept the exact supported graph. Never skip a condition or execute a
// hidden subset of a more complex workflow.
function labelAction(workflow, userId, config) {
  if (workflow?.id !== config.id || workflow.user_id !== userId ||
      workflow.repo_name !== config.repo || workflow.trigger_event !== 'issues' ||
      workflow.is_editing !== false || workflow.is_notification_stopped !== false) return;
  const elements = workflow.elements;
  if (!Array.isArray(elements) || elements.length !== 3 ||
      elements.some(item => !item || item.hidden)) return;
  const trigger = elements.find(el => el.data?.type === 'trigger' && el.data.templateId === 'issues-trigger');
  const action = elements.find(el => el.data?.type === 'action' && el.data.templateId === 'add-issue-label');
  if (!trigger?.id || !action?.id || trigger.id === action.id) return;
  const edge = elements.find(el => el !== trigger && el !== action);
  if (edge?.source === trigger.id && edge.target === action.id) return action;
}

async function addLabel(config, number, request, signal) {
  const response = await request(
    `https://api.github.com/repos/${config.repo}/issues/${number}/labels`,
    {
      method: 'POST',
      redirect: 'error',
      signal,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${config.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ labels: [config.label] }),
    },
  );
  if (!response.ok) throw new Error('GitHub request failed');
  const labels = await response.json();
  if (!Array.isArray(labels) || !labels.some(item => item?.name === config.label)) {
    throw new Error('GitHub did not confirm the configured label');
  }
}

export function createWebhookHandler({ secret, config, room, loadWorkflow, request = fetch }) {
  return async (req, res) => {
    if (!validSignature(req.body, req.headers['x-hub-signature-256'], secret)) {
      return res.status(401).send('Invalid signature');
    }
    let payload;
    try {
      payload = JSON.parse(req.body.toString('utf8'));
    } catch {
      return res.status(400).send('Invalid JSON');
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return res.status(400).send('Invalid payload');
    }

    const eventType = req.headers['x-github-event'];
    const repository = payload.repository?.full_name;
    const userId = req.params.userId;
    const channel = room(userId);
    channel.emit('github_event_received', { eventType, repository, payload });

    const number = payload.issue?.number;
    if (!config || eventType !== 'issues' || payload.action !== 'opened' ||
        repository !== config.repo || payload.repository?.id !== config.repoId ||
        payload.installation?.id !== config.installationId || payload.issue?.pull_request ||
        !Number.isSafeInteger(number) || number <= 0) {
      return res.status(200).send('Webhook received');
    }

    const signal = AbortSignal.timeout(7000);
    let workflow;
    try {
      workflow = await loadWorkflow(config.id, signal);
    } catch {
      return res.status(502).send('Cannot load issue workflow');
    }
    const action = labelAction(workflow, userId, config);
    if (!action) return res.status(200).send('Workflow skipped');

    const emit = (event, extra = {}) => channel.emit(event, {
      event, workflowId: workflow.id, workflowName: workflow.name,
      repository, timestamp: new Date().toISOString(), ...extra,
    });
    const node = { nodeId: action.id, nodeName: 'Add Label', nodeType: 'action' };
    emit('workflow_execution_started');
    emit('workflow_node_processing', { ...node, status: 'processing' });
    try {
      await addLabel(config, number, request, signal);
    } catch {
      const error = 'Could not confirm issue label';
      emit('workflow_execution_failed', { status: 'failed', error });
      return res.status(502).send(error);
    }
    emit('workflow_node_processed', { ...node, status: 'completed',
      result: { id: number, url: null, title: `Labeled issue #${number}` } });
    emit('workflow_execution_completed');
    return res.status(200).send('Issue labeled');
  };
}
