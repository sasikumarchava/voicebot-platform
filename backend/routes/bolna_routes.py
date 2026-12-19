"""
Bolna Agent integration routes — Bolna API v2.

API base: https://api.bolna.ai
Auth: Bearer <bolna_api_key>

Endpoints here:
  POST /api/bolna/sync/{bot_id}    — create or update Bolna agent from bot config
  POST /api/bolna/callback         — Bolna webhook (call status + transcript events)
"""

import httpx
from fastapi import APIRouter, HTTPException, Request
from loguru import logger
from datetime import datetime

from storage.db import get_bot, update_bot, get_settings, create_call, update_call, get_call_by_sid, append_transcript

router = APIRouter(prefix="/api/bolna", tags=["bolna-agent"])

BOLNA_BASE = "https://api.bolna.ai"


def _get_bolna_key(settings: dict, bot: dict) -> str:
    """Resolve Bolna API key: bot-level override → global settings."""
    return settings.get("bolna_api_key", "")


def _build_agent_payload(bot: dict, settings: dict) -> dict:
    """Convert bot config → Bolna v2 agent creation payload."""
    llm_cfg = bot.get("llm", {})
    tts_cfg = bot.get("tts", {})
    bolna_cfg = bot.get("bolna_agent", {})

    provider = str(llm_cfg.get("provider", "openai")).replace("LLMProvider.", "")
    model = llm_cfg.get("model", "gpt-4o-mini")
    temperature = llm_cfg.get("temperature", 0.7)
    max_tokens = llm_cfg.get("max_tokens", 512)

    system_prompt = bot.get("system_prompt", "You are a helpful voice assistant.")
    welcome_message = bolna_cfg.get("welcome_message", "Hello, how can I help you today?")
    transcriber_provider = bolna_cfg.get("transcriber_provider", "deepgram")
    transcriber_language = bolna_cfg.get("transcriber_language", "en")
    telephony = bolna_cfg.get("telephony_provider", "exotel")

    openai_tts_voice = bolna_cfg.get("openai_tts_voice", "alloy")  # alloy | echo | fable | onyx | nova | shimmer

    if provider == "anthropic":
        llm_api_key = settings.get("anthropic_api_key", "")
    else:
        llm_api_key = settings.get("openai_api_key", "")

    # v2 payload: agent_prompts is a top-level sibling of agent_config
    return {
        "agent_config": {
            "agent_name": bot.get("name", "Voice Bot"),
            "agent_welcome_message": welcome_message,
            "tasks": [
                {
                    "task_type": "conversation",
                    "toolchain": {
                        "execution": "sequential",
                        "pipelines": [["transcriber", "llm", "synthesizer"]],
                    },
                    "task_config": {
                        "hangup_after_silence": 15,
                        "call_terminate": 1800,
                    },
                    "tools_config": {
                        "llm_agent": {
                            "agent_type": "simple_llm_agent",
                            "agent_flow_type": "streaming",
                            "llm_config": {
                                "provider": provider,
                                "model": model,
                                "max_tokens": max_tokens,
                                "temperature": temperature,
                                "api_key": llm_api_key,
                            },
                        },
                        "synthesizer": {
                            "provider": "openai",
                            "provider_config": {
                                "voice": openai_tts_voice,
                                "model": "tts-1",
                                "api_key": llm_api_key,
                            },
                            "stream": True,
                            "buffer_size": 250,
                            "audio_format": "wav",
                        },
                        "transcriber": {
                            "provider": transcriber_provider,
                            "model": "nova-3",
                            "language": transcriber_language,
                            "stream": True,
                            "encoding": "linear16",
                            "sampling_rate": 16000,
                            "endpointing": 250,
                        },
                        "input": {
                            "provider": telephony,
                            "format": "wav",
                        },
                        "output": {
                            "provider": telephony,
                            "format": "wav",
                        },
                    },
                }
            ],
        },
        "agent_prompts": {
            "task_1": {
                "system_prompt": system_prompt,
            },
        },
    }


@router.post("/sync/{bot_id}")
async def sync_bolna_agent(bot_id: str):
    """
    Create or update a Bolna v2 agent from the bot's current config.
    Stores the returned agent_id back into the bot record.
    """
    bot = get_bot(bot_id)
    if not bot:
        raise HTTPException(status_code=404, detail="Bot not found")

    settings = get_settings()
    api_key = _get_bolna_key(settings, bot)
    if not api_key:
        raise HTTPException(status_code=400, detail="Bolna API key not configured in Settings")

    payload = _build_agent_payload(bot, settings)
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}

    bolna_cfg = bot.get("bolna_agent", {})
    existing_agent_id = bolna_cfg.get("bolna_agent_id", "")

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            if existing_agent_id:
                resp = await client.put(
                    f"{BOLNA_BASE}/v2/agent/{existing_agent_id}",
                    headers=headers,
                    json=payload,
                )
            else:
                resp = await client.post(
                    f"{BOLNA_BASE}/v2/agent",
                    headers=headers,
                    json=payload,
                )
            resp.raise_for_status()
            data = resp.json()

        agent_id = data.get("agent_id") or data.get("id") or existing_agent_id
        logger.info(f"Bolna v2 agent synced: bot={bot_id} agent_id={agent_id}")

        updated_bolna_cfg = {**bolna_cfg, "bolna_agent_id": agent_id}
        update_bot(bot_id, {"bolna_agent": updated_bolna_cfg})

        return {
            "status": "synced",
            "bolna_agent_id": agent_id,
            "action": "updated" if existing_agent_id else "created",
        }

    except httpx.HTTPStatusError as e:
        logger.error(f"Bolna API error on sync: {e.response.status_code} {e.response.text}")
        raise HTTPException(status_code=502, detail=f"Bolna API error: {e.response.text}")
    except Exception as e:
        logger.error(f"Bolna sync failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))


async def start_bolna_call(bot: dict, to_number: str, settings: dict) -> dict:
    """
    Internal helper — place an outbound call via Bolna.
    Called by call_routes when execution_mode == "bolna_agent".
    """
    bolna_cfg = bot.get("bolna_agent", {})
    agent_id = bolna_cfg.get("bolna_agent_id", "")

    if not agent_id:
        raise HTTPException(
            status_code=400,
            detail="Bolna agent not synced yet. Go to Bot Editor → Bolna Agent tab → click 'Sync to Bolna' first.",
        )

    api_key = _get_bolna_key(settings, bot)
    if not api_key:
        raise HTTPException(status_code=400, detail="Bolna API key not configured in Settings")

    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(
                f"{BOLNA_BASE}/call",
                headers=headers,
                json={
                    "agent_id": agent_id,
                    "recipient_phone_number": to_number,
                },
            )
            resp.raise_for_status()
            data = resp.json()

        call_id = data.get("call_id") or data.get("id") or ""
        logger.info(f"Bolna outbound call started: call_id={call_id} to={to_number}")

        # Create a local call log entry
        create_call({
            "bot_id": bot.get("id", ""),
            "bot_name": bot.get("name", ""),
            "call_sid": call_id,
            "caller_number": to_number,
            "telephony_provider": "bolna_agent",
            "status": "in-progress",
        })

        return {
            "provider": "bolna_agent",
            "call_id": call_id,
            "status": data.get("status", "in-progress"),
            "to": to_number,
        }

    except httpx.HTTPStatusError as e:
        logger.error(f"Bolna call API error: {e.response.status_code} {e.response.text}")
        raise HTTPException(status_code=502, detail=f"Bolna call error: {e.response.text}")
    except Exception as e:
        logger.error(f"Bolna call failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/callback")
async def bolna_callback(request: Request):
    """
    Bolna webhook endpoint — receives call status updates and transcript events.
    Configure this URL in your Bolna dashboard as the callback URL.
    URL: <server_url>/api/bolna/callback
    """
    try:
        data = await request.json()
    except Exception:
        data = {}

    event_type = data.get("event_type") or data.get("type", "")
    call_id = data.get("call_id") or data.get("id", "")

    logger.info(f"Bolna callback: event={event_type} call_id={call_id}")

    call = get_call_by_sid(call_id)
    if not call:
        return {"status": "ignored", "reason": "call not found"}

    if event_type in ("call_completed", "call_ended", "completed"):
        duration = data.get("duration") or data.get("duration_seconds", 0)
        update_call(call["id"], {
            "status": "completed",
            "ended_at": datetime.utcnow().isoformat(),
            "duration_seconds": int(duration),
        })

    elif event_type in ("call_failed", "failed"):
        update_call(call["id"], {
            "status": "failed",
            "ended_at": datetime.utcnow().isoformat(),
        })

    elif event_type in ("transcript", "transcription"):
        role = data.get("role", "user")
        text = data.get("text") or data.get("content", "")
        if text:
            append_transcript(call["id"], {"role": role, "text": text})

    return {"status": "ok"}
