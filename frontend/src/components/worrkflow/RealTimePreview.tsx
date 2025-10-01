import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EventDetails } from './EventDetails';
import { ActionPreview } from './ActionPreview';
import { useRealTimePreview } from '@/hooks/workflow/useRealTimePreview';
import { useWorkflowExecution } from '@/hooks/workflow/useWorkflowExecution';
import { WorkflowElement, WorkflowSchema, WorkflowNode } from './types';
import { getActionNodes } from './utils';
import { useSocket } from '@/hooks/use-socket';
import { useToast } from '@/components/ui/use-toast';
import { useGitHubIssues } from '@/hooks/use-github-issues';
import { useGitHubPullRequests } from '@/hooks/use-pull-requests';
import { useGitHubReleases } from '@/hooks/use-github-releases';

interface RealTimePreviewProps {
    repositoryFullName: string;
    isWorkflowRunning: boolean;
    currentWorkflow: WorkflowSchema | null;
}

export default function RealTimePreview({
    repositoryFullName,
    isWorkflowRunning,
    currentWorkflow
}: RealTimePreviewProps) {
    const {
        activeEvent,
        actionResult,
        processingNodes,
        completedNodes
    } = useRealTimePreview(repositoryFullName, isWorkflowRunning, currentWorkflow);

    const {
        isExecuting,
        currentEvent,
        executedNodes,
        pendingUserInput,
        submitUserInput,
        actionNodes,
        checkIfNodeRequiresUserInput,
        getUserInputType
    } = useWorkflowExecution(currentWorkflow, isWorkflowRunning, repositoryFullName);

    const { workflowEvents, nodeEvents, errorEvents } = useSocket();
    const { toast } = useToast();
    const [owner, repo] = repositoryFullName.split('/');
    const { createIssue, commentOnIssue, assignIssue, labelIssue, updateIssue, closeIssue } = useGitHubIssues(owner, repo);
    const { createPullRequest, commentOnPullRequest, addLabelToPullRequest, addReviewToPullRequest, mergePullRequest, closePullRequest } = useGitHubPullRequests(owner, repo);
    const { createRelease, updateRelease, deleteRelease } = useGitHubReleases(owner, repo);

    // Handle workflow execution events
    useEffect(() => {
        if (workflowEvents.length > 0 && isWorkflowRunning && currentWorkflow) {
            const latestEvent = workflowEvents[0];

            if (latestEvent.workflowId === currentWorkflow.id) {
                if (latestEvent.event === 'workflow_execution_started') {
                    toast({
                        title: 'Workflow Started',
                        description: `Workflow "${latestEvent.workflowName}" has started execution`,
                    });
                } else if (latestEvent.event === 'workflow_execution_completed') {
                    toast({
                        title: 'Workflow Completed',
                        description: `Workflow "${latestEvent.workflowName}" completed successfully`,
                    });
                }
            }
        }
    }, [workflowEvents, isWorkflowRunning, currentWorkflow, toast]);

    // Handle node execution events
    useEffect(() => {
        if (nodeEvents.length > 0 && isWorkflowRunning && currentWorkflow) {
            const latestEvent = nodeEvents[0];

            if (latestEvent.workflowId === currentWorkflow.id) {
                if (latestEvent.status === 'processing') {
                    toast({
                        title: 'Node Processing',
                        description: `Node "${latestEvent.nodeName}" is being processed`,
                    });
                } else if (latestEvent.status === 'completed') {
                    toast({
                        title: 'Node Completed',
                        description: `Node "${latestEvent.nodeName}" completed successfully`,
                    });

                    // If this node requires user input and it's completed, show success message
                    if (pendingUserInput?.nodeId === latestEvent.nodeId) {
                        toast({
                            title: 'Action Executed',
                            description: `Action "${latestEvent.nodeName}" executed successfully with your input`,
                        });
                    }
                }
            }
        }
    }, [nodeEvents, isWorkflowRunning, currentWorkflow, toast, pendingUserInput]);

    // Handle error events
    useEffect(() => {
        if (errorEvents.length > 0 && isWorkflowRunning && currentWorkflow) {
            const latestEvent = errorEvents[0];

            if (latestEvent.workflowId === currentWorkflow.id) {
                toast({
                    title: 'Workflow Error',
                    description: latestEvent.error,
                    variant: 'destructive',
                });
            }
        }
    }, [errorEvents, isWorkflowRunning, currentWorkflow, toast]);

    if (!isWorkflowRunning) {
        return (
            <Card className="h-full">
                <CardHeader>
                    <CardTitle>Real-time Preview</CardTitle>
                </CardHeader>
                <CardContent>
                    <p className="text-muted-foreground text-center py-4">
                        Start the workflow to see real-time previews
                    </p>
                </CardContent>
            </Card>
        );
    }

    if (!activeEvent) {
        return (
            <Card className="h-full">
                <CardHeader>
                    <CardTitle>Real-time Preview</CardTitle>
                </CardHeader>
                <CardContent>
                    <p className="text-muted-foreground text-center py-4">
                        Waiting for GitHub events that match your workflow trigger: {currentWorkflow?.trigger_event}
                    </p>
                </CardContent>
            </Card>
        );
    }

    return (
        <Card className="h-full flex flex-col overflow-y-auto">
            <CardHeader>
                <CardTitle>Real-time Preview</CardTitle>
                <p className="text-sm text-muted-foreground">
                    Event: {activeEvent.event} | Repository: {activeEvent.repository}
                </p>
            </CardHeader>
            <CardContent className="flex-1 overflow-y-auto">
                <div className="space-y-4">
                    <EventDetails activeEvent={activeEvent} />

                    {/* Preview actions in BFS order */}
                    {actionNodes.map((node: WorkflowNode) => (
                        <ActionPreview
                            key={node.id}
                            node={node}
                            activeEvent={activeEvent}
                            repositoryFullName={repositoryFullName}
                            isWorkflowRunning={isWorkflowRunning}
                            currentWorkflow={currentWorkflow}
                            isProcessing={processingNodes.has(node.id)}
                            isCompleted={completedNodes.has(node.id)}
                            isExecuting={isExecuting}
                            isExecuted={executedNodes.has(node.id)}
                            isPendingInput={pendingUserInput?.nodeId === node.id}
                            onSubmitUserInput={submitUserInput}
                        />
                    ))}

                    {actionResult && (
                        <div className="border rounded-lg p-3 bg-green-100 dark:bg-green-900">
                            <p className="text-sm">{actionResult}</p>
                        </div>
                    )}
                </div>
            </CardContent>
        </Card>
    );
}