import { useState } from 'react';
import { Node } from 'reactflow';
import { NodeData } from '@/components/worrkflow/types';
import { 
  ListFilter, Bot,
  GitPullRequest, 
  GitCommit, 
  Play, 
  Zap, 
  AlertCircle, 
  FileText, 
  Users, 
  Star, 
  MessageCircle, 
  Tag, 
  X, 
  Check, 
  Eye, 
  GitMerge, 
  Clock 
} from 'lucide-react';

interface NodeTemplate {
  id: string;
  label: string;
  type: NodeData['type'];
  icon: React.ElementType;
  description: string;
  category: string;
  relatedTo?: string[]; // Which triggers this relates to
}

// Define triggers related to issues, PRs, and releases
const triggerTemplates: NodeTemplate[] = [
  {
    id: 'issues-trigger',
    label: 'Issues',
    type: 'trigger',
    icon: FileText,
    description: 'Triggered by issue events (opened, closed, labeled, etc.)',
    category: 'Triggers'
  },
  {
    id: 'pull_request-trigger',
    label: 'Pull Request',
    type: 'trigger',
    icon: GitPullRequest,
    description: 'Triggered by PR events (opened, merged, reviewed, etc.)',
    category: 'Triggers'
  },
  {
    id: 'release-trigger',
    label: 'Release',
    type: 'trigger',
    icon: Tag,
    description: 'Triggered by release events (published, edited, deleted)',
    category: 'Triggers'
  }
];

// Define actions for each trigger type
const actionTemplates: NodeTemplate[] = [
  {
    id: 'condition', label: 'Condition', type: 'condition', icon: ListFilter,
    description: 'Continue only when a field matches',
    category: 'Triage filters', relatedTo: ['issues-trigger', 'pull_request-trigger']
  },
  {
    id: 'ai-match', label: 'AI match', type: 'agent', icon: Bot,
    description: 'Check an approved instruction',
    category: 'Triage filters', relatedTo: ['issues-trigger', 'pull_request-trigger']
  },
  // Issue Actions
  {
    id: 'create-issue',
    label: 'Create Issue',
    type: 'action',
    icon: FileText,
    description: 'Create a new GitHub issue',
    category: 'Issue Actions',
    relatedTo: ['issues-trigger', 'pull_request-trigger', 'push-trigger']
  },
  {
    id: 'update-issue',
    label: 'Update Issue',
    type: 'action',
    icon: FileText,
    description: 'Update issue title, body, or labels',
    category: 'Issue Actions',
    relatedTo: ['issues-trigger']
  },
  {
    id: 'close-issue',
    label: 'Close Issue',
    type: 'action',
    icon: X,
    description: 'Close an existing issue',
    category: 'Issue Actions',
    relatedTo: ['issues-trigger']
  },
  {
    id: 'add-issue-comment',
    label: 'Add Comment',
    type: 'action',
    icon: MessageCircle,
    description: 'Add comment to issue',
    category: 'Issue Actions',
    relatedTo: ['issues-trigger']
  },
  {
    id: 'add-issue-label',
    label: 'Add Label',
    type: 'action',
    icon: Tag,
    description: 'Add labels to issue',
    category: 'Issue Actions',
    relatedTo: ['issues-trigger']
  },
  {
    id: 'assign-issue',
    label: 'Assign User',
    type: 'action',
    icon: Users,
    description: 'Assign users to issue',
    category: 'Issue Actions',
    relatedTo: ['issues-trigger']
  },

  // Pull Request Actions
  {
    id: 'create-pr',
    label: 'Create Pull Request',
    type: 'action',
    icon: GitPullRequest,
    description: 'Create a new pull request',
    category: 'PR Actions',
    relatedTo: ['push-trigger']
  },
  {
    id: 'update-pr',
    label: 'Update Pull Request',
    type: 'action',
    icon: GitPullRequest,
    description: 'Update PR title, body, or base branch',
    category: 'PR Actions',
    relatedTo: ['pull_request-trigger']
  },
  {
    id: 'merge-pr',
    label: 'Merge PR',
    type: 'action',
    icon: GitMerge,
    description: 'Merge a pull request',
    category: 'PR Actions',
    relatedTo: ['pull_request-trigger']
  },
  {
    id: 'close-pr',
    label: 'Close PR',
    type: 'action',
    icon: X,
    description: 'Close pull request without merging',
    category: 'PR Actions',
    relatedTo: ['pull_request-trigger']
  },
  {
    id: 'add-pr-comment',
    label: 'Add PR Comment',
    type: 'action',
    icon: MessageCircle,
    description: 'Add comment to pull request',
    category: 'PR Actions',
    relatedTo: ['pull_request-trigger']
  },
  {
    id: 'add-pr-reviewer',
    label: 'Add Reviewer',
    type: 'action',
    icon: Eye,
    description: 'Request review from user or team',
    category: 'PR Actions',
    relatedTo: ['pull_request-trigger']
  },
  {
    id: 'approve-pr',
    label: 'Approve PR',
    type: 'action',
    icon: Check,
    description: 'Approve the pull request',
    category: 'PR Actions',
    relatedTo: ['pull_request-trigger']
  },
  {
    id: 'add-pr-label',
    label: 'Add PR Label',
    type: 'action',
    icon: Tag,
    description: 'Add labels to pull request',
    category: 'PR Actions',
    relatedTo: ['pull_request-trigger']
  },

  // Release Actions
  {
    id: 'create-release',
    label: 'Create Release',
    type: 'action',
    icon: Tag,
    description: 'Create a new release',
    category: 'Release Actions',
    relatedTo: ['push-trigger']
  },
  {
    id: 'update-release',
    label: 'Update Release',
    type: 'action',
    icon: Tag,
    description: 'Update release notes or details',
    category: 'Release Actions',
    relatedTo: ['release-trigger']
  },
  {
    id: 'delete-release',
    label: 'Delete Release',
    type: 'action',
    icon: X,
    description: 'Delete an existing release',
    category: 'Release Actions',
    relatedTo: ['release-trigger']
  }
];


export const useNodePalette = (nodes: Node<NodeData>[]) => {
  const [selectedTrigger, setSelectedTrigger] = useState<string | null>(null);

  // Check if a trigger node already exists
  const hasTrigger = nodes.some(node => node.data?.type === 'trigger');

  // Count and action nodes
  const actionCount = nodes.filter(node => node.data.type === 'action').length;

  const getRelevantActions = (triggerId: string) => {
    return actionTemplates.filter(action =>
      action.relatedTo?.includes(triggerId)
    );
  };


  const groupNodesByCategory = (nodes: NodeTemplate[]) => {
    const grouped: { [key: string]: NodeTemplate[] } = {};
    nodes.forEach(node => {
      if (!grouped[node.category]) {
        grouped[node.category] = [];
      }
      grouped[node.category].push(node);
    });
    return grouped;
  };

  return {
    triggerTemplates,
    actionTemplates,
    selectedTrigger,
    setSelectedTrigger,
    hasTrigger,
    actionCount,
    getRelevantActions,
    groupNodesByCategory
  };
};