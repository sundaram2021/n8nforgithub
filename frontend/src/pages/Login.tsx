import Loading from "@/components/Loading";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useSupabaseAuth } from "@/hooks/use-supabase-auth";
import { Github } from "lucide-react";
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";

const Login = () => {
  const navigate = useNavigate();
  const { signInWithGitHub, isAuthenticated, isLoadingSession, isSigningIn } = useSupabaseAuth();

  useEffect(() => {
    if (!isLoadingSession && isAuthenticated) {
      navigate('/dashboard');
    }
  }, [isAuthenticated, isLoadingSession, navigate]);

  const handleGitHubSignIn = () => {
    signInWithGitHub();
  };

  if (isLoadingSession) {
    return <Loading />;
  }

  return (
    <div className="min-h-screen bg-background dark flex items-center justify-center p-4">
      <Card className="w-full max-w-md bg-card text-card-foreground">
        <CardHeader className="text-center space-y-4">
          <div className="mx-auto w-12 h-12 bg-primary rounded-full flex items-center justify-center">
            <Github className="w-6 h-6 text-primary-foreground" />
          </div>
          <CardTitle className="text-2xl font-bold">n8nforGithub</CardTitle>
          <CardDescription>
            Sign in to build workflows and view saved runs.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            disabled={isSigningIn} onClick={handleGitHubSignIn}
            className="w-full"
            size="lg"
          >
            <Github className="w-5 h-5 mr-2" />
            Continue with GitHub
          </Button>
          <p className="text-sm text-muted-foreground text-center mt-4">
            Repository access is requested separately.
          </p>
        </CardContent>
      </Card>
    </div>
  );
};

export default Login;