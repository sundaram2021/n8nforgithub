import { useCallback, useMemo } from 'react';
import { getOctokit } from './use-github';
import { RestEndpointMethodTypes } from '@octokit/plugin-rest-endpoint-methods';

type Release = RestEndpointMethodTypes['repos']['getRelease']['response']['data'];

export const useGitHubReleases = (owner: string, repo: string) => {
  const octokit = useMemo(() => getOctokit(), []);

  const createRelease = useCallback(
    async (tagName: string, name?: string, body?: string, draft = false, prerelease = false) => {
      const octokitInstance = await octokit;
      const response = await octokitInstance.rest.repos.createRelease({
        owner,
        repo,
        tag_name: tagName,
        name,
        body,
        draft,
        prerelease,
      });
      return response.data;
    },
    [octokit, owner, repo]
  );

  // Additional methods for completeness
  const listReleases = useCallback(async () => {
    const octokitInstance = await octokit;
    const response = await octokitInstance.rest.repos.listReleases({
      owner,
      repo,
    });
    return response.data;
  }, [octokit, owner, repo]);

  const viewRelease = useCallback(
    async (releaseId: number) => {
      const octokitInstance = await octokit;
      const response = await octokitInstance.rest.repos.getRelease({
        owner,
        repo,
        release_id: releaseId,
      });
      return response.data;
    },
    [octokit, owner, repo]
  );

  const updateRelease = useCallback(
    async (releaseId: number, updates: { tag_name?: string; name?: string; body?: string; draft?: boolean; prerelease?: boolean }) => {
      const octokitInstance = await octokit;
      const response = await octokitInstance.rest.repos.updateRelease({
        owner,
        repo,
        release_id: releaseId,
        ...updates,
      });
      return response.data;
    },
    [octokit, owner, repo]
  );

  const deleteRelease = useCallback(
    async (releaseId: number) => {
      const octokitInstance = await octokit;
      await octokitInstance.rest.repos.deleteRelease({
        owner,
        repo,
        release_id: releaseId,
      });
    },
    [octokit, owner, repo]
  );

  return {
    createRelease,
    listReleases,
    viewRelease,
    updateRelease,
    deleteRelease,
  };
};