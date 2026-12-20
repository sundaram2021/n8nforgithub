import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Copy, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { deleteWorkflow, duplicateWorkflow, getUserWorkflows, updateWorkflowStatus } from '@/redux/slices/workflow-service';
import { WorkflowRuns } from './worrkflow/WorkflowRuns';

export function SavedWorkflows({ userId }: { userId: string }) {
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['saved-workflows', userId],
    queryFn: () => getUserWorkflows(),
    gcTime: 0,
  });
  const toggle = useMutation({
    mutationFn: ({ id, pause }: { id: string; pause: boolean }) =>
      updateWorkflowStatus(id, { is_notification_stopped: pause }),
    onSettled: async () => { await refetch(); },
  });

  const manage = useMutation({
    mutationFn: async ({ id, copy }: { id: string; copy?: string }) => {
      if (copy) await duplicateWorkflow(id, copy);
      else await deleteWorkflow(id);
    },
    retry: false,
    onSettled: async () => { await refetch(); },
  });
  const busy = toggle.isPending || manage.isPending;
  if (isPending) return <p role="status">Loading workflows…</p>;
  if (isError) return <Button variant="outline" onClick={() => refetch()}>Reload saved workflows</Button>;
  if (!data?.length) return <p className="text-muted-foreground">Your saved workflows and run history will appear here.</p>;

  return (
    <section aria-label="Saved workflows" className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Each approved workflow runs independently. Pausing one leaves the others active. Actions already sent can finish.
      </p>
      {(toggle.isError || manage.isError) && <p role="alert">Couldn’t confirm the change. Check the current status before trying again.</p>}
      <ul className="divide-y rounded-lg border bg-card">
        {data.map(workflow => {
          const paused = workflow.is_notification_stopped;
          const url = '/workflow/' + [...workflow.repo_name.split('/'), workflow.id].map(encodeURIComponent).join('/');
          return (
            <li key={workflow.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <Link to={url} className="inline-flex items-center gap-1 break-all font-semibold hover:underline">
                  {workflow.name} <ArrowUpRight size={16} />
                </Link>
                <p className="break-all text-sm text-muted-foreground">
                  {workflow.repo_name} · {workflow.trigger_event}{paused && ' · Paused'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="ghost" size="sm" disabled={busy} onClick={() => {
                  if (paused && !window.confirm('Resume this workflow? An approved server rule can label or comment on issues or pull requests on GitHub.')) return;
                  toggle.mutate({ id: workflow.id, pause: !paused });
                }}>{paused ? 'Resume' : 'Pause'}</Button>
                <WorkflowRuns workflow={{ ...workflow, user_id: userId }} />
                <Button size="icon" variant="ghost" aria-label={`Duplicate ${workflow.name}`} disabled={busy} onClick={() => {
                  manage.mutate({ id: workflow.id, copy: `Copy of ${workflow.name}` });
                }}><Copy size={16} /></Button>
                <Button size="icon" variant="ghost" aria-label={`Delete ${workflow.name}`} disabled={busy} onClick={() => {
                  if (window.confirm(`Permanently delete "${workflow.name}" for ${workflow.repo_name}? The webhook stays installed and submitted actions can finish.`)) {
                    manage.mutate({ id: workflow.id });
                  }
                }}><Trash2 size={16} /></Button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
