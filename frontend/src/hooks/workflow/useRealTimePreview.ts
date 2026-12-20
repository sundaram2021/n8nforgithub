import { useState, useEffect } from 'react';
import { useSocket } from '@/hooks/use-socket';
import { useToast } from '@/components/ui/use-toast';
import { WorkflowSchema } from '@/components/worrkflow/types';
import { WorkflowExecutionEvent, WorkflowNodeEvent, WorkflowErrorEvent } from '@/lib/socket-client';

interface GitHubIssueData {
  number: number;
  title: string;
  [key: string]: string | number | boolean | object | null | undefined;
}

interface GitHubPRData {
  number: number;
  title: string;
  [key: string]: string | number | boolean | object | null | undefined;
}

interface GitHubReleaseData {
  id: number;
  tag_name: string;
  name: string;
  [key: string]: string | number | boolean | object | null | undefined;
}

interface GitHubEventData {
  action?: string;
  issue?: GitHubIssueData;
  pull_request?: GitHubPRData;
  release?: GitHubReleaseData;
  [key: string]: string | number | boolean | object | null | undefined;
}

interface GitHubEvent {
  event: string;
  data: GitHubEventData;
  repository: string;
  timestamp: string;
}

// Helper function to normalize event names for comparison
const normalizeEventName = (eventName: string | undefined): string => {
  if (!eventName) return '';
  return eventName.toLowerCase().replace(/[_\s-]/g, '');
};

// Helper function to check if events match
const eventsMatch = (event1: string | undefined, event2: string | undefined): boolean => {
  if (!event1 || !event2) return false;

  const normalized1 = normalizeEventName(event1);
  const normalized2 = normalizeEventName(event2);

  // Direct match
  if (normalized1 === normalized2) return true;

  // Check for common variations
  const event1Parts = event1.toLowerCase().split(/[_\s-]/);
  const event2Parts = event2.toLowerCase().split(/[_\s-]/);

  // Check if one contains the other
  if (event1Parts.some(part => event2Parts.includes(part))) {
    // For issues: "issues", "issue_opened", "Issue Opened" should all match
    if (event1Parts.includes('issue') || event1Parts.includes('issues')) {
      if (event2Parts.includes('issue') || event2Parts.includes('issues')) {
        return true;
      }
    }
    // For PRs: "pull_request", "pr_opened", "Pull Request" should all match
    if (event1Parts.includes('pull') || event1Parts.includes('pr')) {
      if (event2Parts.includes('pull') || event2Parts.includes('pr')) {
        return true;
      }
    }
    // For releases
    if (event1Parts.includes('release')) {
      if (event2Parts.includes('release')) {
        return true;
      }
    }
  }

  return false;
};

export const useRealTimePreview = (
  repositoryFullName: string,
  isWorkflowRunning: boolean,
  currentWorkflow: WorkflowSchema | null
) => {
  const { githubEvents, workflowEvents, nodeEvents, errorEvents, isConnected } = useSocket();
  const { toast } = useToast();
  const [activeEvent, setActiveEvent] = useState<GitHubEvent | null>(null);
  const [actionResult, setActionResult] = useState<string | null>(null);
  const [processingNodes, setProcessingNodes] = useState<Set<string>>(new Set());
  const [completedNodes, setCompletedNodes] = useState<Set<string>>(new Set());

  // Get the most recent GitHub event
  useEffect(() => {
    const latest = githubEvents[0];
    if (!isWorkflowRunning || !currentWorkflow || !latest ||
        latest.repository !== repositoryFullName ||
        !eventsMatch(latest.event, currentWorkflow.trigger_event)) return;
    setActiveEvent({ ...latest, data: latest.data as GitHubEventData });
  }, [githubEvents, isWorkflowRunning, currentWorkflow, repositoryFullName]);

  // Handle workflow execution events
  useEffect(() => {
    if (workflowEvents.length > 0 && isWorkflowRunning) {
      const latestEvent = workflowEvents[0] as WorkflowExecutionEvent;

      if (currentWorkflow && latestEvent.workflowId === currentWorkflow.id) {
        if (latestEvent.event === 'workflow_execution_started') {
          toast({
            title: 'Workflow Execution Started',
            description: `Workflow "${latestEvent.workflowName}" has started`,
          });
        } else if (latestEvent.event === 'workflow_execution_skipped' || latestEvent.event === 'workflow_execution_retrying') {
          setProcessingNodes(new Set());
          setActionResult(null);
          toast({
            title: latestEvent.event === 'workflow_execution_skipped' ? 'Run skipped' : 'Retry scheduled',
            description: latestEvent.detail,
          });
        } else if (latestEvent.event === 'workflow_execution_completed') {
          setProcessingNodes(new Set());
          toast({
            title: 'Workflow Execution Completed',
            description: `Workflow "${latestEvent.workflowName}" has finished successfully`,
          });
        }
      }
    }
  }, [workflowEvents, isWorkflowRunning, currentWorkflow, toast]);

  // Handle workflow node events
  useEffect(() => {
    if (nodeEvents.length > 0 && isWorkflowRunning) {
      const latestEvent = nodeEvents[0] as WorkflowNodeEvent;

      if (currentWorkflow && latestEvent.workflowId === currentWorkflow.id) {
        // Update node status
        if (latestEvent.status === 'processing') {
          setActionResult(null);
          setProcessingNodes(prev => new Set(prev).add(latestEvent.nodeId));
          setCompletedNodes(prev => {
            const newSet = new Set(prev);
            newSet.delete(latestEvent.nodeId);
            return newSet;
          });

          toast({
            title: 'Node Processing',
            description: `Node "${latestEvent.nodeName}" is processing`,
          });
        } else if (latestEvent.status === 'completed') {
          setProcessingNodes(prev => {
            const newSet = new Set(prev);
            newSet.delete(latestEvent.nodeId);
            return newSet;
          });
          setCompletedNodes(prev => new Set(prev).add(latestEvent.nodeId));

          // Set action result if available
          if (latestEvent.result) {
            if (latestEvent.result.title) {
              setActionResult(`${latestEvent.nodeName}: ${latestEvent.result.title}`);
            } else if (latestEvent.result.id) {
              setActionResult(`${latestEvent.nodeName}: Created item #${latestEvent.result.id}`);
            }
          }

          toast({
            title: 'Node Completed',
            description: `Node "${latestEvent.nodeName}" has completed`,
          });
        }
      }
    }
  }, [nodeEvents, isWorkflowRunning, currentWorkflow, toast]);

  // Handle workflow error events
  useEffect(() => {
    if (errorEvents.length > 0 && isWorkflowRunning) {
      const latestEvent = errorEvents[0] as WorkflowErrorEvent;

      if (currentWorkflow && latestEvent.workflowId === currentWorkflow.id) {
        setProcessingNodes(new Set());
        setActionResult(null);
        toast({
          title: 'Workflow Execution Failed',
          description: `Error: ${latestEvent.error}`,
          variant: 'destructive',
        });
      }
    }
  }, [errorEvents, isWorkflowRunning, currentWorkflow, toast]);

  // Reset when workflow stops
  useEffect(() => {
    if (!isWorkflowRunning || !isConnected) {
      setActiveEvent(null);
      setActionResult(null);
      setProcessingNodes(new Set());
      setCompletedNodes(new Set());
    }
  }, [isWorkflowRunning, isConnected]);

  return {
    isConnected,
    activeEvent,
    actionResult,
    processingNodes,
    completedNodes
  };
};
