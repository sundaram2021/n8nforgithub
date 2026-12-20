import { useParams, useSearchParams } from "react-router-dom";
import WorkflowCanvas from "@/components/worrkflow/WorkflowCanvas";
import WorkflowHeader from "@/components/worrkflow/WorkFlowHeader";
import Loading from "@/components/Loading";
import { useWorkflow } from "@/hooks/workflow/useWorkflow";

export default function WorkflowPage() {
  const { owner, reponame, workflowId } = useParams<{ owner: string; reponame: string; workflowId?: string }>();
  const [params] = useSearchParams();
  const {
    loading,
    currentWorkflow,
    isWorkflowRunning,
    setIsWorkflowRunning
  } = useWorkflow(owner, reponame, workflowId || params.get('id') || undefined);
  if (loading) return <Loading />;

  const repositoryFullName = owner && reponame ? `${owner}/${reponame}` : "";

  return (
    <div className="flex flex-col h-screen">
      <WorkflowHeader
        repositoryFullName={repositoryFullName}
        isWorkflowRunning={isWorkflowRunning}
        setIsWorkflowRunning={setIsWorkflowRunning}
      />
      <div className="flex-1 overflow-y-auto">
        <WorkflowCanvas
          repositoryFullName={repositoryFullName}
          isWorkflowRunning={isWorkflowRunning}
          setIsWorkflowRunning={setIsWorkflowRunning}
          // Pass current workflow data to ensure canvas initializes with loaded data
          currentWorkflow={currentWorkflow}
        />
      </div>
    </div>
  );
}