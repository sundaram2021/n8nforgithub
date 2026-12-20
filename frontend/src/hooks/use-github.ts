import { useSyncExternalStore } from 'react';
import { Octokit } from '@octokit/rest';
import { supabase } from '@/lib/supabase-client';
import { accessRevision, githubToken, subscribeAccess } from '@/lib/github-session';

export function useGitHubAccess(userId?: string) {
  return useSyncExternalStore(subscribeAccess, () => accessRevision(userId));
}

export async function getOctokit() {
  const { data: { session } } = await supabase.auth.getSession();
  return new Octokit({
    auth: githubToken(session?.user.id),
    request: {
      fetch: (url: string, options: RequestInit) => {
        if (new URL(url).origin !== 'https://api.github.com') throw new Error('Invalid GitHub endpoint');
        const timeout = AbortSignal.timeout(15000);
        return fetch(url, {
          ...options, redirect: 'error',
          signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
        });
      },
    },
  });
}
