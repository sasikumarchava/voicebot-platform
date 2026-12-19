export type LLMProvider = "openai" | "anthropic";
export type TelephonyProvider = "exotel" | "twilio";
export type ExecutionMode = "pipecat" | "bolna_agent";

export interface LLMConfig {
  provider: LLMProvider;
  model: string;
  temperature: number;
  max_tokens: number;
}

export interface BolnaSTTConfig {
  api_key: string;
  api_url: string;
  language: string;
  sample_rate: number;
  encoding: string;
}

export interface CartesiaTTSConfig {
  api_key: string;
  voice_id: string;
  model: string;
  language: string;
  speed: number;
  emotion: string[];
}

export interface ToolConfig {
  webhook_url: string;
  enabled: boolean;
}

export interface BolnaAgentConfig {
  bolna_agent_id: string;
  welcome_message: string;
  transcriber_provider: string;
  transcriber_language: string;
  telephony_provider: string;
  max_duration_seconds: number;
}

export interface BotConfig {
  id: string;
  name: string;
  description: string;
  system_prompt: string;
  execution_mode: ExecutionMode;
  telephony_provider: TelephonyProvider;
  llm: LLMConfig;
  stt: BolnaSTTConfig;
  tts: CartesiaTTSConfig;
  enabled_tools: string[];
  tools: Record<string, ToolConfig>;
  bolna_agent: BolnaAgentConfig;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type BotConfigCreate = Omit<BotConfig, "id" | "created_at" | "updated_at" | "is_active">;

export interface TwilioConfig {
  account_sid: string;
  auth_token: string;
  phone_number: string;
}

export interface ExotelConfig {
  api_key: string;
  api_token: string;
  account_sid: string;
  phone_number: string;
  base_url: string;
}

export interface GlobalSettings {
  twilio: TwilioConfig;
  exotel: ExotelConfig;
  openai_api_key: string;
  anthropic_api_key: string;
  bolna_api_key: string;
  cartesia_api_key: string;
  server_url: string;
  default_bot_id: string | null;
  default_telephony: TelephonyProvider;
}

export interface CallTranscriptEntry {
  role: "user" | "assistant";
  text: string;
  timestamp: string;
}

export interface CallLog {
  id: string;
  bot_id: string;
  bot_name: string;
  call_sid: string;
  caller_number: string;
  telephony_provider: TelephonyProvider;
  duration_seconds: number;
  status: "in-progress" | "completed" | "failed";
  transcript: CallTranscriptEntry[];
  started_at: string;
  ended_at: string;
}

export interface CartesiaVoice {
  voice_id: string;
  name: string;
  language: string;
  gender: string | null;
}

export interface LLMModel {
  id: string;
  name: string;
  description: string;
}

export interface CallStartRequest {
  bot_id: string;
  to_number: string;
  telephony_provider?: TelephonyProvider;
}

export type CampaignStatus = "draft" | "running" | "paused" | "completed";
export type ContactStatus = "pending" | "calling" | "completed" | "failed";

export interface CampaignContact {
  phone: string;
  name: string;
  status: ContactStatus;
  call_id: string;
  called_at: string;
}

export interface Campaign {
  id: string;
  name: string;
  description: string;
  bot_id: string;
  bot_name: string;
  contacts: CampaignContact[];
  status: CampaignStatus;
  is_running: boolean;
  created_at: string;
  updated_at: string;
  started_at: string;
  completed_at: string;
}
