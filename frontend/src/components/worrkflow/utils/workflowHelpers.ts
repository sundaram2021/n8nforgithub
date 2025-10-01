import { WorkflowElement, WorkflowNode, WorkflowEdge } from '../types';

/**
 * Helper function to check if an element is a node
 */
export function isWorkflowNode(element: WorkflowElement): element is WorkflowNode {
  return !('source' in element);
}

/**
 * Helper function to check if an element is an edge
 */
export function isWorkflowEdge(element: WorkflowElement): element is WorkflowEdge {
  return 'source' in element && 'target' in element;
}

/**
 * Helper function to find trigger nodes in workflow elements
 */
export function findTriggerNodes(elements: WorkflowElement[]): WorkflowNode[] {
  return elements.filter(
    (element): element is WorkflowNode =>
      isWorkflowNode(element) && element.data?.type === 'trigger'
  );
}

/**
 * Helper function to find action nodes in workflow elements
 */
export function findActionNodes(elements: WorkflowElement[]): WorkflowNode[] {
  return elements.filter(
    (element): element is WorkflowNode =>
      isWorkflowNode(element) && element.data?.type === 'action'
  );
}

/**
 * Helper function to find condition nodes in workflow elements
 */
// export function findConditionNodes(elements: WorkflowElement[]): WorkflowNode[] {
//   return elements.filter(
//     (element): element is WorkflowNode =>
//       isWorkflowNode(element) && element.data?.type === 'condition'
//   );
// }

/**
 * Helper function to validate workflow
 */
export function validateWorkflow(elements: WorkflowElement[]): { isValid: boolean; errors: string[] } {
  const errors: string[] = [];
  
  // Check if there's exactly one trigger node
  const triggerNodes = findTriggerNodes(elements);
  if (triggerNodes.length === 0) {
    errors.push('Workflow must have exactly one trigger node');
  } else if (triggerNodes.length > 1) {
    errors.push('Workflow can only have one trigger node');
  }
  
  // Check if there are any nodes at all
  const nodes = elements.filter(isWorkflowNode);
  if (nodes.length === 0) {
    errors.push('Workflow must have at least one node');
  }
  
  // TODO: Add more validation rules as needed
  
  return {
    isValid: errors.length === 0,
    errors
  };
}

/**
 * Helper function to generate a unique ID for workflow elements
 */
export function generateUniqueId(prefix: string = 'element'): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

/**
 * Helper function to map trigger node labels to GitHub events
 */
export function mapTriggerLabelToEvent(label: string): string {
  const triggerMapping: Record<string, string> = {
    'Push': 'push',
    'Pull Request': 'pull_request',
    'Issues': 'issues',
    'Release': 'release'
  };

  return triggerMapping[label] || 'push'; // Default to push if not found
}