import { Node } from 'reactflow';
import { NodeData } from './types';

interface WorkflowNodesProps {
    nodes: Node<NodeData>[];
    processingNodes: Set<string>;
    completedNodes: Set<string>;
}

export const WorkflowNodes = ({
    nodes,
    processingNodes,
    completedNodes
}: WorkflowNodesProps) => {
    // This component is meant to be used within ReactFlow, so we'll just return the nodes with styling
    // The actual rendering is handled by ReactFlow and the nodeTypes configuration
    return null;
};
