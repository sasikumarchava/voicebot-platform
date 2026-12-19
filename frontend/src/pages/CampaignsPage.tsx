import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Play, Pause, RotateCcw, Trash2, Users, Bot, ChevronRight } from "lucide-react";
import toast from "react-hot-toast";
import { campaignsApi, botsApi } from "../api/client";
import type { Campaign, BotConfig } from "../types";

const STATUS_COLORS: Record<string, string> = {
  draft: "bg-gray-100 text-gray-700",
  running: "bg-green-100 text-green-700",
  paused: "bg-yellow-100 text-yellow-700",
  completed: "bg-blue-100 text-blue-700",
};

export default function CampaignsPage() {
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ name: "", description: "", bot_id: "" });

  const { data: campaigns = [], isLoading } = useQuery<Campaign[]>({
    queryKey: ["campaigns"],
    queryFn: campaignsApi.list,
    refetchInterval: 4000, // poll while campaigns might be running
  });

  const { data: bots = [] } = useQuery<BotConfig[]>({
    queryKey: ["bots"],
    queryFn: botsApi.list,
  });

  const createMutation = useMutation({
    mutationFn: () => campaignsApi.create(form),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["campaigns"] });
      toast.success("Campaign created!");
      setShowCreate(false);
      setForm({ name: "", description: "", bot_id: "" });
    },
    onError: () => toast.error("Failed to create campaign"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => campaignsApi.delete(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["campaigns"] }); toast.success("Deleted"); },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "Failed to delete"),
  });

  const runMutation = useMutation({
    mutationFn: (id: string) => campaignsApi.run(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["campaigns"] }); toast.success("Campaign started!"); },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "Failed to start"),
  });

  const pauseMutation = useMutation({
    mutationFn: (id: string) => campaignsApi.pause(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["campaigns"] }); toast.success("Pausing after current call..."); },
  });

  const resetMutation = useMutation({
    mutationFn: (id: string) => campaignsApi.reset(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["campaigns"] }); toast.success("Reset to pending"); },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "Failed to reset"),
  });

  const stats = (c: Campaign) => {
    const total = c.contacts.length;
    const done = c.contacts.filter((x) => x.status === "completed").length;
    const failed = c.contacts.filter((x) => x.status === "failed").length;
    const pending = c.contacts.filter((x) => x.status === "pending").length;
    return { total, done, failed, pending };
  };

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Campaigns</h1>
          <p className="text-sm text-gray-500">Bulk outbound calling — assign contacts to a bot and run</p>
        </div>
        <button onClick={() => setShowCreate(true)} className="btn-primary flex items-center gap-2 px-4">
          <Plus className="w-4 h-4" /> New Campaign
        </button>
      </div>

      {/* Create modal */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl p-6 w-full max-w-md shadow-xl">
            <h2 className="text-lg font-bold text-gray-900 mb-4">New Campaign</h2>
            <div className="space-y-3">
              <div className="form-group">
                <label className="label">Campaign Name *</label>
                <input className="input" placeholder="e.g. College Outreach Dec 2026"
                  value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="label">Description</label>
                <input className="input" placeholder="Optional notes"
                  value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="label">Bot (Agent) *</label>
                <select className="select" value={form.bot_id}
                  onChange={(e) => setForm((f) => ({ ...f, bot_id: e.target.value }))}>
                  <option value="">Select a bot...</option>
                  {bots.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.execution_mode === "bolna_agent" ? "Bolna" : "Pipecat"})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex gap-2 mt-5">
              <button onClick={() => setShowCreate(false)} className="btn-secondary flex-1">Cancel</button>
              <button
                onClick={() => createMutation.mutate()}
                disabled={!form.name || !form.bot_id || createMutation.isPending}
                className="btn-primary flex-1"
              >
                {createMutation.isPending ? "Creating..." : "Create"}
              </button>
            </div>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="text-center py-16 text-gray-400">Loading...</div>
      ) : campaigns.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <Users className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p className="font-medium">No campaigns yet</p>
          <p className="text-sm">Create a campaign and add contacts to start bulk calling</p>
        </div>
      ) : (
        <div className="space-y-3">
          {campaigns.map((c) => {
            const { total, done, failed, pending } = stats(c);
            const pct = total > 0 ? Math.round((done / total) * 100) : 0;
            return (
              <div key={c.id} className="card hover:shadow-md transition-shadow">
                <div className="flex items-start gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <Link to={`/campaigns/${c.id}`} className="font-semibold text-gray-900 hover:text-brand-600 truncate">
                        {c.name}
                      </Link>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLORS[c.status]}`}>
                        {c.is_running ? "running..." : c.status}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-gray-500 mb-2">
                      <span className="flex items-center gap-1"><Bot className="w-3 h-3" />{c.bot_name}</span>
                      <span className="flex items-center gap-1"><Users className="w-3 h-3" />{total} contacts</span>
                      {total > 0 && <span className="text-green-600">{done} done</span>}
                      {failed > 0 && <span className="text-red-500">{failed} failed</span>}
                      {pending > 0 && <span className="text-gray-400">{pending} pending</span>}
                    </div>
                    {total > 0 && (
                      <div className="w-full bg-gray-200 rounded-full h-1.5">
                        <div className="bg-green-500 h-1.5 rounded-full transition-all" style={{ width: `${pct}%` }} />
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {c.is_running ? (
                      <button onClick={() => pauseMutation.mutate(c.id)}
                        className="p-2 text-yellow-600 hover:bg-yellow-50 rounded-lg" title="Pause">
                        <Pause className="w-4 h-4" />
                      </button>
                    ) : (
                      <button onClick={() => runMutation.mutate(c.id)}
                        disabled={pending === 0}
                        className="p-2 text-green-600 hover:bg-green-50 rounded-lg disabled:opacity-30" title="Run">
                        <Play className="w-4 h-4" />
                      </button>
                    )}
                    <button onClick={() => { if (window.confirm("Reset all contacts to pending?")) resetMutation.mutate(c.id); }}
                      disabled={c.is_running} className="p-2 text-gray-500 hover:bg-gray-100 rounded-lg disabled:opacity-30" title="Reset">
                      <RotateCcw className="w-4 h-4" />
                    </button>
                    <button onClick={() => { if (window.confirm("Delete this campaign?")) deleteMutation.mutate(c.id); }}
                      disabled={c.is_running} className="p-2 text-red-500 hover:bg-red-50 rounded-lg disabled:opacity-30" title="Delete">
                      <Trash2 className="w-4 h-4" />
                    </button>
                    <Link to={`/campaigns/${c.id}`} className="p-2 text-gray-400 hover:bg-gray-100 rounded-lg">
                      <ChevronRight className="w-4 h-4" />
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
