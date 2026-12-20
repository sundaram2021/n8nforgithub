import { SavedWorkflows } from "@/components/SavedWorkflows";
import { Header } from "@/components/Header";
import { GitHubAccess } from "@/components/GitHubAccess";
import { useNavigate } from "react-router-dom";
import { useSupabaseAuth } from "@/hooks/use-supabase-auth";

export default function Dashboard() {
  const navigate = useNavigate();
  const { user } = useSupabaseAuth();
  return (
    <div className="min-h-screen bg-background dark">
      <Header />
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold">Workflows</h1>
          {user && <GitHubAccess userId={user.id} label="Create Workflow" onContinue={() => navigate("/repositories")} />}
        </div>
        {user && <SavedWorkflows userId={user.id} />}
      </main>
    </div>
  );
}
