import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Plus, Pencil, Trash2, Copy, Bot, ToggleLeft, ToggleRight } from "lucide-react";
import toast from "react-hot-toast";
import { botsApi } from "../api/client";
import type { BotConfig } from "../types";

export default function BotsPage() {
  const qc = useQueryClient();

  const { data: bots = [], isLoading } = useQuery<BotConfig[]>({
    queryKey: ["bots"],
    queryFn: botsApi.list,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => botsApi.delete(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["bots"] });
      toast.success("Bot deleted");
    },
    onError: () => toast.error("Failed to delete bot"),
  });

  const duplicateMutation = useMutation({
    mutationFn: (id: string) => botsApi.duplicate(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["bots"] });
      toast.success("Bot duplicated");
    },
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, is_active }: { id: string; is_active: boolean }) =>
      botsApi.update(id, { is_active }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["bots"] }),
  });

  const handleDelete = (bot: BotConfig) => {
    if (window.confirm(`Delete "${bot.name}"? This cannot be undone.`)) {
      deleteMutation.mutate(bot.id);
    }
  };

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Voice Bots</h1>
          <p className="text-sm text-gray-500 mt-0.5">Configure and manage your voice assistants</p>
        </div>
        <Link to="/bots/new" className="btn-primary flex items-center gap-2">
          <Plus className="w-4 h-4" /> New Bot
        </Link>
      </div>

      {isLoading ? (
        <div className="text-center py-16 text-gray-400">Loading...</div>
      ) : bots.length === 0 ? (
        <div className="text-center py-16">
          <Bot className="w-14 h-14 mx-auto text-gray-300 mb-3" />
          <h3 className="text-lg font-medium text-gray-700">No bots yet</h3>
          <p className="text-gray-500 text-sm mb-4">
            Create your first voice bot to get started
          </p>
          <Link to="/bots/new" className="btn-primary inline-flex items-center gap-2">
            <Plus className="w-4 h-4" /> Create Bot
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {bots.map((bot) => (
            <div key={bot.id} className="card hover:shadow-md transition-shadow">
              {/* Header */}
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <div className={`w-3 h-3 rounded-full shrink-0 ${bot.is_active ? "bg-green-500" : "bg-gray-300"}`} />
                  <h3 className="font-semibold text-gray-900 truncate">{bot.name}</h3>
                </div>
                <button
                  onClick={() => toggleMutation.mutate({ id: bot.id, is_active: !bot.is_active })}
                  className="ml-2 text-gray-400 hover:text-brand-600 transition-colors shrink-0"
                  title={bot.is_active ? "Deactivate" : "Activate"}
                >
                  {bot.is_active ? (
                    <ToggleRight className="w-5 h-5 text-green-500" />
                  ) : (
                    <ToggleLeft className="w-5 h-5" />
                  )}
                </button>
              </div>

              {/* Description */}
              {bot.description && (
                <p className="text-sm text-gray-500 mb-3 line-clamp-2">{bot.description}</p>
              )}

              {/* Config badges */}
              <div className="flex flex-wrap gap-1.5 mb-4">
                <span className="badge badge-blue">{bot.llm.provider}</span>
                <span className="badge badge-gray text-xs">{bot.llm.model}</span>
                <span className="badge badge-blue">Bolna STT</span>
                <span className="badge badge-blue">Cartesia TTS</span>
              </div>

              {/* Prompt preview */}
              <div className="bg-gray-50 rounded-lg p-2.5 mb-4">
                <p className="text-xs text-gray-600 line-clamp-2 font-mono">{bot.system_prompt}</p>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-2">
                <Link
                  to={`/bots/${bot.id}`}
                  className="btn-primary flex-1 flex items-center justify-center gap-1.5"
                >
                  <Pencil className="w-3.5 h-3.5" /> Edit
                </Link>
                <button
                  onClick={() => duplicateMutation.mutate(bot.id)}
                  className="btn-secondary p-2"
                  title="Duplicate"
                >
                  <Copy className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handleDelete(bot)}
                  className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                  title="Delete"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
