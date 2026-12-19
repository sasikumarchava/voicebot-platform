"""
Call management routes — outbound calls via Exotel (primary) or Twilio.

Exotel outbound API:
  POST https://api.exotel.com/v1/Accounts/{sid}/Calls/connect.json
  Docs: https://developer.exotel.com/api/#call-initiation
"""

import httpx
from fastapi import APIRouter, HTTPException
from loguru import logger

from models.schemas import CallStartRequest
from storage.db import get_all_calls, get_call, get_settings, get_bot
from routes.bolna_routes import start_bolna_call

router = APIRouter(prefix="/api/calls", tags=["calls"])


@router.get("")
async def list_calls():
    return get_all_calls()


@router.get("/{call_id}")
async def get_single_call(call_id: str):
    call = get_call(call_id)
    if not call:
        raise HTTPException(status_code=404, detail="Call not found")
    return call


@router.get("/debug/exotel")
async def debug_exotel_config():
    """
    Shows exactly what Exotel config is loaded and what API URL would be used.
    Helps diagnose 403 / wrong account_sid issues.
    Hit: GET /api/calls/debug/exotel
    """
    settings = get_settings()
    exotel_cfg = settings.get("exotel", {})
    account_sid = exotel_cfg.get("account_sid", "")
    base_url = exotel_cfg.get("base_url", "https://api.exotel.com/v1/Accounts")
    exo_phone = exotel_cfg.get("phone_number", "")
    api_key = exotel_cfg.get("api_key", "")
    api_token = exotel_cfg.get("api_token", "")
    server_url = settings.get("server_url", "")

    calls_url = f"{base_url}/{account_sid}/Calls.json"
    connect_url = f"{base_url}/{account_sid}/Calls/connect.json"
    voice_webhook = f"{server_url}/exotel/voice?bot_id=<bot_id>"

    return {
        "account_sid": account_sid,
        "base_url": base_url,
        "exo_phone": exo_phone,
        "api_key_set": bool(api_key),
        "api_token_set": bool(api_token),
        "server_url": server_url,
        "computed_calls_url": calls_url,
        "computed_connect_url": connect_url,
        "voice_webhook_url": voice_webhook,
        "note": "account_sid must be your Exotel SUBDOMAIN (e.g. 'mycompany'), NOT your API key",
    }


@router.post("/outbound")
async def initiate_outbound_call(payload: CallStartRequest):
    """
    Initiate an outbound call. Uses Exotel by default (primary focus),
    falls back to Twilio if the bot or request specifies it.
    """
    settings = get_settings()
    bot = get_bot(payload.bot_id)
    if not bot:
        raise HTTPException(status_code=404, detail="Bot not found")

    server_url = settings.get("server_url", "")
    if not server_url:
        raise HTTPException(status_code=400, detail="Server URL not configured in Settings")

    # If the bot uses Bolna Agent mode, delegate entirely to Bolna
    execution_mode = bot.get("execution_mode", "pipecat")
    if execution_mode == "bolna_agent":
        return await start_bolna_call(bot, payload.to_number, settings)

    # Determine telephony provider: request → bot config → global default
    provider = (
        payload.telephony_provider
        or bot.get("telephony_provider")
        or settings.get("default_telephony", "exotel")
    )
    # Normalise enum strings
    provider = str(provider).replace("TelephonyProvider.", "").lower()

    if provider == "twilio":
        return await _twilio_outbound(payload, settings, bot, server_url)
    else:
        return await _exotel_outbound(payload, settings, bot, server_url)


# --------------------------------------------------------------------------- #
# Exotel outbound                                                              #
# --------------------------------------------------------------------------- #

async def _exotel_outbound(payload: CallStartRequest, settings: dict, bot: dict, server_url: str):
    """
    Initiate an outbound AI bot call via Exotel.

    Uses Calls.json (NOT connect.json).
      - connect.json = click-to-call between two humans, never fetches ExoML
      - Calls.json   = outbound call that fetches our ExoML URL when customer answers
                       → our ExoML returns <Stream> → WebSocket opens → bot starts

    Params:
      From = ExoPhone (your DID, shown as caller ID to customer)
      To   = customer's number
      Url  = our /exotel/voice webhook — Exotel fetches this when customer answers
    """
    exotel_cfg = settings.get("exotel", {})
    api_key = exotel_cfg.get("api_key", "").strip()
    api_token = exotel_cfg.get("api_token", "").strip()
    account_sid = exotel_cfg.get("account_sid", "").strip()
    exo_phone = exotel_cfg.get("phone_number", "").strip()
    base_url = exotel_cfg.get("base_url", "https://api.exotel.com/v1/Accounts").strip().rstrip("/")

    if not all([api_key, api_token, account_sid, exo_phone]):
        raise HTTPException(
            status_code=400,
            detail="Exotel credentials incomplete. Configure api_key, api_token, account_sid, and phone_number in Settings.",
        )

    voice_url = f"{server_url}/exotel/voice?bot_id={payload.bot_id}"
    status_url = f"{server_url}/exotel/status"

    # Strip dashes, spaces from phone numbers — Exotel API rejects formatted numbers
    exo_phone_clean = exo_phone.replace("-", "").replace(" ", "").replace("(", "").replace(")", "")
    to_number_clean = payload.to_number.replace("-", "").replace(" ", "")

    logger.info(f"")
    logger.info(f"Exotel outbound config:")
    logger.info(f"  account_sid     : {account_sid!r}")
    logger.info(f"  base_url        : {base_url!r}")
    logger.info(f"  exo_phone       : {exo_phone!r} → cleaned: {exo_phone_clean!r}")
    logger.info(f"  to (customer)   : {payload.to_number!r} → cleaned: {to_number_clean!r}")
    logger.info(f"  voice_url       : {voice_url}")

    # connect.json — confirmed working for this account (initiates call, hits Url when answered)
    # Calls.json   — returns 403 for some account types (requires specific Exotel plan)
    # Try connect.json first, then Calls.json as fallback
    attempts = [
        {
            "label": "connect.json (From=customer, To=ExoPhone)",
            "url": f"{base_url}/{account_sid}/Calls/connect.json",
            "data": {
                "From": to_number_clean,       # customer — Exotel dials this first
                "To": exo_phone_clean,          # ExoPhone — connected when customer answers
                "CallerId": exo_phone_clean,
                "Url": voice_url,               # Exotel fetches this when call connects → ExoML
                "StatusCallback": status_url,
                "StatusCallbackContentType": "application/json",
                "Record": "false",
                "TimeLimit": "3600",
            },
        },
        {
            "label": "Calls.json (From=ExoPhone, To=customer)",
            "url": f"{base_url}/{account_sid}/Calls.json",
            "data": {
                "From": exo_phone_clean,        # ExoPhone (shown as caller ID)
                "To": to_number_clean,           # customer
                "Url": voice_url,
                "StatusCallback": status_url,
                "StatusCallbackContentType": "application/json",
                "Record": "false",
                "TimeLimit": "3600",
            },
        },
    ]

    last_error = None
    for attempt in attempts:
        label = attempt["label"]
        api_url = attempt["url"]
        post_data = attempt["data"]

        logger.info(f"Trying [{label}]: {api_url}")
        try:
            async with httpx.AsyncClient() as client:
                resp = await client.post(
                    api_url,
                    auth=(api_key, api_token),
                    data=post_data,
                    timeout=15.0,
                )

            logger.info(f"  Response: {resp.status_code}")
            logger.debug(f"  Body: {resp.text[:300]}")

            if resp.status_code in (200, 201):
                resp.raise_for_status()
                data = resp.json()
                call_info = data.get("Call", data)
                call_sid = call_info.get("Sid") or call_info.get("sid", "")
                status = call_info.get("Status") or call_info.get("status", "")
                logger.info(f"  SUCCESS via [{label}]: sid={call_sid} status={status}")
                return {
                    "provider": "exotel",
                    "call_sid": call_sid,
                    "status": status,
                    "to": payload.to_number,
                    "method": label,
                }
            else:
                logger.warning(f"  [{label}] failed with {resp.status_code}: {resp.text[:200]}")
                last_error = f"{resp.status_code}: {resp.text}"

        except httpx.HTTPStatusError as e:
            logger.warning(f"  [{label}] HTTP error {e.response.status_code}: {e.response.text[:200]}")
            last_error = f"{e.response.status_code}: {e.response.text}"
        except Exception as e:
            logger.warning(f"  [{label}] exception: {type(e).__name__}: {e}")
            last_error = str(e)

    # Both failed
    logger.error(f"All Exotel API attempts failed. Last error: {last_error}")
    logger.error(f"Check: 1) account_sid is your Exotel subdomain (not API key)")
    logger.error(f"       2) base_url matches your Exotel cluster (try api.in.exotel.com for India)")
    logger.error(f"       3) Your API key has outbound call permissions in Exotel dashboard")
    raise HTTPException(
        status_code=502,
        detail=(
            f"Exotel outbound failed after trying both Calls.json and connect.json. "
            f"Last error: {last_error}. "
            f"Check: (1) account_sid in Settings must be your Exotel subdomain/account name, not API key. "
            f"(2) Try changing base_url to https://api.in.exotel.com/v1/Accounts if you're in India."
        ),
    )


# --------------------------------------------------------------------------- #
# Twilio outbound                                                               #
# --------------------------------------------------------------------------- #

async def _twilio_outbound(payload: CallStartRequest, settings: dict, bot: dict, server_url: str):
    """Initiate an outbound call via Twilio REST API."""
    twilio_cfg = settings.get("twilio", {})
    account_sid = twilio_cfg.get("account_sid", "")
    auth_token = twilio_cfg.get("auth_token", "")
    from_number = twilio_cfg.get("phone_number", "")

    if not all([account_sid, auth_token, from_number]):
        raise HTTPException(
            status_code=400,
            detail="Twilio credentials incomplete. Configure in Settings.",
        )

    twiml_url = f"{server_url}/twilio/voice?bot_id={payload.bot_id}"

    try:
        async with httpx.AsyncClient() as client:
            resp = await client.post(
                f"https://api.twilio.com/2010-04-01/Accounts/{account_sid}/Calls.json",
                auth=(account_sid, auth_token),
                data={
                    "To": payload.to_number,
                    "From": from_number,
                    "Url": twiml_url,
                    "StatusCallback": f"{server_url}/twilio/status",
                    "StatusCallbackMethod": "POST",
                },
                timeout=15.0,
            )
            resp.raise_for_status()
            data = resp.json()
            logger.info(f"Twilio outbound call initiated: sid={data.get('sid')}")
            return {
                "provider": "twilio",
                "call_sid": data.get("sid"),
                "status": data.get("status"),
                "to": payload.to_number,
            }
    except httpx.HTTPStatusError as e:
        logger.error(f"Twilio API error: {e.response.text}")
        raise HTTPException(status_code=502, detail=f"Twilio error: {e.response.text}")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
