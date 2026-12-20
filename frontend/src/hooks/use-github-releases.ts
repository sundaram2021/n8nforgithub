import { useCallback } from 'react';
import { getOctokit } from './use-github';
import { RestEndpointMethodTypes } from '@octokit/plugin-rest-endpoint-methods';

type Release = RestEndpointMethodTypes['repos']['getRelease']['response']['data'];

export const useGitHubReleases = (owner: string, repo: string) => {

  const createRelease = useCallback(
    async (tagName: string, name?: string, body?: string, draft = false, prerelease = false) => {
      const octokitInstance = await getOctokit();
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
    [owner, repo]
  );

  // Additional methods for completeness
  const listReleases = useCallback(async () => {
    const octokitInstance = await getOctokit();
    const response = await octokitInstance.rest.repos.listReleases({
      owner,
      repo,
    });
    return response.data;
  }, [owner, repo]);

  const viewRelease = useCallback(
    async (releaseId: number) => {
      const octokitInstance = await getOctokit();
      const response = await octokitInstance.rest.repos.getRelease({
        owner,
        repo,
        release_id: releaseId,
      });
      return response.data;
    },
    [owner, repo]
  );

  const updateRelease = useCallback(
    async (releaseId: number, updates: { tag_name?: string; name?: string; body?: string; draft?: boolean; prerelease?: boolean }) => {
      const octokitInstance = await getOctokit();
      const response = await octokitInstance.rest.repos.updateRelease({
        owner,
        repo,
        release_id: releaseId,
        ...updates,
      });
      return response.data;
    },
    [owner, repo]
  );

  const deleteRelease = useCallback(
    async (releaseId: number) => {
      const octokitInstance = await getOctokit();
      await octokitInstance.rest.repos.deleteRelease({
        owner,
        repo,
        release_id: releaseId,
      });
    },
    [owner, repo]
  );

  return {
    createRelease,
    listReleases,
    viewRelease,
    updateRelease,
    deleteRelease,
  };
};