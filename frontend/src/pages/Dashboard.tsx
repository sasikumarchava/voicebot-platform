import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Bot, Phone, CheckCircle, AlertCircle, Plus, ArrowRight } from "lucide-react";
import { botsApi, callsApi } from "../api/client";
import type { BotConfig, CallLog } from "../types";

function StatCard({
  label,
  value,
  icon: Icon,
  color,
}: {
  label: string;
  value: number | string;
  icon: React.ElementType;
  color: string;
}) {
  return (
    <div className="card flex items-center gap-4">
      <div className={`${color} rounded-lg p-3`}>
        <Icon className="w-6 h-6 text-white" />
      </div>
      <div>
        <div className="text-2xl font-bold text-gray-900">{value}</div>
        <div className="text-sm text-gray-500">{label}</div>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { data: bots = [] } = useQuery<BotConfig[]>({
    queryKey: ["bots"],
    queryFn: botsApi.list,
  });

  const { data: calls = [] } = useQuery<CallLog[]>({
    queryKey: ["calls"],
    queryFn: callsApi.list,
  });

  const activeBots = bots.filter((b) => b.is_active).length;
  const completedCalls = calls.filter((c) => c.status === "completed").length;
  const activeCalls = calls.filter((c) => c.status === "in-progress").length;
  const recentCalls = calls.slice(0, 5);

  return (
    <div className="p-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
        <p className="text-gray-500 text-sm mt-1">
          Pipecat VoiceBot Orchestration Platform
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard label="Total Bots" value={bots.length} icon={Bot} color="bg-brand-500" />
        <StatCard label="Active Bots" value={activeBots} icon={CheckCircle} color="bg-green-500" />
        <StatCard label="Total Calls" value={calls.length} icon={Phone} color="bg-purple-500" />
        <StatCard label="Live Calls" value={activeCalls} icon={AlertCircle} color="bg-orange-500" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Bots */}
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-gray-900">Voice Bots</h2>
            <Link to="/bots/new" className="btn-primary flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> New Bot
            </Link>
          </div>
          {bots.length === 0 ? (
            <div className="text-center py-8 text-gray-400">
              <Bot className="w-10 h-10 mx-auto mb-2 opacity-30" />
              <p className="text-sm">No bots yet. Create your first bot.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {bots.slice(0, 4).map((bot) => (
                <Link
                  key={bot.id}
                  to={`/bots/${bot.id}`}
                  className="flex items-center justify-between p-3 rounded-lg hover:bg-gray-50 transition-colors border border-gray-100"
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-2.5 h-2.5 rounded-full ${bot.is_active ? "bg-green-500" : "bg-gray-300"}`} />
                    <div>
                      <div className="text-sm font-medium text-gray-900">{bot.name}</div>
                      <div className="text-xs text-gray-500">
                        {bot.llm.provider.toUpperCase()} · {bot.llm.model}
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-gray-400" />
                </Link>
              ))}
              {bots.length > 4 && (
                <Link to="/bots" className="block text-center text-sm text-brand-600 hover:underline py-1">
                  View all {bots.length} bots
                </Link>
              )}
            </div>
          )}
        </div>

        {/* Recent Calls */}
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-gray-900">Recent Calls</h2>
            <Link to="/calls" className="text-sm text-brand-600 hover:underline">
              View all
            </Link>
          </div>
          {recentCalls.length === 0 ? (
            <div className="text-center py-8 text-gray-400">
              <Phone className="w-10 h-10 mx-auto mb-2 opacity-30" />
              <p className="text-sm">No calls yet.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {recentCalls.map((call) => (
                <Link
                  key={call.id}
                  to={`/calls/${call.id}`}
                  className="flex items-center justify-between p-3 rounded-lg hover:bg-gray-50 transition-colors border border-gray-100"
                >
                  <div>
                    <div className="text-sm font-medium text-gray-900">{call.caller_number || "Unknown"}</div>
                    <div className="text-xs text-gray-500">{call.bot_name}</div>
                  </div>
                  <div className="text-right">
                    <span
                      className={`badge ${
                        call.status === "completed"
                          ? "badge-green"
                          : call.status === "in-progress"
                          ? "badge-blue"
                          : "badge-red"
                      }`}
                    >
                      {call.status}
                    </span>
                    <div className="text-xs text-gray-400 mt-1">
                      {call.duration_seconds}s
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Quick Setup */}
      <div className="mt-6 card border-l-4 border-l-brand-500 bg-brand-50 border-brand-200">
        <h3 className="font-semibold text-brand-900 mb-2">Quick Setup Checklist</h3>
        <div className="space-y-1 text-sm text-brand-800">
          <p>1. Configure API keys in <Link to="/settings" className="underline">Settings</Link></p>
          <p>2. Set your ngrok / server URL for Twilio webhooks</p>
          <p>3. <Link to="/bots/new" className="underline">Create a voice bot</Link> with your system prompt</p>
          <p>4. Point your Twilio number's webhook to: <code className="bg-brand-100 px-1 rounded">/twilio/voice?bot_id=YOUR_BOT_ID</code></p>
        </div>
      </div>
    </div>
  );
}
