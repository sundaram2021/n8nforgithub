import RealTimePreview from './RealTimePreview';
import { WorkflowSchema } from './types';

interface RealTimePreviewPanelProps {
    repositoryFullName: string;
    isWorkflowRunning: boolean;
    currentWorkflow: WorkflowSchema | null;
}

export const RealTimePreviewPanel = ({
    repositoryFullName,
    isWorkflowRunning,
    currentWorkflow
}: RealTimePreviewPanelProps) => {
    if (!isWorkflowRunning) return null;

    return (
        <div className="w-80 border-l p-4 overflow-y-auto">
            <RealTimePreview
                repositoryFullName={repositoryFullName}
                isWorkflowRunning={isWorkflowRunning}
                currentWorkflow={currentWorkflow}
            />
        </div>
    );
};