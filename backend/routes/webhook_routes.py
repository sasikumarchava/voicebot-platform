"""
Telephony webhook handlers for Exotel (primary) and Twilio (secondary).

Exotel endpoints:
  POST /exotel/voice            → returns ExoML to connect Media Stream
  POST /exotel/status           → call status updates
  WS   /exotel/ws/{bot_id}      → Pipecat bot (ExotelFrameSerializer)

Twilio endpoints:
  POST /twilio/voice            → returns TwiML to connect Media Stream
  POST /twilio/status           → call status updates
  WS   /twilio/ws/{bot_id}      → Pipecat bot (TwilioFrameSerializer)
"""

from datetime import datetime

from fastapi import APIRouter, Request, WebSocket, WebSocketDisconnect, Query
from fastapi.responses import Response
from loguru import logger

from pipeline.bot import run_bot
from storage.db import (
    create_call,
    update_call,
    get_call_by_sid,
    append_transcript,
    get_bot,
    get_settings,
)

router = APIRouter(tags=["webhooks"])


# =========================================================================== #
# EXOTEL                                                                       #
# =========================================================================== #

def _exotml_connect(ws_url: str) -> str:
    """ExoML to open a Media Stream WebSocket."""
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <Stream url="{ws_url}" />
  </Connect>
</Response>"""


@router.post("/exotel/voice")
async def exotel_voice(
    request: Request,
    bot_id: str = Query(default=None),
):
    """
    Exotel hits this when a call connects (inbound) or is answered (outbound).
    Returns ExoML that opens a Media Stream WebSocket to our bot.
    """
    form = await request.form()
    form_dict = dict(form)

    logger.info(f"")
    logger.info(f"{'='*60}")
    logger.info(f"EXOTEL /voice webhook received")
    logger.info(f"  Full form data: {form_dict}")
    logger.info(f"  bot_id param  : {bot_id}")

    call_sid = form.get("CallSid") or form.get("CallUUID", "unknown")
    caller = form.get("From") or form.get("from", "unknown")

    settings = get_settings()
    server_url = settings.get("server_url", "")
    logger.info(f"  server_url    : {server_url}")

    if not bot_id:
        bot_id = settings.get("default_bot_id")
        logger.info(f"  bot_id (default): {bot_id}")

    if not bot_id:
        logger.error("No bot_id found — returning error voice response")
        return Response(
            content='<?xml version="1.0"?><Response><Say>No bot configured.</Say></Response>',
            media_type="application/xml",
        )

    bot = get_bot(bot_id)
    if not bot:
        logger.error(f"Bot {bot_id} not found in database")
        return Response(
            content='<?xml version="1.0"?><Response><Say>Bot not found.</Say></Response>',
            media_type="application/xml",
        )

    if not server_url:
        logger.error("server_url is empty — WebSocket URL will be invalid! Set Server URL in Settings.")

    create_call({
        "bot_id": bot_id,
        "bot_name": bot.get("name", ""),
        "call_sid": call_sid,
        "caller_number": caller,
        "telephony_provider": "exotel",
        "status": "in-progress",
    })

    ws_base = server_url.replace("https://", "wss://").replace("http://", "ws://")
    ws_url = f"{ws_base}/exotel/ws/{bot_id}?call_sid={call_sid}"

    exoml = _exotml_connect(ws_url)
    logger.info(f"  call_sid      : {call_sid}")
    logger.info(f"  caller        : {caller}")
    logger.info(f"  ws_url        : {ws_url}")
    logger.info(f"  Returning ExoML:\n{exoml}")
    logger.info(f"{'='*60}")
    return Response(content=exoml, media_type="application/xml")


@router.post("/exotel/status")
async def exotel_status(request: Request):
    """Exotel call status callback."""
    form = await request.form()
    call_sid = form.get("CallSid") or form.get("CallUUID", "")
    status = form.get("Status") or form.get("CallStatus", "")
    duration = int(form.get("Duration", 0) or 0)

    call = get_call_by_sid(call_sid)
    if call:
        pipecat_status = "completed" if status in ("completed", "busy", "no-answer") else status
        updates = {"status": pipecat_status}
        if duration:
            updates["duration_seconds"] = duration
        if pipecat_status in ("completed", "failed"):
            updates["ended_at"] = datetime.utcnow().isoformat()
        update_call(call["id"], updates)
        logger.info(f"Exotel call {call_sid} status={status} duration={duration}s")

    return Response(content="", status_code=204)


@router.websocket("/exotel/ws/{bot_id}")
async def exotel_websocket(
    websocket: WebSocket,
    bot_id: str,
    call_sid: str = Query(default=""),
):
    """WebSocket for Exotel Media Streams → Pipecat bot."""
    logger.info(f"")
    logger.info(f"{'='*60}")
    logger.info(f"EXOTEL WebSocket connection incoming: bot={bot_id} call_sid={call_sid}")
    await websocket.accept()
    logger.info(f"EXOTEL WebSocket accepted")

    bot = get_bot(bot_id)
    settings = get_settings()

    if not bot:
        logger.error(f"Bot {bot_id} not found — closing WebSocket")
        await websocket.close(code=1008)
        return

    logger.info(f"Bot found: '{bot.get('name')}' execution_mode={bot.get('execution_mode','pipecat')}")

    call_record = get_call_by_sid(call_sid)
    call_id = call_record["id"] if call_record else call_sid
    logger.info(f"Call record: id={call_id}")

    async def on_transcript(role: str, text: str):
        append_transcript(call_id, {"role": role, "text": text})
        logger.info(f"[{call_id}] TRANSCRIPT [{role}]: {text}")

    try:
        logger.info(f"[{call_id}] Handing off to run_bot...")
        await run_bot(
            websocket=websocket,
            bot_config=bot,
            settings=settings,
            call_id=call_id,
            telephony="exotel",
            on_transcript=on_transcript,
        )
    except WebSocketDisconnect:
        logger.info(f"[{call_id}] Exotel WebSocket disconnected cleanly")
    except Exception as e:
        logger.exception(f"[{call_id}] Bot pipeline CRASHED: {type(e).__name__}: {e}")
    finally:
        logger.info(f"[{call_id}] Exotel WebSocket handler finishing — marking call completed")
        rec = get_call_by_sid(call_sid)
        if rec:
            update_call(rec["id"], {
                "status": "completed",
                "ended_at": datetime.utcnow().isoformat(),
            })


# =========================================================================== #
# TWILIO                                                                       #
# =========================================================================== #

def _twiml_connect(ws_url: str) -> str:
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <Stream url="{ws_url}">
      <Parameter name="track" value="inbound_track"/>
    </Stream>
  </Connect>
</Response>"""


@router.post("/twilio/voice")
async def twilio_voice(
    request: Request,
    bot_id: str = Query(default=None),
):
    form = await request.form()
    call_sid = form.get("CallSid", "unknown")
    caller = form.get("From", "unknown")

    settings = get_settings()
    server_url = settings.get("server_url", "")

    if not bot_id:
        bot_id = settings.get("default_bot_id")

    if not bot_id:
        return Response(
            content='<?xml version="1.0"?><Response><Say>No bot configured.</Say></Response>',
            media_type="application/xml",
        )

    bot = get_bot(bot_id)
    if not bot:
        return Response(
            content='<?xml version="1.0"?><Response><Say>Bot not found.</Say></Response>',
            media_type="application/xml",
        )

    create_call({
        "bot_id": bot_id,
        "bot_name": bot.get("name", ""),
        "call_sid": call_sid,
        "caller_number": caller,
        "telephony_provider": "twilio",
        "status": "in-progress",
    })

    ws_base = server_url.replace("https://", "wss://").replace("http://", "ws://")
    ws_url = f"{ws_base}/twilio/ws/{bot_id}?call_sid={call_sid}"

    logger.info(f"Twilio voice: bot={bot_id} call={call_sid} ws={ws_url}")
    return Response(content=_twiml_connect(ws_url), media_type="application/xml")


@router.post("/twilio/status")
async def twilio_status(request: Request):
    form = await request.form()
    call_sid = form.get("CallSid", "")
    status = form.get("CallStatus", "")
    duration = int(form.get("CallDuration", 0) or 0)

    call = get_call_by_sid(call_sid)
    if call:
        updates = {"status": "completed" if status == "completed" else status}
        if duration:
            updates["duration_seconds"] = duration
        if status in ("completed", "failed", "busy", "no-answer"):
            updates["ended_at"] = datetime.utcnow().isoformat()
        update_call(call["id"], updates)

    return Response(content="", status_code=204)


@router.websocket("/twilio/ws/{bot_id}")
async def twilio_websocket(
    websocket: WebSocket,
    bot_id: str,
    call_sid: str = Query(default=""),
):
    logger.info(f"TWILIO WebSocket connection incoming: bot={bot_id} call_sid={call_sid}")
    await websocket.accept()
    logger.info(f"TWILIO WebSocket accepted")

    bot = get_bot(bot_id)
    settings = get_settings()

    if not bot:
        logger.error(f"Bot {bot_id} not found — closing WebSocket")
        await websocket.close(code=1008)
        return

    call_record = get_call_by_sid(call_sid)
    call_id = call_record["id"] if call_record else call_sid

    async def on_transcript(role: str, text: str):
        append_transcript(call_id, {"role": role, "text": text})
        logger.info(f"[{call_id}] TRANSCRIPT [{role}]: {text}")

    try:
        await run_bot(
            websocket=websocket,
            bot_config=bot,
            settings=settings,
            call_id=call_id,
            telephony="twilio",
            on_transcript=on_transcript,
        )
    except WebSocketDisconnect:
        logger.info(f"[{call_id}] Twilio WebSocket disconnected cleanly")
    except Exception as e:
        logger.exception(f"[{call_id}] Bot pipeline CRASHED: {type(e).__name__}: {e}")
    finally:
        rec = get_call_by_sid(call_sid)
        if rec:
            update_call(rec["id"], {
                "status": "completed",
                "ended_at": datetime.utcnow().isoformat(),
            })
