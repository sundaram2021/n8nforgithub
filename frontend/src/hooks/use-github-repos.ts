import { useQuery } from '@tanstack/react-query';
import { getOctokit, useGitHubAccess } from './use-github';

export function useGitHubRepos(userId?: string) {
  const revision = useGitHubAccess(userId);
  const query = useQuery({
    queryKey: ['repositories', userId, revision],
    enabled: Boolean(revision),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      try {
        const github = await getOctokit();
        return await github.paginate(github.rest.repos.listForAuthenticatedUser, {
          per_page: 100, sort: 'updated', request: { signal },
        }, response => response.data.map(repo => ({
          id: repo.id,
          fullName: repo.full_name,
          description: repo.description,
          isPrivate: repo.private,
          stars: repo.stargazers_count,
          forks: repo.forks_count,
          language: repo.language,
          updatedAt: repo.updated_at,
        })));
      } catch {
        throw new Error('Check token access, GitHub rate limits and your connection.');
      }
    },
  });
  return { ...query, connected: Boolean(revision), repositories: query.data ?? [] };
}
