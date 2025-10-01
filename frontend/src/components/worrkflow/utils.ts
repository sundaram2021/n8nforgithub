import { Node, Edge, XYPosition } from 'reactflow';
import { WorkflowNode, WorkflowEdge, NodeData, WorkflowSchema } from './types';

// Convert workflow node to React Flow node
export function convertToReactFlowNode(workflowNode: WorkflowNode): Node<NodeData> {
  return {
    id: workflowNode.id,
    type: workflowNode.type,
    position: workflowNode.position,
    data: workflowNode.data,
    // Only include properties that exist in React Flow Node type
    ...(workflowNode.width !== undefined && { width: workflowNode.width }),
    ...(workflowNode.height !== undefined && { height: workflowNode.height }),
    ...(workflowNode.selected !== undefined && { selected: workflowNode.selected }),
    ...(workflowNode.dragging !== undefined && { dragging: workflowNode.dragging }),
    ...(workflowNode.dragHandle !== undefined && { dragHandle: workflowNode.dragHandle }),
    ...(workflowNode.extent !== undefined && { extent: workflowNode.extent }),
    ...(workflowNode.expandParent !== undefined && { expandParent: workflowNode.expandParent }),
    ...(workflowNode.positionAbsolute !== undefined && { positionAbsolute: workflowNode.positionAbsolute }),
    ...(workflowNode.zIndex !== undefined && { zIndex: workflowNode.zIndex }),
    ...(workflowNode.ariaLabel !== undefined && { ariaLabel: workflowNode.ariaLabel }),
    ...(workflowNode.focusable !== undefined && { focusable: workflowNode.focusable }),
    ...(workflowNode.resizing !== undefined && { resizing: workflowNode.resizing }),
    ...(workflowNode.style !== undefined && { style: workflowNode.style }),
    ...(workflowNode.className !== undefined && { className: workflowNode.className }),
    ...(workflowNode.sourcePosition !== undefined && { sourcePosition: workflowNode.sourcePosition }),
    ...(workflowNode.targetPosition !== undefined && { targetPosition: workflowNode.targetPosition }),
    ...(workflowNode.hidden !== undefined && { hidden: workflowNode.hidden }),
    ...(workflowNode.deletable !== undefined && { deletable: workflowNode.deletable }),
    ...(workflowNode.selectable !== undefined && { selectable: workflowNode.selectable }),
    ...(workflowNode.connectable !== undefined && { connectable: workflowNode.connectable }),
  };
}

// Convert React Flow node to workflow node
export function convertToWorkflowNode(reactFlowNode: Node<NodeData>): WorkflowNode {
  return {
    id: reactFlowNode.id,
    type: reactFlowNode.type || 'workflowNode',
    position: reactFlowNode.position,
    data: reactFlowNode.data,
    // Only include properties that exist in WorkflowNode type
    ...(reactFlowNode.width !== undefined && { width: reactFlowNode.width }),
    ...(reactFlowNode.height !== undefined && { height: reactFlowNode.height }),
    ...(reactFlowNode.selected !== undefined && { selected: reactFlowNode.selected }),
    ...(reactFlowNode.dragging !== undefined && { dragging: reactFlowNode.dragging }),
    ...(reactFlowNode.dragHandle !== undefined && { dragHandle: reactFlowNode.dragHandle }),
    ...(reactFlowNode.extent !== undefined && { extent: reactFlowNode.extent }),
    ...(reactFlowNode.expandParent !== undefined && { expandParent: reactFlowNode.expandParent }),
    ...(reactFlowNode.positionAbsolute !== undefined && { positionAbsolute: reactFlowNode.positionAbsolute }),
    ...(reactFlowNode.zIndex !== undefined && { zIndex: reactFlowNode.zIndex }),
    ...(reactFlowNode.ariaLabel !== undefined && { ariaLabel: reactFlowNode.ariaLabel }),
    ...(reactFlowNode.focusable !== undefined && { focusable: reactFlowNode.focusable }),
    ...(reactFlowNode.resizing !== undefined && { resizing: reactFlowNode.resizing }),
    ...(reactFlowNode.style !== undefined && { style: reactFlowNode.style }),
    ...(reactFlowNode.className !== undefined && { className: reactFlowNode.className }),
    ...(reactFlowNode.sourcePosition !== undefined && { sourcePosition: reactFlowNode.sourcePosition }),
    ...(reactFlowNode.targetPosition !== undefined && { targetPosition: reactFlowNode.targetPosition }),
    ...(reactFlowNode.hidden !== undefined && { hidden: reactFlowNode.hidden }),
    ...(reactFlowNode.deletable !== undefined && { deletable: reactFlowNode.deletable }),
    ...(reactFlowNode.selectable !== undefined && { selectable: reactFlowNode.selectable }),
    ...(reactFlowNode.connectable !== undefined && { connectable: reactFlowNode.connectable }),
  } as WorkflowNode;
}

// Convert workflow edge to React Flow edge
export function convertToReactFlowEdge(workflowEdge: WorkflowEdge): Edge {
  return {
    id: workflowEdge.id,
    source: workflowEdge.source,
    target: workflowEdge.target,
    ...(workflowEdge.sourceHandle !== undefined && { sourceHandle: workflowEdge.sourceHandle }),
    ...(workflowEdge.targetHandle !== undefined && { targetHandle: workflowEdge.targetHandle }),
    ...(workflowEdge.type !== undefined && { type: workflowEdge.type }),
    ...(workflowEdge.animated !== undefined && { animated: workflowEdge.animated }),
    ...(workflowEdge.hidden !== undefined && { hidden: workflowEdge.hidden }),
    ...(workflowEdge.deletable !== undefined && { deletable: workflowEdge.deletable }),
    ...(workflowEdge.data !== undefined && { data: workflowEdge.data }),
    ...(workflowEdge.style !== undefined && { style: workflowEdge.style }),
    ...(workflowEdge.className !== undefined && { className: workflowEdge.className }),
    ...(workflowEdge.labelStyle !== undefined && { labelStyle: workflowEdge.labelStyle }),
    ...(workflowEdge.labelShowBg !== undefined && { labelShowBg: workflowEdge.labelShowBg }),
    ...(workflowEdge.labelBgStyle !== undefined && { labelBgStyle: workflowEdge.labelBgStyle }),
    ...(workflowEdge.labelBgPadding !== undefined && { labelBgPadding: workflowEdge.labelBgPadding }),
    ...(workflowEdge.labelBgBorderRadius !== undefined && { labelBgBorderRadius: workflowEdge.labelBgBorderRadius }),
    ...(workflowEdge.label !== undefined && { label: workflowEdge.label }),
    ...(workflowEdge.interactionWidth !== undefined && { interactionWidth: workflowEdge.interactionWidth }),
    ...(workflowEdge.focusable !== undefined && { focusable: workflowEdge.focusable }),
    ...(workflowEdge.updatable !== undefined && { updatable: workflowEdge.updatable }),
    ...(workflowEdge.markerStart !== undefined && { markerStart: workflowEdge.markerStart }),
    ...(workflowEdge.markerEnd !== undefined && { markerEnd: workflowEdge.markerEnd }),
    ...(workflowEdge.zIndex !== undefined && { zIndex: workflowEdge.zIndex }),
  };
}

// Convert React Flow edge to workflow edge
export function convertToWorkflowEdge(reactFlowEdge: Edge): WorkflowEdge {
  return {
    id: reactFlowEdge.id,
    source: reactFlowEdge.source,
    target: reactFlowEdge.target,
    ...(reactFlowEdge.sourceHandle !== undefined && { sourceHandle: reactFlowEdge.sourceHandle }),
    ...(reactFlowEdge.targetHandle !== undefined && { targetHandle: reactFlowEdge.targetHandle }),
    ...(reactFlowEdge.type !== undefined && { type: reactFlowEdge.type }),
    ...(reactFlowEdge.animated !== undefined && { animated: reactFlowEdge.animated }),
    ...(reactFlowEdge.hidden !== undefined && { hidden: reactFlowEdge.hidden }),
    ...(reactFlowEdge.deletable !== undefined && { deletable: reactFlowEdge.deletable }),
    ...(reactFlowEdge.data !== undefined && { data: reactFlowEdge.data }),
    ...(reactFlowEdge.style !== undefined && { style: reactFlowEdge.style }),
    ...(reactFlowEdge.className !== undefined && { className: reactFlowEdge.className }),
    ...(reactFlowEdge.labelStyle !== undefined && { labelStyle: reactFlowEdge.labelStyle }),
    ...(reactFlowEdge.labelShowBg !== undefined && { labelShowBg: reactFlowEdge.labelShowBg }),
    ...(reactFlowEdge.labelBgStyle !== undefined && { labelBgStyle: reactFlowEdge.labelBgStyle }),
    ...(reactFlowEdge.labelBgPadding !== undefined && { labelBgPadding: reactFlowEdge.labelBgPadding }),
    ...(reactFlowEdge.labelBgBorderRadius !== undefined && { labelBgBorderRadius: reactFlowEdge.labelBgBorderRadius }),
    ...(reactFlowEdge.label !== undefined && { label: reactFlowEdge.label }),
    ...(reactFlowEdge.interactionWidth !== undefined && { interactionWidth: reactFlowEdge.interactionWidth }),
    ...(reactFlowEdge.focusable !== undefined && { focusable: reactFlowEdge.focusable }),
    ...(reactFlowEdge.updatable !== undefined && { updatable: reactFlowEdge.updatable }),
    ...(reactFlowEdge.markerStart !== undefined && { markerStart: reactFlowEdge.markerStart }),
    ...(reactFlowEdge.markerEnd !== undefined && { markerEnd: reactFlowEdge.markerEnd }),
    ...(reactFlowEdge.zIndex !== undefined && { zIndex: reactFlowEdge.zIndex }),
  } as WorkflowEdge;
}

// Type guards to differentiate between nodes and edges
export function isNode(element: unknown): element is WorkflowNode {
  return element !== null && typeof element === 'object' && !('source' in element);
}

export function isEdge(element: unknown): element is WorkflowEdge {
  return element !== null && typeof element === 'object' && 'source' in element && 'target' in element;
}


export function getActionNodes(workflow: WorkflowSchema | null): WorkflowNode[] {
  if (!workflow?.elements) return [];

  const nodes = workflow.elements.filter((el): el is WorkflowNode => 'position' in el);
  const edges = workflow.elements.filter((el): el is WorkflowEdge => 'source' in el);

  const trigger = nodes.find(n => n.data.type === 'trigger');
  if (!trigger) return [];

  const actionNodes: WorkflowNode[] = [];
  const queue: string[] = [trigger.id];
  const visited = new Set<string>([trigger.id]);

  while (queue.length > 0) {
    const currentId = queue.shift()!;
    const currentNode = nodes.find(n => n.id === currentId);

    if (currentNode?.data.type === 'action') {
      actionNodes.push(currentNode);
    }

    const outgoingEdges = edges.filter(e => e.source === currentId);
    for (const edge of outgoingEdges) {
      if (!visited.has(edge.target)) {
        visited.add(edge.target);
        queue.push(edge.target);
      }
    }
  }

  return actionNodes;
}