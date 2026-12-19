import { useQuery } from "@tanstack/react-query";
import { useParams, Link } from "react-router-dom";
import { ArrowLeft, User, Bot, Clock, Phone } from "lucide-react";
import { callsApi } from "../api/client";
import type { CallLog } from "../types";

function formatDuration(secs: number) {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}m ${s}s`;
}

export default function CallDetail() {
  const { id } = useParams();
  const { data: call, isLoading } = useQuery<CallLog>({
    queryKey: ["calls", id],
    queryFn: () => callsApi.get(id!),
    refetchInterval: (query) =>
      query.state.data?.status === "in-progress" ? 3000 : false,
  });

  if (isLoading) return <div className="p-8 text-gray-400">Loading...</div>;
  if (!call) return <div className="p-8 text-red-500">Call not found</div>;

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <div className="flex items-center gap-4 mb-6">
        <Link to="/calls" className="p-2 hover:bg-gray-100 rounded-lg">
          <ArrowLeft className="w-5 h-5 text-gray-600" />
        </Link>
        <div>
          <h1 className="text-xl font-bold text-gray-900">Call Detail</h1>
          <p className="text-sm text-gray-500">
            {call.caller_number || "Unknown"} → {call.bot_name}
          </p>
        </div>
        <span className={`ml-auto badge ${
          call.status === "completed" ? "badge-green"
          : call.status === "in-progress" ? "badge-blue"
          : "badge-red"
        }`}>
          {call.status}
        </span>
      </div>

      {/* Meta */}
      <div className="card mb-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
          <div>
            <div className="text-gray-500 text-xs mb-0.5">Call SID</div>
            <code className="font-mono text-xs text-gray-700">{call.call_sid}</code>
          </div>
          <div>
            <div className="text-gray-500 text-xs mb-0.5">Duration</div>
            <div className="flex items-center gap-1 font-medium">
              <Clock className="w-3.5 h-3.5 text-gray-400" />
              {formatDuration(call.duration_seconds)}
            </div>
          </div>
          <div>
            <div className="text-gray-500 text-xs mb-0.5">Started</div>
            <div className="font-medium text-xs">{new Date(call.started_at).toLocaleString()}</div>
          </div>
          <div>
            <div className="text-gray-500 text-xs mb-0.5">Ended</div>
            <div className="font-medium text-xs">
              {call.ended_at ? new Date(call.ended_at).toLocaleString() : "—"}
            </div>
          </div>
        </div>
      </div>

      {/* Transcript */}
      <div className="card">
        <h2 className="font-semibold text-gray-900 mb-4">Transcript</h2>
        {call.transcript.length === 0 ? (
          <div className="text-center py-8 text-gray-400">
            <p className="text-sm">No transcript available</p>
            {call.status === "in-progress" && (
              <p className="text-xs mt-1">Transcript will appear as the call progresses</p>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {call.transcript.map((entry, i) => (
              <div
                key={i}
                className={`flex gap-3 ${entry.role === "assistant" ? "flex-row-reverse" : ""}`}
              >
                <div
                  className={`flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center ${
                    entry.role === "user"
                      ? "bg-gray-200"
                      : "bg-brand-100"
                  }`}
                >
                  {entry.role === "user" ? (
                    <User className="w-3.5 h-3.5 text-gray-600" />
                  ) : (
                    <Bot className="w-3.5 h-3.5 text-brand-600" />
                  )}
                </div>
                <div
                  className={`max-w-[80%] rounded-xl px-3.5 py-2.5 text-sm ${
                    entry.role === "user"
                      ? "bg-gray-100 text-gray-900"
                      : "bg-brand-600 text-white"
                  }`}
                >
                  <p>{entry.text}</p>
                  <p className={`text-xs mt-1 ${entry.role === "user" ? "text-gray-400" : "text-brand-200"}`}>
                    {new Date(entry.timestamp).toLocaleTimeString()}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
