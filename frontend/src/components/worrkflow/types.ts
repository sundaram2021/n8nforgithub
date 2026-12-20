// Base types for React Flow elements
import type { Position, XYPosition } from 'reactflow';

export interface Dimensions {
  width: number;
  height: number;
}

// Node data types based on your workflow requirements
export interface NodeData {
  label: string;
  type: 'trigger' | 'action' | 'agent' | 'condition' | 'github' | 'custom';
  description?: string;
  config?: Record<string, unknown>; // For node-specific configuration
  inputs?: Record<string, unknown>; // Input parameters
  outputs?: Record<string, unknown>; // Output values
  templateId?: string; // Template identifier for action nodes
}

// React Flow Node type
export interface WorkflowNode {
  id: string;
  type: string; // 'workflowNode' or other custom node types
  position: XYPosition;
  data: NodeData;
  width?: number;
  height?: number;
  selected?: boolean;
  dragging?: boolean;
  dragHandle?: string;
  extent?: 'parent' | [[number, number], [number, number]];
  expandParent?: boolean;
  positionAbsolute?: XYPosition;
  zIndex?: number;
  ariaLabel?: string;
  focusable?: boolean;
  resizing?: boolean;
  style?: React.CSSProperties;
  className?: string;
  sourcePosition?: Position;
  targetPosition?: Position;
  hidden?: boolean;
  deletable?: boolean;
  selectable?: boolean;
  connectable?: boolean;
  // Note: dragHandlePosition is not a standard React Flow property and should be removed
  // dragHandlePosition?: Position;
}

// React Flow Edge type
export interface WorkflowEdge {
  id: string;
  source: string; // Source node ID
  target: string; // Target node ID
  sourceHandle?: string | null;
  targetHandle?: string | null;
  type?: string; // 'default', 'straight', 'step', 'smoothstep', 'bezier'
  animated?: boolean;
  hidden?: boolean;
  deletable?: boolean;
  data?: Record<string, unknown>; // Custom edge data
  style?: React.CSSProperties;
  className?: string;
  labelStyle?: React.CSSProperties;
  labelShowBg?: boolean;
  labelBgStyle?: React.CSSProperties;
  labelBgPadding?: [number, number];
  labelBgBorderRadius?: number;
  label?: string | React.ReactNode;
  interactionWidth?: number;
  focusable?: boolean;
  updatable?: boolean;
  markerStart?: string;
  markerEnd?: string;
  // Note: pathOptions is not a standard React Flow property and should be removed
  // pathOptions?: Record<string, unknown>;
  zIndex?: number;
}

// Union type for all workflow elements
export type WorkflowElement = WorkflowNode | WorkflowEdge;

// Workflow database schema type
export interface WorkflowSchema {
  id: string;
  user_id: string;
  trigger_event: string;
  name: string;
  repo_name: string;
  elements: WorkflowElement[]; // This will be stored as JSONB
  is_editing: boolean;
  is_notification_stopped: boolean;
  created_at: string;
  updated_at: string;
}

// Redux state type
export interface WorkflowState {
  currentWorkflow: WorkflowSchema | null;
  elements: WorkflowElement[];
  isDirty: boolean;
  isLoading: boolean;
  error: string | null;
}

// Type guards to differentiate between nodes and edges
export function isNode(element: WorkflowElement): element is WorkflowNode {
  return !('source' in element);
}

export function isEdge(element: WorkflowElement): element is WorkflowEdge {
  return 'source' in element && 'target' in element;
}

// Helper type for node templates (used in palette)
export interface NodeTemplate {
  id: string;
  label: string;
  type: NodeData['type'];
  description: string;
  icon?: string;
  category?: string;
  defaultConfig?: Record<string, unknown>;
}

// Save workflow function parameters type
export interface SaveWorkflowParams {
  name: string;
  repoName: string;
  triggerEvent: string;
  elements: WorkflowElement[];
  userId?: string;
  workflowId?: string;
}

// API response types
export interface SaveWorkflowResponse {
  id: string;
  user_id: string;
  trigger_event: string;
  name: string;
  repo_name: string;
  elements: WorkflowElement[];
  is_editing: boolean;
  is_notification_stopped: boolean;
  created_at: string;
  updated_at: string;
}

export interface WorkflowListItem {
  is_notification_stopped: boolean;
  id: string;
  name: string;
  repo_name: string;
  trigger_event: string;
  created_at: string;
  updated_at: string;
}