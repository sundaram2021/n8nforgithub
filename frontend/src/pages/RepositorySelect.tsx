import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Search, GitBranch, Star, GitFork, Clock, ArrowRight } from "lucide-react";
import { Header } from "@/components/Header";
import { useGitHubRepos } from "@/hooks/use-github-repos";
import { useNavigate } from "react-router-dom";
import Loading from "@/components/Loading";
import { useSupabaseAuth } from "@/hooks/use-supabase-auth";
import { backendOrigin } from "@/lib/settings";
import { githubToken } from "@/lib/github-session";
import { GitHubAccess } from "@/components/GitHubAccess";
import { useToast } from "@/hooks/use-toast";

const timeAgo = (dateString: string): string => {
  if (!dateString) return "unknown";
  const now = new Date();
  const updated = new Date(dateString);
  const diffMs = now.getTime() - updated.getTime();
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));

  if (diffHours < 1) return "less than an hour ago";
  if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? "s" : ""} ago`;

  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays} day${diffDays > 1 ? "s" : ""} ago`;
};

const RepositorySelect = () => {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedRepo, setSelectedRepo] = useState<string | null>(null);
  const { user, session } = useSupabaseAuth()
  const [registering, setRegistering] = useState(false);
  const { repositories, isLoading, error, connected, refetch } = useGitHubRepos(user?.id);

  const filteredRepos = repositories.filter(repo =>
    repo.fullName.toLowerCase().includes(searchTerm.toLowerCase()) ||
    repo.description?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const userId = user?.id;

  const register = async () => {
    if (!selectedRepo || registering || !session?.access_token || !userId) return;
    const [owner, repo] = selectedRepo.split("/");
    setRegistering(true);
    try {
      const response = await fetch(backendOrigin + '/register-webhook', {
        method: 'POST',
        body: JSON.stringify({ userId, owner, repo, token: githubToken(userId) }),
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        signal: AbortSignal.timeout(20000),
        redirect: 'error',
      });
      if (!response.ok) throw new Error();
      toast({ title: "Webhook connected", description: selectedRepo });
      navigate('/workflow/' + selectedRepo);
    } catch {
      toast({
        variant: "destructive",
        title: "Webhook registration could not be confirmed",
        description: "Check your backend, repository hooks and token's Webhooks write permission.",
      });
    } finally {
      setRegistering(false);
    }
  };

  if (isLoading) return <Loading />;
  if (!userId) return null;
  if (!connected || error) {
    return (
      <div className="min-h-screen bg-background dark">
        <Header />
        <main className="mx-auto max-w-md px-4 py-12 space-y-4">
          <h1 className="text-xl font-semibold">{error ? 'Unable to load repositories' : 'Connect a repository'}</h1>
          {error && <p role="alert">{error.message}</p>}
          <div className="flex flex-wrap gap-3 items-center">
            <GitHubAccess userId={userId} />
            {error && <Button onClick={() => refetch()}>Retry</Button>}
            <Button variant="ghost" onClick={() => navigate('/dashboard')}>Back to workflows</Button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background dark pb-72 sm:pb-44">
      <Header />

      <main className="container mx-auto px-3 sm:px-4 py-4 sm:py-8">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-6 sm:mb-8 px-2">
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold mb-2 sm:mb-4">Select Repository</h1>
            <p className="text-muted-foreground text-sm sm:text-base lg:text-lg">
              Select a repository to edit a workflow. Hook registration is optional.
            </p>
          </div>

          <div className="flex flex-wrap justify-between items-center gap-2 mb-5">
            <Button variant="ghost" onClick={() => navigate('/dashboard')}>Back to workflows</Button>
            <GitHubAccess userId={userId} />
          </div>
          <div className="mb-4 sm:mb-6">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground w-4 h-4 sm:w-5 sm:h-5" />
              <Input
                placeholder="Search repositories..."
                value={searchTerm}
                onChange={(e) => { setSearchTerm(e.target.value); setSelectedRepo(null); }}
                aria-label="Search repositories" disabled={registering}
                className="pl-10 sm:pl-12 h-10 sm:h-12 text-sm sm:text-base lg:text-lg text-white bg-[#161b22] border-[#30363d] rounded-md"
              />
            </div>
          </div>

          {/* Repository List */}
          <div className="space-y-3 sm:space-y-4 mb-4">
            {filteredRepos.map(repo => (
              <Card
                key={repo.id}
                className={`cursor-pointer transition-all hover:shadow-md bg-card text-card-foreground ${selectedRepo === repo.fullName ? 'ring-2 ring-primary' : ''}`}
                role="button"
                aria-pressed={selectedRepo === repo.fullName}
                tabIndex={0}
                onClick={() => { if (!registering) setSelectedRepo(repo.fullName); }}
                onKeyDown={event => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    if (!registering) setSelectedRepo(repo.fullName);
                  }
                }}
              >
                <CardContent className="p-4 sm:p-6">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 sm:gap-3 mb-2 flex-wrap">
                        <GitBranch className="w-4 h-4 sm:w-5 sm:h-5 text-muted-foreground flex-shrink-0" />
                        <h3 className="text-base sm:text-lg lg:text-xl font-semibold truncate">{repo.fullName}</h3>
                        {repo.isPrivate && (
                          <Badge variant="secondary" className="text-xs">Private</Badge>
                        )}
                      </div>

                      {repo.description && (
                        <p className="text-muted-foreground mb-3 sm:mb-4 text-xs sm:text-sm line-clamp-2">{repo.description}</p>
                      )}

                      <div className="flex flex-wrap items-center gap-3 sm:gap-6 text-xs sm:text-sm text-muted-foreground">
                        <div className="flex items-center gap-1">
                          <Star className="w-3 h-3 sm:w-4 sm:h-4" />
                          <span>{repo.stars}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <GitFork className="w-3 h-3 sm:w-4 sm:h-4" />
                          <span>{repo.forks}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <div className={`w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full ${repo.language === 'TypeScript' ? 'bg-blue-500' :
                            repo.language === 'JavaScript' ? 'bg-yellow-500' : 'bg-gray-500'
                            }`} />
                          <span className="truncate max-w-[100px] sm:max-w-none">{repo.language || 'Unknown'}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <Clock className="w-3 h-3 sm:w-4 sm:h-4" />
                          <span className="whitespace-nowrap">Updated {timeAgo(repo.updatedAt)}</span>
                        </div>
                      </div>
                    </div>

                    {selectedRepo === repo.fullName && (
                      <div className="flex-shrink-0">
                        <div className="w-5 h-5 sm:w-6 sm:h-6 bg-primary rounded-full flex items-center justify-center">
                          <div className="w-2.5 h-2.5 sm:w-3 sm:h-3 bg-primary-foreground rounded-full" />
                        </div>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {filteredRepos.length === 0 && (
            <Card className="text-center py-8 sm:py-12 bg-card text-card-foreground">
              <CardContent>
                <p className="text-muted-foreground mb-2 sm:mb-4 text-sm sm:text-base">No repositories found</p>
                <p className="text-xs sm:text-sm text-muted-foreground px-4">
                  Try adjusting your search terms or check your GitHub permissions
                </p>
              </CardContent>
            </Card>
          )}

          {/* Continue Button - Fixed at bottom */}
          {selectedRepo && (
            <div className="fixed bottom-0 left-0 right-0 bg-background/95 backdrop-blur-sm border-t border-border py-4 px-4 sm:px-6 z-10">
              <div className="container mx-auto max-w-4xl flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="text-center sm:text-left">
                  <p className="font-semibold text-sm break-all">{selectedRepo}</p>
                  <p className="text-xs text-muted-foreground break-words max-w-md">
                    Registration sends your token to {backendOrigin} to create or update this editor’s GitHub webhook.
                    Open the editor directly to skip this step.
                  </p>
                </div>
                <Button disabled={registering} variant="outline" className="w-full sm:w-auto" onClick={register}>
                  {registering ? 'Registering…' : 'Register webhook'}
                </Button>
                <Button disabled={registering} className="w-full sm:w-auto" onClick={() => navigate('/workflow/' + selectedRepo)}>
                  Open editor <ArrowRight className="w-4 h-4 ml-2" />
                </Button>
              </div>
            </div>
          )}

        </div>
      </main>
    </div>
  );
};

export default RepositorySelect;