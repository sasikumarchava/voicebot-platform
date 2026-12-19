from pydantic import BaseModel, Field
from typing import Optional, Literal, List
from enum import Enum


class LLMProvider(str, Enum):
    OPENAI = "openai"
    ANTHROPIC = "anthropic"


class TelephonyProvider(str, Enum):
    EXOTEL = "exotel"
    TWILIO = "twilio"


class LLMConfig(BaseModel):
    provider: LLMProvider = LLMProvider.OPENAI
    model: str = "gpt-4o-mini"
    temperature: float = Field(default=0.7, ge=0.0, le=2.0)
    max_tokens: int = Field(default=512, ge=1, le=8192)


class BolnaSTTConfig(BaseModel):
    api_key: str = ""
    api_url: str = "wss://api.bolna.dev/transcribe"
    language: str = "en"
    sample_rate: int = 8000
    encoding: str = "mulaw"


class CartesiaTTSConfig(BaseModel):
    api_key: str = ""
    voice_id: str = "a0e99841-438c-4a64-b679-ae501e7d6091"
    model: str = "sonic-english"
    language: str = "en"
    speed: float = Field(default=1.0, ge=0.5, le=2.0)
    emotion: List[str] = []


class TwilioConfig(BaseModel):
    account_sid: str = ""
    auth_token: str = ""
    phone_number: str = ""


class ExotelConfig(BaseModel):
    api_key: str = ""
    api_token: str = ""
    account_sid: str = ""       # Exotel SID (subdomain)
    phone_number: str = ""       # Exotel caller ID / ExoPhone
    base_url: str = "https://api.exotel.com/v1/Accounts"


class ToolConfig(BaseModel):
    webhook_url: str = ""       # Optional: custom webhook to call instead of built-in mock
    enabled: bool = True


class BolnaAgentConfig(BaseModel):
    bolna_agent_id: str = ""                    # auto-populated after first sync
    welcome_message: str = "Hello, how can I help you today?"
    transcriber_provider: str = "deepgram"      # deepgram | gladia
    transcriber_language: str = "en"
    telephony_provider: str = "exotel"          # exotel | twilio (Bolna side)
    max_duration_seconds: int = 1800            # 30 min default
    # ElevenLabs TTS (used by Bolna v2 — Cartesia not supported)
    elevenlabs_voice_id: str = "cgSgspJ2msm6clMCkdW9"   # Jessica (free tier)
    elevenlabs_voice_name: str = "Jessica"
    elevenlabs_model: str = "eleven_turbo_v2_5"


class BotConfig(BaseModel):
    id: str
    name: str
    description: str = ""
    system_prompt: str = "You are a helpful voice assistant. Keep responses brief and conversational."
    execution_mode: str = "pipecat"             # "pipecat" | "bolna_agent"
    telephony_provider: TelephonyProvider = TelephonyProvider.EXOTEL
    llm: LLMConfig = Field(default_factory=LLMConfig)
    stt: BolnaSTTConfig = Field(default_factory=BolnaSTTConfig)
    tts: CartesiaTTSConfig = Field(default_factory=CartesiaTTSConfig)
    enabled_tools: List[str] = []                       # e.g. ["check_eligibility", "create_lead"]
    tools: dict = Field(default_factory=dict)           # per-tool config: {tool_name: ToolConfig}
    bolna_agent: BolnaAgentConfig = Field(default_factory=BolnaAgentConfig)
    is_active: bool = True
    created_at: str = ""
    updated_at: str = ""


class BotConfigCreate(BaseModel):
    name: str
    description: str = ""
    system_prompt: str = "You are a helpful voice assistant. Keep responses brief and conversational."
    execution_mode: str = "pipecat"
    telephony_provider: TelephonyProvider = TelephonyProvider.EXOTEL
    llm: LLMConfig = Field(default_factory=LLMConfig)
    stt: BolnaSTTConfig = Field(default_factory=BolnaSTTConfig)
    tts: CartesiaTTSConfig = Field(default_factory=CartesiaTTSConfig)
    enabled_tools: List[str] = []
    tools: dict = Field(default_factory=dict)
    bolna_agent: BolnaAgentConfig = Field(default_factory=BolnaAgentConfig)


class BotConfigUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    system_prompt: Optional[str] = None
    execution_mode: Optional[str] = None
    telephony_provider: Optional[TelephonyProvider] = None
    llm: Optional[LLMConfig] = None
    stt: Optional[BolnaSTTConfig] = None
    tts: Optional[CartesiaTTSConfig] = None
    enabled_tools: Optional[List[str]] = None
    tools: Optional[dict] = None
    bolna_agent: Optional[BolnaAgentConfig] = None
    is_active: Optional[bool] = None


class CallLog(BaseModel):
    id: str
    bot_id: str
    bot_name: str
    call_sid: str
    caller_number: str
    telephony_provider: str = "exotel"
    duration_seconds: int = 0
    status: Literal["in-progress", "completed", "failed"] = "in-progress"
    transcript: List[dict] = []
    started_at: str = ""
    ended_at: str = ""


class GlobalSettings(BaseModel):
    twilio: TwilioConfig = Field(default_factory=TwilioConfig)
    exotel: ExotelConfig = Field(default_factory=ExotelConfig)
    openai_api_key: str = ""
    anthropic_api_key: str = ""
    bolna_api_key: str = ""
    cartesia_api_key: str = ""
    elevenlabs_api_key: str = ""
    server_url: str = ""
    default_bot_id: Optional[str] = None
    default_telephony: TelephonyProvider = TelephonyProvider.EXOTEL


class CallStartRequest(BaseModel):
    bot_id: str
    to_number: str
    telephony_provider: Optional[TelephonyProvider] = None  # override per call


class WebhookEvent(BaseModel):
    CallSid: str
    CallStatus: str
    From: str = ""
    To: str = ""
