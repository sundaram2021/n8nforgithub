import { lazy, Suspense } from 'react';
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Index from "./pages/Index";
import NotFound from "./pages/NotFound";
import { Provider } from 'react-redux';
import store from './redux/store'; // Your Redux store
import BreakingNewsTicker from "./components/StickyHeader";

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
              <Route path="/" element={
                <>
                  <BreakingNewsTicker
                    url="https://www.skspace.xyz"
                    text="The creator of this project is actively seeking job opportunities. If you’re hiring or can kindly refer me, I’d be truly grateful. — click here to view the portfolio and connect!"
                    speedMs={16000}
                    fixed={true}
                  />
                  <Index />
                </>
              } />
              <Route path="/demo" element={<Demo />} />
              <Route path="/login" element={<Login />} />
              <Route path="/dashboard/" element={<Dashboard />} />
              <Route path="/repositories" element={<RepositorySelect />} />
              <Route path="/workflow/new" element={<WorkflowPage />} />
              <Route path="/workflow/:owner/:reponame" element={<WorkflowPage />} />
              <Route path="/workflow/:owner/:reponame/:workflowId" element={<WorkflowPage />} />
              {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </TooltipProvider>
    </Provider>
  </QueryClientProvider>
);

export default App;
