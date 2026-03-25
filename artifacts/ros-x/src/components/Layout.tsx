import { Link, useLocation } from "wouter";
import { Activity, LayoutDashboard, Target, BarChart3, Inbox, Briefcase, FileSearch, Zap, Brain } from "lucide-react";
import { clsx } from "clsx";
import { useGetStats } from "@workspace/api-client-react";

export function Layout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const { data: stats } = useGetStats();
  const stagedCount = stats?.stagedCount ?? 0;

  const navItems = [
    { path: "/", label: "Feed", icon: Activity },
    { path: "/opportunities", label: "Opps", icon: Zap },
    { path: "/pipeline", label: "Pipeline", icon: LayoutDashboard },
    { path: "/jobs", label: "Jobs", icon: FileSearch },
    { path: "/scout", label: "Scout", icon: Target },
    { path: "/roles", label: "Roles", icon: Briefcase },
    { path: "/inbox", label: "Inbox", icon: Inbox, badge: stagedCount > 0 ? stagedCount : undefined },
    { path: "/intel", label: "Intel", icon: BarChart3 },
    { path: "/knowledge", label: "Knowledge", icon: Brain },
  ];

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden relative" style={{ backgroundColor: "var(--ros-bg)" }}>
      {/* Ambient background glow */}
      <div className="absolute inset-0 z-0 pointer-events-none">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[300px] rounded-full blur-[120px] opacity-10"
          style={{ background: "radial-gradient(ellipse, var(--ros-bl) 0%, transparent 70%)" }} />
        <div className="absolute bottom-0 right-0 w-[400px] h-[200px] rounded-full blur-[100px] opacity-5"
          style={{ background: "radial-gradient(ellipse, var(--ros-cy) 0%, transparent 70%)" }} />
      </div>

      {/* Sidebar — Desktop only */}
      <aside className="hidden md:flex flex-col w-60 border-r z-10 shrink-0"
        style={{ backgroundColor: "var(--ros-s1)", borderColor: "rgba(61,92,255,.15)" }}>
        {/* Logo */}
        <div className="px-6 py-5 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg flex items-center justify-center shadow-[0_0_16px_rgba(100,128,255,.5)]"
            style={{ background: "var(--ros-bl)" }}>
            <Target className="w-4.5 h-4.5 text-white" />
          </div>
          <span className="font-display font-bold text-xl text-white">
            ROS <span style={{ color: "var(--ros-bl2)" }}>X</span>
          </span>
        </div>

        <nav className="flex-1 px-3 space-y-0.5 mt-2 overflow-y-auto">
          {navItems.map((item) => {
            const isActive = location === item.path || (item.path !== "/" && location.startsWith(item.path));
            const Icon = item.icon;
            return (
              <Link
                key={item.path}
                href={item.path}
                className={clsx(
                  "flex items-center gap-3 px-4 py-2.5 rounded-xl transition-all duration-200 group relative",
                  isActive
                    ? "font-medium"
                    : "text-muted-foreground hover:text-white"
                )}
                style={isActive ? {
                  backgroundColor: "rgba(61,92,255,.15)",
                  color: "var(--ros-bl2)",
                } : {}}
              >
                {isActive && (
                  <div className="absolute left-0 top-2 bottom-2 w-0.5 rounded-r-full"
                    style={{ backgroundColor: "var(--ros-bl2)", boxShadow: "0 0 10px var(--ros-bl2)" }} />
                )}
                <Icon className="w-4.5 h-4.5 shrink-0 transition-transform group-hover:scale-110" />
                <span className="text-sm">{item.label}</span>
                {'badge' in item && item.badge !== undefined && (
                  <span className="ml-auto px-1.5 py-0.5 rounded-full text-[10px] font-bold font-mono min-w-[18px] text-center"
                    style={{ backgroundColor: "rgba(232,192,48,.2)", border: "1px solid rgba(232,192,48,.4)", color: "var(--ros-ye)" }}>
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t" style={{ borderColor: "rgba(61,92,255,.1)" }}>
          <div className="flex items-center gap-3 px-4 py-3 rounded-xl"
            style={{ backgroundColor: "rgba(8,9,26,.6)", border: "1px solid rgba(61,92,255,.12)" }}>
            <div className="w-2 h-2 rounded-full animate-pulse"
              style={{ backgroundColor: "var(--ros-gn)", boxShadow: "0 0 8px var(--ros-gn)" }} />
            <span className="text-[10px] font-mono text-muted-foreground tracking-widest uppercase">System Online</span>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 z-10">
        {/* Mobile Header */}
        <header className="md:hidden flex items-center justify-between px-4 py-3 border-b"
          style={{ backgroundColor: "var(--ros-s1)", borderColor: "rgba(61,92,255,.15)" }}>
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-md flex items-center justify-center"
              style={{ background: "var(--ros-bl)" }}>
              <Target className="w-4 h-4 text-white" />
            </div>
            <span className="font-display font-bold text-base text-white">
              ROS <span style={{ color: "var(--ros-bl2)" }}>X</span>
            </span>
          </div>
          {stagedCount > 0 && (
            <span className="text-[10px] font-bold font-mono px-2 py-0.5 rounded-full"
              style={{ backgroundColor: "rgba(232,192,48,.2)", color: "var(--ros-ye)", border: "1px solid rgba(232,192,48,.4)" }}>
              {stagedCount} staged
            </span>
          )}
        </header>

        {/* Scrollable page content */}
        <main className="flex-1 overflow-y-auto p-4 md:p-8 pb-20 md:pb-8 scroll-smooth">
          {children}
        </main>

        {/* Mobile Bottom Nav */}
        <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 flex items-center justify-around border-t mobile-bottom-safe"
          style={{ backgroundColor: "var(--ros-s1)", borderColor: "rgba(61,92,255,.2)", paddingBottom: "env(safe-area-inset-bottom, 8px)" }}>
          {navItems.map((item) => {
            const isActive = location === item.path || (item.path !== "/" && location.startsWith(item.path));
            const Icon = item.icon;
            return (
              <Link
                key={item.path}
                href={item.path}
                className="flex flex-col items-center gap-0.5 flex-1 py-2 relative transition-all duration-150"
                style={{ color: isActive ? "var(--ros-bl2)" : "rgba(255,255,255,.35)" }}
              >
                {isActive && (
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-b-full"
                    style={{ backgroundColor: "var(--ros-bl2)", boxShadow: "0 0 8px var(--ros-bl2)" }} />
                )}
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {'badge' in item && item.badge !== undefined && (
                    <span className="absolute -top-1 -right-1.5 w-3.5 h-3.5 rounded-full flex items-center justify-center text-[8px] font-bold"
                      style={{ backgroundColor: "var(--ros-ye)", color: "#000" }}>
                      {item.badge}
                    </span>
                  )}
                </div>
                <span className="text-[9px] font-mono">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
