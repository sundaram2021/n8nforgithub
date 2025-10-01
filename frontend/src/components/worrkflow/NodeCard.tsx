import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

interface NodeTemplate {
    id: string;
    label: string;
    type: string;
    icon: React.ElementType;
    description: string;
    category?: string;
    relatedTo?: string[];
}

interface NodeCardProps {
    node: NodeTemplate;
    isDisabled: boolean;
    onDragStart: (event: React.DragEvent, node: NodeTemplate) => void;
}

export const NodeCard = ({ node, isDisabled, onDragStart }: NodeCardProps) => {
    const Icon = node.icon;

    const nodeColors = {
        github: 'hover:bg-node-github/10 hover:border-node-github/50',
        trigger: 'hover:bg-node-trigger/10 hover:border-node-trigger/50',
        action: 'hover:bg-node-action/10 hover:border-node-action/50',
        condition: 'hover:bg-node-condition/10 hover:border-node-condition/50',
    };

    return (
        <Card
            key={node.id}
            className={cn(
                "p-3 cursor-grab border-border/50 transition-all duration-200",
                nodeColors[node.type as keyof typeof nodeColors],
                "hover:shadow-md active:cursor-grabbing",
                isDisabled && "opacity-50 cursor-not-allowed"
            )}
            draggable={!isDisabled}
            onDragStart={(event) => {
                if (!isDisabled) {
                    onDragStart(event, node);
                }
            }}
        >
            <div className="flex items-center gap-3">
                <div className="flex items-center justify-center w-8 h-8 rounded-md bg-muted">
                    <Icon className="w-4 h-4 text-muted-foreground" />
                </div>

                <div className="flex-1 min-w-0">
                    <h4 className="font-medium text-card-foreground text-sm truncate">
                        {node.label}
                    </h4>
                    <p className="text-xs text-muted-foreground truncate">
                        {node.description}
                    </p>
                </div>
            </div>
        </Card>
    );
};