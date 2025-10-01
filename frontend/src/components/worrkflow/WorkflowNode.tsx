import { memo } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import { GitBranch, GitPullRequest, GitCommit, Play, Zap, Settings, AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface NodeData {
    label: string;
    type: 'trigger' | 'action' | 'github' | 'custom';
    description?: string;
}

const nodeIcons = {
    github: GitBranch,
    trigger: Play,
    action: Zap,
};

const nodeColors = {
    github: 'bg-node-github/20 border-node-github',
    trigger: 'bg-node-trigger/20 border-node-trigger',
    action: 'bg-node-action/20 border-node-action',
};

const WorkflowNode = memo(({ data, selected }: NodeProps<NodeData>) => {
    const Icon = nodeIcons[data.type] || Settings;

    return (
        <div className={cn(
            "relative min-w-[200px] rounded-lg border-2 bg-card p-4 shadow-lg transition-all duration-200",
            nodeColors[data.type],
            selected && "ring-2 ring-primary ring-offset-2 ring-offset-background",
            "hover:shadow-xl hover:-translate-y-1"
        )}>
            <Handle
                type="target"
                position={Position.Top}
                className="!bg-border !w-3 !h-3 !border-2 !border-card-foreground"
            />

            <div className="flex items-center gap-3">
                <div className={cn(
                    "flex items-center justify-center w-10 h-10 rounded-lg",
                    data.type === 'github' && "bg-node-github text-primary-foreground",
                    data.type === 'trigger' && "bg-node-trigger text-success-foreground",
                    data.type === 'action' && "bg-node-action text-primary-foreground",
                )}>
                    <Icon className="w-5 h-5" />
                </div>

                <div className="flex-1">
                    <h3 className="font-semibold text-card-foreground text-sm">{data.label}</h3>
                    {data.description && (
                        <p className="text-xs text-muted-foreground mt-1">{data.description}</p>
                    )}
                </div>
            </div>

            <Handle
                type="source"
                position={Position.Bottom}
                className="!bg-border !w-3 !h-3 !border-2 !border-card-foreground"
            />
        </div>
    );
});

WorkflowNode.displayName = 'WorkflowNode';

export default WorkflowNode;