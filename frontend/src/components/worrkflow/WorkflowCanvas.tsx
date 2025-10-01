import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { ReactFlowProvider, ReactFlow, addEdge, ReactFlowInstance } from 'reactflow';
import 'reactflow/dist/style.css';

import NodePalette from './NodePallete';
import { nodeTypes } from './nodeTypes';
import { initialNodes, initialEdges } from './initialElements';
import { WorkflowSchema, WorkflowState, NodeData } from './types';
import { RealTimePreviewPanel } from './RealTimePreviewPanel';
import { useWorkflowCanvas } from '@/hooks/workflow/useWorkflowCanvas';
import { Controls, Background, BackgroundVariant } from 'reactflow';
import { toast } from 'sonner';
// import { useParams } from 'react-router-dom';
// import { fetchWorkflow } from '@/redux/slices/workflow-slice';

interface WorkflowCanvasProps {
  repositoryFullName: string;
  isWorkflowRunning: boolean;
  setIsWorkflowRunning: (running: boolean) => void;
  currentWorkflow?: WorkflowSchema | null;
}

interface NodeTemplate {
  id: string;
  label: string;
  type: 'trigger' | 'action' | 'github' | 'custom';
  description: string;
}

export default function WorkflowCanvas({
  repositoryFullName,
  isWorkflowRunning,
  setIsWorkflowRunning,
  currentWorkflow
}: WorkflowCanvasProps) {
  // const dispatch = useDispatch();
  // const { id: workflowId } = useParams<{ id: string }>();
  const { elements: reduxElements } = useSelector((state: { workflow: WorkflowState }) => state.workflow);


  const reactFlowWrapper = useRef<HTMLDivElement>(null);
  const [reactFlowInstance, setReactFlowInstance] = useState<ReactFlowInstance | null>(null);

  // Use our custom hook for canvas functionality
  const {
    nodes,
    setNodes,
    edges,
    setEdges,
    onNodesChange,
    onEdgesChange,
    onConnect,
    onDragOver,
    activeNodes,
    completedNodes,
    processingNodes
  } = useWorkflowCanvas(reduxElements, currentWorkflow || null, initialNodes, initialEdges);


  // If workflow was running and page was refreshed, stop it
  useEffect(() => {
    // Only stop workflow if it was actually running before refresh
    const wasRunning = sessionStorage.getItem('workflowRunning') === 'true';
    if (wasRunning && setIsWorkflowRunning) {
      // Stop the workflow since we're reloading the page
      setIsWorkflowRunning(false);
      sessionStorage.removeItem('workflowRunning');
    }
  }, [setIsWorkflowRunning]);

  // Save workflow running state to sessionStorage when it changes
  useEffect(() => {
    if (isWorkflowRunning) {
      sessionStorage.setItem('workflowRunning', 'true');
    } else {
      sessionStorage.removeItem('workflowRunning');
    }
  }, [isWorkflowRunning]);

  const onDrop = (event: React.DragEvent) => {
    event.preventDefault();

    if (isWorkflowRunning) return; // Don't allow dropping when workflow is running

    const nodeData = event.dataTransfer.getData('application/reactflow');
    if (!nodeData) return;

    const nodeTemplate = JSON.parse(nodeData) as NodeTemplate;
    if (!nodeTemplate) return;

    // Check if trying to add a trigger when one already exists
    const hasTriggerNode = nodes.some(node => node.data?.type === 'trigger');
    if (nodeTemplate.type === 'trigger' && hasTriggerNode) {
      toast('Only one trigger node is allowed per workflow');
      return;
    }

    if (reactFlowWrapper.current && reactFlowInstance) {
      const reactFlowBounds = reactFlowWrapper.current.getBoundingClientRect();
      const position = reactFlowInstance.screenToFlowPosition({
        x: event.clientX - reactFlowBounds.left,
        y: event.clientY - reactFlowBounds.top,
      });

      const newNode = {
        id: `${nodeTemplate.id}-${Date.now()}`,
        type: 'workflowNode',
        position,
        data: {
          label: nodeTemplate.label,
          type: nodeTemplate.type,
          description: nodeTemplate.description,
          templateId: nodeTemplate.id,  // Added to identify specific trigger/action type
        },
      };

      setNodes((nds) => nds.concat(newNode));
    }
  };

  const onDragStart = (event: React.DragEvent, nodeTemplate: NodeTemplate) => {
    // Don't allow dragging when workflow is running
    if (isWorkflowRunning) {
      event.preventDefault();
      return;
    }

    // Check if trying to drag a trigger when one already exists
    const hasTriggerNode = nodes.some(node => node.data?.type === 'trigger');
    if (nodeTemplate.type === 'trigger' && hasTriggerNode) {
      event.preventDefault();
      return;
    }

    event.dataTransfer.setData('application/reactflow', JSON.stringify(nodeTemplate));
    event.dataTransfer.effectAllowed = 'move';
  };

  return (
    <div className="flex h-full bg-background">
      <NodePalette onDragStart={onDragStart} nodes={nodes} />

      <div className="flex-1 flex overflow-y-auto" ref={reactFlowWrapper}>
        <div className="flex-1">
          <ReactFlowProvider>
            <ReactFlow
              nodes={nodes.map(node => {
                // Apply different styling based on node status
                let className = "";
                if (processingNodes.has(node.id)) {
                  className = "animate-pulse ring-2 ring-yellow-500"; // Yellow for processing
                } else if (completedNodes.has(node.id)) {
                  className = "ring-2 ring-green-500"; // Green for completed
                }

                return {
                  ...node,
                  className
                };
              })}
              edges={edges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onInit={setReactFlowInstance}
              onDrop={onDrop}
              onDragOver={onDragOver}
              nodeTypes={nodeTypes}
              fitView
              className="bg-canvas-bg"
              // Enable interaction when workflow is not running
              nodesDraggable={!isWorkflowRunning}
              nodesConnectable={!isWorkflowRunning}
              elementsSelectable={!isWorkflowRunning}
              // Enable node deletion when workflow is not running
              deleteKeyCode={['Delete', 'Backspace']}
            >
              <Controls
                className="!bg-card !border-border"
                showInteractive={false}
              />
              <Background
                variant={BackgroundVariant.Dots}
                gap={20}
                size={1}
                color="hsl(var(--canvas-dot))"
                className="bg-canvas-bg"
              />
            </ReactFlow>
          </ReactFlowProvider>
        </div>

        {/* Real-time Preview Panel - only shown when workflow is running */}
        <RealTimePreviewPanel
          repositoryFullName={repositoryFullName}
          isWorkflowRunning={isWorkflowRunning}
          currentWorkflow={currentWorkflow || null}
        />
      </div>
    </div>
  );
}