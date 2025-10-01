import { WorkflowElement, WorkflowNode } from '../types';

interface GitHubIssueData {
  number: number;
  title: string;
  [key: string]: string | number | boolean | object | null | undefined;
}

interface GitHubPRData {
  number: number;
  title: string;
  [key: string]: string | number | boolean | object | null | undefined;
}

interface GitHubEventData {
  issue?: GitHubIssueData;
  pull_request?: GitHubPRData;
  [key: string]: string | number | boolean | object | null | undefined;
}

/**
 * Helper function to extract issue/PR number from GitHub event data
 */
export function extractNumberFromEvent(eventData: GitHubEventData): number | null {
  if (eventData.issue) {
    return eventData.issue.number;
  } else if (eventData.pull_request) {
    return eventData.pull_request.number;
  }
  return null;
}

/**
 * Helper function to get action nodes from workflow elements
 */
export function getActionNodes(elements: WorkflowElement[]): WorkflowNode[] {
  return elements.filter(
    (element): element is WorkflowNode =>
      'data' in element && element.data?.type === 'action'
  );
}

/**
 * Helper function to determine comment target type
 */
export function getCommentTargetType(eventData: GitHubEventData): 'issue' | 'pr' | null {
  if (eventData.issue) {
    return 'issue';
  } else if (eventData.pull_request) {
    return 'pr';
  }
  return null;
}

/**
 * Helper function to format action result message
 */
export function formatActionResult(action: string, targetType: string, number: number): string {
  return `${action} ${targetType} #${number} successfully`;
}