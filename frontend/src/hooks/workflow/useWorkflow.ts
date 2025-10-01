import { useState, useEffect, useCallback } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { WorkflowSchema, WorkflowElement } from '@/components/worrkflow/types';
import { setCurrentWorkflow, updateElements } from '@/redux/slices/workflow-slice';
import { loadWorkflowById } from '@/components/worrkflow/WorkflowLoader';

export const useWorkflow = (owner?: string, reponame?: string, workflowId?: string) => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { currentWorkflow, elements: reduxElements } = useSelector((state: { workflow: { currentWorkflow: WorkflowSchema | null, elements: WorkflowElement[] } }) => state.workflow);
  const [isWorkflowRunning, setIsWorkflowRunning] = useState(false);

  // Handle page refresh with warning when workflow is running
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isWorkflowRunning) {
        e.preventDefault();
        e.returnValue = "Workflow is currently running. Refreshing will stop the workflow. Are you sure you want to continue?";
        return "Workflow is currently running. Refreshing will stop the workflow. Are you sure you want to continue?";
      }
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [isWorkflowRunning]);

  // Load workflow data when component mounts
  useEffect(() => {
    const loadWorkflowData = async () => {
      // If we have a workflowId in the URL, load that workflow
      if (workflowId) {
        try {
          await loadWorkflowById(workflowId, dispatch);
        } catch (error) {
          console.error("Failed to load workflow:", error);
          // Redirect to repository select if workflow can't be loaded
          if (owner && reponame) {
            navigate(`/repository/${owner}/${reponame}`);
          }
        }
      }
      // If workflow is running and gets refreshed, stop it
      if (isWorkflowRunning) {
        setIsWorkflowRunning(false);
      }
    };

    loadWorkflowData();
  }, [workflowId, dispatch, navigate, owner, reponame]);

  const updateWorkflowElements = useCallback((elements: WorkflowElement[]) => {
    dispatch(updateElements(elements));
  }, [dispatch]);

  const setWorkflow = useCallback((workflow: WorkflowSchema) => {
    dispatch(setCurrentWorkflow(workflow));
  }, [dispatch]);

  return {
    currentWorkflow, // Make sure this is returned
    reduxElements,
    isWorkflowRunning,
    setIsWorkflowRunning,
    updateWorkflowElements,
    setWorkflow
  };
};