import { useState, useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import type { WorkflowState } from '@/components/worrkflow/types';
import { resetWorkflow, setCurrentWorkflow } from '@/redux/slices/workflow-slice';
import { loadWorkflow } from '@/redux/slices/workflow-service';

export const useWorkflow = (owner?: string, reponame?: string, workflowId?: string) => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const currentWorkflow = useSelector((state: { workflow: WorkflowState }) => state.workflow.currentWorkflow);
  const [isWorkflowRunning, setIsWorkflowRunning] = useState(false);
  const [loaded, setLoaded] = useState<string>();
  const route = `${owner}/${reponame}/${workflowId ?? ''}`;

  // Do not mount a new editor with another workflow's ID or graph. A response
  // from the previous route must never replace a newer editor session.
  useEffect(() => {
    let active = true;
    setIsWorkflowRunning(false);
    dispatch(resetWorkflow());
    if (!workflowId) {
      setLoaded(route);
    } else {
      loadWorkflow(workflowId).then(workflow => {
        if (!active) return;
        if (workflow.repo_name !== `${owner}/${reponame}`) {
          navigate('/dashboard', { replace: true });
          return;
        }
        dispatch(setCurrentWorkflow(workflow));
        setLoaded(route);
      }).catch(() => {
        if (active) navigate('/dashboard', { replace: true });
      });
    }
    return () => { active = false; };
  }, [route, owner, reponame, workflowId, dispatch, navigate]);

  return { currentWorkflow, isWorkflowRunning, setIsWorkflowRunning, loading: loaded !== route };
};
