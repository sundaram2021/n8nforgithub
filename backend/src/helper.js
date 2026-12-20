import { createClient } from '@supabase/supabase-js';
import { Octokit } from '@octokit/rest';
import dotenv from 'dotenv';

dotenv.config();

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);

export async function registerWebhook(userId, owner, repo, token) {
  const octokit = new Octokit({ auth: token });
  const response = await octokit.repos.createWebhook({
    owner,
    repo,
    config: {
      url: `${process.env.BACKEND_URL}/webhooks/${userId}`,
      content_type: 'json',
      secret: process.env.WEBHOOK_SECRET,
      insecure_ssl: '0',
    },
    events: ['issues', 'pull_request', 'pull_request_review', 'pull_request_review_comment', 'release'],
    active: true,
  });
  return response.data;
}

export async function getWorkflowById(id, signal) {
  const { data, error } = await supabase
    .from('workflows')
    .select('id, name, user_id, repo_name, trigger_event, is_editing, is_notification_stopped, elements')
    .eq('id', id)
    .abortSignal(signal)
    .single();
  if (error) throw error;
  return data;
}

export async function resolveUser(token) {
  if (typeof token !== 'string' || !token) return null;
  const { data, error } = await supabase.auth.getUser(token);
  return error ? null : data.user?.id ?? null;
}
