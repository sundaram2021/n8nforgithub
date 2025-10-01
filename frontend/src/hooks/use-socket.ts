import { useEffect, useState } from 'react';
import { socket, GitHubEvent, WorkflowExecutionEvent, WorkflowNodeEvent, WorkflowErrorEvent } from '@/lib/socket-client';
import { useSupabaseAuth } from './use-supabase-auth';


export const useSocket = () => {
  const { user } = useSupabaseAuth();
  const [githubEvents, setGithubEvents] = useState<GitHubEvent[]>([]);
  const [workflowEvents, setWorkflowEvents] = useState<WorkflowExecutionEvent[]>([]);
  const [nodeEvents, setNodeEvents] = useState<WorkflowNodeEvent[]>([]);
  const [errorEvents, setErrorEvents] = useState<WorkflowErrorEvent[]>([]);

  useEffect(() => {
    // Join user room when user is available
    if (user?.id) {
      socket.emit('join', user.id);
    }

    // --- CATCH-ALL EVENT LISTENER ---
    // This will log any event received from the server
    const handleAnyEvent = (event: string, ...args: any[]) => {
      console.log(`[SOCKET EVENT - ${event}]:`, ...args);
    };
    socket.onAny(handleAnyEvent);
    // ------------------------------------


    // Listen for GitHub events
    const handleGitHubEvent = (event: any) => {
      console.log('GitHub event received (raw):', event);
      
      // Transform the event structure to match what useRealTimePreview expects
      const transformedEvent: GitHubEvent = {
        event: event.eventType || event.event, // Use eventType if available, fallback to event
        data: event.payload || event.data || {}, // Use payload if available, fallback to data
        repository: event.repository || event.repo || '', // Get repository info
        timestamp: event.timestamp || new Date().toISOString() // Use provided timestamp or current time
      };
      
      console.log('GitHub event transformed:', transformedEvent);
      setGithubEvents(prev => [transformedEvent, ...prev.slice(0, 99)]); // Keep last 100 events
    };

    // Listen for workflow execution events
    const handleWorkflowExecutionStarted = (event: WorkflowExecutionEvent) => {
      console.log('Workflow execution started:', event);
      setWorkflowEvents(prev => [event, ...prev.slice(0, 99)]);
    };

    const handleWorkflowExecutionCompleted = (event: WorkflowExecutionEvent) => {
      console.log('Workflow execution completed:', event);
      setWorkflowEvents(prev => [event, ...prev.slice(0, 99)]);
    };

    const handleWorkflowExecutionFailed = (event: WorkflowErrorEvent) => {
      console.log('Workflow execution failed:', event);
      setErrorEvents(prev => [event, ...prev.slice(0, 99)]);
    };

    // Listen for workflow node events
    const handleWorkflowNodeProcessing = (event: WorkflowNodeEvent) => {
      console.log('Workflow node processing:', event);
      setNodeEvents(prev => [event, ...prev.slice(0, 99)]);
    };

    const handleWorkflowNodeProcessed = (event: WorkflowNodeEvent) => {
      console.log('Workflow node processed:', event);
      setNodeEvents(prev => [event, ...prev.slice(0, 99)]);
    };

    // Register event listeners
    socket.on('github_event_received', handleGitHubEvent);
    socket.on('workflow_execution_started', handleWorkflowExecutionStarted);
    socket.on('workflow_execution_completed', handleWorkflowExecutionCompleted);
    socket.on('workflow_execution_failed', handleWorkflowExecutionFailed);
    socket.on('workflow_node_processing', handleWorkflowNodeProcessing);
    socket.on('workflow_node_processed', handleWorkflowNodeProcessed);

    // Cleanup event listeners on unmount
    return () => {
      socket.offAny(handleAnyEvent); // --- REMOVE CATCH-ALL LISTENER ---
      socket.off('github_event_received', handleGitHubEvent);
      socket.off('workflow_execution_started', handleWorkflowExecutionStarted);
      socket.off('workflow_execution_completed', handleWorkflowExecutionCompleted);
      socket.off('workflow_execution_failed', handleWorkflowExecutionFailed);
      socket.off('workflow_node_processing', handleWorkflowNodeProcessing);
      socket.off('workflow_node_processed', handleWorkflowNodeProcessed);
    };
  }, [user?.id]);

  return {
    githubEvents,
    workflowEvents,
    nodeEvents,
    errorEvents,
    isConnected: socket.connected
  };
};