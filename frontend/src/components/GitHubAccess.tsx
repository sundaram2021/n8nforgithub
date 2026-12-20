import { useId, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from './ui/dialog';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { useGitHubAccess } from '@/hooks/use-github';
import { connectGitHub, disconnectGitHub } from '@/lib/github-session';

interface AccessProps {
  userId: string;
  onContinue?: () => void;
  label?: string;
}

export function GitHubAccess({ userId, label = 'Connect GitHub', onContinue }: AccessProps) {
  const connected = useGitHubAccess(userId);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const input = useId();

  if (connected) return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="sm" onClick={disconnectGitHub}>Disconnect token</Button>
      {onContinue && <Button onClick={onContinue}>{label}</Button>}
    </div>
  );
  return (
    <Dialog open={open} onOpenChange={value => { setOpen(value); setError(false); }}>
      <DialogTrigger asChild><Button>{label}</Button></DialogTrigger>
      <DialogContent className="dark bg-card text-card-foreground max-w-[min(28rem,92vw)]">
        <DialogHeader>
          <DialogTitle>Connect GitHub for this tab</DialogTitle>
          <DialogDescription>
            Use a short-lived token for selected repositories. It stays in memory until you reload,
            sign out or disconnect. Server automation has separate credentials.
          </DialogDescription>
        </DialogHeader>
        <form autoComplete="off" className="space-y-4 text-sm" onSubmit={event => {
          event.preventDefault();
          const form = event.currentTarget;
          const value = String(new FormData(form).get('access') ?? '').trim();
          if (!connectGitHub(userId, value)) return setError(true);
          form.reset();
          setOpen(false);
          onContinue?.();
        }}>
          <p>
            Start with metadata read access. Add Webhooks write only for registration,
            or grant the permissions needed for a specific manual action.
          </p>
          <a className="inline-flex items-center gap-1 text-primary underline"
            target="_blank" rel="noopener noreferrer" href="https://github.com/settings/personal-access-tokens/new">
            Create a fine-grained token <ExternalLink size={14} />
          </a>
          <div className="space-y-2">
            <Label htmlFor={input}>Personal access token</Label>
            <Input id={input} name="access" type="password" autoComplete="off" autoCapitalize="off"
              spellCheck="false" required maxLength={512} />
            {error && <p role="alert">Check your token and sign-in, then try again.</p>}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit">Continue</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
