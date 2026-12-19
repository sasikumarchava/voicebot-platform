from fastapi import APIRouter, HTTPException
from models.schemas import BotConfigCreate, BotConfigUpdate
from storage.db import get_all_bots, get_bot, create_bot, update_bot, delete_bot

router = APIRouter(prefix="/api/bots", tags=["bots"])


@router.get("")
async def list_bots():
    return get_all_bots()


@router.post("", status_code=201)
async def create_new_bot(payload: BotConfigCreate):
    return create_bot(payload.model_dump())


@router.get("/{bot_id}")
async def get_single_bot(bot_id: str):
    bot = get_bot(bot_id)
    if not bot:
        raise HTTPException(status_code=404, detail="Bot not found")
    return bot


@router.patch("/{bot_id}")
async def update_existing_bot(bot_id: str, payload: BotConfigUpdate):
    updates = {k: v for k, v in payload.model_dump().items() if v is not None}
    bot = update_bot(bot_id, updates)
    if not bot:
        raise HTTPException(status_code=404, detail="Bot not found")
    return bot


@router.delete("/{bot_id}", status_code=204)
async def remove_bot(bot_id: str):
    if not delete_bot(bot_id):
        raise HTTPException(status_code=404, detail="Bot not found")


@router.post("/{bot_id}/duplicate", status_code=201)
async def duplicate_bot(bot_id: str):
    bot = get_bot(bot_id)
    if not bot:
        raise HTTPException(status_code=404, detail="Bot not found")
    new_data = {k: v for k, v in bot.items() if k not in ("id", "created_at", "updated_at")}
    new_data["name"] = f"{new_data['name']} (copy)"
    return create_bot(new_data)
