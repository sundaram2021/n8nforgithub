import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EventDetails } from './EventDetails';
import { ActionPreview } from './ActionPreview';
import { useRealTimePreview } from '@/hooks/workflow/useRealTimePreview';
import { WorkflowSchema, WorkflowNode } from './types';
import { getActionNodes } from './utils';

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
        isConnected,
        activeEvent,
        actionResult,
        processingNodes,
        completedNodes
    } = useRealTimePreview(repositoryFullName, isWorkflowRunning, currentWorkflow);

    const actionNodes = getActionNodes(currentWorkflow);

    if (!isWorkflowRunning) {
        return (
            <Card className="h-full">
                <CardHeader>
                    <CardTitle>Real-time Preview</CardTitle>
                </CardHeader>
                <CardContent>
                    <p className="text-muted-foreground text-center py-4">
                        Start the preview to see incoming GitHub events.
                    </p>
                </CardContent>
            </Card>
        );
    }

    if (!isConnected) {
        return (
            <Card className="h-full">
                <CardHeader><CardTitle>Live preview offline</CardTitle></CardHeader>
                <CardContent role="status">
                    Check your connection and sign-in. Reopen the preview after reconnecting.
                    Use Runs to check server activity.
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
                    {activeEvent.repository} · {activeEvent.event}
                </p>
            </CardHeader>
            <CardContent className="flex-1 overflow-y-auto">
                <div className="space-y-4">
                    <EventDetails activeEvent={activeEvent} />

                    <p className="text-sm text-muted-foreground">
                        Manual actions below update GitHub. Stopping this preview leaves server automation unchanged.
                    </p>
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
