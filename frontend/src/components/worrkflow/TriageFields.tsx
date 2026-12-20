import { useReactFlow, useStore } from 'reactflow';
import { fields, operators } from './triage';
import type { NodeData } from './types';

const control = 'w-full rounded-md border border-input bg-background p-2 text-sm text-foreground focus-visible:outline-primary';

export default function TriageFields({ id, data }: { id: string; data: NodeData }) {
  const { setNodes } = useReactFlow<NodeData>();
  const editable = useStore(state => state.nodesDraggable);
  const pr = useStore(state => [...state.nodeInternals.values()].some(n => n.data.templateId === 'pull_request-trigger'));
  const hasFilters = useStore(state => [...state.nodeInternals.values()].some(n => n.data.type === 'condition'));
  if (data.type === 'trigger' && !hasFilters) return null;
  const config = data.config ?? {};
  const update = (key: string, value: string) => setNodes(nodes => nodes.map(node => node.id === id
    ? { ...node, data: { ...node.data, config: { ...node.data.config, [key]: value } } }
    : node));

  return (
    <fieldset disabled={!editable} className="nodrag nopan nowheel mt-3 grid gap-2 text-xs"
      onKeyDown={event => event.stopPropagation()}>
      {data.type === 'trigger' ? (
        <select className={control} aria-label="Match conditions" value={String(config.matchMode ?? 'all')}
          onChange={e => update('matchMode', e.target.value)}>
          <option value="all">All conditions</option>
          <option value="any">Any condition</option>
        </select>
      ) : data.type === 'action' ? (
        <>
          <label>
            Approved comment
            <textarea rows={3} maxLength={1000} className={control} value={String(config.comment ?? '')}
              placeholder="Paste the approved text for automation"
              onChange={e => update('comment', e.target.value)} />
          </label>
          <p className="text-muted-foreground">Automatic replies require an exact match with server approval.</p>
        </>
      ) : data.type === 'agent' ? (
        <>
          <label>
            Approved instruction
            <textarea rows={3} maxLength={500} className={control} value={String(config.instruction ?? '')}
              placeholder="Does this report describe a reproducible bug?"
              onChange={e => update('instruction', e.target.value)} />
          </label>
          <p className="text-muted-foreground">If enabled, the server sends the title and up to 4,000 body characters to its configured AI provider. A match is required.</p>
        </>
      ) : (
        <>
          <select className={control} aria-label="Condition field" value={String(config.field ?? 'title')}
            onChange={e => update('field', e.target.value)}>
            {Object.entries(fields).map(([key, name]) =>
              <option key={key} value={key} disabled={!pr && ['base', 'draft'].includes(key)}>{name}</option>)}
          </select>
          <select className={control} aria-label="Comparison" value={String(config.operator ?? 'contains')}
            onChange={e => update('operator', e.target.value)}>
            {Object.entries(operators).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select>
          <input className={control} aria-label="Condition value" maxLength={200}
            placeholder={config.field === 'draft' ? 'true or false' : 'Value to match'}
            value={String(config.value ?? '')} onChange={e => update('value', e.target.value)} />
          <p className="text-muted-foreground">Matches ignore letter case.</p>
        </>
      )}
    </fieldset>
  );
}
