import { useCallback, useMemo } from 'react';
import { getOctokit } from './use-github';
import { RestEndpointMethodTypes } from '@octokit/plugin-rest-endpoint-methods';

type Issue = RestEndpointMethodTypes['issues']['get']['response']['data'];
type PullRequest = RestEndpointMethodTypes['pulls']['get']['response']['data'];
type Release = RestEndpointMethodTypes['repos']['getRelease']['response']['data'];

export const useGitHubIssues = (owner: string, repo: string) => {
  const octokit = useMemo(() => getOctokit(), []);

  const createIssue = useCallback(
    async (title: string, body?: string, labels?: string[], assignees?: string[]) => {
      const octokitInstance = await octokit;
      const response = await octokitInstance.rest.issues.create({
        owner,
        repo,
        title,
        body,
        labels,
        assignees,
      });
      return response.data;
    },
    [octokit, owner, repo]
  );

  const assignIssue = useCallback(
    async (issueNumber: number, assignees: string[]) => {
      const octokitInstance = await octokit;
      const response = await octokitInstance.rest.issues.addAssignees({
        owner,
        repo,
        issue_number: issueNumber,
        assignees,
      });
      return response.data;
    },
    [octokit, owner, repo]
  );

  const labelIssue = useCallback(
    async (issueNumber: number, labels: string[]) => {
      const octokitInstance = await octokit;
      const response = await octokitInstance.rest.issues.addLabels({
        owner,
        repo,
        issue_number: issueNumber,
        labels,
      });
      return response.data;
    },
    [octokit, owner, repo]
  );

  const commentOnIssue = useCallback(
    async (issueNumber: number, body: string) => {
      const octokitInstance = await octokit;
      const response = await octokitInstance.rest.issues.createComment({
        owner,
        repo,
        issue_number: issueNumber,
        body,
      });
      return response.data;
    },
    [octokit, owner, repo]
  );

  const listIssues = useCallback(
    async (state: 'open' | 'closed' | 'all' = 'open', labels?: string) => {
      const octokitInstance = await octokit;
      const response = await octokitInstance.rest.issues.listForRepo({
        owner,
        repo,
        state,
        labels,
      });
      return response.data;
    },
    [octokit, owner, repo]
  );

  const updateIssue = useCallback(
    async (issueNumber: number, updates: { title?: string; body?: string; state?: 'open' | 'closed'; labels?: string[]; assignees?: string[] }) => {
      const octokitInstance = await octokit;
      const response = await octokitInstance.rest.issues.update({
        owner,
        repo,
        issue_number: issueNumber,
        ...updates,
      });
      return response.data;
    },
    [octokit, owner, repo]
  );

  // Note: GitHub does not support deleting issues via API for non-admins; this closes the issue instead.
  const closeIssue = useCallback(
    async (issueNumber: number) => {
      const octokitInstance = await octokit;
      const response = await octokitInstance.rest.issues.update({
        owner,
        repo,
        issue_number: issueNumber,
        state: 'closed',
      });
      return response.data;
    },
    [octokit, owner, repo]
  );

  const viewIssue = useCallback(
    async (issueNumber: number) => {
      const octokitInstance = await octokit;
      const response = await octokitInstance.rest.issues.get({
        owner,
        repo,
        issue_number: issueNumber,
      });
      return response.data;
    },
    [octokit, owner, repo]
  );

  return {
    createIssue,
    assignIssue,
    labelIssue,
    commentOnIssue,
    listIssues,
    updateIssue,
    closeIssue, // Using close instead of delete
    viewIssue,
  };
};