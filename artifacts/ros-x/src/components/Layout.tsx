import { Link, useLocation } from "wouter";
import { Activity, LayoutDashboard, Target, BarChart3, Menu, Inbox, Briefcase, FileSearch, Zap } from "lucide-react";
import { useState } from "react";
import { clsx } from "clsx";
import { useGetStats } from "@workspace/api-client-react";

export function Layout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const { data: stats } = useGetStats();
  const stagedCount = stats?.stagedCount ?? 0;

  const navItems = [
    { path: "/", label: "Feed", icon: Activity },
    { path: "/pipeline", label: "Pipeline", icon: LayoutDashboard },
    { path: "/jobs", label: "Jobs", icon: FileSearch },
    { path: "/scout", label: "Scout", icon: Target },
    { path: "/roles", label: "Roles", icon: Briefcase },
    { path: "/inbox", label: "Inbox", icon: Inbox, badge: stagedCount > 0 ? stagedCount : undefined },
    { path: "/opportunities", label: "Opportunities", icon: Zap },
    { path: "/intel", label: "Intel", icon: BarChart3 },
  ];

  return (
    <div className="flex h-screen w-full bg-background overflow-hidden relative">
      {/* Abstract Background Elements */}
      <div className="absolute inset-0 z-0 pointer-events-none opacity-[0.03]">
        <img 
          src={`${import.meta.env.BASE_URL}images/dashboard-bg.png`} 
          alt="Tech background" 
          className="w-full h-full object-cover"
        />
      </div>

      {/* Sidebar - Desktop */}
      <aside className="hidden md:flex flex-col w-64 border-r border-border/50 bg-card/50 backdrop-blur-md z-10">
        <div className="p-6 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center shadow-[0_0_15px_rgba(0,229,255,0.4)]">
            <Target className="w-5 h-5 text-black" />
          </div>
          <span className="font-display font-bold text-xl tracking-wider text-white">ROS <span className="text-primary">X</span></span>
        </div>

        <nav className="flex-1 px-4 space-y-2 mt-4">
          {navItems.map((item) => {
            const isActive = location === item.path || (item.path !== "/" && location.startsWith(item.path));
            const Icon = item.icon;
            
            return (
              <Link 
                key={item.path} 
                href={item.path}
                className={clsx(
                  "flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-300 group relative overflow-hidden",
                  isActive 
                    ? "text-primary bg-primary/10 font-medium" 
                    : "text-muted-foreground hover:text-white hover:bg-secondary/50"
                )}
              >
                {isActive && (
                  <div className="absolute left-0 top-0 bottom-0 w-1 bg-primary rounded-r-full shadow-[0_0_10px_rgba(0,229,255,0.8)]" />
                )}
                <Icon className={clsx("w-5 h-5 transition-transform group-hover:scale-110", isActive && "drop-shadow-[0_0_8px_rgba(0,229,255,0.6)]")} />
                <span className="flex-1">{item.label}</span>
                {'badge' in item && item.badge !== undefined && (
                  <span className="ml-auto px-2 py-0.5 rounded-full bg-warning/20 border border-warning/40 text-warning text-[10px] font-bold font-mono min-w-[20px] text-center">
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-border/50">
          <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-secondary/30 border border-border/30">
            <div className="w-2 h-2 rounded-full bg-success animate-pulse shadow-[0_0_8px_rgba(34,197,94,0.8)]" />
            <span className="text-xs font-mono text-muted-foreground">SYSTEM ONLINE</span>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 z-10">
        {/* Mobile Header */}
        <header className="md:hidden flex items-center justify-between p-4 border-b border-border/50 bg-card/50 backdrop-blur-md">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-md bg-primary flex items-center justify-center">
              <Target className="w-4 h-4 text-black" />
            </div>
            <span className="font-display font-bold text-lg">ROS <span className="text-primary">X</span></span>
          </div>
          <button 
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className="p-2 text-muted-foreground hover:text-white"
          >
            <Menu className="w-6 h-6" />
          </button>
        </header>

        {/* Mobile Menu Dropdown */}
        {isMobileMenuOpen && (
          <div className="md:hidden absolute top-[73px] left-0 right-0 bg-card border-b border-border/50 z-50 p-4 space-y-2 shadow-2xl">
            {navItems.map((item) => {
              const isActive = location === item.path;
              const Icon = item.icon;
              return (
                <Link 
                  key={item.path} 
                  href={item.path}
                  onClick={() => setIsMobileMenuOpen(false)}
                  className={clsx(
                    "flex items-center gap-3 px-4 py-3 rounded-lg",
                    isActive ? "bg-primary/20 text-primary" : "text-muted-foreground"
                  )}
                >
                  <Icon className="w-5 h-5" />
                  <span className="flex-1">{item.label}</span>
                  {'badge' in item && item.badge !== undefined && (
                    <span className="px-2 py-0.5 rounded-full bg-warning/20 text-warning text-[10px] font-bold font-mono">
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        )}

        <main className="flex-1 overflow-y-auto p-4 md:p-8 scroll-smooth">
          {children}
        </main>
      </div>
    </div>
  );
}
