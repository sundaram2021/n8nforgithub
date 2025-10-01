import { useParams } from "react-router-dom";
import WorkflowCanvas from "@/components/worrkflow/WorkflowCanvas";
import WorkflowHeader from "@/components/worrkflow/WorkFlowHeader";
import WorkflowLoader from "@/components/worrkflow/WorkflowLoader";
import { useWorkflow } from "@/hooks/workflow/useWorkflow";

export default function WorkflowPage() {
  const { owner, reponame, workflowId } = useParams<{ owner: string; reponame: string; workflowId?: string }>();
  const {
    currentWorkflow,
    isWorkflowRunning,
    setIsWorkflowRunning
  } = useWorkflow(owner, reponame, workflowId);

  const repositoryFullName = owner && reponame ? `${owner}/${reponame}` : "";

  return (
    <div className="flex flex-col h-screen">
      {/* WorkflowLoader automatically loads workflow data based on URL params */}
      <WorkflowLoader />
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