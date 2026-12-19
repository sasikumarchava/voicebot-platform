import { useState, useEffect } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Save, Bot, Mic, Volume2, Brain, Sliders, Phone, Wrench, ExternalLink, Zap, RefreshCw } from "lucide-react";
import toast from "react-hot-toast";
import { botsApi, settingsApi, bolnaApi } from "../api/client";
import type { BotConfig, CartesiaVoice, LLMModel } from "../types";

type Tab = "prompt" | "llm" | "stt" | "tts" | "telephony" | "tools" | "bolna_agent" | "advanced";

const DEFAULT_BOT: Partial<BotConfig> = {
  name: "",
  description: "",
  execution_mode: "pipecat",
  telephony_provider: "exotel",
  enabled_tools: [],
  tools: {},
  bolna_agent: {
    bolna_agent_id: "",
    welcome_message: "Hello, how can I help you today?",
    transcriber_provider: "deepgram",
    transcriber_language: "en",
    telephony_provider: "exotel",
    max_duration_seconds: 1800,
  },
  system_prompt:
    "You are a helpful, friendly voice assistant. Keep your responses brief and conversational. Avoid using markdown, bullet points, or lists — speak naturally as if in a phone conversation.",
  llm: {
    provider: "openai",   // OpenAI is the default middle-layer LLM
    model: "gpt-4o-mini", // Fast, low-latency for voice
    temperature: 0.7,
    max_tokens: 512,
  },
  stt: {
    api_key: "",
    api_url: "wss://api.bolna.dev/transcribe",
    language: "en",
    sample_rate: 8000,
    encoding: "mulaw",
  },
  tts: {
    api_key: "",
    voice_id: "a0e99841-438c-4a64-b679-ae501e7d6091",
    model: "sonic-english",
    language: "en",
    speed: 1.0,
    emotion: [],
  },
  is_active: true,
};

function TabBtn({
  id,
  active,
  onClick,
  icon: Icon,
  label,
}: {
  id: Tab;
  active: boolean;
  onClick: (t: Tab) => void;
  icon: React.ElementType;
  label: string;
}) {
  return (
    <button
      onClick={() => onClick(id)}
      className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg transition-colors ${
        active
          ? "bg-brand-600 text-white"
          : "text-gray-600 hover:bg-gray-100"
      }`}
    >
      <Icon className="w-4 h-4" />
      {label}
    </button>
  );
}

export default function BotEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const isNew = !id;

  const [tab, setTab] = useState<Tab>("prompt");
  const [form, setForm] = useState<Partial<BotConfig>>(DEFAULT_BOT);

  const { data: existing } = useQuery<BotConfig>({
    queryKey: ["bots", id],
    queryFn: () => botsApi.get(id!),
    enabled: !isNew,
  });

  const { data: voices = [] } = useQuery<CartesiaVoice[]>({
    queryKey: ["cartesia-voices"],
    queryFn: settingsApi.getCartesiaVoices,
  });

  const { data: cartesiaModels = [] } = useQuery<{ id: string; name: string; description: string }[]>({
    queryKey: ["cartesia-models"],
    queryFn: settingsApi.getCartesiaModels,
  });

  const { data: llmModels } = useQuery<Record<string, LLMModel[]>>({
    queryKey: ["llm-models"],
    queryFn: settingsApi.getLLMModels,
  });

  const { data: toolsCatalog = [] } = useQuery<any[]>({
    queryKey: ["tools-catalog"],
    queryFn: settingsApi.getToolsCatalog,
  });

  useEffect(() => {
    if (existing) setForm(existing);
  }, [existing]);

  const saveMutation = useMutation({
    mutationFn: (data: Partial<BotConfig>) =>
      isNew ? botsApi.create(data) : botsApi.update(id!, data),
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: ["bots"] });
      toast.success(isNew ? "Bot created!" : "Bot saved!");
      if (isNew) navigate(`/bots/${saved.id}`);
    },
    onError: () => toast.error("Failed to save bot"),
  });

  const syncBolnaMutation = useMutation({
    mutationFn: () => bolnaApi.syncAgent(id!),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["bots", id] });
      toast.success(`Bolna agent ${data.action}! ID: ${data.bolna_agent_id}`);
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.detail || "Failed to sync Bolna agent";
      toast.error(msg);
    },
  });

  const setField = (path: string, value: unknown) => {
    setForm((prev) => {
      const parts = path.split(".");
      if (parts.length === 1) return { ...prev, [path]: value };
      const [top, ...rest] = parts;
      const topKey = top as keyof BotConfig;
      return {
        ...prev,
        [topKey]: { ...(prev[topKey] as object), [rest.join(".")]: value },
      };
    });
  };

  const setNestedField = (top: keyof BotConfig, key: string, value: unknown) => {
    setForm((prev) => ({
      ...prev,
      [top]: { ...(prev[top] as object), [key]: value },
    }));
  };

  const currentModels = llmModels?.[form.llm?.provider || "openai"] || [];

  const handleEmotionToggle = (emotion: string) => {
    const current = form.tts?.emotion || [];
    const updated = current.includes(emotion)
      ? current.filter((e) => e !== emotion)
      : [...current, emotion];
    setNestedField("tts", "emotion", updated);
  };

  const EMOTIONS = [
    "positivity:high", "positivity:low",
    "curiosity:high", "curiosity:low",
    "surprise:positive", "surprise:negative",
    "sadness:high", "sadness:low",
    "anger:high", "anger:low",
  ];

  const STT_LANGUAGES = [
    { value: "en", label: "English" },
    { value: "hi", label: "Hindi" },
    { value: "es", label: "Spanish" },
    { value: "fr", label: "French" },
    { value: "de", label: "German" },
    { value: "pt", label: "Portuguese" },
    { value: "ar", label: "Arabic" },
    { value: "ja", label: "Japanese" },
    { value: "zh", label: "Chinese" },
  ];

  return (
    <div className="p-8 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-4 mb-6">
        <Link to="/bots" className="p-2 hover:bg-gray-100 rounded-lg transition-colors">
          <ArrowLeft className="w-5 h-5 text-gray-600" />
        </Link>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-gray-900">
            {isNew ? "Create Voice Bot" : `Edit: ${form.name || "Bot"}`}
          </h1>
          <p className="text-sm text-gray-500">Configure all aspects of your voice assistant</p>
        </div>
        <button
          onClick={() => saveMutation.mutate(form)}
          disabled={saveMutation.isPending || !form.name}
          className="btn-primary flex items-center gap-2 px-5"
        >
          <Save className="w-4 h-4" />
          {saveMutation.isPending ? "Saving..." : "Save Bot"}
        </button>
      </div>

      {/* Basic Info */}
      <div className="card mb-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="form-group">
            <label className="label">Bot Name *</label>
            <input
              className="input"
              placeholder="e.g. Customer Support Bot"
              value={form.name || ""}
              onChange={(e) => setField("name", e.target.value)}
            />
          </div>
          <div className="form-group">
            <label className="label">Description</label>
            <input
              className="input"
              placeholder="What does this bot do?"
              value={form.description || ""}
              onChange={(e) => setField("description", e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Execution Mode Selector */}
      <div className="card mb-4">
        <h3 className="text-sm font-semibold text-gray-700 mb-3">Execution Mode</h3>
        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={() => setField("execution_mode", "pipecat")}
            className={`p-4 rounded-xl border-2 text-left transition-all ${
              form.execution_mode !== "bolna_agent"
                ? "border-brand-500 bg-brand-50"
                : "border-gray-200 hover:border-gray-300"
            }`}
          >
            <div className="flex items-center gap-2 mb-1">
              <Zap className="w-4 h-4 text-brand-600" />
              <span className="font-semibold text-sm">Pipecat Pipeline</span>
              <span className="text-xs bg-brand-100 text-brand-700 px-1.5 py-0.5 rounded font-medium">Default</span>
            </div>
            <p className="text-xs text-gray-500">
              Self-hosted pipeline. Full control — custom STT (Bolna), LLM (OpenAI/Anthropic), TTS (Cartesia), DTMF, mid-call tools.
            </p>
          </button>
          <button
            onClick={() => { setField("execution_mode", "bolna_agent"); setTab("bolna_agent"); }}
            className={`p-4 rounded-xl border-2 text-left transition-all ${
              form.execution_mode === "bolna_agent"
                ? "border-purple-500 bg-purple-50"
                : "border-gray-200 hover:border-gray-300"
            }`}
          >
            <div className="flex items-center gap-2 mb-1">
              <Bot className="w-4 h-4 text-purple-600" />
              <span className="font-semibold text-sm">Bolna Agent</span>
              <span className="text-xs bg-purple-100 text-purple-700 px-1.5 py-0.5 rounded font-medium">Managed</span>
            </div>
            <p className="text-xs text-gray-500">
              Fully managed by Bolna — STT, LLM, TTS, telephony all handled on their cloud. Faster setup, less control.
            </p>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-4 flex-wrap">
        <TabBtn id="prompt" active={tab === "prompt"} onClick={setTab} icon={Bot} label="System Prompt" />
        <TabBtn id="llm" active={tab === "llm"} onClick={setTab} icon={Brain} label="LLM" />
        {form.execution_mode !== "bolna_agent" && (
          <>
            <TabBtn id="stt" active={tab === "stt"} onClick={setTab} icon={Mic} label="Transcription (Bolna)" />
            <TabBtn id="tts" active={tab === "tts"} onClick={setTab} icon={Volume2} label="Voice (Cartesia)" />
            <TabBtn id="telephony" active={tab === "telephony"} onClick={setTab} icon={Phone} label="Telephony" />
            <TabBtn id="tools" active={tab === "tools"} onClick={setTab} icon={Wrench} label="Tools" />
          </>
        )}
        {form.execution_mode === "bolna_agent" && (
          <TabBtn id="bolna_agent" active={tab === "bolna_agent"} onClick={setTab} icon={Zap} label="Bolna Agent" />
        )}
        <TabBtn id="advanced" active={tab === "advanced"} onClick={setTab} icon={Sliders} label="Advanced" />
      </div>

      {/* Tab content */}
      <div className="card">
        {/* --- System Prompt Tab --- */}
        {tab === "prompt" && (
          <div className="space-y-4">
            <div>
              <h2 className="section-title">System Prompt</h2>
              <p className="text-sm text-gray-500 mb-3">
                Define your bot's personality, role, and behavior. Write it conversationally —
                this is a voice bot, so avoid lists and markdown.
              </p>
            </div>
            <div className="form-group">
              <label className="label">System Prompt</label>
              <textarea
                className="textarea font-mono text-sm"
                rows={12}
                placeholder="You are a helpful voice assistant..."
                value={form.system_prompt || ""}
                onChange={(e) => setField("system_prompt", e.target.value)}
              />
              <p className="text-xs text-gray-400 mt-1">
                {(form.system_prompt || "").length} characters
              </p>
            </div>
            <div className="bg-brand-50 border border-brand-200 rounded-lg p-4">
              <h4 className="text-sm font-semibold text-brand-800 mb-2">Tips for voice prompts</h4>
              <ul className="text-sm text-brand-700 space-y-1 list-disc list-inside">
                <li>Keep responses short — 1-2 sentences per turn</li>
                <li>Avoid bullet points, lists, and markdown formatting</li>
                <li>Tell the bot to ask clarifying questions naturally</li>
                <li>Include your company name and bot's role</li>
              </ul>
            </div>
          </div>
        )}

        {/* --- LLM Tab --- */}
        {tab === "llm" && (
          <div className="space-y-5">
            <h2 className="section-title">Language Model</h2>

            <div className="form-group">
              <label className="label">LLM Provider</label>
              <div className="grid grid-cols-2 gap-3">
                {(["openai", "anthropic"] as const).map((p) => (
                  <button
                    key={p}
                    onClick={() => {
                      setNestedField("llm", "provider", p);
                      const defaultModel = p === "openai" ? "gpt-4o-mini" : "claude-haiku-4-5-20251001";
                      setNestedField("llm", "model", defaultModel);
                    }}
                    className={`p-4 rounded-xl border-2 text-left transition-all ${
                      form.llm?.provider === p
                        ? "border-brand-500 bg-brand-50"
                        : "border-gray-200 hover:border-gray-300"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm capitalize">{p}</span>
                      {p === "openai" && (
                        <span className="text-xs bg-brand-100 text-brand-700 px-1.5 py-0.5 rounded font-medium">
                          Default
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-gray-500 mt-0.5">
                      {p === "openai" ? "GPT-4o, GPT-4o Mini, GPT-3.5 Turbo" : "Claude Opus, Sonnet, Haiku"}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="form-group">
              <label className="label">Model</label>
              <select
                className="select"
                value={form.llm?.model || ""}
                onChange={(e) => setNestedField("llm", "model", e.target.value)}
              >
                {currentModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} — {m.description}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="form-group">
                <label className="label">
                  Temperature: <span className="text-brand-600 font-bold">{form.llm?.temperature}</span>
                </label>
                <input
                  type="range"
                  min={0} max={2} step={0.1}
                  value={form.llm?.temperature || 0.7}
                  onChange={(e) => setNestedField("llm", "temperature", parseFloat(e.target.value))}
                  className="w-full accent-brand-600"
                />
                <div className="flex justify-between text-xs text-gray-400 mt-1">
                  <span>Deterministic</span><span>Creative</span>
                </div>
              </div>

              <div className="form-group">
                <label className="label">Max Tokens</label>
                <input
                  type="number"
                  className="input"
                  min={64} max={8192} step={64}
                  value={form.llm?.max_tokens || 1024}
                  onChange={(e) => setNestedField("llm", "max_tokens", parseInt(e.target.value))}
                />
                <p className="text-xs text-gray-400 mt-1">For voice: 256–1024 is usually sufficient</p>
              </div>
            </div>
          </div>
        )}

        {/* --- STT Tab (Bolna AI) --- */}
        {tab === "stt" && (
          <div className="space-y-5">
            <div>
              <h2 className="section-title">Transcription — Bolna AI</h2>
              <p className="text-sm text-gray-500 mb-1">
                Bolna AI provides real-time WebSocket-based speech transcription.
                Leave API key blank to use the global key from Settings.
              </p>
            </div>

            <div className="form-group">
              <label className="label">Bolna API Key (optional override)</label>
              <input
                type="password"
                className="input"
                placeholder="Leave blank to use global settings"
                value={form.stt?.api_key || ""}
                onChange={(e) => setNestedField("stt", "api_key", e.target.value)}
              />
            </div>

            <div className="form-group">
              <label className="label">Bolna WebSocket URL</label>
              <input
                className="input font-mono text-sm"
                value={form.stt?.api_url || ""}
                onChange={(e) => setNestedField("stt", "api_url", e.target.value)}
              />
              <p className="text-xs text-gray-400 mt-1">Default: wss://api.bolna.dev/transcribe</p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="form-group">
                <label className="label">Language</label>
                <select
                  className="select"
                  value={form.stt?.language || "en"}
                  onChange={(e) => setNestedField("stt", "language", e.target.value)}
                >
                  {STT_LANGUAGES.map((l) => (
                    <option key={l.value} value={l.value}>{l.label}</option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label className="label">Audio Encoding</label>
                <select
                  className="select"
                  value={form.stt?.encoding || "mulaw"}
                  onChange={(e) => setNestedField("stt", "encoding", e.target.value)}
                >
                  <option value="mulaw">μ-law (Twilio default)</option>
                  <option value="linear16">Linear16 PCM</option>
                  <option value="opus">Opus</option>
                </select>
              </div>
            </div>

            <div className="form-group">
              <label className="label">Sample Rate (Hz)</label>
              <select
                className="select"
                value={form.stt?.sample_rate || 8000}
                onChange={(e) => setNestedField("stt", "sample_rate", parseInt(e.target.value))}
              >
                <option value={8000}>8000 Hz (Twilio telephony)</option>
                <option value={16000}>16000 Hz</option>
                <option value={44100}>44100 Hz</option>
              </select>
            </div>

            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
              <h4 className="text-sm font-semibold text-yellow-800 mb-1">About Bolna AI STT</h4>
              <p className="text-xs text-yellow-700">
                Bolna AI's transcription API accepts raw audio via WebSocket and returns
                real-time interim and final transcriptions. The service is optimized for
                telephony audio (8kHz μ-law from Twilio). Configure your Bolna API key in
                Settings → Global Keys.
              </p>
            </div>
          </div>
        )}

        {/* --- TTS Tab (Cartesia) --- */}
        {tab === "tts" && (
          <div className="space-y-5">
            <div>
              <h2 className="section-title">Voice Synthesis — Cartesia</h2>
              <p className="text-sm text-gray-500">
                Cartesia provides ultra-low-latency neural TTS, perfect for real-time voice calls.
              </p>
            </div>

            <div className="form-group">
              <label className="label">Cartesia API Key (optional override)</label>
              <input
                type="password"
                className="input"
                placeholder="Leave blank to use global settings"
                value={form.tts?.api_key || ""}
                onChange={(e) => setNestedField("tts", "api_key", e.target.value)}
              />
            </div>

            <div className="form-group">
              <label className="label">Voice</label>
              <select
                className="select"
                value={form.tts?.voice_id || ""}
                onChange={(e) => setNestedField("tts", "voice_id", e.target.value)}
              >
                {voices.map((v) => (
                  <option key={v.voice_id} value={v.voice_id}>
                    {v.name} ({v.language}{v.gender ? `, ${v.gender}` : ""})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="form-group">
                <label className="label">Model</label>
                <select
                  className="select"
                  value={form.tts?.model || "sonic-english"}
                  onChange={(e) => setNestedField("tts", "model", e.target.value)}
                >
                  {cartesiaModels.map((m) => (
                    <option key={m.id} value={m.id}>{m.name} — {m.description}</option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label className="label">Language</label>
                <select
                  className="select"
                  value={form.tts?.language || "en"}
                  onChange={(e) => setNestedField("tts", "language", e.target.value)}
                >
                  {STT_LANGUAGES.map((l) => (
                    <option key={l.value} value={l.value}>{l.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-group">
              <label className="label">
                Speed: <span className="text-brand-600 font-bold">{form.tts?.speed?.toFixed(1)}x</span>
              </label>
              <input
                type="range"
                min={0.5} max={2} step={0.1}
                value={form.tts?.speed || 1.0}
                onChange={(e) => setNestedField("tts", "speed", parseFloat(e.target.value))}
                className="w-full accent-brand-600"
              />
              <div className="flex justify-between text-xs text-gray-400 mt-1">
                <span>0.5x (Slow)</span><span>2.0x (Fast)</span>
              </div>
            </div>

            <div className="form-group">
              <label className="label">Emotion Controls</label>
              <div className="flex flex-wrap gap-2 mt-1">
                {EMOTIONS.map((e) => (
                  <button
                    key={e}
                    onClick={() => handleEmotionToggle(e)}
                    className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
                      (form.tts?.emotion || []).includes(e)
                        ? "border-brand-500 bg-brand-100 text-brand-700"
                        : "border-gray-300 text-gray-600 hover:border-gray-400"
                    }`}
                  >
                    {e}
                  </button>
                ))}
              </div>
              <p className="text-xs text-gray-400 mt-1">
                Optional: Layer emotional tones onto the voice (Sonic model feature)
              </p>
            </div>
          </div>
        )}

        {/* --- Tools Tab --- */}
        {tab === "tools" && (
          <div className="space-y-5">
            <div>
              <h2 className="section-title">Tool Integrations</h2>
              <p className="text-sm text-gray-500">
                Enable tools the bot can call mid-conversation. During a call, the LLM decides
                when to invoke a tool based on context. Each tool can optionally hit your own webhook URL.
              </p>
            </div>

            <div className="bg-brand-50 border border-brand-200 rounded-lg p-3 text-sm text-brand-800">
              <strong>DTMF</strong> is always active — the bot handles keypad input automatically.
              Press 1/2/3 etc. during a call and the bot reacts based on context.
            </div>

            <div className="space-y-3">
              {toolsCatalog.map((tool: any) => {
                const isEnabled = (form.enabled_tools || []).includes(tool.id);
                const toolConfig = (form.tools || {})[tool.id] || { webhook_url: "", enabled: true };

                const toggleTool = () => {
                  const current = form.enabled_tools || [];
                  const updated = isEnabled
                    ? current.filter((t: string) => t !== tool.id)
                    : [...current, tool.id];
                  setField("enabled_tools", updated);
                };

                const setWebhook = (url: string) => {
                  setForm((prev) => ({
                    ...prev,
                    tools: { ...(prev.tools || {}), [tool.id]: { ...toolConfig, webhook_url: url } },
                  }));
                };

                const CATEGORY_COLORS: Record<string, string> = {
                  loan: "badge-blue", crm: "badge-green", scheduling: "badge-yellow",
                  communication: "badge-blue", escalation: "badge-red",
                };

                return (
                  <div key={tool.id} className={`border rounded-xl p-4 transition-all ${isEnabled ? "border-brand-300 bg-brand-50" : "border-gray-200 bg-white"}`}>
                    <div className="flex items-start gap-3">
                      <button
                        onClick={toggleTool}
                        className={`mt-0.5 relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${isEnabled ? "bg-brand-600" : "bg-gray-300"}`}
                      >
                        <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${isEnabled ? "translate-x-4" : "translate-x-0.5"}`} />
                      </button>
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-0.5">
                          <span className="font-medium text-sm text-gray-900">{tool.name}</span>
                          <span className={`badge text-xs ${CATEGORY_COLORS[tool.category] || "badge-gray"}`}>{tool.category}</span>
                        </div>
                        <p className="text-xs text-gray-500 mb-2">{tool.description}</p>
                        <p className="text-xs text-gray-400">
                          Params: <code className="bg-gray-100 px-1 rounded">{tool.parameters.join(", ")}</code>
                        </p>

                        {isEnabled && tool.has_webhook && (
                          <div className="mt-3">
                            <label className="text-xs font-medium text-gray-600 block mb-1">
                              Webhook URL <span className="text-gray-400">(optional — leave blank to use built-in mock)</span>
                            </label>
                            <input
                              className="input text-xs font-mono"
                              placeholder="https://your-crm.com/api/check-eligibility"
                              value={toolConfig.webhook_url || ""}
                              onChange={(e) => setWebhook(e.target.value)}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {(form.enabled_tools || []).length > 0 && (
              <div className="bg-gray-50 border border-gray-200 rounded-lg p-4">
                <p className="text-xs font-medium text-gray-700 mb-1">Active tools ({(form.enabled_tools || []).length})</p>
                <div className="flex flex-wrap gap-1.5">
                  {(form.enabled_tools || []).map((t: string) => (
                    <span key={t} className="badge badge-blue text-xs">{t}</span>
                  ))}
                </div>
                <p className="text-xs text-gray-400 mt-2">
                  The LLM will call these tools automatically mid-conversation when relevant.
                </p>
              </div>
            )}
          </div>
        )}

        {/* --- Telephony Tab --- */}
        {tab === "telephony" && (
          <div className="space-y-5">
            <div>
              <h2 className="section-title">Telephony Provider</h2>
              <p className="text-sm text-gray-500 mb-1">
                Choose which carrier connects calls to this bot. Exotel is the primary provider for outbound calls.
              </p>
            </div>

            <div className="form-group">
              <label className="label">Provider</label>
              <div className="grid grid-cols-2 gap-3">
                {(["exotel", "twilio"] as const).map((p) => (
                  <button
                    key={p}
                    onClick={() => setField("telephony_provider", p)}
                    className={`p-4 rounded-xl border-2 text-left transition-all ${
                      form.telephony_provider === p
                        ? "border-brand-500 bg-brand-50"
                        : "border-gray-200 hover:border-gray-300"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm capitalize">{p}</span>
                      {p === "exotel" && (
                        <span className="text-xs bg-brand-100 text-brand-700 px-1.5 py-0.5 rounded font-medium">
                          Primary
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-gray-500 mt-0.5">
                      {p === "exotel"
                        ? "Exotel Media Streams — optimized for India outbound"
                        : "Twilio Media Streams — global PSTN"}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-gray-50 rounded-lg p-4 border border-gray-200">
              <h4 className="font-medium text-sm text-gray-700 mb-2">Webhook URL for this bot</h4>
              <p className="text-xs text-gray-500 mb-1">
                {form.telephony_provider === "exotel"
                  ? "Configure in Exotel Dashboard → Apps → Stream applet:"
                  : "Configure in Twilio Console → Phone Numbers → Voice webhook:"}
              </p>
              <code className="block text-xs bg-white border border-gray-200 rounded px-3 py-2 font-mono break-all">
                {`[SERVER_URL]/${form.telephony_provider || "exotel"}/voice?bot_id=${id || "<bot_id>"}`}
              </code>
              <p className="text-xs text-gray-400 mt-2">
                For outbound calls, use the dialer on the Calls page — no manual webhook config needed.
              </p>
            </div>

            <div className="bg-brand-50 border border-brand-200 rounded-lg p-4">
              <h4 className="text-sm font-semibold text-brand-800 mb-2">Outbound Call Flow (Exotel)</h4>
              <ol className="text-sm text-brand-700 space-y-1 list-decimal list-inside">
                <li>Calls page → "Outbound Call" → enter number + select bot</li>
                <li>Server calls Exotel API → Exotel dials customer</li>
                <li>When answered → Exotel hits <code className="bg-brand-100 px-1 rounded text-xs">/exotel/voice</code></li>
                <li>Server returns ExoML → Exotel opens WebSocket Media Stream</li>
                <li>Pipecat pipeline starts: Bolna STT → OpenAI → Cartesia TTS</li>
              </ol>
            </div>
          </div>
        )}

        {/* --- Bolna Agent Tab --- */}
        {tab === "bolna_agent" && (
          <div className="space-y-5">
            <div>
              <h2 className="section-title">Bolna Agent Configuration</h2>
              <p className="text-sm text-gray-500">
                Bolna Agent manages the entire voice pipeline — STT, LLM, TTS, and telephony — on their cloud.
                Configure the agent here, sync it to Bolna, then place outbound calls as usual.
              </p>
            </div>

            {/* Agent ID — paste existing or sync to create */}
            <div className="form-group">
              <label className="label">Bolna Agent ID</label>
              <div className="flex gap-2">
                <input
                  className="input font-mono text-sm flex-1"
                  placeholder="Paste agent ID from Bolna dashboard, or click Sync to create one"
                  value={form.bolna_agent?.bolna_agent_id || ""}
                  onChange={(e) => setNestedField("bolna_agent", "bolna_agent_id", e.target.value.trim())}
                />
                <button
                  onClick={() => syncBolnaMutation.mutate()}
                  disabled={syncBolnaMutation.isPending || isNew}
                  title="Create / update agent in Bolna from this bot's config"
                  className="flex items-center gap-2 px-4 py-2 bg-purple-600 text-white text-sm font-medium rounded-lg hover:bg-purple-700 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <RefreshCw className={`w-4 h-4 ${syncBolnaMutation.isPending ? "animate-spin" : ""}`} />
                  {syncBolnaMutation.isPending ? "Syncing..." : "Sync to Bolna"}
                </button>
              </div>
              <p className="text-xs text-gray-400 mt-1">
                Already created an agent on bolna.ai? Paste the ID here and Save — no sync needed.
              </p>
            </div>

            <div className={`rounded-xl border p-3 text-sm ${form.bolna_agent?.bolna_agent_id ? "border-green-300 bg-green-50 text-green-800" : "border-orange-200 bg-orange-50 text-orange-800"}`}>
              {form.bolna_agent?.bolna_agent_id
                ? `Agent configured — calls will route to Bolna agent ${form.bolna_agent.bolna_agent_id.slice(0, 8)}...`
                : "No agent ID set — paste one from Bolna dashboard or use Sync to create a new agent."}
            </div>

            <div className="form-group">
              <label className="label">Welcome Message</label>
              <input
                className="input"
                placeholder="Hello, how can I help you today?"
                value={form.bolna_agent?.welcome_message || ""}
                onChange={(e) => setNestedField("bolna_agent", "welcome_message", e.target.value)}
              />
              <p className="text-xs text-gray-400 mt-1">The first thing the bot says when the call connects.</p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="form-group">
                <label className="label">Transcriber (STT)</label>
                <select
                  className="select"
                  value={form.bolna_agent?.transcriber_provider || "deepgram"}
                  onChange={(e) => setNestedField("bolna_agent", "transcriber_provider", e.target.value)}
                >
                  <option value="deepgram">Deepgram (recommended)</option>
                  <option value="gladia">Gladia</option>
                  <option value="bolna">Bolna Native</option>
                </select>
              </div>

              <div className="form-group">
                <label className="label">Transcriber Language</label>
                <select
                  className="select"
                  value={form.bolna_agent?.transcriber_language || "en"}
                  onChange={(e) => setNestedField("bolna_agent", "transcriber_language", e.target.value)}
                >
                  <option value="en">English</option>
                  <option value="hi">Hindi</option>
                  <option value="kn">Kannada</option>
                  <option value="ta">Tamil</option>
                  <option value="te">Telugu</option>
                  <option value="mr">Marathi</option>
                  <option value="es">Spanish</option>
                  <option value="fr">French</option>
                  <option value="de">German</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="form-group">
                <label className="label">Telephony (Bolna side)</label>
                <select
                  className="select"
                  value={form.bolna_agent?.telephony_provider || "exotel"}
                  onChange={(e) => setNestedField("bolna_agent", "telephony_provider", e.target.value)}
                >
                  <option value="exotel">Exotel</option>
                  <option value="twilio">Twilio</option>
                </select>
                <p className="text-xs text-gray-400 mt-1">Which carrier Bolna uses to place the call.</p>
              </div>

              <div className="form-group">
                <label className="label">Max Call Duration (seconds)</label>
                <input
                  type="number"
                  className="input"
                  min={60} max={7200} step={60}
                  value={form.bolna_agent?.max_duration_seconds || 1800}
                  onChange={(e) => setNestedField("bolna_agent", "max_duration_seconds", parseInt(e.target.value))}
                />
                <p className="text-xs text-gray-400 mt-1">Default: 1800s (30 min)</p>
              </div>
            </div>

            <div className="bg-purple-50 border border-purple-200 rounded-lg p-4">
              <h4 className="text-sm font-semibold text-purple-800 mb-2">How Bolna Agent Works</h4>
              <ol className="text-sm text-purple-700 space-y-1 list-decimal list-inside">
                <li>Configure LLM (tab above) + this tab → Save → Sync to Bolna</li>
                <li>Bolna creates a managed agent on their cloud using your LLM + TTS settings</li>
                <li>Place outbound call from Calls page — server calls Bolna API</li>
                <li>Bolna dials the customer and runs the full pipeline on their infra</li>
                <li>Call events (status, transcript) flow back via <code className="bg-purple-100 px-1 rounded">/api/bolna/callback</code></li>
              </ol>
            </div>

            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
              <h4 className="text-sm font-semibold text-yellow-800 mb-1">What Bolna Agent Manages</h4>
              <div className="grid grid-cols-2 gap-2 text-xs text-yellow-700 mt-2">
                <div className="flex items-center gap-1.5"><span className="text-green-600">✓</span> STT ({form.bolna_agent?.transcriber_provider || "Deepgram"})</div>
                <div className="flex items-center gap-1.5"><span className="text-green-600">✓</span> LLM ({form.llm?.provider} / {form.llm?.model})</div>
                <div className="flex items-center gap-1.5"><span className="text-green-600">✓</span> TTS (Cartesia)</div>
                <div className="flex items-center gap-1.5"><span className="text-green-600">✓</span> Call routing</div>
                <div className="flex items-center gap-1.5"><span className="text-red-500">✗</span> Custom DTMF handlers</div>
                <div className="flex items-center gap-1.5"><span className="text-red-500">✗</span> Mid-call tool calling</div>
              </div>
            </div>
          </div>
        )}

        {/* --- Advanced Tab --- */}
        {tab === "advanced" && (
          <div className="space-y-5">
            <h2 className="section-title">Advanced Settings</h2>

            <div className="form-group">
              <label className="label">Bot Status</label>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setField("is_active", !form.is_active)}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                    form.is_active ? "bg-brand-600" : "bg-gray-300"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      form.is_active ? "translate-x-6" : "translate-x-1"
                    }`}
                  />
                </button>
                <span className="text-sm text-gray-700">
                  {form.is_active ? "Active (accepting calls)" : "Inactive"}
                </span>
              </div>
            </div>

            <div className="bg-gray-50 rounded-lg p-4 border border-gray-200">
              <h4 className="font-medium text-sm text-gray-700 mb-2">Webhook URL for this bot</h4>
              <p className="text-xs text-gray-500 mb-2">
                Use this URL as your Twilio phone number's voice webhook:
              </p>
              <code className="block text-xs bg-white border border-gray-200 rounded px-3 py-2 font-mono break-all">
                {`[SERVER_URL]/twilio/voice?bot_id=${id || "<bot_id>"}`}
              </code>
              <p className="text-xs text-gray-400 mt-2">
                Set SERVER_URL in Settings → Server URL
              </p>
            </div>

            <div className="bg-gray-50 rounded-lg p-4 border border-gray-200">
              <h4 className="font-medium text-sm text-gray-700 mb-2">Pipeline Overview</h4>
              <div className="flex items-center gap-2 text-xs text-gray-600 flex-wrap">
                {[
                  "Twilio Phone",
                  "→ WebSocket",
                  "→ Bolna STT",
                  "→ " + (form.llm?.provider === "anthropic" ? "Anthropic" : "OpenAI") + " LLM",
                  "→ Cartesia TTS",
                  "→ Caller",
                ].map((step, i) => (
                  <span
                    key={i}
                    className={i % 2 === 0 ? "font-semibold text-brand-700" : "text-gray-400"}
                  >
                    {step}
                  </span>
                ))}
              </div>
            </div>

            {!isNew && (
              <div className="bg-gray-50 rounded-lg p-4 border border-gray-200">
                <h4 className="font-medium text-sm text-gray-700 mb-2">Bot Info</h4>
                <div className="text-xs text-gray-500 space-y-1">
                  <p>ID: <code className="font-mono bg-gray-100 px-1 rounded">{id}</code></p>
                  <p>Created: {new Date(form.created_at || "").toLocaleString()}</p>
                  <p>Updated: {new Date(form.updated_at || "").toLocaleString()}</p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom save */}
      <div className="flex justify-end mt-4">
        <button
          onClick={() => saveMutation.mutate(form)}
          disabled={saveMutation.isPending || !form.name}
          className="btn-primary flex items-center gap-2 px-6 py-2.5"
        >
          <Save className="w-4 h-4" />
          {saveMutation.isPending ? "Saving..." : "Save Bot"}
        </button>
      </div>
    </div>
  );
}

const STT_LANGUAGES = [
  { value: "en", label: "English" },
  { value: "hi", label: "Hindi" },
  { value: "es", label: "Spanish" },
  { value: "fr", label: "French" },
  { value: "de", label: "German" },
  { value: "pt", label: "Portuguese" },
  { value: "ar", label: "Arabic" },
  { value: "ja", label: "Japanese" },
  { value: "zh", label: "Chinese" },
];
