import { Play, Save, Square, Edit } from "lucide-react";
import { Button } from "@/components/ui/button";

interface WorkflowActionsProps {
    isWorkflowRunning: boolean;
    isSaving: boolean;
    hasWorkflowId: boolean;
    isEditingName: boolean;
    handleSave: () => void;
    handleRun: () => void;
    setIsEditingName: (editing: boolean) => void;
}

export const WorkflowActions = ({
    isWorkflowRunning,
    isSaving,
    hasWorkflowId,
    isEditingName,
    handleSave,
    handleRun,
    setIsEditingName
}: WorkflowActionsProps) => {
    return (
        <div className="flex flex-wrap items-center gap-2">
            {/* Save */}
            {(!hasWorkflowId || isEditingName || !isWorkflowRunning) && (
                <Button
                    variant="outline"
                    size="sm"
                    className="flex items-center"
                    aria-label="Save"
                    onClick={handleSave}
                    disabled={isSaving || isWorkflowRunning}
                >
                    <Save className="mr-2 h-4 w-4" />
                    <span className="hidden sm:inline">
                        {isSaving ? "Saving..." : "Save"}
                    </span>
                </Button>
            )}

            {/* Run/Stop */}
            <Button
                size="sm"
                className={`flex items-center ${isWorkflowRunning ? 'bg-destructive hover:bg-destructive/90' : 'bg-success text-success-foreground hover:bg-success/90'}`}
                title="Watch live events. Server-side labeling is configured separately."
                aria-label={isWorkflowRunning ? 'Stop preview' : 'Start preview'}
                onClick={handleRun}
                disabled={!hasWorkflowId}
            >
                {isWorkflowRunning ? (
                    <>
                        <Square className="mr-2 h-4 w-4" />
                        <span className="hidden sm:inline">Stop Preview</span>
                    </>
                ) : (
                    <>
                        <Play className="mr-2 h-4 w-4" />
                        <span className="hidden sm:inline">Start Preview</span>
                    </>
                )}
            </Button>
        </div>
    );
};