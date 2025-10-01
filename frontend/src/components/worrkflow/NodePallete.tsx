import { useState } from 'react';
import { Node } from 'reactflow';
import { NodeData } from './types';
import { useNodePalette } from '@/hooks/workflow/useNodePalette';
import { TriggerSection } from './TriggerSection';
import { ActionsAndConditionsSection } from './ActionsAndConditionsSection';
import { ArrowLeft } from 'lucide-react';

interface NodeTemplate {
  id: string;
  label: string;
  type: 'trigger' | 'action' | 'github' | 'custom';
  icon: React.ElementType;
  description: string;
  category: string;
  relatedTo?: string[]; // Which triggers this relates to
}

interface NodePaletteProps {
  onDragStart: (event: React.DragEvent, nodeTemplate: NodeTemplate) => void;
  nodes: Node<NodeData>[];
}

export default function NodePalette({ onDragStart, nodes }: NodePaletteProps) {
  const {
    triggerTemplates,
    actionTemplates,
    selectedTrigger,
    setSelectedTrigger,
    hasTrigger,
    getRelevantActions,
    groupNodesByCategory
  } = useNodePalette(nodes);

  // Disable trigger nodes if one already exists
  const isNodeDisabled = (nodeType: string) => {
    return nodeType === 'trigger' && hasTrigger;
  };

  // console.log("selectedTrigger", selectedTrigger)

  return (
    <div className="w-80 bg-card border-r border-sidebar-border p-4 overflow-y-auto h-full">
      <div className="flex items-center gap-2 mb-4">
        {selectedTrigger && (
          <button
            onClick={() => setSelectedTrigger(null)}
            className="p-1 hover:bg-muted rounded"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        )}
        <h2 className="text-lg font-semibold text-sidebar-foreground">
          {selectedTrigger ? 'Actions' : 'Node Palette'}
        </h2>
      </div>

      {!selectedTrigger ? (
        <TriggerSection
          triggerTemplates={triggerTemplates}
          onDragStart={onDragStart}
          setSelectedTrigger={setSelectedTrigger}
          selectedTrigger={selectedTrigger}
        />
      ) : (
        <ActionsAndConditionsSection
          selectedTrigger={selectedTrigger}
          triggerTemplates={triggerTemplates}
          relevantActions={getRelevantActions(selectedTrigger)}
          onDragStart={onDragStart}
          groupNodesByCategory={groupNodesByCategory}
        />
      )}
    </div>
  );
}