import { useState, useEffect } from 'react';
import { getOctokit } from './use-github';

export const useGitHubRepos = () => {
  const [repositories, setRepositories] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    const fetchRepos = async () => {
      try {
        const octokit = await getOctokit();
        const response = await octokit.rest.repos.listForAuthenticatedUser({
          per_page: 100,
        });

        const reposWithHooks = await Promise.all(
          response.data.map(async (repo) => {
            let hasWebhooks = false;
            try {
              const hooksResponse = await octokit.rest.repos.listWebhooks({
                owner: repo.owner.login,
                repo: repo.name,
              });
              hasWebhooks = hooksResponse.data.length > 0;
            } catch (hookError) {
              console.warn(`Failed to fetch webhooks for ${repo.full_name}:`, hookError);
            }

            return {
              id: repo.id,
              name: repo.name,
              owner: repo.owner.login,
              fullName: repo.full_name,
              description: repo.description,
              isPrivate: repo.private,
              stars: repo.stargazers_count,
              forks: repo.forks_count,
              language: repo.language,
              updatedAt: repo.updated_at,
              hasWebhooks,
            };
          })
        );

        setRepositories(reposWithHooks);
      } catch (err) {
        setError(err as Error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchRepos();
  }, []);

  return { repositories, isLoading, error };
};