import { useEffect, useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, CircleDot, GitBranch, GitPullRequest, Play, RotateCcw, Workflow } from 'lucide-react';
import { ReactFlow, Background, Controls, Position, useNodesState, type Node, type ReactFlowInstance } from 'reactflow';
import 'reactflow/dist/style.css';
import { Button } from '@/components/ui/button';
import { nodeTypes } from '@/components/worrkflow/nodeTypes';
import { checkTriage, triageTemplate } from '@/components/worrkflow/triage';
import { examples, preview, type Example, type Outcome } from '@/components/worrkflow/demo';

const local = import.meta.env.MODE === 'demo';
const control = 'w-full mt-1.5 p-2.5 text-sm rounded-lg border bg-background focus-visible:outline-primary';

function layout(nodes: Node[], wide: boolean) {
  return nodes.map((node, i) => {
    const small = node.data.type === 'trigger' || node.data.templateId.endsWith('label');
    return {
      ...node,
      position: wide ? { x: i * 310 - (i ? 50 : 0), y: small ? (i === 0 ? 60 : 88) : 0 }
        : { x: small ? 34 : 0, y: i ? 185 + (i - 1) * 300 : 0 },
      targetPosition: wide ? Position.Left : Position.Top,
      sourcePosition: wide ? Position.Right : Position.Bottom,
    };
  });
}

function Playground({ kind }: { kind: Example }) {
  const pr = kind === 'pull_request';
  const [title, setTitle] = useState(pr ? 'Improve export speed' : kind === 'any' ? 'Export regression' : '[bug] Export hangs at 99%');
  const [base, setBase] = useState('main');
  const [pending, setPending] = useState(false);
  const [history, setHistory] = useState<(Outcome & { title: string })[]>([]);
  const [error, setError] = useState('');
  const [draft] = useState(() => triageTemplate(kind));
  const [wide, setWide] = useState(() => window.innerWidth >= 800);
  const [nodes, setNodes, onNodesChange] = useNodesState(layout(draft.nodes, wide));
  const flow = useRef<ReactFlowInstance>();
  useEffect(() => {
    let frame = 0;
    const resize = () => {
      const horizontal = window.innerWidth >= 800;
      if (horizontal !== wide) {
        setNodes(current => layout(current, horizontal));
        setWide(horizontal);
      }
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => requestAnimationFrame(() =>
        flow.current?.fitView({ padding: 0.08, maxZoom: 1.1 })));
    };
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [wide, setNodes]);

  async function run() {
    const elements = [
      ...nodes.map(({ id, position, data }) => ({ id, position, data, type: 'workflowNode' })),
      ...draft.edges,
    ];
    const invalid = checkTriage(elements);
    if (invalid) return setError(invalid);
    const input = { kind, title, base, elements };
    setPending(true);
    setError('');
    try {
      let result = preview(input);
      if (local) {
        const response = await fetch('/example', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input), signal: AbortSignal.timeout(12000),
        });
        if (!response.ok) throw new Error();
        result = await response.json();
      }
      setHistory(rows => [{ ...result, title }, ...rows].slice(0, 5));
    } catch {
      setError('The local worker could not process this example. Check that the demo is running, then retry.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid items-start gap-4 min-[1150px]:grid-cols-[1fr_320px]">
      <section className="min-w-0 overflow-hidden rounded-2xl border bg-card" aria-label="Workflow editor">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-4 text-sm">
          <span className="flex items-center gap-2 font-mono"><GitBranch size={15} />example/atlas</span>
          <span className="text-xs text-muted-foreground">Drag a node or edit its fields</span>
        </div>
        <div style={{ height: wide ? 400 : kind === 'any' ? 825 : kind === 'comment' ? 685 : 555 }}>
          <ReactFlow onInit={instance => { flow.current = instance; }} nodes={nodes} edges={draft.edges} nodeTypes={nodeTypes}
            onNodesChange={onNodesChange} nodesConnectable={false} nodesDraggable={!pending}
            deleteKeyCode={null} fitView fitViewOptions={{ padding: 0.08, maxZoom: 1.1 }}
            zoomOnScroll={false} panOnDrag={wide} className="bg-background"
            defaultEdgeOptions={{ animated: true, style: { stroke: '#60a5fa', strokeWidth: 2 } }}>
            <Background color="#374151" gap={18} size={1.2} />
            {wide && <Controls showInteractive={false} />}
          </ReactFlow>
        </div>
      </section>
      <form onSubmit={event => { event.preventDefault(); run(); }}
        className="rounded-2xl border bg-card p-5 space-y-4 min-w-0">
        <div className="flex items-center gap-2 font-medium">
          {pr ? <GitPullRequest size={18} /> : <CircleDot size={18} className="text-emerald-400" />}
          {pr ? 'Pull request' : 'Issue'} #42
          <span className="ml-auto rounded-full bg-emerald-400/10 px-2.5 py-1 text-xs text-emerald-300">Opened</span>
        </div>
        <label className="block text-xs">Title
          <input required maxLength={150} className={control} value={title} onChange={e => setTitle(e.target.value)} />
        </label>
        {pr && <label className="block text-xs">Base branch
          <input required maxLength={100} className={control} value={base} onChange={e => setBase(e.target.value)} />
        </label>}
        <div className="text-xs leading-5 text-muted-foreground">
          <p>Opened by octocat · Label <code>inbox</code>{pr && ' · Ready for review'}</p>
          <p>Body “Steps to reproduce”</p>
        </div>
        <Button type="submit" className="w-full" disabled={pending || !title.trim()}>
          <Play />{pending ? 'Running…' : 'Run example'}
        </Button>
        <div aria-live="polite">
          {error ? <p role="alert" className="text-sm text-rose-300">{error}</p> :
            history.length ? (
              <div className="space-y-2">
                <p className="flex items-center gap-2 text-sm font-medium capitalize">
                  {history[0].status === 'completed' && <CheckCircle2 size={16} className="text-emerald-400" />}
                  {history[0].status}
                </p>
                {history[0].receipt
                  ? <p className="break-words rounded-lg border border-emerald-400/20 bg-emerald-400/5 p-3 text-sm">
                    {kind === 'comment' ? 'Reply' : 'Label'} · {history[0].receipt}
                  </p>
                  : <p className="text-sm">{history[0].detail}</p>}
                {history[0].replay && <p className="text-xs text-primary">Signed webhook accepted · Replay blocked</p>}
              </div>
            ) : <p className="text-sm text-muted-foreground">
              {pr ? 'Try main, then change the base branch to dev.' :
                kind === 'comment' ? 'Change the approved reply to see the worker skip it.' :
                  'Run this report, then try “Question about themes” to compare outcomes.'}
            </p>}
        </div>
        {history.length > 1 && <ol className="border-t pt-2 text-xs" aria-label="Earlier examples">
          {history.slice(1).map((row, index) => <li className="flex justify-between gap-2 py-1.5" key={index}>
            <span className="truncate">{row.title}</span>
            <span className="text-muted-foreground">{row.status}</span>
          </li>)}
        </ol>}
      </form>
    </div>
  );
}

export default function Demo() {
  const [kind, setKind] = useState<Example>('issues');
  const [revision, setRevision] = useState(0);
  return (
    <main className="mx-auto min-h-screen max-w-[1440px] px-4 pb-12 sm:px-8">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b py-5">
        <Link to={local ? '/demo' : '/'} className="flex items-center gap-2 font-semibold">
          <Workflow className="text-primary" /> n8n for GitHub
        </Link>
        <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
          {local ? 'Local worker · SQLite' : 'Browser simulation'}
        </span>
      </header>
      <h1 className="mt-8 text-3xl font-semibold tracking-tight sm:text-4xl">Test a workflow</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {local ? 'Run signed events through the local server and queue.' : 'Try the editor entirely in your browser.'}
        {' '}Sample data stays here. No GitHub changes are made.
      </p>
      <nav aria-label="Examples" className="my-5 flex flex-wrap items-center gap-2">
        {(Object.keys(examples) as Example[]).map(key =>
          <Button key={key} size="sm" variant={key === kind ? 'default' : 'outline'}
            aria-pressed={key === kind} onClick={() => setKind(key)}>{examples[key]}</Button>)}
        <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setRevision(i => i + 1)}>
          <RotateCcw /> Reset
        </Button>
      </nav>
      <Playground kind={kind} key={kind + revision} />
      <footer className="mt-5 flex flex-wrap justify-between gap-3 text-sm text-muted-foreground">
        <span>{local ? 'GitHub responses are simulated locally. Each run gets a fresh queue.' : 'Run the local demo to verify signed events, queue processing and replay protection.'}</span>
        <a className="text-primary hover:underline" href="https://github.com/sundaram2021/n8nforgithub#try-it-in-five-minutes">Setup guide ↗</a>
      </footer>
    </main>
  );
}
