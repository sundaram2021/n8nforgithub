import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Search, GitBranch, Star, GitFork, Clock, ArrowRight } from "lucide-react";
import { Header } from "@/components/Header";
import { useGitHubRepos } from "@/hooks/use-github-repos";
import { useNavigate } from "react-router-dom";
import Loading from "@/components/Loading";
import { useSupabaseAuth } from "@/hooks/use-supabase-auth";
import { supabase } from "@/lib/supabase-client";
import { decryptToken } from "@/lib/crypto";
import { useToast } from "@/hooks/use-toast";

const timeAgo = (dateString: string): string => {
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
  const { repositories, isLoading, error } = useGitHubRepos();

  const filteredRepos = repositories.filter(repo =>
    repo.fullName.toLowerCase().includes(searchTerm.toLowerCase()) ||
    repo.description?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const userId = user?.id;

  const connectRepo = async (token?: string) => {
    if (!selectedRepo) return;
    if (!userId || !session?.access_token) {
      throw new Error('User not authenticated');
    }

    const [owner, repo] = selectedRepo.split("/");

    if (!owner || !repo) {
      throw new Error(`Invalid repository format: ${selectedRepo}. Expected format: owner/repo`);
    }

    console.log(`Connecting repository: ${owner}/${repo} for user: ${userId}`);

    const response = await fetch(`${import.meta.env.VITE_BACKEND_URL}/register-webhook`, {
      method: 'POST',
      body: JSON.stringify({ userId, owner, repo, token }),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` }
    });

    console.log(`Backend response status: ${response.status}`);

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      console.error('Backend error response:', errorData);
      throw new Error(errorData.message || `Failed to register webhook: ${response.status} ${response.statusText}`);
    }

    const result = await response.json();
    console.log('Webhook registration result:', result);
    return result;
  };

  const handleContinue = async () => {
    if (!selectedRepo) return;

    try {
      const { data, error: fetchError } = await supabase
        .from('github_pat')
        .select('user_pat')
        .eq('user_id', user?.id)
        .single();

      if (fetchError || !data) {
        throw new Error('No GitHub token found. Please provide it on the dashboard.');
      }

      const token = await decryptToken(data.user_pat);

      await connectRepo(token);
      const [owner, repo] = selectedRepo.split("/");
      navigate(`/workflow/${owner}/${repo}`);
    } catch (error) {
      console.error("Failed to connect repository:", error);

      toast({
        variant: "destructive",
        title: "Error",
        description: error.message,
      });
    }
  };

  if (isLoading) {
    return <Loading />
  }

  if (error) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-4">
        <div className="text-center max-w-md">
          <p className="text-lg sm:text-xl font-semibold text-destructive mb-2">Error loading repositories</p>
          <p className="text-sm sm:text-base text-muted-foreground mb-4">{error.message}</p>
          <p className="text-xs sm:text-sm text-muted-foreground">
            Please check your GitHub token and try again.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background dark pb-24">
      <Header />

      <main className="container mx-auto px-3 sm:px-4 py-4 sm:py-8">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-6 sm:mb-8 px-2">
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold mb-2 sm:mb-4">Select Repository</h1>
            <p className="text-muted-foreground text-sm sm:text-base lg:text-lg">
              Choose which repository you'd like to create workflows for
            </p>
          </div>

          {/* Search */}
          <div className="mb-4 sm:mb-6">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground w-4 h-4 sm:w-5 sm:h-5" />
              <Input
                placeholder="Search repositories..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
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
                onClick={() => setSelectedRepo(repo.fullName)}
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
                        {!repo.hasWebhooks && (
                          <Badge variant="outline" className="text-xs text-orange-600 border-orange-600">
                            No Webhooks
                          </Badge>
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
                  <p className="text-xs sm:text-sm text-muted-foreground">Selected repository:</p>
                  <p className="font-semibold text-sm sm:text-base truncate max-w-[250px] sm:max-w-none">{selectedRepo}</p>
                </div>
                <Button
                  size="lg"
                  onClick={handleContinue}
                  className="w-full sm:w-auto text-sm sm:text-base"
                >
                  Continue
                  <ArrowRight className="w-4 h-4 sm:w-5 sm:h-5 ml-2" />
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