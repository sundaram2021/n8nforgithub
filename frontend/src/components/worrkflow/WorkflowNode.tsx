import { memo } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import { GitBranch, ListFilter, Bot, Play, Zap, Settings } from 'lucide-react';
import { cn } from '@/lib/utils';

import TriageFields from './TriageFields';
import type { NodeData } from './types';

const nodeIcons = {
    github: GitBranch,
    trigger: Play,
    action: Zap,
    condition: ListFilter,
    agent: Bot,
};

const nodeColors = {
    condition: 'border-amber-500',
    agent: 'border-sky-500',
    github: 'bg-node-github/20 border-node-github',
    trigger: 'border-emerald-500/70',
    action: 'border-violet-400/80',
};

const WorkflowNode = memo(({ id, data, selected, targetPosition, sourcePosition }: NodeProps<NodeData>) => {
    const isFilter = data.type === 'agent' || data.type === 'condition';
    const isComment = data.type === 'action' &&
        (data.templateId === 'add-issue-comment' || data.templateId === 'add-pr-comment');
    const triageTrigger = data.type === 'trigger' &&
        (data.templateId === 'issues-trigger' || data.templateId === 'pull_request-trigger');
    const Icon = nodeIcons[data.type] || Settings;

    return (
        <div className={cn(
            "relative min-w-[200px] rounded-lg border-2 bg-card p-4 shadow-lg transition-all duration-200",
            nodeColors[data.type],
            selected && "ring-2 ring-primary ring-offset-2 ring-offset-background",
            isFilter || isComment ? "w-[268px]" : "max-w-[300px]",
            "hover:shadow-xl"
        )}>
            <Handle
                type="target"
                position={targetPosition ?? Position.Top}
                className="!bg-border !w-3 !h-3 !border-2 !border-card-foreground"
            />

            <div className="flex items-center gap-3">
                <div className={cn(
                    "flex items-center justify-center w-10 h-10 rounded-lg",
                    data.type === 'condition' && 'bg-amber-500/15 text-amber-400',
                    data.type === 'agent' && 'bg-sky-500/15 text-sky-400',
                    data.type === 'github' && "bg-node-github text-primary-foreground",
                    data.type === 'trigger' && "bg-emerald-500/15 text-emerald-400",
                    data.type === 'action' && "bg-violet-500/15 text-violet-300",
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

            {(isFilter || isComment || triageTrigger) && <TriageFields id={id} data={data} />}
            <Handle
                type="source"
                position={sourcePosition ?? Position.Bottom}
                className="!bg-border !w-3 !h-3 !border-2 !border-card-foreground"
            />
        </div>
    );
});

WorkflowNode.displayName = 'WorkflowNode';

export default WorkflowNode;