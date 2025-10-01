import { useState, useEffect } from 'react';
import { useSocket } from '@/hooks/use-socket';
import { useToast } from '@/components/ui/use-toast';
import { WorkflowSchema, WorkflowElement, WorkflowNode } from '@/components/worrkflow/types';
import { GitHubEvent as SocketGitHubEvent, WorkflowExecutionEvent, WorkflowNodeEvent, WorkflowErrorEvent } from '@/lib/socket-client';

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
  const { githubEvents, workflowEvents, nodeEvents, errorEvents } = useSocket();
  const { toast } = useToast();
  const [activeEvent, setActiveEvent] = useState<GitHubEvent | null>(null);
  const [actionResult, setActionResult] = useState<string | null>(null);
  const [processingNodes, setProcessingNodes] = useState<Set<string>>(new Set());
  const [completedNodes, setCompletedNodes] = useState<Set<string>>(new Set());

  // Get the most recent GitHub event
  useEffect(() => {
    console.log('🔍 useRealTimePreview - Checking conditions:', {
      githubEventsLength: githubEvents.length,
      isWorkflowRunning,
      hasCurrentWorkflow: !!currentWorkflow,
      triggerEvent: currentWorkflow?.trigger_event
    });

    if (githubEvents.length > 0) {
      const latestEvent = githubEvents[0] as SocketGitHubEvent;
      console.log('📨 Latest GitHub Event:', {
        event: latestEvent.event,
        repository: latestEvent.repository,
        timestamp: latestEvent.timestamp,
        data: latestEvent.data
      });

      if (isWorkflowRunning && currentWorkflow && latestEvent.event) {
        console.log('🔎 Comparing events:', {
          incomingEvent: latestEvent.event,
          triggerEvent: currentWorkflow.trigger_event,
          eventsMatch: eventsMatch(latestEvent.event, currentWorkflow.trigger_event)
        });

        // Check if this event matches our workflow trigger
        if (eventsMatch(latestEvent.event, currentWorkflow.trigger_event)) {
          const convertedEvent: GitHubEvent = {
            event: latestEvent.event,
            data: latestEvent.data as GitHubEventData,
            repository: latestEvent.repository,
            timestamp: latestEvent.timestamp
          };
          
          console.log('✅ Event matched! Setting active event:', convertedEvent);
          setActiveEvent(convertedEvent);
          
          toast({
            title: 'New GitHub Event Received',
            description: `${latestEvent.event} event in ${latestEvent.repository}`,
            duration: 5000,
          });
        } else {
          console.log('❌ Event did not match workflow trigger');
        }
      } else {
        console.log('⏸️ Workflow not running, no current workflow, or event data missing');
      }
    }
  }, [githubEvents, isWorkflowRunning, currentWorkflow, toast]);

  // Handle workflow execution events
  useEffect(() => {
    if (workflowEvents.length > 0 && isWorkflowRunning) {
      const latestEvent = workflowEvents[0] as WorkflowExecutionEvent;
      console.log('⚙️ Workflow execution event:', latestEvent);
      
      if (currentWorkflow && latestEvent.workflowId === currentWorkflow.id) {
        if (latestEvent.event === 'workflow_execution_started') {
          toast({
            title: 'Workflow Execution Started',
            description: `Workflow "${latestEvent.workflowName}" has started`,
          });
        } else if (latestEvent.event === 'workflow_execution_completed') {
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
      console.log('🔧 Node event:', latestEvent);
      
      if (currentWorkflow && latestEvent.workflowId === currentWorkflow.id) {
        // Update node status
        if (latestEvent.status === 'processing') {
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
      console.log('❌ Error event:', latestEvent);
      
      if (currentWorkflow && latestEvent.workflowId === currentWorkflow.id) {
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
    if (!isWorkflowRunning) {
      console.log('🛑 Workflow stopped, resetting state');
      setActiveEvent(null);
      setActionResult(null);
      setProcessingNodes(new Set());
      setCompletedNodes(new Set());
    }
  }, [isWorkflowRunning]);

  return {
    activeEvent,
    actionResult,
    processingNodes,
    completedNodes
  };
};