import { Node } from 'reactflow';
import { NodeData } from '../types';

interface NodeTemplate {
  id: string;
  label: string;
  type: 'trigger' | 'action' | 'condition' | 'github' | 'custom';
  icon: React.ElementType;
  description: string;
  category: string;
  relatedTo?: string[]; // Which triggers this relates to
}

/**
 * Helper function to check if a trigger node already exists
 */
export function hasTriggerNode(nodes: Node<NodeData>[]): boolean {
  return nodes.some(node => node.data?.type === 'trigger');
}

/**
 * Helper function to get relevant actions for a trigger
 */
export function getRelevantActions(triggerId: string, actionTemplates: NodeTemplate[]): NodeTemplate[] {
  return actionTemplates.filter(action =>
    action.relatedTo?.includes(triggerId)
  );
}

/**
 * Helper function to get relevant conditions for a trigger
 */
export function getRelevantConditions(triggerId: string, conditionTemplates: NodeTemplate[]): NodeTemplate[] {
  return conditionTemplates.filter(condition =>
    condition.relatedTo?.includes(triggerId)
  );
}

/**
 * Helper function to group nodes by category
 */
export function groupNodesByCategory(nodes: NodeTemplate[]): { [key: string]: NodeTemplate[] } {
  const grouped: { [key: string]: NodeTemplate[] } = {};
  nodes.forEach(node => {
    if (!grouped[node.category]) {
      grouped[node.category] = [];
    }
    grouped[node.category].push(node);
  });
  return grouped;
}

/**
 * Helper function to check if a node is disabled (e.g., trigger when one already exists)
 */
export function isNodeDisabled(nodeType: string, hasTrigger: boolean): boolean {
  return nodeType === 'trigger' && hasTrigger;
}