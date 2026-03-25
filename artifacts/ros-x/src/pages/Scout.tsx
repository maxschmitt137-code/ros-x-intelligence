import { Layout } from "@/components/Layout";
import { useCreateCandidate } from "@workspace/api-client-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Target, Save, AlertCircle } from "lucide-react";
import { clsx } from "clsx";

// Types derived from schema
const candidateTypes = ["Active Hunter", "Dark Talent", "Passive Builder", "Freelance Contractor", "Upskilling Switcher", "Prestige Seeker", "Security First"] as const;
const candidateStates = ["STABLE", "OPENING", "SWITCHING", "URGENT"] as const;

const formSchema = z.object({
  username: z.string().min(2, "Username is required"),
  fullName: z.string().optional(),
  location: z.string().optional(),
  profileUrl: z.string().url().optional().or(z.literal("")),
  role: z.string().optional(),
  stack: z.string().transform(s => s.split(',').map(i => i.trim()).filter(Boolean)),
  candidateType: z.enum(candidateTypes),
  state: z.enum(candidateStates),
  alphaScore: z.coerce.number().min(0).max(1),
  switchProbability: z.coerce.number().min(0).max(1),
  contactability: z.coerce.number().min(0).max(1),
  hookType: z.string().optional(),
  bestChannel: z.string().optional(),
  notes: z.string().optional(),
});

type FormValues = z.input<typeof formSchema>;

export default function Scout() {
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const createMutation = useCreateCandidate();

  const { register, handleSubmit, formState: { errors, isSubmitting }, watch } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      candidateType: "Dark Talent",
      state: "STABLE",
      alphaScore: 0.5,
      switchProbability: 0.2,
      contactability: 0.5,
      stack: ""
    }
  });

  const onSubmit = (data: any) => {
    createMutation.mutate({ data }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["/api/candidates"] });
        queryClient.invalidateQueries({ queryKey: ["/api/intel/stats"] });
        setLocation("/");
      }
    });
  };

  const InputLabel = ({ label, required }: { label: string, required?: boolean }) => (
    <label className="block text-xs font-mono font-medium text-muted-foreground mb-1.5 uppercase tracking-wider">
      {label} {required && <span className="text-primary">*</span>}
    </label>
  );

  const inputClass = "w-full bg-secondary/30 border border-border/60 rounded-xl px-4 py-2.5 text-white placeholder:text-muted-foreground/50 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/50 transition-all";

  return (
    <Layout>
      <div className="max-w-4xl mx-auto pb-12">
        <div className="mb-8">
          <h1 className="text-3xl font-display font-bold text-white mb-2 flex items-center gap-3">
            Scout Target
          </h1>
          <p className="text-muted-foreground">Inject a new candidate profile into the scoring engine.</p>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-8 animate-fade-in">
          
          {/* Identity Block */}
          <div className="glass-panel p-6 rounded-2xl space-y-6 relative overflow-hidden">
            <div className="absolute top-0 left-0 w-1 h-full bg-blue-500 shadow-[0_0_10px_rgba(59,130,246,0.8)]" />
            <h3 className="text-lg font-display font-semibold text-white flex items-center gap-2">
              <Target className="w-5 h-5 text-blue-500" /> Identity Matrix
            </h3>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <InputLabel label="Username" required />
                <input {...register("username")} className={inputClass} placeholder="jdoe_dev" />
                {errors.username && <p className="text-destructive text-xs mt-1">{errors.username.message}</p>}
              </div>
              <div>
                <InputLabel label="Full Name" />
                <input {...register("fullName")} className={inputClass} placeholder="Jane Doe" />
              </div>
              <div>
                <InputLabel label="Role" />
                <input {...register("role")} className={inputClass} placeholder="Senior Backend Engineer" />
              </div>
              <div>
                <InputLabel label="Location" />
                <input {...register("location")} className={inputClass} placeholder="Berlin, DE (Remote)" />
              </div>
              <div className="md:col-span-2">
                <InputLabel label="Profile URL" />
                <input {...register("profileUrl")} className={inputClass} placeholder="https://github.com/..." />
              </div>
            </div>
          </div>

          {/* Intelligence Block */}
          <div className="glass-panel p-6 rounded-2xl space-y-6 relative overflow-hidden">
            <div className="absolute top-0 left-0 w-1 h-full bg-primary shadow-[0_0_10px_rgba(0,229,255,0.8)]" />
            <h3 className="text-lg font-display font-semibold text-white flex items-center gap-2">
              <Target className="w-5 h-5 text-primary" /> Market Variables
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="md:col-span-2">
                <InputLabel label="Tech Stack (comma separated)" />
                <input {...register("stack")} className={inputClass} placeholder="React, Rust, PostgreSQL" />
              </div>
              
              <div>
                <InputLabel label="Archetype" />
                <select {...register("candidateType")} className={clsx(inputClass, "appearance-none")}>
                  {candidateTypes.map(t => <option key={t} value={t} className="bg-card text-white">{t}</option>)}
                </select>
              </div>

              <div>
                <InputLabel label="Market State" />
                <select {...register("state")} className={clsx(inputClass, "appearance-none")}>
                  {candidateStates.map(t => <option key={t} value={t} className="bg-card text-white">{t}</option>)}
                </select>
              </div>
            </div>

            {/* Sliders */}
            <div className="space-y-6 pt-4 border-t border-border/40">
              {[
                { name: "alphaScore", label: "Alpha Quality Score", color: "accent-blue-500" },
                { name: "switchProbability", label: "Switch Probability", color: "accent-warning" },
                { name: "contactability", label: "Contactability", color: "accent-success" }
              ].map(slider => (
                <div key={slider.name}>
                  <div className="flex justify-between items-center mb-2">
                    <InputLabel label={slider.label} />
                    <span className="font-mono text-sm text-white">
                      {(watch(slider.name as keyof FormValues) as number * 100 || 0).toFixed(0)}%
                    </span>
                  </div>
                  <input 
                    type="range" 
                    min="0" max="1" step="0.05"
                    {...register(slider.name as any)}
                    className={clsx("w-full h-2 rounded-lg appearance-none cursor-pointer bg-secondary", slider.color)}
                    style={{ WebkitAppearance: 'none' }}
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Execution Block */}
          <div className="glass-panel p-6 rounded-2xl space-y-6 relative overflow-hidden">
             <div className="absolute top-0 left-0 w-1 h-full bg-purple-500 shadow-[0_0_10px_rgba(168,85,247,0.8)]" />
             <h3 className="text-lg font-display font-semibold text-white flex items-center gap-2">
              <Target className="w-5 h-5 text-purple-500" /> Execution Vector
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <InputLabel label="Best Channel" />
                <input {...register("bestChannel")} className={inputClass} placeholder="Twitter DM" />
              </div>
              <div>
                <InputLabel label="Hook Type" />
                <input {...register("hookType")} className={inputClass} placeholder="Hard Tech Challenge" />
              </div>
              <div className="md:col-span-2">
                <InputLabel label="Recon Notes" />
                <textarea {...register("notes")} rows={4} className={clsx(inputClass, "resize-none")} placeholder="Dislikes rigid agile, prefers async..." />
              </div>
            </div>
          </div>

          {/* Submit */}
          <div className="flex items-center gap-4 pt-4">
            <button 
              type="submit" 
              disabled={isSubmitting || createMutation.isPending}
              className="px-8 py-3.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-lg shadow-[0_0_20px_rgba(0,229,255,0.3)] hover:shadow-[0_0_30px_rgba(0,229,255,0.5)] transition-all flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting || createMutation.isPending ? <Activity className="animate-spin w-5 h-5" /> : <Save className="w-5 h-5" />}
              Inject Profile
            </button>
            
            {createMutation.isError && (
              <div className="flex items-center gap-2 text-destructive text-sm font-medium">
                <AlertCircle className="w-4 h-4" /> Entry rejected by system. Check fields.
              </div>
            )}
          </div>

        </form>
      </div>
    </Layout>
  );
}
