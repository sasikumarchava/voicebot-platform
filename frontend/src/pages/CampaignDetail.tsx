import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Play, Pause, RotateCcw, Trash2, Plus, X, Phone, CheckCircle, XCircle, Clock, Loader } from "lucide-react";
import toast from "react-hot-toast";
import { campaignsApi } from "../api/client";
import type { Campaign, CampaignContact } from "../types";

const CONTACT_ICONS: Record<string, React.ReactNode> = {
  pending: <Clock className="w-4 h-4 text-gray-400" />,
  calling: <Loader className="w-4 h-4 text-blue-500 animate-spin" />,
  completed: <CheckCircle className="w-4 h-4 text-green-500" />,
  failed: <XCircle className="w-4 h-4 text-red-500" />,
};

export default function CampaignDetail() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const [bulkText, setBulkText] = useState("");
  const [showAdd, setShowAdd] = useState(false);

  const { data: campaign, isLoading } = useQuery<Campaign>({
    queryKey: ["campaigns", id],
    queryFn: () => campaignsApi.get(id!),
    refetchInterval: (q) => (q.state.data?.is_running ? 3000 : false),
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ["campaigns", id] });

  const runMutation = useMutation({
    mutationFn: () => campaignsApi.run(id!),
    onSuccess: () => { invalidate(); toast.success("Campaign running!"); },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "Failed to start"),
  });

  const pauseMutation = useMutation({
    mutationFn: () => campaignsApi.pause(id!),
    onSuccess: () => { invalidate(); toast.success("Pausing..."); },
  });

  const resetMutation = useMutation({
    mutationFn: () => campaignsApi.reset(id!),
    onSuccess: () => { invalidate(); toast.success("All contacts reset to pending"); },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "Cannot reset"),
  });

  const clearMutation = useMutation({
    mutationFn: () => campaignsApi.clearContacts(id!),
    onSuccess: () => { invalidate(); toast.success("Contacts cleared"); },
  });

  const addMutation = useMutation({
    mutationFn: (contacts: { phone: string; name: string }[]) =>
      campaignsApi.addContacts(id!, contacts),
    onSuccess: (data) => {
      invalidate();
      toast.success(`${data.added} contact(s) added`);
      setBulkText("");
      setShowAdd(false);
    },
    onError: (e: any) => toast.error(e?.response?.data?.detail || "Failed to add"),
  });

  const parseBulkText = () => {
    // Each line: "phone" or "name,phone" or "phone,name"
    const lines = bulkText.split("\n").map((l) => l.trim()).filter(Boolean);
    return lines.map((line) => {
      const parts = line.split(",").map((p) => p.trim());
      if (parts.length === 1) return { phone: parts[0], name: "" };
      // detect which part is phone (starts with + or digit)
      const isPhone = (s: string) => /^[\+\d]/.test(s);
      if (isPhone(parts[0])) return { phone: parts[0], name: parts[1] || "" };
      return { phone: parts[1] || "", name: parts[0] };
    }).filter((c) => c.phone);
  };

  if (isLoading) return <div className="p-8 text-gray-400">Loading...</div>;
  if (!campaign) return <div className="p-8 text-gray-400">Campaign not found</div>;

  const contacts = campaign.contacts;
  const total = contacts.length;
  const done = contacts.filter((c) => c.status === "completed").length;
  const failed = contacts.filter((c) => c.status === "failed").length;
  const pending = contacts.filter((c) => c.status === "pending").length;
  const calling = contacts.filter((c) => c.status === "calling").length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  const STATUS_COLOR: Record<string, string> = {
    draft: "bg-gray-100 text-gray-700",
    running: "bg-green-100 text-green-700",
    paused: "bg-yellow-100 text-yellow-700",
    completed: "bg-blue-100 text-blue-700",
  };

  return (
    <div className="p-8 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-4 mb-6">
        <Link to="/campaigns" className="p-2 hover:bg-gray-100 rounded-lg">
          <ArrowLeft className="w-5 h-5 text-gray-600" />
        </Link>
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-gray-900">{campaign.name}</h1>
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLOR[campaign.status]}`}>
              {campaign.is_running ? "running..." : campaign.status}
            </span>
          </div>
          <p className="text-sm text-gray-500">Bot: {campaign.bot_name}</p>
        </div>
        <div className="flex items-center gap-2">
          {campaign.is_running ? (
            <button onClick={() => pauseMutation.mutate()}
              className="flex items-center gap-2 px-4 py-2 bg-yellow-500 text-white text-sm font-medium rounded-lg hover:bg-yellow-600">
              <Pause className="w-4 h-4" /> Pause
            </button>
          ) : (
            <button onClick={() => runMutation.mutate()}
              disabled={pending === 0}
              className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white text-sm font-medium rounded-lg hover:bg-green-700 disabled:opacity-40">
              <Play className="w-4 h-4" /> {campaign.status === "paused" ? "Resume" : "Run Campaign"}
            </button>
          )}
          <button onClick={() => { if (window.confirm("Reset all contacts?")) resetMutation.mutate(); }}
            disabled={campaign.is_running}
            className="p-2 text-gray-500 hover:bg-gray-100 rounded-lg disabled:opacity-30" title="Reset all to pending">
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-4 gap-3 mb-6">
        {[
          { label: "Total", value: total, color: "text-gray-900" },
          { label: "Completed", value: done, color: "text-green-600" },
          { label: "Failed", value: failed, color: "text-red-500" },
          { label: "Pending", value: pending + calling, color: "text-gray-500" },
        ].map(({ label, value, color }) => (
          <div key={label} className="card text-center py-4">
            <p className={`text-2xl font-bold ${color}`}>{value}</p>
            <p className="text-xs text-gray-500 mt-0.5">{label}</p>
          </div>
        ))}
      </div>

      {/* Progress bar */}
      {total > 0 && (
        <div className="card mb-6">
          <div className="flex justify-between text-sm mb-2">
            <span className="text-gray-600 font-medium">Progress</span>
            <span className="text-gray-900 font-bold">{pct}% ({done}/{total})</span>
          </div>
          <div className="w-full bg-gray-200 rounded-full h-3">
            <div className="bg-green-500 h-3 rounded-full transition-all duration-500" style={{ width: `${pct}%` }} />
          </div>
          {failed > 0 && (
            <div className="w-full bg-gray-200 rounded-full h-1 mt-1">
              <div className="bg-red-400 h-1 rounded-full" style={{ width: `${Math.round((failed / total) * 100)}%` }} />
            </div>
          )}
        </div>
      )}

      {/* Contacts section */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-semibold text-gray-900">Contacts ({total})</h2>
          <div className="flex items-center gap-2">
            {total > 0 && !campaign.is_running && (
              <button onClick={() => { if (window.confirm("Remove all contacts?")) clearMutation.mutate(); }}
                className="flex items-center gap-1.5 text-xs text-red-500 hover:text-red-700 px-2 py-1 rounded">
                <Trash2 className="w-3 h-3" /> Clear all
              </button>
            )}
            {!campaign.is_running && (
              <button onClick={() => setShowAdd(true)}
                className="flex items-center gap-1.5 text-xs bg-brand-600 text-white px-3 py-1.5 rounded-lg hover:bg-brand-700">
                <Plus className="w-3 h-3" /> Add Contacts
              </button>
            )}
          </div>
        </div>

        {/* Add contacts panel */}
        {showAdd && (
          <div className="border border-gray-200 rounded-xl p-4 mb-4 bg-gray-50">
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-medium text-gray-700">Paste contacts (one per line)</p>
              <button onClick={() => setShowAdd(false)}><X className="w-4 h-4 text-gray-400" /></button>
            </div>
            <p className="text-xs text-gray-500 mb-2">
              Formats accepted: <code className="bg-gray-100 px-1 rounded">+919876543210</code> or <code className="bg-gray-100 px-1 rounded">John,+919876543210</code>
            </p>
            <textarea
              className="textarea font-mono text-sm mb-3"
              rows={6}
              placeholder={"+919876543210\nJohn Doe,+918765432109\n+917654321098"}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
            />
            <div className="flex gap-2">
              <button onClick={() => setShowAdd(false)} className="btn-secondary text-sm flex-1">Cancel</button>
              <button
                onClick={() => addMutation.mutate(parseBulkText())}
                disabled={!bulkText.trim() || addMutation.isPending}
                className="btn-primary text-sm flex-1"
              >
                {addMutation.isPending ? "Adding..." : `Add ${parseBulkText().length} contact(s)`}
              </button>
            </div>
          </div>
        )}

        {contacts.length === 0 ? (
          <div className="text-center py-10 text-gray-400">
            <Phone className="w-8 h-8 mx-auto mb-2 opacity-30" />
            <p className="text-sm">No contacts yet. Add phone numbers to get started.</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100 max-h-96 overflow-y-auto">
            {contacts.map((c: CampaignContact, i: number) => (
              <div key={i} className="flex items-center gap-3 py-2.5 px-1">
                {CONTACT_ICONS[c.status]}
                <div className="flex-1 min-w-0">
                  <span className="text-sm font-mono text-gray-900">{c.phone}</span>
                  {c.name && <span className="text-xs text-gray-500 ml-2">{c.name}</span>}
                </div>
                <div className="text-xs text-gray-400 shrink-0">
                  {c.called_at ? new Date(c.called_at).toLocaleTimeString() : ""}
                  {c.call_id && <span className="ml-1 font-mono text-gray-300">{c.call_id.slice(0, 8)}</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
