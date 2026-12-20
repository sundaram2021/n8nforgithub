import type { WorkflowElement, WorkflowNode } from './types';
import { triageTemplate } from './triage.ts';

export const examples = {
  issues: 'Bug reports',
  any: 'Bug or regression',
  pull_request: 'PRs to main',
  comment: 'Auto-reply',
};
export type Example = keyof typeof examples;
export type ExampleInput = { kind: Example; title: string; base: string; elements: WorkflowElement[] };
export type Outcome = { status: string; detail: string; receipt?: string; replay?: boolean };

// Browser-only previews have no model, provider, signing key or account. The
// demo contract tests compare these decisions to the real webhook worker.
export function preview({ kind, title, base, elements }: ExampleInput): Outcome {
  const nodes = elements.filter((el): el is WorkflowNode => 'position' in el);
  const event = { title, base, draft: 'false', author: 'octocat', label: 'inbox', body: 'Steps to reproduce' };
  const comment = triageTemplate('comment').nodes[2].data.config.comment as string;
  if (kind === 'comment' && nodes[nodes.length - 1].data.config?.comment !== comment) {
    return { status: 'skipped', detail: 'The comment differs from the approved text. Reset to restore it.' };
  }
  const filters = nodes.filter(n => n.data.type === 'condition').map(({ data: { config } }) => {
    const value = event[config.field as keyof typeof event].toLowerCase();
    const target = String(config.value).trim().toLowerCase();
    if (config.operator === 'contains') return value.includes(target);
    if (config.operator === 'not_contains') return !value.includes(target);
    if (config.operator === 'starts_with') return value.startsWith(target);
    return value === target;
  });
  const matched = nodes[0].data.config?.matchMode === 'any' ? filters.some(Boolean) : filters.every(Boolean);
  if (!matched) return { status: 'skipped', detail: 'Conditions did not match' };
  return { status: 'completed', detail: 'Conditions matched',
    receipt: kind === 'comment' ? comment : kind === 'pull_request' ? 'review' : 'triage' };
}
