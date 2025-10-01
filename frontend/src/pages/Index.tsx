import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Github, Workflow, Zap, Shield, ArrowRight, GitBranch, GitPullRequest, Tag, ExternalLink } from "lucide-react";
import { useNavigate } from "react-router-dom";

const Index = () => {
  const navigate = useNavigate();

  const features = [
    {
      icon: GitPullRequest,
      title: "Pull Request Automation",
      description: "Automatically label, assign, and comment on pull requests based on file changes, author, or custom rules."
    },
    {
      icon: GitBranch,
      title: "Issue Management",
      description: "Streamline issue triage with automatic labeling, assignment, and status updates."
    },
    {
      icon: Tag,
      title: "Release Management",
      description: "Automate release creation, changelog generation, and deployment notifications."
    },
    {
      icon: Workflow,
      title: "Visual Workflow Builder",
      description: "Create complex automation workflows with our intuitive drag-and-drop interface."
    },
    {
      icon: Zap,
      title: "Real-time Sync",
      description: "All actions are instantly reflected in your GitHub repository with real-time synchronization."
    },
    {
      icon: Shield,
      title: "Secure & Reliable",
      description: "Built with GitHub's best practices and security standards in mind."
    }
  ];

  return (
    <div className="min-h-screen bg-background dark">
      {/* Header */}
      <header className="border-b bg-card sticky top-0 z-50 backdrop-blur-sm bg-card/95">
        <div className="container mx-auto px-3 sm:px-4 lg:px-6 h-14 sm:h-16 flex items-center justify-between">
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="w-7 h-7 sm:w-8 sm:h-8 bg-primary rounded-md flex items-center justify-center flex-shrink-0">
              <Github className="w-4 h-4 sm:w-5 sm:h-5 text-primary-foreground" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg lg:text-xl font-bold truncate">n8nforGithub</h1>
              <p className="text-[10px] sm:text-xs text-muted-foreground hidden xs:block">Automation Platform</p>
            </div>
          </div>
          <Button
            onClick={() => navigate('/login')}
            size="sm"
            className="text-xs sm:text-sm h-8 sm:h-10 px-3 sm:px-4"
          >
            <Github className="w-3 h-3 sm:w-4 sm:h-4 mr-1 sm:mr-2" />
            <span className="hidden xs:inline">Sign in with</span> GitHub
          </Button>
        </div>
      </header>

      {/* Hero Section */}
      <section className="py-12 sm:py-16 lg:py-20 px-3 sm:px-4 bg-background">
        <div className="container mx-auto text-center max-w-4xl">
          <Badge variant="secondary" className="mb-4 sm:mb-6 text-xs sm:text-sm px-3 py-1">
            <Zap className="w-3 h-3 sm:w-4 sm:h-4 mr-1 sm:mr-2" />
            Real-time GitHub Automation
          </Badge>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl xl:text-6xl font-bold mb-4 sm:mb-6 bg-gradient-to-r from-primary to-primary/60 bg-clip-text text-transparent px-2">
            Automate Your GitHub Workflow
          </h1>
          <p className="text-sm sm:text-base lg:text-xl text-muted-foreground mb-6 sm:mb-8 leading-relaxed px-2 sm:px-4">
            Create powerful automation workflows for your GitHub repositories.
            Manage issues, pull requests, releases, and more with our visual workflow builder.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4 px-4">
            <Button
              size="lg"
              onClick={() => navigate('/login')}
              className="w-full sm:w-auto text-sm sm:text-base h-11 sm:h-12"
            >
              <Github className="w-4 h-4 sm:w-5 sm:h-5 mr-2" />
              Get Started with GitHub
              <ArrowRight className="w-4 h-4 sm:w-5 sm:h-5 ml-2" />
            </Button>
            {/* <Button
              variant="outline"
              size="lg"
              className="w-full sm:w-auto text-sm sm:text-base h-11 sm:h-12"
            >
              View Demo
            </Button> */}
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section className="py-12 sm:py-16 lg:py-20 px-3 sm:px-4 bg-muted">
        <div className="container mx-auto max-w-6xl">
          <div className="text-center mb-10 sm:mb-16 px-2">
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold mb-3 sm:mb-4">Powerful Automation Features</h2>
            <p className="text-base sm:text-lg lg:text-xl text-muted-foreground">
              Everything you need to streamline your GitHub workflow
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6 lg:gap-8">
            {features.map((feature, index) => {
              const Icon = feature.icon;
              return (
                <Card key={index} className="h-full bg-card text-card-foreground hover:shadow-lg transition-shadow">
                  <CardHeader className="pb-3 sm:pb-4">
                    <Icon className="w-10 h-10 sm:w-12 sm:h-12 text-primary mb-3 sm:mb-4" />
                    <CardTitle className="text-lg sm:text-xl">{feature.title}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <CardDescription className="text-sm sm:text-base leading-relaxed">
                      {feature.description}
                    </CardDescription>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-12 sm:py-16 lg:py-20 px-3 sm:px-4 bg-background">
        <div className="container mx-auto text-center max-w-2xl">
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold mb-4 sm:mb-6 px-2">Ready to Get Started?</h2>
          <p className="text-sm sm:text-base lg:text-xl text-muted-foreground mb-6 sm:mb-8 px-2 sm:px-4">
            Connect your GitHub account and start automating your workflows in minutes.
          </p>
          <Button
            size="lg"
            onClick={() => navigate('/login')}
            className="w-full sm:w-auto text-sm sm:text-base h-11 sm:h-12 mx-4"
          >
            <Github className="w-4 h-4 sm:w-5 sm:h-5 mr-2" />
            Start Building Workflows
            <ArrowRight className="w-4 h-4 sm:w-5 sm:h-5 ml-2" />
          </Button>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t py-6 sm:py-8 px-3 sm:px-4 bg-card">
        <div className="container mx-auto text-center">
          <p className="text-xs sm:text-sm text-muted-foreground flex items-center justify-center gap-1 flex-wrap">
            <span>Built by</span>
            <a
              href="https://sundaram2021.vercel.app"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-primary hover:underline"
            >
              @sundaram2021
              <ExternalLink className="w-3 h-3 sm:w-4 sm:h-4" />
            </a>
          </p>
        </div>
      </footer>
    </div>
  );
};

export default Index;