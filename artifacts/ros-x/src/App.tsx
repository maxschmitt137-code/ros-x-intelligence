import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";

// Lazy load pages for better bundle splitting, or direct import if small. Direct is fine here.
import Feed from "@/pages/Feed";
import Pipeline from "@/pages/Pipeline";
import Scout from "@/pages/Scout";
import Intel from "@/pages/Intel";
import Inbox from "@/pages/Inbox";
import Roles from "@/pages/Roles";
import Jobs from "@/pages/Jobs";
import Opportunities from "@/pages/Opportunities";
import CandidateProfile from "@/pages/CandidateProfile";
import Knowledge from "@/pages/Knowledge";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function Router() {
  return (
    <Switch>
      <Route path="/" component={Feed} />
      <Route path="/pipeline" component={Pipeline} />
      <Route path="/jobs" component={Jobs} />
      <Route path="/opportunities" component={Opportunities} />
      <Route path="/inbox" component={Inbox} />
      <Route path="/scout" component={Scout} />
      <Route path="/intel" component={Intel} />
      <Route path="/roles" component={Roles} />
      <Route path="/opportunities" component={Opportunities} />
      <Route path="/knowledge" component={Knowledge} />
      <Route path="/candidates/:id" component={CandidateProfile} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
