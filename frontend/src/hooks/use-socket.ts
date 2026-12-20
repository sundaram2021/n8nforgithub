import { useEffect, useState } from 'react';
import { socket, GitHubEvent, WorkflowExecutionEvent, WorkflowNodeEvent, WorkflowErrorEvent } from '@/lib/socket-client';

export const useSocket = () => {
  const [isConnected, setIsConnected] = useState(socket.connected);
  const [githubEvents, setGithubEvents] = useState<GitHubEvent[]>([]);
  const [workflowEvents, setWorkflowEvents] = useState<WorkflowExecutionEvent[]>([]);
  const [nodeEvents, setNodeEvents] = useState<WorkflowNodeEvent[]>([]);
  const [errorEvents, setErrorEvents] = useState<WorkflowErrorEvent[]>([]);

  useEffect(() => {
    // Listen for GitHub events
    const handleGitHubEvent = (event: Partial<GitHubEvent> & { eventType?: string; repo?: string; payload?: GitHubEvent["data"] }) => {

      // Transform the event structure to match what useRealTimePreview expects
      const transformedEvent: GitHubEvent = {
        event: event.eventType || event.event || "", // Use eventType if available, fallback to event
        data: event.payload || event.data || {}, // Use payload if available, fallback to data
        repository: event.repository || event.repo || '', // Get repository info
        timestamp: event.timestamp || new Date().toISOString() // Use provided timestamp or current time
      };

      setGithubEvents([transformedEvent]);
    };

    // Listen for workflow execution events
    const handleWorkflowExecutionStarted = (event: WorkflowExecutionEvent) => {
      setWorkflowEvents(prev => [event, ...prev.slice(0, 99)]);
    };

    const handleWorkflowExecutionCompleted = (event: WorkflowExecutionEvent) => {
      setWorkflowEvents(prev => [event, ...prev.slice(0, 99)]);
    };

    const handleWorkflowExecutionFailed = (event: WorkflowErrorEvent) => {
      setErrorEvents(prev => [event, ...prev.slice(0, 99)]);
    };

    // Listen for workflow node events
    const handleWorkflowNodeProcessing = (event: WorkflowNodeEvent) => {
      setNodeEvents(prev => [event, ...prev.slice(0, 99)]);
    };

    const handleWorkflowNodeProcessed = (event: WorkflowNodeEvent) => {
      setNodeEvents(prev => [event, ...prev.slice(0, 99)]);
    };

    const markConnected = () => setIsConnected(true);
    const clearEvents = () => {
      setIsConnected(false);
      setGithubEvents([]);
      setWorkflowEvents([]);
      setNodeEvents([]);
      setErrorEvents([]);
    };
    setIsConnected(socket.connected);
    socket.on('connect', markConnected);
    socket.on('connect_error', clearEvents);
    socket.on('disconnect', clearEvents);

    // Register event listeners
    socket.on('github_event_received', handleGitHubEvent);
    socket.on('workflow_execution_started', handleWorkflowExecutionStarted);
    socket.on('workflow_execution_completed', handleWorkflowExecutionCompleted);
    socket.on('workflow_execution_skipped', handleWorkflowExecutionCompleted);
    socket.on('workflow_execution_retrying', handleWorkflowExecutionCompleted);
    socket.on('workflow_execution_failed', handleWorkflowExecutionFailed);
    socket.on('workflow_node_processing', handleWorkflowNodeProcessing);
    socket.on('workflow_node_processed', handleWorkflowNodeProcessed);

    // Cleanup event listeners on unmount
    return () => {
      socket.off('connect', markConnected);
      socket.off('connect_error', clearEvents);
      socket.off('disconnect', clearEvents);
      socket.off('github_event_received', handleGitHubEvent);
      socket.off('workflow_execution_started', handleWorkflowExecutionStarted);
      socket.off('workflow_execution_completed', handleWorkflowExecutionCompleted);
      socket.off('workflow_execution_skipped', handleWorkflowExecutionCompleted);
      socket.off('workflow_execution_retrying', handleWorkflowExecutionCompleted);
      socket.off('workflow_execution_failed', handleWorkflowExecutionFailed);
      socket.off('workflow_node_processing', handleWorkflowNodeProcessing);
      socket.off('workflow_node_processed', handleWorkflowNodeProcessed);
    };
  }, []);

  return {
    githubEvents,
    workflowEvents,
    nodeEvents,
    errorEvents,
    isConnected
  };
};
