import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { ReactFlowProvider, ReactFlow, Position, ReactFlowInstance } from 'reactflow';
import 'reactflow/dist/style.css';

import { defaultConfig, triageTemplate } from './triage';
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
  type: NodeData['type'];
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
      // screenToFlowPosition already accounts for the canvas offset and zoom.
      const position = reactFlowInstance.screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });

      const newNode = {
        id: `${nodeTemplate.id}-${Date.now()}`,
        type: 'workflowNode',
        position,
        data: {
          label: nodeTemplate.label,
          type: nodeTemplate.type,
          description: nodeTemplate.description,
          templateId: nodeTemplate.id,
          config: defaultConfig(nodeTemplate.type),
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
    <div className="flex h-full flex-col bg-background md:flex-row">
      <NodePalette onDragStart={onDragStart} nodes={nodes} onTemplate={kind => {
        if (isWorkflowRunning || nodes.length || edges.length) return;
        const draft = triageTemplate(kind);
        const wide = (reactFlowWrapper.current?.clientWidth ?? 0) >= 760;
        setNodes(wide ? draft.nodes.map((node, i) => ({
          ...node,
          position: { x: [0, 252, 572, 892][i], y: node.data.type === 'trigger' ? 61 : node.data.type === 'action' ? 86 : 0 },
          targetPosition: Position.Left,
          sourcePosition: Position.Right,
        })) : draft.nodes);
        setEdges(draft.edges);
        requestAnimationFrame(() => requestAnimationFrame(() => reactFlowInstance?.fitView({ padding: 0.12 })));
      }} />

      <div className="min-h-0 min-w-0 flex-1 flex overflow-auto" ref={reactFlowWrapper}>
        <div className="min-w-0 flex-1">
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
              deleteKeyCode={isWorkflowRunning ? null : ['Delete', 'Backspace']}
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