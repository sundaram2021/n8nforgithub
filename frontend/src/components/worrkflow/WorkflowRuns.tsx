import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { History, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { backendOrigin } from '@/lib/settings';
import { supabase } from '@/lib/supabase-client';
import type { WorkflowSchema } from './types';

type RunOwner = Pick<WorkflowSchema, 'id' | 'user_id' | 'name' | 'repo_name'>;

interface RunHistory {
  runs: Run[];
  approval?: { labels: string[]; ai: boolean; comment?: string };
}

interface Run {
  id: string;
  event: 'issues' | 'pull_request';
  number: number;
  status: 'queued' | 'running' | 'retrying' | 'completed' | 'skipped' | 'failed';
  detail: string;
  attempts: number;
  canRetry: boolean;
  updatedAt: string;
  nextAttemptAt: string | null;
}

async function request(workflow: RunOwner, runId?: string, signal?: AbortSignal) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session || session.user.id !== workflow.user_id) throw new Error('Session expired');
  const path = `/workflows/${encodeURIComponent(workflow.id)}/runs`;
  const action = runId ? `/${encodeURIComponent(runId)}/retry` : '';
  const response = await fetch(backendOrigin + path + action, {
    method: runId ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${session.access_token}` },
    cache: 'no-store',
    redirect: 'error',
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error('Workflow run request failed');
  return response;
}

function RunList({ workflow }: { workflow: RunOwner }) {
  const [confirmId, setConfirmId] = useState<string>();
  const { data, isPending, isFetching, isError, refetch } = useQuery({
    queryKey: ['workflow-runs', workflow.user_id, workflow.id],
    queryFn: async ({ signal }) => {
      const { runs, approval } = await (await request(workflow, undefined, signal)).json();
      if (!Array.isArray(runs)) throw new Error('Missing runs');
      if (approval && (!Array.isArray(approval.labels) ||
          !approval.labels.every((name: unknown) => typeof name === 'string') || typeof approval.ai !== 'boolean' ||
          (approval.comment !== undefined && typeof approval.comment !== 'string')))
        throw new Error('Invalid approval');
      return { runs, approval } as RunHistory;
    },
    retry: false,
    gcTime: 0,
    refetchInterval: 5000,
  });
  const retry = useMutation({
    mutationFn: (id: string) => request(workflow, id),
    retry: false,
    onSettled: async () => {
      setConfirmId(undefined);
      await refetch();
    },
  });
  return (
    <>
      <div className="my-4 flex items-center justify-between">
        <span className="text-xs text-muted-foreground">Updates every 5 seconds</span>
        <Button size="sm" variant="outline" disabled={isFetching} onClick={() => refetch()}>
          <RefreshCw className="mr-2 h-3 w-3" /> Refresh
        </Button>
      </div>
      {isPending && <p role="status">Loading runs…</p>}
      {isError && <p role="alert">Couldn’t refresh runs. Check your sign-in and backend connection.</p>}
      {retry.isError && <p role="alert">Retry could not be confirmed. Refresh to check the latest status.</p>}
      {!isError && data?.approval && (
        <section className="mb-4 space-y-2 rounded-lg border p-3 text-sm" aria-label="Server approval">
          <h3 className="font-medium">{data.approval.comment ? 'Approved comment' : 'Approved labels'}</h3>
          {data.approval.comment && <p className="whitespace-pre-wrap break-words">{data.approval.comment}</p>}
          <ul className="flex flex-wrap gap-1.5">
            {data.approval.labels.map(name => (
              <li key={name} className="rounded-md bg-muted px-2 py-1 text-xs break-all">{name}</li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            {data.approval.ai ? 'AI matching permitted for approved actors' : 'AI matching disabled'}
          </p>
        </section>
      )}
      {!isError && data?.runs.length === 0 && <p className="text-sm">{data.approval
        ? 'No runs yet. Open a matching issue or pull request to start.'
        : 'No runs yet. Check that the server has approved this workflow.'}</p>}
      <ol className="divide-y">
        {data?.runs.map(run => (
          <li key={run.id} className="space-y-2 py-4 text-sm">
            <div className="flex items-center justify-between gap-2">
              <strong>{run.event === 'issues' ? 'Issue' : 'Pull request'} #{run.number}</strong>
              <span className={`rounded-md px-2 py-1 text-xs font-medium capitalize ${
                run.status === 'failed' ? 'bg-red-500/15 text-red-500' :
                run.status === 'completed' ? 'bg-emerald-500/15 text-emerald-400' : 'bg-muted'
              }`}>{run.status}</span>
            </div>
            {run.detail && <p className="break-words">{run.detail}</p>}
            <p className="text-xs text-muted-foreground">
              {run.attempts} {run.attempts === 1 ? 'attempt' : 'attempts'} · {new Date(run.updatedAt).toLocaleString()}
            </p>
            {run.nextAttemptAt && run.status === 'retrying' && (
              <p className="text-xs">Next attempt at {new Date(run.nextAttemptAt).toLocaleString()}</p>
            )}
            {run.status === 'failed' && run.canRetry && (
              confirmId === run.id ? (
                <div className="space-y-2">
                  <p>This can run the approved action on GitHub. Only one manual retry is available.</p>
                  <Button size="sm" disabled={retry.isPending} onClick={() => retry.mutate(run.id)}>Confirm retry</Button>
                  <Button size="sm" disabled={retry.isPending} variant="ghost" onClick={() => setConfirmId(undefined)}>Cancel</Button>
                </div>
              ) : (
                <Button size="sm" variant="outline" disabled={retry.isPending} onClick={() => setConfirmId(run.id)}>Retry</Button>
              )
            )}
          </li>
        ))}
      </ol>
    </>
  );
}

export function WorkflowRuns({ workflow }: { workflow: RunOwner }) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button size="sm" variant="outline" aria-label="Workflow runs">
          <History className="mr-2 h-4 w-4" /> Runs
        </Button>
      </SheetTrigger>
      <SheetContent className="overflow-y-auto dark bg-background text-foreground">
        <SheetHeader>
          <SheetTitle>Workflow runs</SheetTitle>
          <SheetDescription>Server activity for {workflow.name} in {workflow.repo_name}. Preview events and manual actions are separate.</SheetDescription>
        </SheetHeader>
        <RunList workflow={workflow} />
      </SheetContent>
    </Sheet>
  );
}
