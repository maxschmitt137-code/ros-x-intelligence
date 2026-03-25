import { useState } from "react";
import { Layout } from "@/components/Layout";
import { CandidateCard } from "@/components/CandidateCard";
import { OutcomeModal } from "@/components/OutcomeModal";
import { MessageModal } from "@/components/MessageModal";
import { DailyBrief } from "@/components/DailyBrief";
import { useListCandidates, useListRoleTemplates, type Candidate } from "@workspace/api-client-react";
import { RefreshCw, Search, Filter, Target } from "lucide-react";

export default function Feed() {
  const { data: candidates, isLoading, isError, isFetching } = useListCandidates({ tab: 'feed' });
  const { data: roleTemplates } = useListRoleTemplates();
  const [selectedCandidate, setSelectedCandidate] = useState<Candidate | null>(null);
  const [messageCandidate, setMessageCandidate] = useState<Candidate | null>(null);
  const [search, setSearch] = useState("");

  const filtered = search.trim()
    ? (candidates ?? []).filter(c =>
        (c.fullName ?? c.username).toLowerCase().includes(search.toLowerCase()) ||
        c.location?.toLowerCase().includes(search.toLowerCase()) ||
        c.role?.toLowerCase().includes(search.toLowerCase()) ||
        c.stack?.some(s => s.toLowerCase().includes(search.toLowerCase()))
      )
    : (candidates ?? []);

  return (
    <Layout>
      <div className="max-w-5xl mx-auto space-y-6 pb-20">
        
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
          <div>
            <h1 className="text-3xl font-display font-bold text-white mb-2 flex items-center gap-3">
              Intelligence Feed
              {isFetching && <RefreshCw className="w-5 h-5 text-primary animate-spin" />}
            </h1>
            <p className="text-muted-foreground">Ranked by Priority Score · qualification, activation, and contactability · click Write Message for AI outreach.</p>
          </div>
          
          <div className="flex gap-3">
            <div className="relative group">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground group-focus-within:text-primary transition-colors" />
              <input 
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search targets…" 
                className="pl-9 pr-4 py-2 bg-card/50 border border-border/50 rounded-xl text-sm focus:outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/50 transition-all w-full md:w-64"
              />
            </div>
            <button className="p-2 rounded-xl bg-secondary/50 border border-border/50 hover:bg-secondary transition-colors text-muted-foreground hover:text-white">
              <Filter className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Daily Brief — shown when not searching */}
        {!search && !isLoading && candidates && candidates.length > 0 && (
          <DailyBrief
            candidates={candidates}
            onGenerateMessage={setMessageCandidate}
            onLogOutcome={setSelectedCandidate}
          />
        )}

        {isLoading ? (
          <div className="flex flex-col gap-4">
            {[1, 2, 3].map(i => (
              <div key={i} className="h-48 rounded-2xl bg-card/40 border border-border/20 animate-pulse" />
            ))}
          </div>
        ) : isError ? (
          <div className="p-8 text-center bg-destructive/10 border border-destructive/20 rounded-2xl text-destructive">
            Failed to load intelligence feed. Please try again.
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center bg-card/30 border border-border/30 rounded-2xl border-dashed">
            <Target className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-50" />
            <h3 className="text-lg font-medium text-white mb-1">{search ? "No matches" : "No targets found"}</h3>
            <p className="text-muted-foreground">{search ? "Try a different search term." : "Add candidates in the Scout tab."}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            {filtered.map((candidate, idx) => (
              <div key={candidate.id} className="animate-slide-up" style={{ animationDelay: `${idx * 0.05}s`, opacity: 0, animationFillMode: 'forwards' }}>
                <CandidateCard 
                  candidate={candidate} 
                  index={idx}
                  onLogOutcome={setSelectedCandidate}
                  onGenerateMessage={setMessageCandidate}
                  templateName={candidate.importedWithRoleTemplateId ? (roleTemplates?.find(t => t.id === candidate.importedWithRoleTemplateId)?.name ?? null) : null}
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {selectedCandidate && (
        <OutcomeModal 
          candidateId={selectedCandidate.id}
          candidateName={selectedCandidate.fullName || selectedCandidate.username}
          querySource={selectedCandidate.importedFromQuery}
          roleTemplateId={selectedCandidate.importedWithRoleTemplateId}
          hookUsed={selectedCandidate.hookType}
          channel={selectedCandidate.bestChannel}
          onClose={() => setSelectedCandidate(null)}
        />
      )}

      {messageCandidate && (
        <MessageModal
          candidate={messageCandidate}
          onClose={() => setMessageCandidate(null)}
        />
      )}
    </Layout>
  );
}
