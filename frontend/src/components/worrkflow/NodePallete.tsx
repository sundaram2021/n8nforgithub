import { Button } from '@/components/ui/button';
import { Node } from 'reactflow';
import { NodeData } from './types';
import { useNodePalette } from '@/hooks/workflow/useNodePalette';
import { TriggerSection } from './TriggerSection';
import { ActionsAndConditionsSection } from './ActionsAndConditionsSection';
import { ArrowLeft } from 'lucide-react';

import type { TriageTemplate } from './triage';

interface NodeTemplate {
  id: string;
  label: string;
  type: NodeData['type'];
  icon: React.ElementType;
  description: string;
  category: string;
  relatedTo?: string[]; // Which triggers this relates to
}

interface NodePaletteProps {
  onDragStart: (event: React.DragEvent, nodeTemplate: NodeTemplate) => void;
  nodes: Node<NodeData>[];
  onTemplate: (kind: TriageTemplate) => void;
}

export default function NodePalette({ onDragStart, nodes, onTemplate }: NodePaletteProps) {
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
    <div className="w-full max-h-[26vh] bg-card border-r border-sidebar-border p-4 overflow-y-auto md:h-full md:max-h-none md:w-80">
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

      {!selectedTrigger && nodes.length === 0 && (
        <section className="mb-5 grid gap-2 border-b pb-4" aria-label="Triage templates">
          <h3 className="text-sm font-medium">Start with a template</h3>
          <Button variant="outline" size="sm" onClick={() => onTemplate('issues')}>Bug reports</Button>
          <Button variant="outline" size="sm" onClick={() => onTemplate('any')}>Bug or regression</Button>
          <Button variant="outline" size="sm" onClick={() => onTemplate('pull_request')}>PRs targeting main</Button>
          <Button variant="outline" size="sm" onClick={() => onTemplate('ai')}>AI issue triage</Button>
          <Button variant="outline" size="sm" onClick={() => onTemplate('comment')}>Acknowledge bug reports</Button>
          <p className="text-xs text-muted-foreground">Drafts only. Automatic writes require server approval.</p>
        </section>
      )}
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