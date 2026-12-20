import { useState, useEffect, useCallback, useRef } from 'react';
import { useDispatch } from 'react-redux';
import { useNodesState, useEdgesState, Node, Edge, NodeChange, EdgeChange, Connection } from 'reactflow';
import { WorkflowElement, NodeData, WorkflowNode, WorkflowEdge, WorkflowSchema } from '@/components/worrkflow/types';
import { updateElements } from '@/redux/slices/workflow-slice';
import { useSocket } from '@/hooks/use-socket';
import {
  convertToReactFlowNode,
  convertToReactFlowEdge,
  convertToWorkflowNode,
  convertToWorkflowEdge,
  isNode,
  isEdge,
} from '@/components/worrkflow/utils';

export const useWorkflowCanvas = (
  reduxElements: WorkflowElement[],
  currentWorkflow: WorkflowSchema | null,
  initialNodes: Node<NodeData>[],
  initialEdges: Edge[]
) => {
  const dispatch = useDispatch();
  const isUpdatingFromRedux = useRef(false);
  const { nodeEvents, workflowEvents, errorEvents } = useSocket();


  // Initialize nodes and edges from workflow data or Redux store
  const getInitialNodes = (): Node<NodeData>[] => {
    // Priority: current workflow elements > redux elements > initial elements
    if (currentWorkflow?.elements && currentWorkflow.elements.length > 0) {
      const nodeElements = currentWorkflow.elements.filter(isNode) as WorkflowNode[];
      if (nodeElements.length > 0) {
        return nodeElements.map(convertToReactFlowNode);
      }
    } else if (reduxElements && reduxElements.length > 0) {
      const nodeElements = reduxElements.filter(isNode) as WorkflowNode[];
      if (nodeElements.length > 0) {
        return nodeElements.map(convertToReactFlowNode);
      }
    }
    return initialNodes;
  };

  const getInitialEdges = (): Edge[] => {
    // Priority: current workflow elements > redux elements > initial elements
    if (currentWorkflow?.elements && currentWorkflow.elements.length > 0) {
      const edgeElements = currentWorkflow.elements.filter(isEdge) as WorkflowEdge[];
      if (edgeElements.length > 0) {
        return edgeElements.map(convertToReactFlowEdge);
      }
    } else if (reduxElements && reduxElements.length > 0) {
      const edgeElements = reduxElements.filter(isEdge) as WorkflowEdge[];
      if (edgeElements.length > 0) {
        return edgeElements.map(convertToReactFlowEdge);
      }
    }
    return initialEdges;
  };

  // Use React Flow's built-in state management
  const [nodes, setNodes, onNodesChange] = useNodesState(getInitialNodes());
  const [edges, setEdges, onEdgesChange] = useEdgesState(getInitialEdges());
  
  const [activeNodes, setActiveNodes] = useState<Set<string>>(new Set());
  const [completedNodes, setCompletedNodes] = useState<Set<string>>(new Set());
  const [processingNodes, setProcessingNodes] = useState<Set<string>>(new Set());

  // Handle node status updates from socket events
  useEffect(() => {
    if (nodeEvents.length > 0 && currentWorkflow) {
      const latestEvent = nodeEvents[0];
      if (latestEvent.workflowId === currentWorkflow.id) {
        // Update node status based on event
        if (latestEvent.status === 'processing') {
          setProcessingNodes(prev => new Set(prev).add(latestEvent.nodeId));
          setCompletedNodes(prev => {
            const newSet = new Set(prev);
            newSet.delete(latestEvent.nodeId);
            return newSet;
          });
        } else if (latestEvent.status === 'completed') {
          setProcessingNodes(prev => {
            const newSet = new Set(prev);
            newSet.delete(latestEvent.nodeId);
            return newSet;
          });
          setCompletedNodes(prev => new Set(prev).add(latestEvent.nodeId));
        }
      }
    }
  }, [nodeEvents, currentWorkflow]);

  // A skipped filter or failed provider has no node-completed event.
  useEffect(() => {
    const last = workflowEvents[0];
    if (!last || last.workflowId !== currentWorkflow?.id) return;
    if (last.event !== 'workflow_execution_started') setProcessingNodes(new Set());
    if (last.event === 'workflow_execution_started') setCompletedNodes(new Set());
  }, [workflowEvents, currentWorkflow?.id]);

  useEffect(() => {
    if (errorEvents[0] && errorEvents[0].workflowId === currentWorkflow?.id) {
      setProcessingNodes(new Set());
    }
  }, [errorEvents, currentWorkflow?.id]);

  // Update Redux store with current nodes and edges
  const updateReduxStore = useCallback(
    (currentNodes: Node<NodeData>[], currentEdges: Edge[]) => {
      const allElements: WorkflowElement[] = [
        ...currentNodes.map(convertToWorkflowNode),
        ...currentEdges.map(convertToWorkflowEdge),
      ];

      const currentElements = reduxElements || [];
      const hasChanges =
        allElements.length !== currentElements.length ||
        JSON.stringify(allElements) !== JSON.stringify(currentElements);

      if (hasChanges) {
        dispatch(updateElements(allElements));
      }
    },
    [dispatch, reduxElements]
  );

  // Handle node changes and automatically remove connected edges when nodes are deleted
  const handleNodesChange = useCallback(
    (changes: NodeChange[]) => {
      // Let React Flow handle the changes first
      onNodesChange(changes);
      
      // Check for removed nodes and remove their connected edges
      const removedChanges = changes.filter(change => change.type === 'remove');
      if (removedChanges.length > 0) {
        const removedNodeIds = removedChanges.map(change => change.id);
        
        // Remove edges connected to deleted nodes
        setEdges(prevEdges => 
          prevEdges.filter(edge => 
            !removedNodeIds.includes(edge.source) && !removedNodeIds.includes(edge.target)
          )
        );
      }
    },
    [onNodesChange, setEdges]
  );

  // Handle edge changes
  const handleEdgesChange = useCallback(
    (changes: EdgeChange[]) => {
      // Let React Flow handle the changes
      onEdgesChange(changes);
    },
    [onEdgesChange]
  );

  // Handle new connections
  const handleConnect = useCallback(
    (params: Connection) => {
      const newEdge: Edge = {
        id: `edge-${params.source}-${params.target}`,
        source: params.source!,
        target: params.target!,
        type: 'smoothstep',
        style: { stroke: 'hsl(var(--primary))', strokeWidth: 2 },
      };

      setEdges((eds) => {
        const newEdges = [...eds, newEdge];
        return newEdges;
      });
    },
    [setEdges]
  );

  useEffect(() => {
  if (currentWorkflow?.elements && currentWorkflow.elements.length > 0) {
    isUpdatingFromRedux.current = true;
    
    const nodeElements = currentWorkflow.elements.filter(isNode) as WorkflowNode[];
    const edgeElements = currentWorkflow.elements.filter(isEdge) as WorkflowEdge[];
    
    if (nodeElements.length > 0 || edgeElements.length > 0) {
      setNodes(nodeElements.map(convertToReactFlowNode));
      setEdges(edgeElements.map(convertToReactFlowEdge));
    }
  }
}, [currentWorkflow?.id, currentWorkflow?.elements, setEdges, setNodes]);

  // Sync with Redux when nodes or edges change
  useEffect(() => {
    // Don't sync if we're updating from Redux to avoid infinite loops
    if (isUpdatingFromRedux.current) {
      isUpdatingFromRedux.current = false;
      return;
    }

    updateReduxStore(nodes, edges);
  }, [nodes, edges, updateReduxStore]);

  // Handle drag over for drop functionality
  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, []);

  return {
    nodes,
    setNodes,
    edges,
    setEdges,
    onNodesChange: handleNodesChange,
    onEdgesChange: handleEdgesChange,
    onConnect: handleConnect,
    onDragOver,
    activeNodes,
    completedNodes,
    processingNodes,
  };
};