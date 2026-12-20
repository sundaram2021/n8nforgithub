import { useState } from "react";
import { Button } from "@/components/ui/button";
import { SavedWorkflows } from "@/components/SavedWorkflows";
import { Plus } from "lucide-react";
import { Header } from "@/components/Header";
import { useNavigate } from "react-router-dom";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ExternalLink } from "lucide-react";
import { useSupabaseAuth } from "@/hooks/use-supabase-auth";
import { supabase } from "@/lib/supabase-client";
import { encrypt, getEncryptionKey } from "@/lib/crypto";
import { useToast } from "@/hooks/use-toast";

const Dashboard = () => {
  const { toast } = useToast();
  const navigate = useNavigate();
  const { user } = useSupabaseAuth();
  const [isTokenDialogOpen, setIsTokenDialogOpen] = useState(false);
  const [githubToken, setGithubToken] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const handleSaveToken = async () => {
    if (!user?.id) {
      toast({
        variant: 'destructive',
        title: 'Error',
        description: "User not authenticated"
      });
      return;
    }

    if (!githubToken.trim()) {
      toast({
        variant: 'destructive',
        title: 'Error',
        description: "Please enter a valid token"
      });
      return;
    }

    setIsSaving(true);

    try {
      const key = await getEncryptionKey();
      const encrypted = await encrypt(githubToken.trim(), key);
      const { error } = await supabase.from('github_pat').upsert(
        { user_id: user.id, user_pat: encrypted },
        { onConflict: 'user_id' },
      ).abortSignal(AbortSignal.timeout(10000));
      if (error) throw new Error(error.message);

      toast({
        title: "Success",
        description: "GitHub token saved successfully"
      });

      setGithubToken("");
      setIsTokenDialogOpen(false);

      // Small delay before navigation to ensure state updates
      setTimeout(() => {
        navigate("/repositories");
      }, 100);

    } catch (error: any) {
      console.error("Full error in handleSaveToken:", error);

      let errorMessage = "Failed to save token";

      if (error.message?.includes('VITE_ENCRYPTION_KEY')) {
        errorMessage = "Encryption key not configured. Please check environment variables.";
      } else if (error.message?.includes('timeout')) {
        errorMessage = "Operation timed out. Please try again.";
      } else if (error.message) {
        errorMessage = error.message;
      }

      toast({
        variant: "destructive",
        title: "Error",
        description: errorMessage,
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-background dark">
      <Header />

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold">Workflows</h1>
          <Button onClick={() => setIsTokenDialogOpen(true)} disabled={!user?.id}>
            <Plus className="mr-2 h-4 w-4" /> Create Workflow
          </Button>
        </div>
        {user && <SavedWorkflows userId={user.id} />}
      </main>

      {/* GitHub Token Dialog */}
      <Dialog open={isTokenDialogOpen} onOpenChange={setIsTokenDialogOpen}>
        <DialogContent className="sm:max-w-md bg-card text-card-foreground mx-4 max-w-[calc(100vw-2rem)]">
          <DialogHeader>
            <DialogTitle className="text-lg sm:text-xl">GitHub Personal Access Token</DialogTitle>
            <DialogDescription className="text-xs sm:text-sm">
              Use a token scoped to your test repository with permission to manage its webhooks.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); handleSaveToken(); }}>
            <div className="flex flex-col gap-4">
              <Alert>
                <AlertDescription className="text-xs sm:text-sm">
                  <p className="mb-2">
                    The editor uses this token for repository access, webhook registration and manual actions. It stores a browser-encrypted copy in Supabase. Use only a trusted deployment.
                  </p>
                  <a
                    href="https://github.com/settings/tokens/new"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center text-primary hover:underline text-xs sm:text-sm"
                  >
                    Create a new token
                    <ExternalLink className="ml-1 h-3 w-3 sm:h-4 sm:w-4" />
                  </a>
                </AlertDescription>
              </Alert>

              <div className="flex flex-col gap-2">
                <Label htmlFor="github-token" className="text-sm">Personal Access Token</Label>
                <Input
                  id="github-token"
                  type="password"
                  placeholder="ghp_..."
                  value={githubToken}
                  onChange={(e) => setGithubToken(e.target.value)}
                  className="bg-background border-input text-sm"
                  disabled={isSaving}
                />
                <p className="text-xs sm:text-sm text-muted-foreground">
                  Grant only the permissions required for your actions.
                </p>
              </div>

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setIsTokenDialogOpen(false);
                    setGithubToken("");
                  }}
                  className="w-full sm:w-auto text-sm"
                  disabled={isSaving}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={!githubToken.trim() || isSaving}
                  className="w-full sm:w-auto text-sm"
                >
                  {isSaving ? "Saving..." : "Continue"}
                </Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Dashboard;