import { Play } from 'lucide-react';
import { NodeCard } from './NodeCard';

interface NodeTemplate {
    id: string;
    label: string;
    type: string;
    icon: React.ElementType;
    description: string;
    category?: string;
    relatedTo?: string[];
}

interface TriggerSectionProps {
    triggerTemplates: NodeTemplate[];
    onDragStart: (event: React.DragEvent, node: NodeTemplate) => void;
    setSelectedTrigger: (id: string) => void;
    selectedTrigger: string | null; // Added this prop
}

export const TriggerSection = ({
    triggerTemplates,
    onDragStart,
    setSelectedTrigger,
    selectedTrigger // Added this prop
}: TriggerSectionProps) => {
    console.log("onDragStart", onDragStart)
    return (
        <div className="mb-6">
            <h3 className="text-sm font-medium text-sidebar-foreground/70 mb-3 uppercase tracking-wide">
                Choose a Trigger
            </h3>
            <p className="text-xs text-muted-foreground mb-4">
                Select a trigger to see related actions
            </p>

            <div className="space-y-2">
                {triggerTemplates.map(trigger => (
                    <div key={trigger.id}>
                        <NodeCard
                            node={trigger}
                            isDisabled={false}
                            onDragStart={onDragStart}
                        />
                        {/* this button should also be disabled when its respective node is not selected
                            suppose if trigger node is pull request , now only action button pull request should be visible other action button should be disable
                        */}
                        <button
                            onClick={() => setSelectedTrigger(trigger.id)}
                            className="w-full mt-2 py-2 px-3 text-xs bg-muted hover:bg-muted/80 rounded text-left transition-colors"
                            disabled={false}
                        >
                            View {trigger.label} Actions →
                        </button>
                    </div>
                ))}
            </div>
        </div>
    );
};