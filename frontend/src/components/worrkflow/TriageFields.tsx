import { useReactFlow, useStore } from 'reactflow';
import { fields, operators } from './triage';
import type { NodeData } from './types';

const control = 'w-full rounded-md border border-input bg-background p-2 text-sm text-foreground focus-visible:outline-primary';

export default function TriageFields({ id, data }: { id: string; data: NodeData }) {
  const { setNodes } = useReactFlow<NodeData>();
  const editable = useStore(state => state.nodesDraggable);
  const pr = useStore(state => [...state.nodeInternals.values()].some(n => n.data.templateId === 'pull_request-trigger'));
  const config = data.config ?? {};
  const update = (key: string, value: string) => setNodes(nodes => nodes.map(node => node.id === id
    ? { ...node, data: { ...node.data, config: { ...node.data.config, [key]: value } } }
    : node));

  return (
    <fieldset disabled={!editable} className="nodrag nopan nowheel mt-3 grid gap-2 text-xs"
      onKeyDown={event => event.stopPropagation()}>
      {data.type === 'agent' ? (
        <>
          <label>
            Approved instruction
            <textarea rows={3} maxLength={500} className={control} value={String(config.instruction ?? '')}
              placeholder="Does this report describe a reproducible bug?"
              onChange={e => update('instruction', e.target.value)} />
          </label>
          <p className="text-muted-foreground">When enabled on the server, this sends the title and up to 4,000 body characters to OpenAI. Only a match continues.</p>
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
