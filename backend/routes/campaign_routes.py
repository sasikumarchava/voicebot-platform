"""
Campaign routes — bulk outbound calling.

A Campaign groups phone contacts with a bot. Running it calls each contact
sequentially via the bot's execution mode (bolna_agent → Bolna API, pipecat → Exotel/Twilio).
"""
import asyncio
from datetime import datetime
from fastapi import APIRouter, HTTPException
from loguru import logger

from storage.db import (
    get_all_campaigns, get_campaign, create_campaign,
    update_campaign, delete_campaign, get_bot, get_settings,
)
from routes.bolna_routes import start_bolna_call

router = APIRouter(prefix="/api/campaigns", tags=["campaigns"])

# module-level runner state
_running: dict[str, asyncio.Task] = {}
_paused: set[str] = set()


async def _dispatch_call(bot: dict, to_number: str, settings: dict) -> str:
    """Place one outbound call. Returns call_id/sid string."""
    mode = bot.get("execution_mode", "pipecat")
    if mode == "bolna_agent":
        result = await start_bolna_call(bot, to_number, settings)
        return result.get("call_id", "")

    # pipecat mode — trigger via Exotel or Twilio
    from routes.call_routes import _exotel_outbound, _twilio_outbound
    from models.schemas import CallStartRequest
    provider = str(bot.get("telephony_provider", "exotel")).replace("TelephonyProvider.", "").lower()
    server_url = settings.get("server_url", "")
    payload = CallStartRequest(bot_id=bot["id"], to_number=to_number)
    if provider == "twilio":
        result = await _twilio_outbound(payload, settings, bot, server_url)
        return result.get("call_sid", "")
    else:
        result = await _exotel_outbound(payload, settings, bot, server_url)
        return result.get("call_sid", "")


async def _campaign_runner(campaign_id: str, delay_seconds: float = 3.0):
    logger.info(f"[Campaign {campaign_id[:8]}] Runner started")
    try:
        while True:
            campaign = get_campaign(campaign_id)
            if not campaign:
                break

            if campaign_id in _paused:
                logger.info(f"[Campaign {campaign_id[:8]}] Paused")
                update_campaign(campaign_id, {"status": "paused"})
                break

            contacts = campaign.get("contacts", [])
            idx = next((i for i, c in enumerate(contacts) if c["status"] == "pending"), None)
            if idx is None:
                logger.info(f"[Campaign {campaign_id[:8]}] Completed")
                update_campaign(campaign_id, {"status": "completed", "completed_at": datetime.utcnow().isoformat()})
                break

            contact = contacts[idx]
            contacts[idx] = {**contact, "status": "calling", "called_at": datetime.utcnow().isoformat()}
            update_campaign(campaign_id, {"contacts": contacts})

            try:
                bot = get_bot(campaign["bot_id"])
                if not bot:
                    raise ValueError("Bot not found")
                settings = get_settings()
                call_id = await _dispatch_call(bot, contact["phone"], settings)
                contacts[idx] = {**contacts[idx], "status": "completed", "call_id": call_id}
                logger.info(f"[Campaign {campaign_id[:8]}] Called {contact['phone']} → {call_id}")
            except Exception as e:
                logger.error(f"[Campaign {campaign_id[:8]}] Failed {contact['phone']}: {e}")
                contacts[idx] = {**contacts[idx], "status": "failed"}

            update_campaign(campaign_id, {"contacts": contacts})
            await asyncio.sleep(delay_seconds)

    except Exception as e:
        logger.error(f"[Campaign {campaign_id[:8]}] Runner error: {e}")
        update_campaign(campaign_id, {"status": "paused"})
    finally:
        _running.pop(campaign_id, None)
        _paused.discard(campaign_id)


# --- CRUD ---

@router.get("")
async def list_campaigns():
    campaigns = get_all_campaigns()
    for c in campaigns:
        c["is_running"] = c["id"] in _running
    return campaigns


@router.post("")
async def create_new_campaign(payload: dict):
    name = payload.get("name", "").strip()
    bot_id = payload.get("bot_id", "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="name is required")
    if not bot_id:
        raise HTTPException(status_code=400, detail="bot_id is required")
    bot = get_bot(bot_id)
    if not bot:
        raise HTTPException(status_code=404, detail="Bot not found")
    return create_campaign({
        "name": name,
        "description": payload.get("description", ""),
        "bot_id": bot_id,
        "bot_name": bot.get("name", ""),
    })


@router.get("/{campaign_id}")
async def get_campaign_detail(campaign_id: str):
    c = get_campaign(campaign_id)
    if not c:
        raise HTTPException(status_code=404, detail="Campaign not found")
    c["is_running"] = campaign_id in _running
    return c


@router.put("/{campaign_id}")
async def update_campaign_detail(campaign_id: str, payload: dict):
    if not get_campaign(campaign_id):
        raise HTTPException(status_code=404, detail="Campaign not found")
    allowed = {k: v for k, v in payload.items() if k in ("name", "description", "bot_id")}
    if "bot_id" in allowed:
        bot = get_bot(allowed["bot_id"])
        if bot:
            allowed["bot_name"] = bot.get("name", "")
    return update_campaign(campaign_id, allowed)


@router.delete("/{campaign_id}")
async def delete_campaign_route(campaign_id: str):
    if campaign_id in _running:
        raise HTTPException(status_code=400, detail="Pause the campaign before deleting")
    if not delete_campaign(campaign_id):
        raise HTTPException(status_code=404, detail="Campaign not found")
    return {"status": "deleted"}


# --- Contacts ---

@router.post("/{campaign_id}/contacts")
async def add_contacts(campaign_id: str, payload: dict):
    campaign = get_campaign(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
    if campaign_id in _running:
        raise HTTPException(status_code=400, detail="Cannot modify contacts while running")

    existing = campaign.get("contacts", [])
    existing_phones = {c["phone"] for c in existing}

    added = []
    for c in payload.get("contacts", []):
        phone = str(c.get("phone", "")).strip()
        if phone and phone not in existing_phones:
            added.append({
                "phone": phone,
                "name": str(c.get("name", "")).strip(),
                "status": "pending",
                "call_id": "",
                "called_at": "",
            })
            existing_phones.add(phone)

    update_campaign(campaign_id, {"contacts": existing + added})
    return {"added": len(added), "total": len(existing) + len(added)}


@router.delete("/{campaign_id}/contacts")
async def clear_contacts(campaign_id: str):
    campaign = get_campaign(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
    if campaign_id in _running:
        raise HTTPException(status_code=400, detail="Cannot clear contacts while running")
    update_campaign(campaign_id, {"contacts": []})
    return {"status": "cleared"}


# --- Control ---

@router.post("/{campaign_id}/run")
async def run_campaign(campaign_id: str):
    campaign = get_campaign(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
    if campaign_id in _running:
        raise HTTPException(status_code=400, detail="Already running")

    pending = [c for c in campaign.get("contacts", []) if c["status"] == "pending"]
    if not pending:
        raise HTTPException(status_code=400, detail="No pending contacts")

    if not get_bot(campaign["bot_id"]):
        raise HTTPException(status_code=400, detail="Bot not found")

    _paused.discard(campaign_id)
    update_campaign(campaign_id, {"status": "running", "started_at": datetime.utcnow().isoformat()})
    task = asyncio.create_task(_campaign_runner(campaign_id))
    _running[campaign_id] = task
    return {"status": "running", "pending": len(pending)}


@router.post("/{campaign_id}/pause")
async def pause_campaign(campaign_id: str):
    if not get_campaign(campaign_id):
        raise HTTPException(status_code=404, detail="Campaign not found")
    _paused.add(campaign_id)
    return {"status": "pausing"}


@router.post("/{campaign_id}/reset")
async def reset_campaign(campaign_id: str):
    campaign = get_campaign(campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
    if campaign_id in _running:
        raise HTTPException(status_code=400, detail="Pause the campaign first")
    contacts = [{**c, "status": "pending", "call_id": "", "called_at": ""} for c in campaign.get("contacts", [])]
    update_campaign(campaign_id, {"contacts": contacts, "status": "draft", "completed_at": "", "started_at": ""})
    return {"status": "reset", "count": len(contacts)}
