import { Octokit } from '@octokit/rest';
import { createHmac } from 'node:crypto';

export function hookSecret(master, userId, repositoryId) {
  return createHmac('sha256', master)
    .update(JSON.stringify(['github-webhook-v1', userId, String(repositoryId)])).digest('hex');
}

export function webhookRegistrar({ backendUrl, secret, request = fetch }) {
  return async (userId, owner, repo, token) => {
    const deadline = AbortSignal.timeout(15000);
    const github = new Octokit({
      auth: token,
      request: {
        fetch: (url, options) => {
          if (new URL(url).origin !== 'https://api.github.com') throw new Error('Unknown GitHub origin');
          return request(url, { ...options, signal: deadline, redirect: 'error' });
        },
      },
    });
    const { data: repository } = await github.rest.repos.get({ owner, repo });
    if (!Number.isSafeInteger(repository.id) || repository.id <= 0 ||
        repository.full_name?.toLowerCase() !== `${owner}/${repo}`.toLowerCase()) {
      throw new Error('Repository could not be verified');
    }
    const legacy = `${backendUrl}/webhooks/${encodeURIComponent(userId)}`;
    const url = `${legacy}/${repository.id}`;
    const options = {
      owner, repo,
      config: {
        url, content_type: 'json', insecure_ssl: '0',
        secret: hookSecret(secret, userId, repository.id),
      },
      events: ['issues', 'pull_request', 'pull_request_review', 'pull_request_review_comment', 'release'],
      active: true,
    };
    // Repeated registration rotates the scoped secret after a server key change.
    // Match only this account's exact callback URL, including the previous format.
    const hooks = await github.paginate(github.rest.repos.listWebhooks, { owner, repo, per_page: 100 });
    const existing = hooks.find(hook => hook.config?.url === url) ??
      hooks.find(hook => hook.config?.url === legacy);
    const { data } = existing
      ? await github.rest.repos.updateWebhook({ ...options, hook_id: existing.id })
      : await github.rest.repos.createWebhook(options);
    return { id: data.id };
  };
}
