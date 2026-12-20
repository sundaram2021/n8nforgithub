import { Link } from "react-router-dom";
import { ArrowLeft, GitBranch, Edit } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { WorkflowName } from "./WorkflowName";
import { WorkflowRuns } from "./WorkflowRuns";
import { WorkflowActions } from "./WorkflowActions";
import { useWorkflowHeader } from "@/hooks/workflow/useWorkflowHeader";
import { useSelector } from "react-redux";
import { WorkflowSchema } from "./types";

interface WorkFlowHeaderProps {
    repositoryFullName: string;
    isWorkflowRunning: boolean;
    setIsWorkflowRunning: (running: boolean) => void;
}

export default function WorkflowHeader({
    repositoryFullName,
    isWorkflowRunning,
    setIsWorkflowRunning
}: WorkFlowHeaderProps) {
    const { currentWorkflow } = useSelector((state: { workflow: { currentWorkflow: WorkflowSchema | null } }) => state.workflow);
    const {
        workflowName,
        setWorkflowName,
        triggerEvent,
        isSaving,
        isEditingName,
        setIsEditingName,
        handleSave,
        handleRun
    } = useWorkflowHeader(repositoryFullName, isWorkflowRunning, setIsWorkflowRunning);

    return (
        <header className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between p-3 md:p-4 border-b border-border bg-card">
            {/* Left: repo + editable name */}
            <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
                <div className="flex min-w-0 items-center gap-2">
                    <Link to="/dashboard" aria-label="Back to workflows" className="p-1 text-muted-foreground hover:text-foreground">
                        <ArrowLeft size={18} />
                    </Link>
                    <GitBranch className="h-5 w-5 text-primary md:h-6 md:w-6 shrink-0" />
                    <h1 className="truncate text-base font-semibold text-card-foreground md:text-xl">
                        {repositoryFullName}
                    </h1>
                </div>

                {/* Editable workflow name */}
                {isEditingName || !currentWorkflow?.id ? (
                    <WorkflowName
                        initialName={workflowName}
                        onNameChange={setWorkflowName}
                    />
                ) : (
                    <div className="flex items-center gap-2">
                        <h2 className="max-w-56 truncate text-lg font-semibold">{workflowName}</h2>
                        {!isWorkflowRunning && (
                            <Button
                                variant="ghost"
                                size="sm"
                                aria-label="Rename workflow"
                                onClick={() => setIsEditingName(true)}
                                className="h-8 w-8 p-0"
                            >
                                <Edit className="h-4 w-4" />
                            </Button>
                        )}
                    </div>
                )}

                {/* Display current trigger event */}
                <Badge variant="outline" className="px-2 py-1">
                    {triggerEvent}
                </Badge>
            </div>

            {/* Right: actions */}
            <div className="flex items-center gap-2">
                {currentWorkflow?.id && <WorkflowRuns key={currentWorkflow.id} workflow={currentWorkflow} />}
                <WorkflowActions
                    isWorkflowRunning={isWorkflowRunning}
                    isSaving={isSaving}
                    hasWorkflowId={!!currentWorkflow?.id}
                    isEditingName={isEditingName}
                    handleSave={handleSave}
                    handleRun={handleRun}
                    setIsEditingName={setIsEditingName}
                />
            </div>
        </header>
    );
}