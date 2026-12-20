import { useState, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { WorkflowSchema, WorkflowElement, WorkflowNode } from '@/components/worrkflow/types';
import { saveWorkflow } from '@/redux/slices/workflow-service';
import { setCurrentWorkflow, updateTriggerEvent } from '@/redux/slices/workflow-slice';
import { checkTriage } from '@/components/worrkflow/triage';
import { useToast } from '../use-toast';

export const useWorkflowHeader = (
  repositoryFullName: string,
  isWorkflowRunning: boolean,
  setIsWorkflowRunning: (running: boolean) => void
) => {
  const{ toast } = useToast()
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { elements, currentWorkflow } = useSelector((state: { workflow: { elements: WorkflowElement[], currentWorkflow: WorkflowSchema | null } }) => state.workflow);
  const [isSaving, setIsSaving] = useState(false);
  const [workflowName, setWorkflowName] = useState("");
  const [triggerEvent, setTriggerEvent] = useState("push"); // Default trigger event
  const [isEditingName, setIsEditingName] = useState(false);

  // Initialize workflow name and trigger from current workflow
  useEffect(() => {
    if (currentWorkflow) {
      setWorkflowName(currentWorkflow.name || "");
      setTriggerEvent(currentWorkflow.trigger_event || "push");
    }
  }, [currentWorkflow]);

  // Automatically update trigger event based on trigger node selection
  useEffect(() => {
    // Find the trigger node in the elements
    const triggerNode = elements?.find(
      (element): element is WorkflowNode =>
        'data' in element &&
        element.data?.type === 'trigger'
    );

    if (triggerNode) {
      // Map trigger node labels to GitHub events (only 4 specific events)
      const triggerMapping: Record<string, string> = {
        'Push': 'push',
        'Pull Request': 'pull_request',
        'Issues': 'issues',
        'Release': 'release'
      };

      const mappedEvent = triggerMapping[triggerNode.data.label] || 'push'; // Default to push if not found
      setTriggerEvent(mappedEvent);
      // Update the Redux store with the new trigger event
      if (currentWorkflow) {
        dispatch(updateTriggerEvent(mappedEvent));
      }
    }
  }, [elements, currentWorkflow, dispatch]);

  // simple slug for the query param
  const slugify = (s: string) =>
    s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

  // keep the query param in sync with the input
  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    const slug = slugify(workflowName);
    if (slug) next.set("workflow", slug);
    else next.delete("workflow");
    if (next.toString() !== searchParams.toString()) setSearchParams(next, { replace: true });
  }, [workflowName, searchParams, setSearchParams]);

  const handleSave = async () => {
    if (!workflowName.trim()) {
      toast({
        variant: 'destructive',
        title: 'Error',
        description: 'Please enter a workflow name'
      });
      return;
    }

    const problem = checkTriage(elements);
    if (problem) {
      toast({ variant: 'destructive', title: 'Check your triage workflow', description: problem });
      return;
    }
    setIsSaving(true);
    try {
      const savedWorkflow = await saveWorkflow({
        name: workflowName,
        repoName: repositoryFullName,
        triggerEvent: triggerEvent,
        elements: elements,
        workflowId: currentWorkflow?.id || undefined, // Use existing ID if editing
      });

      // Update Redux store with saved workflow
      dispatch(setCurrentWorkflow(savedWorkflow));

      // If this is a new workflow, update the URL to include the workflow ID
      if (!currentWorkflow?.id && savedWorkflow.id) {
        const [owner, repo] = repositoryFullName.split('/');
        navigate(`/workflow/${owner}/${repo}/${savedWorkflow.id}`);
      }

      toast({
        variant: 'default',
        title: 'Success',
        description: 'Workflow saved successfully!'
      });
      setIsEditingName(false); // Exit edit mode after saving
    } catch (error) {
      console.error("Failed to save workflow:", error);

      // Handle specific error cases
      if (error instanceof Error) {
          toast({
                variant: 'destructive',
                title: 'Error',
                description: `Failed to save workflow: ${error.message}`
              });
      } 
    } finally {
      setIsSaving(false);
    }
  };

  const handleRun = () => {
    if (!currentWorkflow?.id) {
      toast({
        variant: 'destructive',
        title: 'Error',
        description: `Please save the workflow first`
      });
      return;
    }

    if (isWorkflowRunning) {
      // Stop the workflow
      setIsWorkflowRunning(false);
    } else {
      // Start the workflow
      setIsWorkflowRunning(true);
    }
  };

  // Memoize the trigger change handler to prevent infinite loops
  const handleTriggerChange = useCallback((trigger: string) => {
    setTriggerEvent(trigger);
  }, []);

  return {
    workflowName,
    setWorkflowName,
    triggerEvent,
    isSaving,
    isEditingName,
    setIsEditingName,
    handleSave,
    handleRun,
    handleTriggerChange,
    slugify
  };
};