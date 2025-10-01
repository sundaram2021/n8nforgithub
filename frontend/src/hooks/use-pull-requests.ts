import { useCallback, useMemo } from 'react';
import { getOctokit } from './use-github';
import { RestEndpointMethodTypes } from '@octokit/plugin-rest-endpoint-methods';

type PullRequest = RestEndpointMethodTypes['pulls']['get']['response']['data'];
type Issue = RestEndpointMethodTypes['issues']['get']['response']['data'];

export const useGitHubPullRequests = (owner: string, repo: string) => {
  const octokit = useMemo(() => getOctokit(), []);

  const createPullRequest = useCallback(
    async (title: string, body: string, head: string, base: string) => {
      const octokitInstance = await octokit;
      const response = await octokitInstance.rest.pulls.create({
        owner,
        repo,
        title,
        body,
        head,
        base,
      });
      return response.data;
    },
    [octokit, owner, repo]
  );

  const mergePullRequest = useCallback(
    async (pullNumber: number, commitMessage?: string) => {
      const octokitInstance = await octokit;
      const response = await octokitInstance.rest.pulls.merge({
        owner,
        repo,
        pull_number: pullNumber,
        commit_message: commitMessage,
      });
      return response.data;
    },
    [octokit, owner, repo]
  );

  const closePullRequest = useCallback(
    async (pullNumber: number) => {
      const octokitInstance = await octokit;
      const response = await octokitInstance.rest.pulls.update({
        owner,
        repo,
        pull_number: pullNumber,
        state: 'closed',
      });
      return response.data;
    },
    [octokit, owner, repo]
  );

  const commentOnPullRequest = useCallback(
    async (pullNumber: number, body: string) => {
      const octokitInstance = await octokit;
      const response = await octokitInstance.rest.issues.createComment({
        owner,
        repo,
        issue_number: pullNumber, // PRs are issues in GitHub API
        body,
      });
      return response.data;
    },
    [octokit, owner, repo]
  );

  const addReviewToPullRequest = useCallback(
    async (pullNumber: number, body: string, event: 'APPROVE' | 'REQUEST_CHANGES' | 'COMMENT' = 'COMMENT') => {
      const octokitInstance = await octokit;
      const response = await octokitInstance.rest.pulls.createReview({
        owner,
        repo,
        pull_number: pullNumber,
        body,
        event,
      });
      return response.data;
    },
    [octokit, owner, repo]
  );

  const addLabelToPullRequest = useCallback(
    async (pullNumber: number, labels: string[]) => {
      const octokitInstance = await octokit;
      const response = await octokitInstance.rest.issues.addLabels({
        owner,
        repo,
        issue_number: pullNumber, // PRs are issues in GitHub API
        labels,
      });
      return response.data;
    },
    [octokit, owner, repo]
  );

  const listPullRequests = useCallback(
    async (state: 'open' | 'closed' | 'all' = 'open') => {
      const octokitInstance = await octokit;
      const response = await octokitInstance.rest.pulls.list({
        owner,
        repo,
        state,
      });
      return response.data;
    },
    [octokit, owner, repo]
  );

  const getPullRequest = useCallback(
    async (pullNumber: number) => {
      const octokitInstance = await octokit;
      const response = await octokitInstance.rest.pulls.get({
        owner,
        repo,
        pull_number: pullNumber,
      });
      return response.data;
    },
    [octokit, owner, repo]
  );
  const requestReviewers = useCallback(
    async (pullNumber: number, reviewers: string[], teamReviewers?: string[]) => {
      const octokitInstance = await octokit;
      
      // Get PR details to check the author
      const prDetails = await octokitInstance.rest.pulls.get({
        owner,
        repo,
        pull_number: pullNumber,
      });
      
      const prAuthor = prDetails.data.user?.login;
      
      // Filter out the PR author from reviewers list
      const validReviewers = reviewers.filter(reviewer => reviewer !== prAuthor);
      
      if (validReviewers.length === 0) {
        throw new Error('Cannot request review from PR author. Please select a different reviewer.');
      }
      
      const response = await octokitInstance.rest.pulls.requestReviewers({
        owner,
        repo,
        pull_number: pullNumber,
        reviewers: validReviewers,
        team_reviewers: teamReviewers,
      });
      return response.data;
    },
    [octokit, owner, repo]
  );


  return {
    createPullRequest,
    mergePullRequest,
    closePullRequest,
    commentOnPullRequest,
    addReviewToPullRequest,
    addLabelToPullRequest,
    listPullRequests,
    requestReviewers,
    getPullRequest,
  };
};