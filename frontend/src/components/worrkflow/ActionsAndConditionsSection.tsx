import { Play } from 'lucide-react';
import { NodeCard } from './NodeCard';

interface NodeTemplate {
    id: string;
    label: string;
    type: string;
    icon: React.ElementType;
    description: string;
    category: string;
    relatedTo?: string[];
}

interface ActionsAndConditionsSectionProps {
    selectedTrigger: string | null;
    triggerTemplates: NodeTemplate[];
    relevantActions: NodeTemplate[];
    onDragStart: (event: React.DragEvent, node: NodeTemplate) => void;
    groupNodesByCategory: (nodes: NodeTemplate[]) => { [key: string]: NodeTemplate[] };
}

export const ActionsAndConditionsSection = ({
    selectedTrigger,
    triggerTemplates,
    relevantActions,
    onDragStart,
    groupNodesByCategory
}: ActionsAndConditionsSectionProps) => {
    const selectedTriggerTemplate = triggerTemplates.find(t => t.id === selectedTrigger);

    return (
        <div>
            <div className="mb-4 p-3 bg-muted/30 rounded-lg">
                <div className="flex items-center gap-2">
                    <div className="w-6 h-6 bg-node-trigger/20 rounded flex items-center justify-center">
                        <Play className="w-3 h-3 text-node-trigger" />
                    </div>
                    <span className="text-sm font-medium">
                        {selectedTriggerTemplate?.label} Trigger Selected
                    </span>
                </div>
            </div>

            {/* Actions Section */}
            {relevantActions.length > 0 && (
                <div className="mb-6">
                    <h3 className="text-sm font-medium text-sidebar-foreground/70 mb-3 uppercase tracking-wide">
                        Actions
                    </h3>
                    <div className="space-y-4">
                        {Object.entries(groupNodesByCategory(relevantActions)).map(([category, categoryNodes]) => (
                            <div key={category}>
                                <h4 className="text-xs font-medium text-sidebar-foreground/50 mb-2">
                                    {category}
                                </h4>
                                <div className="space-y-2">
                                    {categoryNodes.map(node => (
                                        <NodeCard
                                            key={node.id}
                                            node={node}
                                            isDisabled={false}
                                            onDragStart={onDragStart}
                                        />
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Conditions Section
            {relevantConditions.length > 0 && (
                <div className="mb-6">
                    <h3 className="text-sm font-medium text-sidebar-foreground/70 mb-3 uppercase tracking-wide">
                        Conditions
                    </h3>
                    <div className="space-y-4">
                        {Object.entries(groupNodesByCategory(relevantConditions)).map(([category, categoryNodes]) => (
                            <div key={category}>
                                <h4 className="text-xs font-medium text-sidebar-foreground/50 mb-2">
                                    {category}
                                </h4>
                                <div className="space-y-2">
                                    {categoryNodes.map(node => (
                                        <NodeCard
                                            key={node.id}
                                            node={node}
                                            isDisabled={false}
                                            onDragStart={onDragStart}
                                        />
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )} */}
        </div>
    );
};