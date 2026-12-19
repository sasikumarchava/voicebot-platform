import json
import os
import uuid
from datetime import datetime
from typing import Optional
from pathlib import Path

DATA_DIR = Path(__file__).parent / "data"
DATA_DIR.mkdir(exist_ok=True)

BOTS_FILE = DATA_DIR / "bots.json"
CALLS_FILE = DATA_DIR / "calls.json"
SETTINGS_FILE = DATA_DIR / "settings.json"
CAMPAIGNS_FILE = DATA_DIR / "campaigns.json"


def _read_json(path: Path) -> dict:
    if not path.exists():
        return {}
    with open(path) as f:
        return json.load(f)


def _write_json(path: Path, data: dict):
    with open(path, "w") as f:
        json.dump(data, f, indent=2, default=str)


# --- Bot CRUD ---

def get_all_bots() -> list:
    return list(_read_json(BOTS_FILE).values())


def get_bot(bot_id: str) -> Optional[dict]:
    return _read_json(BOTS_FILE).get(bot_id)


def create_bot(data: dict) -> dict:
    bots = _read_json(BOTS_FILE)
    bot_id = str(uuid.uuid4())
    now = datetime.utcnow().isoformat()
    bot = {**data, "id": bot_id, "created_at": now, "updated_at": now, "is_active": True}
    bots[bot_id] = bot
    _write_json(BOTS_FILE, bots)
    return bot


def update_bot(bot_id: str, data: dict) -> Optional[dict]:
    bots = _read_json(BOTS_FILE)
    if bot_id not in bots:
        return None
    bots[bot_id] = {**bots[bot_id], **data, "updated_at": datetime.utcnow().isoformat()}
    _write_json(BOTS_FILE, bots)
    return bots[bot_id]


def delete_bot(bot_id: str) -> bool:
    bots = _read_json(BOTS_FILE)
    if bot_id not in bots:
        return False
    del bots[bot_id]
    _write_json(BOTS_FILE, bots)
    return True


# --- Call Logs ---

def get_all_calls() -> list:
    calls = _read_json(CALLS_FILE)
    return sorted(calls.values(), key=lambda c: c.get("started_at", ""), reverse=True)


def get_call(call_id: str) -> Optional[dict]:
    return _read_json(CALLS_FILE).get(call_id)


def get_call_by_sid(call_sid: str) -> Optional[dict]:
    for call in _read_json(CALLS_FILE).values():
        if call.get("call_sid") == call_sid:
            return call
    return None


def create_call(data: dict) -> dict:
    calls = _read_json(CALLS_FILE)
    call_id = str(uuid.uuid4())
    now = datetime.utcnow().isoformat()
    call = {**data, "id": call_id, "started_at": now, "transcript": [], "duration_seconds": 0}
    calls[call_id] = call
    _write_json(CALLS_FILE, calls)
    return call


def update_call(call_id: str, data: dict) -> Optional[dict]:
    calls = _read_json(CALLS_FILE)
    if call_id not in calls:
        return None
    calls[call_id] = {**calls[call_id], **data}
    _write_json(CALLS_FILE, calls)
    return calls[call_id]


def append_transcript(call_id: str, entry: dict):
    calls = _read_json(CALLS_FILE)
    if call_id not in calls:
        return
    calls[call_id]["transcript"].append({**entry, "timestamp": datetime.utcnow().isoformat()})
    _write_json(CALLS_FILE, calls)


# --- Settings ---

def get_settings() -> dict:
    defaults = {
        "twilio": {"account_sid": "", "auth_token": "", "phone_number": ""},
        "exotel": {
            "api_key": "",
            "api_token": "",
            "account_sid": "",
            "phone_number": "",
            "base_url": "https://api.exotel.com/v1/Accounts",
        },
        "openai_api_key": "",
        "anthropic_api_key": "",
        "bolna_api_key": "",
        "cartesia_api_key": "",
        "server_url": "",
        "default_bot_id": None,
        "default_telephony": "exotel",
    }
    stored = _read_json(SETTINGS_FILE)
    return {**defaults, **stored}


def update_settings(data: dict) -> dict:
    current = get_settings()
    merged = {**current, **data}
    _write_json(SETTINGS_FILE, merged)
    return merged


# --- Campaigns ---

def get_all_campaigns() -> list:
    data = _read_json(CAMPAIGNS_FILE)
    return sorted(data.values(), key=lambda c: c.get("created_at", ""), reverse=True)


def get_campaign(campaign_id: str) -> Optional[dict]:
    return _read_json(CAMPAIGNS_FILE).get(campaign_id)


def create_campaign(data: dict) -> dict:
    campaigns = _read_json(CAMPAIGNS_FILE)
    cid = str(uuid.uuid4())
    now = datetime.utcnow().isoformat()
    campaign = {**data, "id": cid, "created_at": now, "updated_at": now,
                "contacts": [], "status": "draft", "started_at": "", "completed_at": ""}
    campaigns[cid] = campaign
    _write_json(CAMPAIGNS_FILE, campaigns)
    return campaign


def update_campaign(campaign_id: str, data: dict) -> Optional[dict]:
    campaigns = _read_json(CAMPAIGNS_FILE)
    if campaign_id not in campaigns:
        return None
    campaigns[campaign_id] = {**campaigns[campaign_id], **data, "updated_at": datetime.utcnow().isoformat()}
    _write_json(CAMPAIGNS_FILE, campaigns)
    return campaigns[campaign_id]


def delete_campaign(campaign_id: str) -> bool:
    campaigns = _read_json(CAMPAIGNS_FILE)
    if campaign_id not in campaigns:
        return False
    del campaigns[campaign_id]
    _write_json(CAMPAIGNS_FILE, campaigns)
    return True
