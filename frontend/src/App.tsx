import { lazy, Suspense } from 'react';
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Link } from "react-router-dom";
import Index from "./pages/Index";
import NotFound from "./pages/NotFound";
import { Provider } from 'react-redux';
import store from './redux/store';
import { editorConfigured } from './lib/settings';

const RequireSession = lazy(() => import('./components/RequireSession'));

function EditorSetup() {
  return (
    <main className="dark min-h-screen grid place-items-center bg-background text-foreground p-6">
      <section className="max-w-md space-y-4">
        <h1 className="text-2xl font-semibold">This deployment runs the demo</h1>
        <p>The editor needs Supabase sign-in and an API server. You can still try a sample workflow without credentials.</p>
        <div className="flex flex-wrap gap-4 text-primary underline">
          <Link to="/demo">Open the demo</Link>
          <a href="https://github.com/sundaram2021/n8nforgithub/tree/main/frontend">Set up an editor</a>
        </div>
      </section>
    </main>
  );
}

const Demo = lazy(() => import('./pages/Demo'));
const WorkflowPage = lazy(() => import("./pages/WorkflowPage"));
const RepositorySelect = lazy(() => import("./pages/RepositorySelect"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Login = lazy(() => import("./pages/Login"));
const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <Provider store={store}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <Suspense fallback={<main role="status" className="p-6">Loading…</main>}>
            <Routes>
              <Route path="/" element={<Index />} />
              <Route path="/demo" element={<Demo />} />
              <Route path="/login" element={editorConfigured ? <Login /> : <EditorSetup />} />
              <Route element={editorConfigured ? <RequireSession /> : <EditorSetup />}>
                <Route path="/dashboard/" element={<Dashboard />} />
                <Route path="/repositories" element={<RepositorySelect />} />
                <Route path="/workflow/new" element={<RepositorySelect />} />
                <Route path="/workflow/:owner/:reponame" element={<WorkflowPage />} />
                <Route path="/workflow/:owner/:reponame/:workflowId" element={<WorkflowPage />} />
              </Route>
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </TooltipProvider>
    </Provider>
  </QueryClientProvider>
);

export default App;
