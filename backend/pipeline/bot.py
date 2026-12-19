"""
Pipecat 1.x bot pipeline with:
  - Exotel (primary) + Twilio telephony
  - Bolna AI STT (multilingual)
  - OpenAI LLM with function/tool calling
  - Cartesia TTS (sonic-multilingual)
  - DTMF input handling
  - Language mirroring
  - Detailed per-stage logging
"""

from fastapi import WebSocket
from loguru import logger

from pipecat.audio.vad.silero import SileroVADAnalyzer
from pipecat.frames.frames import (
    AudioRawFrame,
    CancelFrame,
    EndFrame,
    Frame,
    InputDTMFFrame,
    StartFrame,
    TranscriptionFrame,
    InterimTranscriptionFrame,
    TextFrame,
    TTSAudioRawFrame,
    TTSStartedFrame,
    TTSStoppedFrame,
    LLMFullResponseStartFrame,
    LLMFullResponseEndFrame,
    ErrorFrame,
)
from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.runner import PipelineRunner
from pipecat.pipeline.task import PipelineParams, PipelineTask
from pipecat.processors.aggregators.llm_context import LLMContext
from pipecat.processors.aggregators.llm_response_universal import LLMContextAggregatorPair
from pipecat.processors.frame_processor import FrameProcessor, FrameDirection
from pipecat.serializers.exotel import ExotelFrameSerializer
from pipecat.serializers.twilio import TwilioFrameSerializer
from pipecat.services.cartesia.tts import CartesiaTTSService
from pipecat.services.openai.llm import OpenAILLMService
from pipecat.transports.websocket.fastapi import (
    FastAPIWebsocketParams,
    FastAPIWebsocketTransport,
)

from .services.bolna_stt import BolnaSTTService
from .tools import get_tools_for_llm, register_tools

DEFAULT_OPENAI_MODEL = "gpt-4o"
DEFAULT_ANTHROPIC_MODEL = "claude-haiku-4-5-20251001"


class PipelineFrameLogger(FrameProcessor):
    """
    Transparent frame processor that logs every frame type passing through.
    Insert it at key positions in the pipeline to see exactly what's flowing.
    """

    def __init__(self, label: str, call_id: str, **kwargs):
        super().__init__(**kwargs)
        self._label = label
        self._call_id = call_id
        self._audio_frames_seen = 0
        self._last_audio_log = 0

    async def process_frame(self, frame: Frame, direction: FrameDirection):
        await super().process_frame(frame, direction)

        cid = self._call_id
        lbl = self._label

        if isinstance(frame, AudioRawFrame):
            self._audio_frames_seen += 1
            # Log every 50th audio frame to avoid flooding (audio frames come ~50/sec)
            if self._audio_frames_seen % 50 == 1:
                logger.debug(f"[{cid}] {lbl}: AudioRawFrame #{self._audio_frames_seen} size={len(frame.audio)}bytes rate={frame.sample_rate}")
        elif isinstance(frame, TranscriptionFrame):
            logger.info(f"[{cid}] {lbl}: TranscriptionFrame (FINAL) text='{frame.text}'")
        elif isinstance(frame, InterimTranscriptionFrame):
            logger.debug(f"[{cid}] {lbl}: InterimTranscriptionFrame text='{frame.text}'")
        elif isinstance(frame, LLMFullResponseStartFrame):
            logger.info(f"[{cid}] {lbl}: LLM started generating response")
        elif isinstance(frame, LLMFullResponseEndFrame):
            logger.info(f"[{cid}] {lbl}: LLM finished generating response")
        elif isinstance(frame, TTSStartedFrame):
            logger.info(f"[{cid}] {lbl}: TTS started synthesizing")
        elif isinstance(frame, TTSStoppedFrame):
            logger.info(f"[{cid}] {lbl}: TTS finished synthesizing")
        elif isinstance(frame, TTSAudioRawFrame):
            logger.debug(f"[{cid}] {lbl}: TTS audio chunk size={len(frame.audio)}bytes")
        elif isinstance(frame, StartFrame):
            logger.info(f"[{cid}] {lbl}: Pipeline START")
        elif isinstance(frame, EndFrame):
            logger.info(f"[{cid}] {lbl}: Pipeline END")
        elif isinstance(frame, CancelFrame):
            logger.warning(f"[{cid}] {lbl}: Pipeline CANCELLED")
        elif isinstance(frame, ErrorFrame):
            logger.error(f"[{cid}] {lbl}: ErrorFrame error='{frame.error}'")
        elif isinstance(frame, InputDTMFFrame):
            pass  # handled by DTMFProcessor
        else:
            frame_type = type(frame).__name__
            if not frame_type.startswith("_"):
                logger.debug(f"[{cid}] {lbl}: {frame_type}")

        await self.push_frame(frame, direction)


class DTMFProcessor(FrameProcessor):
    """
    Intercepts DTMF frames and injects them into the LLM context as user messages.
    """

    DTMF_MEANING = {
        "1": "Customer pressed 1",
        "2": "Customer pressed 2",
        "3": "Customer pressed 3",
        "4": "Customer pressed 4",
        "5": "Customer pressed 5",
        "6": "Customer pressed 6",
        "7": "Customer pressed 7",
        "8": "Customer pressed 8",
        "9": "Customer pressed 9",
        "0": "Customer pressed 0",
        "*": "Customer pressed star (*)",
        "#": "Customer pressed hash (#)",
    }

    def __init__(self, context: LLMContext, call_id: str, **kwargs):
        super().__init__(**kwargs)
        self._context = context
        self._call_id = call_id

    async def process_frame(self, frame: Frame, direction: FrameDirection):
        await super().process_frame(frame, direction)

        if isinstance(frame, InputDTMFFrame):
            digit = str(frame.button.value) if hasattr(frame.button, "value") else str(frame.button)
            meaning = self.DTMF_MEANING.get(digit, f"Customer pressed {digit}")
            logger.info(f"[{self._call_id}] DTMF received: '{digit}' → {meaning}")
            self._context.add_message({
                "role": "user",
                "content": f"[DTMF: {meaning}] — respond to this keypress appropriately based on the conversation context.",
            })
        else:
            await self.push_frame(frame, direction)


def _make_serializer(telephony: str):
    if telephony == "twilio":
        logger.debug("Using TwilioFrameSerializer")
        return TwilioFrameSerializer(stream_sid="")
    logger.debug("Using ExotelFrameSerializer")
    return ExotelFrameSerializer(stream_sid="")


async def run_bot(
    websocket: WebSocket,
    bot_config: dict,
    settings: dict,
    call_id: str,
    telephony: str = "exotel",
    on_transcript=None,
):
    llm_cfg = bot_config.get("llm", {})
    stt_cfg = bot_config.get("stt", {})
    tts_cfg = bot_config.get("tts", {})
    tools_cfg = bot_config.get("tools", {})
    enabled_tools = bot_config.get("enabled_tools", [])
    system_prompt = bot_config.get("system_prompt", "You are a helpful voice assistant.")

    bot_telephony = str(bot_config.get("telephony_provider", telephony)).replace("TelephonyProvider.", "")

    logger.info(f"")
    logger.info(f"{'='*60}")
    logger.info(f"[{call_id}] BOT STARTING")
    logger.info(f"[{call_id}]   Bot name     : {bot_config.get('name')}")
    logger.info(f"[{call_id}]   Telephony    : {bot_telephony}")
    logger.info(f"[{call_id}]   LLM provider : {llm_cfg.get('provider', 'openai')}")
    logger.info(f"[{call_id}]   LLM model    : {llm_cfg.get('model', 'gpt-4o')}")
    logger.info(f"[{call_id}]   STT url      : {stt_cfg.get('api_url', 'wss://api.bolna.dev/transcribe')}")
    logger.info(f"[{call_id}]   STT language : {stt_cfg.get('language', 'en')}")
    logger.info(f"[{call_id}]   TTS voice    : {tts_cfg.get('voice_id', 'default')}")
    logger.info(f"[{call_id}]   Tools        : {enabled_tools or 'none'}")
    logger.info(f"{'='*60}")

    # --- API key presence check (don't log values) ---
    bolna_key = stt_cfg.get("api_key") or settings.get("bolna_api_key", "")
    openai_key = settings.get("openai_api_key", "")
    anthropic_key = settings.get("anthropic_api_key", "")
    cartesia_key = tts_cfg.get("api_key") or settings.get("cartesia_api_key", "")

    logger.info(f"[{call_id}] API keys present — bolna={'YES' if bolna_key else 'MISSING!'} openai={'YES' if openai_key else 'MISSING!'} cartesia={'YES' if cartesia_key else 'MISSING!'}")

    if not bolna_key:
        logger.error(f"[{call_id}] Bolna API key is MISSING — STT will not work. Add bolna_api_key in Settings.")
    if not cartesia_key:
        logger.error(f"[{call_id}] Cartesia API key is MISSING — TTS will not work. Add cartesia_api_key in Settings.")

    # ------------------------------------------------------------------ #
    # Transport                                                            #
    # ------------------------------------------------------------------ #
    logger.info(f"[{call_id}] Initializing transport ({bot_telephony})...")
    transport = FastAPIWebsocketTransport(
        websocket=websocket,
        params=FastAPIWebsocketParams(
            audio_in_enabled=True,
            audio_out_enabled=True,
            add_wav_header=False,
            vad_enabled=True,
            vad_analyzer=SileroVADAnalyzer(),
            audio_in_passthrough=True,
            serializer=_make_serializer(bot_telephony),
        ),
    )
    logger.info(f"[{call_id}] Transport initialized")

    # ------------------------------------------------------------------ #
    # STT — Bolna AI                                                       #
    # ------------------------------------------------------------------ #
    logger.info(f"[{call_id}] Initializing Bolna STT (lang={stt_cfg.get('language','en')}, rate={stt_cfg.get('sample_rate',8000)}, enc={stt_cfg.get('encoding','mulaw')})...")
    stt = BolnaSTTService(
        api_key=bolna_key,
        api_url=stt_cfg.get("api_url", "wss://api.bolna.dev/transcribe"),
        language=stt_cfg.get("language", "hi"),
        sample_rate=stt_cfg.get("sample_rate", 8000),
        encoding=stt_cfg.get("encoding", "mulaw"),
        call_id=call_id,
    )

    # ------------------------------------------------------------------ #
    # LLM                                                                  #
    # ------------------------------------------------------------------ #
    llm_provider = str(llm_cfg.get("provider", "openai")).replace("LLMProvider.", "")
    model = llm_cfg.get("model", DEFAULT_OPENAI_MODEL)

    if llm_provider == "anthropic":
        from pipecat.services.anthropic.llm import AnthropicLLMService
        logger.info(f"[{call_id}] Initializing Anthropic LLM model={model}...")
        llm = AnthropicLLMService(api_key=anthropic_key, model=model)
        context = LLMContext(messages=[{"role": "user", "content": system_prompt}])
    else:
        logger.info(f"[{call_id}] Initializing OpenAI LLM model={model}...")
        llm = OpenAILLMService(api_key=openai_key, model=model)
        context = LLMContext(messages=[{"role": "system", "content": system_prompt}])

    # ------------------------------------------------------------------ #
    # Tools                                                                #
    # ------------------------------------------------------------------ #
    if enabled_tools:
        tool_defs = get_tools_for_llm(enabled_tools)
        context.set_tools(tool_defs)
        register_tools(llm, enabled_tools, tools_cfg)
        logger.info(f"[{call_id}] Tools registered: {enabled_tools}")

    aggregators = LLMContextAggregatorPair(context)

    # ------------------------------------------------------------------ #
    # TTS — Cartesia                                                       #
    # ------------------------------------------------------------------ #
    logger.info(f"[{call_id}] Initializing Cartesia TTS model={tts_cfg.get('model','sonic-multilingual')} voice={tts_cfg.get('voice_id','default')}...")
    tts = CartesiaTTSService(
        api_key=cartesia_key,
        voice_id=tts_cfg.get("voice_id", "a0e99841-438c-4a64-b679-ae501e7d6091"),
        model=tts_cfg.get("model", "sonic-multilingual"),
        sample_rate=8000,
    )

    # ------------------------------------------------------------------ #
    # DTMF                                                                 #
    # ------------------------------------------------------------------ #
    dtmf = DTMFProcessor(context=context, call_id=call_id)

    # ------------------------------------------------------------------ #
    # Frame loggers — inserted at key pipeline points                     #
    # ------------------------------------------------------------------ #
    log_after_transport = PipelineFrameLogger("TRANSPORT-IN", call_id)
    log_after_stt       = PipelineFrameLogger("STT-OUT", call_id)
    log_after_llm       = PipelineFrameLogger("LLM-OUT", call_id)
    log_before_output   = PipelineFrameLogger("TRANSPORT-OUT", call_id)

    # ------------------------------------------------------------------ #
    # Pipeline                                                             #
    # Audio → log → DTMF → STT → log → LLM context → LLM → log → TTS → log → Audio
    # ------------------------------------------------------------------ #
    pipeline = Pipeline([
        transport.input(),
        log_after_transport,     # see every frame arriving from telephony
        dtmf,
        stt,
        log_after_stt,           # see when STT produces transcriptions
        aggregators.user(),
        llm,
        log_after_llm,           # see when LLM produces output
        tts,
        log_before_output,       # see when TTS audio is about to be sent
        transport.output(),
        aggregators.assistant(),
    ])

    task = PipelineTask(
        pipeline,
        params=PipelineParams(
            allow_interruptions=True,
            enable_metrics=True,
        ),
    )

    # ------------------------------------------------------------------ #
    # Greeting — bot speaks as soon as the WebSocket client connects       #
    # ------------------------------------------------------------------ #
    @transport.event_handler("on_client_connected")
    async def on_client_connected(transport, client):
        logger.info(f"[{call_id}] WebSocket client connected — sending greeting trigger to pipeline")
        # Inject a TranscriptionFrame as if the user said "hello" — this
        # triggers the LLM context aggregator → LLM generates greeting → TTS speaks
        greeting_trigger = TranscriptionFrame(
            text="[System: The call has just connected. Please greet the customer and start the conversation naturally.]",
            user_id="system",
            timestamp="",
        )
        await task.queue_frames([greeting_trigger])
        logger.info(f"[{call_id}] Greeting trigger queued")

    @transport.event_handler("on_client_disconnected")
    async def on_client_disconnected(transport, client):
        logger.info(f"[{call_id}] WebSocket client disconnected")

    # ------------------------------------------------------------------ #
    # Run                                                                  #
    # ------------------------------------------------------------------ #
    logger.info(f"[{call_id}] Starting PipelineRunner...")
    runner = PipelineRunner()
    await runner.run(task)
    logger.info(f"[{call_id}] PipelineRunner finished")

    # ------------------------------------------------------------------ #
    # Save transcript via callback                                         #
    # ------------------------------------------------------------------ #
    if on_transcript:
        for msg in context.get_messages():
            role = msg.get("role")
            content = msg.get("content", "")
            if role in ("user", "assistant") and content and not content.startswith("[System:"):
                await on_transcript(role, content)
