import type { NodeData, WorkflowElement, WorkflowNode, WorkflowEdge } from './types';

export const fields = {
  title: 'Title', body: 'Body', author: 'Author', label: 'Label',
  base: 'Base branch', draft: 'Draft',
};
export const operators = {
  contains: 'contains', equals: 'equals', not_contains: 'does not contain', starts_with: 'starts with',
};

export function defaultConfig(type: NodeData['type']) {
  if (type === 'agent') return { instruction: '' };
  if (type === 'condition') return { field: 'title', operator: 'contains', value: '' };
  return undefined;
}

// Keep the server as the final authority. This check gives early feedback on
// disconnected filters, unsupported actions and blank prompts before saving.
export function checkTriage(elements: WorkflowElement[]): string | undefined {
  const nodes = elements.filter((item): item is WorkflowNode => !('source' in item));
  if (!nodes.some(n => ['agent', 'condition'].includes(n.data.type))) return;
  const edges = elements.filter((item): item is WorkflowEdge => 'source' in item);
  const triggers = nodes.filter(n => n.data.type === 'trigger');
  const trigger = triggers[0]?.data.templateId;
  const pr = trigger === 'pull_request-trigger';
  if (triggers.length !== 1 || (!pr && trigger !== 'issues-trigger')) {
    return 'Choose one Issues or Pull Request trigger for triage.';
  }
  const mode = triggers[0].data.config?.matchMode ?? 'all';
  if (mode !== 'all' && mode !== 'any') return 'Choose all or any conditions on the trigger.';
  const chainError = 'Connect the trigger, filters, optional AI match and action in one chain.';
  if (edges.length !== nodes.length - 1) return chainError;
  let node = triggers[0];
  let conditions = 0;
  let agent = false;
  const visited = new Set([node.id]);
  while (visited.size < nodes.length) {
    const outgoing = edges.filter(e => e.source === node.id);
    const next = nodes.find(n => n.id === outgoing[0]?.target);
    if (outgoing.length !== 1 || !next || visited.has(next.id)) return chainError;
    visited.add(next.id);
    node = next;
    const { type, config, templateId } = node.data;
    if (type === 'condition') {
      if (agent || ++conditions > 8) return 'Use up to eight conditions before the AI match.';
      if (typeof config?.value !== 'string' || !config.value.trim() || config.value.length > 200)
        return 'Enter a value of 1–200 characters for each condition.';
      if (typeof config.field !== 'string' || !Object.prototype.hasOwnProperty.call(fields, config.field) ||
          typeof config.operator !== 'string' || !Object.prototype.hasOwnProperty.call(operators, config.operator))
        return 'Choose a valid field and comparison for each condition.';
      if (!pr && ['base', 'draft'].includes(String(config.field)))
        return 'Base branch and draft filters require a Pull Request trigger.';
    } else if (type === 'agent') {
      if (agent) return 'Use only one AI match.';
      agent = true;
      if (typeof config?.instruction !== 'string' || !config.instruction.trim() || config.instruction.length > 500)
        return 'Enter the approved AI instruction (1–500 characters).';
    } else {
      if (type !== 'action' || visited.size !== nodes.length) return chainError;
      if (templateId === (pr ? 'add-pr-comment' : 'add-issue-comment')) {
        if (typeof config?.comment !== 'string' || !config.comment.trim() || config.comment.length > 1000 ||
            config.comment.trim() !== config.comment || /@|<!--/.test(config.comment))
          return 'Enter the approved comment without mentions or surrounding spaces (1–1,000 characters).';
      } else if (templateId !== (pr ? 'add-pr-label' : 'add-issue-label')) return chainError;
    }
  }
  if (node.data.type !== 'action') return chainError;
}

// Templates are local drafts. The operator still has to approve a saved
// workflow ID and, for AI, the exact instruction on the server.
export type TriageTemplate = 'issues' | 'pull_request' | 'ai' | 'any' | 'comment';

export function triageTemplate(kind: TriageTemplate) {
  const pr = kind === 'pull_request';
  const steps: NodeData[] = [
    { type: 'trigger', label: pr ? 'Pull Request' : 'Issues', templateId: pr ? 'pull_request-trigger' : 'issues-trigger' },
    { type: 'condition', label: 'Condition', templateId: 'condition', config: pr
      ? { field: 'base', operator: 'equals', value: 'main' }
      : { field: 'title', operator: 'starts_with', value: '[bug]' } },
  ];
  if (kind === 'any') {
    steps[0].config = { matchMode: 'any' };
    steps[1].config = { field: 'title', operator: 'contains', value: 'bug' };
    steps.push({ type: 'condition', label: 'Condition', templateId: 'condition',
      config: { field: 'title', operator: 'contains', value: 'regression' } });
  }
  if (kind === 'ai') steps.push({
    type: 'agent', label: 'AI match', templateId: 'ai-match',
    config: { instruction: 'Does the report contain reproducible steps?' },
  });
  steps.push(kind === 'comment'
    ? { type: 'action', label: 'Add Comment', templateId: 'add-issue-comment',
      config: { comment: 'Thanks for the report. We will review the reproduction steps.' } }
    : { type: 'action', label: pr ? 'Add PR Label' : 'Add Label',
      templateId: pr ? 'add-pr-label' : 'add-issue-label' });
  const nodes = steps.map((data, i) => ({
    id: 'triage-' + i, type: 'workflowNode', data, position: { x: data.type === 'trigger' || data.type === 'action' ? 114 : 80, y: [12, 198, 499, 800][i] },
  }));
  const edges = nodes.slice(1).map((node, i) => ({
    id: 'edge-' + i, source: nodes[i].id, target: node.id, type: 'smoothstep',
  }));
  return { nodes, edges };
}
