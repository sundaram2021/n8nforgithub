import { useState, useEffect, useCallback } from 'react';
import { useSocket } from '@/hooks/use-socket';
import { useToast } from '@/components/ui/use-toast';
import { WorkflowSchema, WorkflowNode } from '@/components/worrkflow/types';
import { getActionNodes } from '@/components/worrkflow/utils';
import { GitHubEvent } from '@/lib/socket-client';

interface WorkflowExecutionState {
  isExecuting: boolean;
  currentEvent: GitHubEvent | null;
  executedNodes: Set<string>;
  pendingUserInput: {
    nodeId: string;
    node: WorkflowNode;
    requiredInput: string;
  } | null;
}

interface UserInputData {
  title?: string;
  body?: string;
  comment?: string;
  selectedLabels?: string[];
  selectedAssignees?: string[];
  [key: string]: string | string[] | undefined;
}

export const useWorkflowExecution = (
  currentWorkflow: WorkflowSchema | null,
  isWorkflowRunning: boolean,
  repositoryFullName: string
) => {
  const { githubEvents } = useSocket();
  const { toast } = useToast();
  const [executionState, setExecutionState] = useState<WorkflowExecutionState>({
    isExecuting: false,
    currentEvent: null,
    executedNodes: new Set(),
    pendingUserInput: null
  });

  // Get action nodes in BFS order from the workflow
  const getActionNodesInOrder = useCallback((workflow: WorkflowSchema | null): WorkflowNode[] => {
    if (!workflow) return [];
    return getActionNodes(workflow);
  }, []);

  // Handle GitHub events and start workflow execution
  useEffect(() => {
    if (githubEvents.length > 0 && isWorkflowRunning && currentWorkflow) {
      const latestEvent = githubEvents[0];
      
      // Check if this event matches our workflow trigger
      if (latestEvent.repository === repositoryFullName) {
        const [triggerEvent, triggerAction] = currentWorkflow.trigger_event.split('.');
        if (latestEvent.event === triggerEvent && latestEvent.data.action === triggerAction) {
          toast({
            title: 'Workflow Triggered',
            description: `Received ${latestEvent.event} event. Starting workflow execution...`,
          });
          
          setExecutionState(prev => ({
            ...prev,
            isExecuting: true,
            currentEvent: latestEvent,
            executedNodes: new Set()
          }));
        }
      }
    }
  }, [githubEvents, isWorkflowRunning, currentWorkflow, toast, repositoryFullName]);

  // Check if a node requires user input
  const checkIfNodeRequiresUserInput = (node: WorkflowNode): boolean => {
    const templateId = node.data.templateId;
    
    // These actions require user input
    const actionsRequiringInput = [
      'create-issue',
      'update-issue',
      'add-issue-comment',
      'add-issue-label',
      'assign-issue',
      'create-pr',
      'update-pr',
      'add-pr-comment',
      'add-pr-reviewer',
      'approve-pr',
      'add-pr-label',
      'create-release',
      'update-release'
    ];
    
    return templateId ? actionsRequiringInput.includes(templateId) : false;
  };

  // Get the type of user input required for a node
  const getUserInputType = (node: WorkflowNode): string => {
    const templateId = node.data.templateId;
    
    switch (templateId) {
      case 'create-issue':
      case 'update-issue':
      case 'create-pr':
      case 'update-pr':
      case 'create-release':
      case 'update-release':
        return 'title-body';
      case 'add-issue-comment':
      case 'add-pr-comment':
      case 'approve-pr':
        return 'comment';
      case 'add-issue-label':
      case 'add-pr-label':
        return 'label';
      case 'assign-issue':
      case 'add-pr-reviewer':
        return 'assignee';
      default:
        return 'generic';
    }
  };

  // Handle user input submission
  const submitUserInput = async (inputData: UserInputData) => {
    if (executionState.pendingUserInput && executionState.currentEvent) {
      // In a real implementation, this would execute the action with the user input
      // For now, we'll just mark it as executed and show a success message
      
      toast({
        title: 'Action Executed',
        description: `Executed action: ${executionState.pendingUserInput.node.data.label} with user input`,
      });
      
      // Mark node as executed
      setExecutionState(prev => ({
        ...prev,
        executedNodes: new Set(prev.executedNodes).add(executionState.pendingUserInput!.nodeId),
        pendingUserInput: null
      }));
    }
  };

  // Reset execution state when workflow stops
  useEffect(() => {
    if (!isWorkflowRunning) {
      setExecutionState({
        isExecuting: false,
        currentEvent: null,
        executedNodes: new Set(),
        pendingUserInput: null
      });
    }
  }, [isWorkflowRunning]);

  return {
    ...executionState,
    submitUserInput,
    actionNodes: getActionNodesInOrder(currentWorkflow),
    checkIfNodeRequiresUserInput,
    getUserInputType
  };
};