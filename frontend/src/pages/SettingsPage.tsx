import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Save, Eye, EyeOff, ExternalLink, Key, Phone, Server, Zap } from "lucide-react";
import toast from "react-hot-toast";
import { settingsApi, botsApi } from "../api/client";
import type { GlobalSettings, BotConfig, TelephonyProvider } from "../types";

const DEFAULT_SETTINGS: GlobalSettings = {
  twilio: { account_sid: "", auth_token: "", phone_number: "" },
  exotel: { api_key: "", api_token: "", account_sid: "", phone_number: "", base_url: "https://api.exotel.com/v1/Accounts" },
  openai_api_key: "",
  anthropic_api_key: "",
  bolna_api_key: "",
  cartesia_api_key: "",
  server_url: "",
  default_bot_id: null,
  default_telephony: "exotel",
};

type SecretKey = "openai_api_key" | "anthropic_api_key" | "bolna_api_key" | "cartesia_api_key" | "twilio_auth" | "exotel_token";

export default function SettingsPage() {
  const [form, setForm] = useState<GlobalSettings>(DEFAULT_SETTINGS);
  const [visible, setVisible] = useState<Record<SecretKey, boolean>>({
    openai_api_key: false,
    anthropic_api_key: false,
    bolna_api_key: false,
    cartesia_api_key: false,
    twilio_auth: false,
    exotel_token: false,
  });

  const { data: raw } = useQuery<GlobalSettings>({
    queryKey: ["settings-raw"],
    queryFn: settingsApi.get,
  });

  const { data: bots = [] } = useQuery<BotConfig[]>({
    queryKey: ["bots"],
    queryFn: botsApi.list,
  });

  useEffect(() => {
    if (raw) setForm({ ...DEFAULT_SETTINGS, ...raw });
  }, [raw]);

  const saveMutation = useMutation({
    mutationFn: (data: GlobalSettings) => settingsApi.update(data),
    onSuccess: () => toast.success("Settings saved!"),
    onError: () => toast.error("Failed to save settings"),
  });

  const setField = (key: keyof GlobalSettings, value: unknown) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const setTwilioField = (key: string, value: string) =>
    setForm((prev) => ({ ...prev, twilio: { ...prev.twilio, [key]: value } }));

  const setExotelField = (key: string, value: string) =>
    setForm((prev) => ({ ...prev, exotel: { ...prev.exotel, [key]: value } }));

  const toggleVisible = (key: SecretKey) =>
    setVisible((prev) => ({ ...prev, [key]: !prev[key] }));

  const SecretInput = ({
    id,
    label,
    value,
    onChange,
    placeholder,
    helpText,
  }: {
    id: SecretKey;
    label: string;
    value: string;
    onChange: (v: string) => void;
    placeholder?: string;
    helpText?: string;
  }) => (
    <div className="form-group">
      <label className="label">{label}</label>
      <div className="relative">
        <input
          type={visible[id] ? "text" : "password"}
          className="input pr-10 font-mono text-sm"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
        />
        <button
          type="button"
          onClick={() => toggleVisible(id)}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
        >
          {visible[id] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
      {helpText && <p className="text-xs text-gray-400 mt-1">{helpText}</p>}
    </div>
  );

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Settings</h1>
          <p className="text-sm text-gray-500 mt-0.5">Global API keys and platform configuration</p>
        </div>
        <button
          onClick={() => saveMutation.mutate(form)}
          disabled={saveMutation.isPending}
          className="btn-primary flex items-center gap-2 px-5"
        >
          <Save className="w-4 h-4" />
          {saveMutation.isPending ? "Saving..." : "Save Settings"}
        </button>
      </div>

      {/* API Keys */}
      <section className="card mb-4">
        <div className="flex items-center gap-2 mb-4">
          <Key className="w-5 h-5 text-brand-600" />
          <h2 className="font-semibold text-gray-900">API Keys</h2>
        </div>
        <div className="space-y-4">
          <SecretInput
            id="openai_api_key"
            label="OpenAI API Key"
            value={form.openai_api_key}
            onChange={(v) => setField("openai_api_key", v)}
            placeholder="sk-..."
            helpText="Required for OpenAI LLM (GPT-4o Mini is the default middle-layer model)"
          />
          <SecretInput
            id="anthropic_api_key"
            label="Anthropic API Key"
            value={form.anthropic_api_key}
            onChange={(v) => setField("anthropic_api_key", v)}
            placeholder="sk-ant-..."
            helpText="Optional — for Claude models as an alternative LLM"
          />
          <SecretInput
            id="bolna_api_key"
            label="Bolna AI API Key"
            value={form.bolna_api_key}
            onChange={(v) => setField("bolna_api_key", v)}
            placeholder="Your Bolna API key"
            helpText="Required for real-time speech transcription (STT)"
          />
          <SecretInput
            id="cartesia_api_key"
            label="Cartesia API Key"
            value={form.cartesia_api_key}
            onChange={(v) => setField("cartesia_api_key", v)}
            placeholder="Your Cartesia API key"
            helpText="Required for Sonic TTS voice synthesis"
          />
        </div>
      </section>

      {/* Exotel — PRIMARY */}
      <section className="card mb-4">
        <div className="flex items-center gap-2 mb-1">
          <Zap className="w-5 h-5 text-brand-600" />
          <h2 className="font-semibold text-gray-900">Exotel</h2>
          <span className="badge badge-blue ml-1">Primary · Outbound</span>
        </div>
        <p className="text-sm text-gray-500 mb-4">
          Exotel is the primary telephony provider for outbound calls.
          Webhook URL: <code className="bg-gray-100 px-1 rounded text-xs">[SERVER_URL]/exotel/voice</code>
        </p>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="form-group">
              <label className="label">API Key</label>
              <input
                className="input font-mono text-sm"
                placeholder="Your Exotel API key"
                value={form.exotel.api_key}
                onChange={(e) => setExotelField("api_key", e.target.value)}
              />
            </div>
            <SecretInput
              id="exotel_token"
              label="API Token"
              value={form.exotel.api_token}
              onChange={(v) => setExotelField("api_token", v)}
              placeholder="Your Exotel API token"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="form-group">
              <label className="label">Account SID (Subdomain)</label>
              <input
                className="input font-mono text-sm"
                placeholder="e.g. mycompany"
                value={form.exotel.account_sid}
                onChange={(e) => setExotelField("account_sid", e.target.value)}
              />
              <p className="text-xs text-gray-400 mt-1">The subdomain part of your Exotel account URL</p>
            </div>
            <div className="form-group">
              <label className="label">ExoPhone (Caller ID)</label>
              <input
                className="input"
                placeholder="+91XXXXXXXXXX or 0XXXXXXXXXX"
                value={form.exotel.phone_number}
                onChange={(e) => setExotelField("phone_number", e.target.value)}
              />
              <p className="text-xs text-gray-400 mt-1">Your Exotel DID / virtual number</p>
            </div>
          </div>
          <div className="form-group">
            <label className="label">Exotel API Base URL</label>
            <input
              className="input font-mono text-sm"
              value={form.exotel.base_url}
              onChange={(e) => setExotelField("base_url", e.target.value)}
            />
            <p className="text-xs text-gray-400 mt-1">Default: https://api.exotel.com/v1/Accounts (Asia-Pacific cluster)</p>
          </div>

          {/* Exotel setup guide */}
          <div className="bg-brand-50 border border-brand-200 rounded-lg p-3 text-sm text-brand-800 space-y-1">
            <p className="font-medium">Exotel Webhook Setup</p>
            <p>In your Exotel Dashboard → Apps → Create App → Stream:</p>
            <code className="block bg-brand-100 rounded px-2 py-1 text-xs mt-1 font-mono">
              {form.server_url || "[SERVER_URL]"}/exotel/voice?bot_id=YOUR_BOT_ID
            </code>
            <p className="text-xs text-brand-700 mt-1">Or use the outbound dialer on the Calls page — no manual webhook needed for outbound.</p>
          </div>
        </div>
      </section>

      {/* Twilio — secondary */}
      <section className="card mb-4">
        <div className="flex items-center gap-2 mb-1">
          <Phone className="w-5 h-5 text-gray-500" />
          <h2 className="font-semibold text-gray-900">Twilio</h2>
          <span className="badge badge-gray ml-1">Secondary</span>
        </div>
        <p className="text-sm text-gray-500 mb-4">
          Optional fallback telephony provider.
          Webhook URL: <code className="bg-gray-100 px-1 rounded text-xs">[SERVER_URL]/twilio/voice</code>
        </p>
        <div className="space-y-4">
          <div className="form-group">
            <label className="label">Account SID</label>
            <input
              className="input font-mono text-sm"
              placeholder="AC..."
              value={form.twilio.account_sid}
              onChange={(e) => setTwilioField("account_sid", e.target.value)}
            />
          </div>
          <SecretInput
            id="twilio_auth"
            label="Auth Token"
            value={form.twilio.auth_token}
            onChange={(v) => setTwilioField("auth_token", v)}
            placeholder="Your Twilio auth token"
          />
          <div className="form-group">
            <label className="label">Twilio Phone Number</label>
            <input
              className="input"
              placeholder="+1234567890"
              value={form.twilio.phone_number}
              onChange={(e) => setTwilioField("phone_number", e.target.value)}
            />
          </div>
        </div>
      </section>

      {/* Server + defaults */}
      <section className="card mb-4">
        <div className="flex items-center gap-2 mb-4">
          <Server className="w-5 h-5 text-brand-600" />
          <h2 className="font-semibold text-gray-900">Server Configuration</h2>
        </div>
        <div className="space-y-4">
          <div className="form-group">
            <label className="label">Server URL</label>
            <input
              className="input"
              placeholder="https://your-server.ngrok.io"
              value={form.server_url}
              onChange={(e) => setField("server_url", e.target.value)}
            />
            <p className="text-xs text-gray-400 mt-1">
              Public URL for Exotel/Twilio webhooks.
              Local dev: <code className="bg-gray-100 px-1 rounded">ngrok http 8081</code>
            </p>
          </div>

          <div className="form-group">
            <label className="label">Default Telephony Provider</label>
            <div className="grid grid-cols-2 gap-3">
              {(["exotel", "twilio"] as TelephonyProvider[]).map((p) => (
                <button
                  key={p}
                  onClick={() => setField("default_telephony", p)}
                  className={`p-3 rounded-lg border-2 text-left transition-all ${
                    form.default_telephony === p
                      ? "border-brand-500 bg-brand-50"
                      : "border-gray-200 hover:border-gray-300"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-sm capitalize">{p}</span>
                    {p === "exotel" && (
                      <span className="text-xs bg-brand-100 text-brand-700 px-1.5 py-0.5 rounded">Default</span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="form-group">
            <label className="label">Default Bot (for inbound without bot_id param)</label>
            <select
              className="select"
              value={form.default_bot_id || ""}
              onChange={(e) => setField("default_bot_id", e.target.value || null)}
            >
              <option value="">None</option>
              {bots.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
        </div>
      </section>

      <div className="flex justify-end mt-4">
        <button
          onClick={() => saveMutation.mutate(form)}
          disabled={saveMutation.isPending}
          className="btn-primary flex items-center gap-2 px-6 py-2.5"
        >
          <Save className="w-4 h-4" />
          {saveMutation.isPending ? "Saving..." : "Save Settings"}
        </button>
      </div>
    </div>
  );
}
