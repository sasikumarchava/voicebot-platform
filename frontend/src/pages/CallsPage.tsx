import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Phone, PhoneOutgoing, Clock, ChevronRight, Zap } from "lucide-react";
import toast from "react-hot-toast";
import { callsApi, botsApi } from "../api/client";
import type { CallLog, BotConfig, TelephonyProvider } from "../types";

function formatDuration(secs: number) {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export default function CallsPage() {
  const [toNumber, setToNumber] = useState("");
  const [selectedBotId, setSelectedBotId] = useState("");
  const [showOutbound, setShowOutbound] = useState(false);
  const [telephonyOverride, setTelephonyOverride] = useState<TelephonyProvider | "">("");

  const { data: calls = [], isLoading, refetch } = useQuery<CallLog[]>({
    queryKey: ["calls"],
    queryFn: callsApi.list,
    refetchInterval: 10_000,
  });

  const { data: bots = [] } = useQuery<BotConfig[]>({
    queryKey: ["bots"],
    queryFn: botsApi.list,
  });

  const outboundMutation = useMutation({
    mutationFn: () => callsApi.startOutbound({
      bot_id: selectedBotId,
      to_number: toNumber,
      ...(telephonyOverride ? { telephony_provider: telephonyOverride } : {}),
    }),
    onSuccess: (data) => {
      toast.success(`Call initiated: ${data.call_sid}`);
      setToNumber("");
      setTelephonyOverride("");
      setShowOutbound(false);
      setTimeout(() => refetch(), 2000);
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.detail || "Failed to start call");
    },
  });

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Call Logs</h1>
          <p className="text-sm text-gray-500 mt-0.5">View and manage call history</p>
        </div>
        <button
          onClick={() => setShowOutbound(!showOutbound)}
          className="btn-primary flex items-center gap-2"
        >
          <PhoneOutgoing className="w-4 h-4" /> Outbound Call
        </button>
      </div>

      {/* Outbound call panel */}
      {showOutbound && (
        <div className="card mb-6 border-brand-200 bg-brand-50">
          <div className="flex items-center gap-2 mb-3">
            <Zap className="w-4 h-4 text-brand-600" />
            <h3 className="font-semibold text-gray-900">Start Outbound Call</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="form-group">
              <label className="label">Bot</label>
              <select
                className="select"
                value={selectedBotId}
                onChange={(e) => setSelectedBotId(e.target.value)}
              >
                <option value="">Select bot...</option>
                {bots.filter((b) => b.is_active).map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label className="label">To Number</label>
              <input
                className="input"
                placeholder="+91XXXXXXXXXX"
                value={toNumber}
                onChange={(e) => setToNumber(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label className="label">Provider (optional override)</label>
              <select
                className="select"
                value={telephonyOverride}
                onChange={(e) => setTelephonyOverride(e.target.value as TelephonyProvider | "")}
              >
                <option value="">Bot default</option>
                <option value="exotel">Exotel</option>
                <option value="twilio">Twilio</option>
              </select>
            </div>
            <div className="flex items-end">
              <button
                onClick={() => outboundMutation.mutate()}
                disabled={!selectedBotId || !toNumber || outboundMutation.isPending}
                className="btn-primary w-full flex items-center justify-center gap-2"
              >
                <Phone className="w-4 h-4" />
                {outboundMutation.isPending ? "Calling..." : "Call"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Calls table */}
      {isLoading ? (
        <div className="text-center py-16 text-gray-400">Loading...</div>
      ) : calls.length === 0 ? (
        <div className="text-center py-16">
          <Phone className="w-14 h-14 mx-auto text-gray-300 mb-3" />
          <h3 className="text-lg font-medium text-gray-700">No calls yet</h3>
          <p className="text-gray-500 text-sm">
            Calls will appear here when your Twilio number receives or makes a call.
          </p>
        </div>
      ) : (
        <div className="card p-0 overflow-hidden">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left text-xs font-medium text-gray-500 px-4 py-3">Caller</th>
                <th className="text-left text-xs font-medium text-gray-500 px-4 py-3">Bot</th>
                <th className="text-left text-xs font-medium text-gray-500 px-4 py-3">Status</th>
                <th className="text-left text-xs font-medium text-gray-500 px-4 py-3">Duration</th>
                <th className="text-left text-xs font-medium text-gray-500 px-4 py-3">Started</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {calls.map((call) => (
                <tr key={call.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5 text-gray-400" />
                      <span className="text-sm font-medium text-gray-900">
                        {call.caller_number || "Unknown"}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-600">
                    <div>{call.bot_name}</div>
                    <span className={`badge text-xs ${call.telephony_provider === "exotel" ? "badge-blue" : "badge-gray"}`}>
                      {call.telephony_provider || "exotel"}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`badge ${
                      call.status === "completed" ? "badge-green"
                      : call.status === "in-progress" ? "badge-blue"
                      : "badge-red"
                    }`}>
                      {call.status === "in-progress" && (
                        <span className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-pulse mr-1.5" />
                      )}
                      {call.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-600">
                    <div className="flex items-center gap-1">
                      <Clock className="w-3 h-3 text-gray-400" />
                      {formatDuration(call.duration_seconds)}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-500">
                    {new Date(call.started_at).toLocaleString()}
                  </td>
                  <td className="px-4 py-3">
                    <Link to={`/calls/${call.id}`} className="text-brand-600 hover:text-brand-700">
                      <ChevronRight className="w-4 h-4" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
