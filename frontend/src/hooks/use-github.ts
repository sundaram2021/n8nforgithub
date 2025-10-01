import { Octokit } from '@octokit/rest';
import { supabase } from '@/lib/supabase-client';
import { toast } from './use-toast';
import { decryptToken } from '@/lib/crypto';

export const getOctokit = async () => {
  const { data: { session } } = await supabase.auth.getSession();
  
  if (!session?.user?.id) {
    toast({ title: 'Error', description: 'User session not found. Please log in.', variant: 'destructive' });
    throw new Error('User session not found. Please log in.');
  }

  const userId = session.user.id;

  const { data: patData, error } = await supabase
    .from('github_pat')
    .select('user_pat')
    .eq('user_id', userId)
    .single();

  if (error) {
    throw new Error(`Failed to fetch GitHub token: ${error.message}`);
  }

  const encryptedToken = patData?.user_pat;

  if (!encryptedToken) {
    throw new Error('GitHub access token not found. Please configure your GitHub PAT.');
  }

  // Decrypt the token on the client side
  const token = await decryptToken(encryptedToken);

  return new Octokit({ auth: token });
};