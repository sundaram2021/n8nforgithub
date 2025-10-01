import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
  const { toast } = useToast()
  const navigate = useNavigate();
  const { user } = useSupabaseAuth();
  const [isTokenDialogOpen, setIsTokenDialogOpen] = useState(false);
  const [githubToken, setGithubToken] = useState("");
  const [isSaving, setIsSaving] = useState(false); // Add this


  const handleSaveToken = async () => {
    if (!user?.id) {
      toast({
        variant: 'destructive',
        title: 'Error',
        description: "User not authenticated"
      });
      return;
    }

    setIsSaving(true);

    try {
      const key = await getEncryptionKey();
      const encrypted = await encrypt(githubToken, key);

      const { error } = await supabase
        .from('github_pat')
        .insert({ user_id: user.id, user_pat: encrypted });

      if (error) {
        throw new Error(`Failed to save token: ${error.message}`);
      }

      setIsTokenDialogOpen(false);
      navigate("/repositories");
    } catch (error) {
      console.error("Failed to save token:", error);
      toast({
        variant: "destructive",
        title: "Error",
        description: error.message,
      })
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-background dark">
      <Header />

      <main className="container mx-auto px-4 py-8">
        <div className="flex flex-col items-center justify-center min-h-[60vh]">
          <Card className="w-full max-w-md bg-card text-card-foreground">
            <CardContent className="pt-6 text-center">
              <div className="mb-6">
                <h1 className="text-2xl font-bold mb-4">Create Your Workflow</h1>
                <p className="text-muted-foreground mb-6">
                  You will only be able to create one workflow, please create it wisely.
                </p>
              </div>
              <Button size="lg" onClick={() => setIsTokenDialogOpen(true)} className="w-full">
                <Plus className="w-5 h-5 mr-2" />
                Create Workflow
              </Button>
            </CardContent>
          </Card>
        </div>
      </main>

      {/* GitHub Token Dialog */}
      <Dialog open={isTokenDialogOpen} onOpenChange={setIsTokenDialogOpen}>
        <DialogContent className="sm:max-w-md bg-card text-card-foreground mx-4 max-w-[calc(100vw-2rem)]">
          <DialogHeader>
            <DialogTitle className="text-lg sm:text-xl">GitHub Personal Access Token</DialogTitle>
            <DialogDescription className="text-xs sm:text-sm">
              Please provide a GitHub Personal Access Token with admin privileges to create webhooks for this repository.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <Alert>
              <AlertDescription className="text-xs sm:text-sm">
                <p className="mb-2">
                  This token is used only to create webhooks and will be securely encrypted.
                  You can create one at GitHub's token settings page.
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
            <form onSubmit={(e) => { e.preventDefault(); handleSaveToken(); }}>
              <div className="flex flex-col gap-2">
                <Label htmlFor="github-token" className="text-sm">Personal Access Token</Label>
                <Input
                  id="github-token"
                  type="password"
                  placeholder="ghp_..."
                  value={githubToken}
                  onChange={(e) => setGithubToken(e.target.value)}
                  className="bg-background border-input text-sm"
                />
                <p className="text-xs sm:text-sm text-muted-foreground">
                  Required scopes: <code className="bg-muted px-1 rounded text-xs">admin:repo_hook</code>, <code className="bg-muted px-1 rounded text-xs">repo</code>
                </p>
              </div>

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsTokenDialogOpen(false)}
                  className="w-full sm:w-auto text-sm"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={!githubToken.trim() || isSaving}
                  className="w-full sm:w-auto text-sm"
                >
                  {isSaving ? "loading..." : "Continue"}
                </Button>
              </div>
            </form>

          </div>

        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Dashboard;