from fastapi import APIRouter
from models.schemas import GlobalSettings
from storage.db import get_settings, update_settings

router = APIRouter(prefix="/api/settings", tags=["settings"])


def _mask(val: str) -> str:
    return val[:8] + "..." if len(val) > 8 else val


@router.get("")
async def read_settings():
    settings = get_settings()
    masked = dict(settings)
    for key in ("openai_api_key", "anthropic_api_key", "bolna_api_key", "cartesia_api_key"):
        masked[key] = _mask(masked.get(key, ""))
    if masked.get("twilio", {}).get("auth_token"):
        masked["twilio"] = dict(masked["twilio"])
        masked["twilio"]["auth_token"] = _mask(masked["twilio"]["auth_token"])
    if masked.get("exotel", {}).get("api_token"):
        masked["exotel"] = dict(masked["exotel"])
        masked["exotel"]["api_token"] = _mask(masked["exotel"]["api_token"])
    return masked


@router.get("/raw")
async def read_settings_raw():
    return get_settings()


@router.put("")
async def save_settings(payload: GlobalSettings):
    saved = update_settings(payload.model_dump())
    return {"status": "ok", "settings": saved}


@router.patch("")
async def patch_settings(payload: dict):
    saved = update_settings(payload)
    return {"status": "ok", "settings": saved}


@router.get("/cartesia/voices")
async def list_cartesia_voices():
    """Return a curated list of Cartesia voices."""
    return [
        {"voice_id": "a0e99841-438c-4a64-b679-ae501e7d6091", "name": "Barbershop Man", "language": "en", "gender": "male"},
        {"voice_id": "79a125e8-cd45-4c13-8a67-188112f4dd22", "name": "British Lady", "language": "en", "gender": "female"},
        {"voice_id": "b7d50908-b17c-442d-ad8d-810c63997ed9", "name": "California Girl", "language": "en", "gender": "female"},
        {"voice_id": "2ee87190-8f84-4925-97da-e52547f9462c", "name": "Child", "language": "en", "gender": "neutral"},
        {"voice_id": "95856005-0332-41b0-935f-352e296aa0df", "name": "Classy British Man", "language": "en", "gender": "male"},
        {"voice_id": "820a3788-2b37-4d21-847a-b65d8a68c99a", "name": "Calm Lady", "language": "en", "gender": "female"},
        {"voice_id": "d46abd1d-2d02-43e8-819f-51fb652c1c61", "name": "Nonfiction Man", "language": "en", "gender": "male"},
        {"voice_id": "9c0afbd4-e1a0-4d81-be8c-6a1a5e6cbb7d", "name": "Wise Man", "language": "en", "gender": "male"},
        {"voice_id": "248be419-c632-4f23-adf1-5324ed7dbf1d", "name": "Commercial Lady", "language": "en", "gender": "female"},
        {"voice_id": "bd9120b6-7761-47a6-a446-77ca49132781", "name": "Confident British Man", "language": "en", "gender": "male"},
        {"voice_id": "41534e16-2966-4c6b-9670-111411def906", "name": "Southern Man", "language": "en", "gender": "male"},
        {"voice_id": "11af83e2-23eb-452f-956e-7fee218ccb5c", "name": "German Conversational Woman", "language": "de", "gender": "female"},
        {"voice_id": "5c5ad5e7-1020-476b-8b91-fdcbe9cc313c", "name": "Spanish-Speaking Lady", "language": "es", "gender": "female"},
        {"voice_id": "db229dfe-f5de-4be4-91fd-7b077c158578", "name": "French Narrator Lady", "language": "fr", "gender": "female"},
        {"voice_id": "a167e0f3-df7e-4d52-a9c3-f949145efdab", "name": "Hindi-Speaking Lady", "language": "hi", "gender": "female"},
    ]


@router.get("/cartesia/models")
async def list_cartesia_models():
    return [
        {"id": "sonic-english", "name": "Sonic English", "description": "Best for English, low latency"},
        {"id": "sonic-multilingual", "name": "Sonic Multilingual", "description": "Supports 20+ languages"},
        {"id": "sonic-preview", "name": "Sonic Preview", "description": "Latest experimental features"},
    ]


@router.get("/llm/models")
async def list_llm_models():
    return {
        "openai": [
            {"id": "gpt-4o", "name": "GPT-4o", "description": "Best for voice + tool calls + multilingual"},
            {"id": "gpt-4o-mini", "name": "GPT-4o Mini", "description": "Fast and cost-effective"},
            {"id": "gpt-4.5-preview", "name": "GPT-4.5 Preview", "description": "Latest, improved reasoning"},
            {"id": "gpt-4-turbo", "name": "GPT-4 Turbo", "description": "128k context window"},
            {"id": "gpt-3.5-turbo", "name": "GPT-3.5 Turbo", "description": "Cheapest, basic use cases"},
        ],
        "anthropic": [
            {"id": "claude-opus-4-5", "name": "Claude Opus 4.5", "description": "Most capable"},
            {"id": "claude-sonnet-4-5", "name": "Claude Sonnet 4.5", "description": "Balanced performance"},
            {"id": "claude-haiku-4-5-20251001", "name": "Claude Haiku 4.5", "description": "Fastest, most compact"},
        ],
    }


@router.get("/tools/catalog")
async def list_tools_catalog():
    """Return all available tools that can be enabled per bot."""
    return [
        {
            "id": "check_eligibility",
            "name": "Check Loan Eligibility",
            "description": "Checks if customer qualifies for a loan based on income and employment. Hits your CRM/scoring API.",
            "category": "loan",
            "parameters": ["phone_number", "requested_amount", "employment_type", "monthly_income"],
            "has_webhook": True,
        },
        {
            "id": "get_customer_details",
            "name": "Get Customer Details",
            "description": "Fetches existing customer profile from CRM by phone number.",
            "category": "crm",
            "parameters": ["phone_number"],
            "has_webhook": True,
        },
        {
            "id": "create_lead",
            "name": "Create Lead",
            "description": "Creates a new loan lead in your CRM when customer shows interest.",
            "category": "crm",
            "parameters": ["phone_number", "loan_amount", "loan_purpose", "employment_type"],
            "has_webhook": True,
        },
        {
            "id": "schedule_callback",
            "name": "Schedule Callback",
            "description": "Books a callback slot when customer is busy or not ready now.",
            "category": "scheduling",
            "parameters": ["phone_number", "preferred_time", "notes"],
            "has_webhook": True,
        },
        {
            "id": "send_whatsapp",
            "name": "Send WhatsApp / SMS",
            "description": "Sends loan details, EMI calculator, or apply link to customer via WhatsApp/SMS.",
            "category": "communication",
            "parameters": ["phone_number", "message_type"],
            "has_webhook": True,
        },
        {
            "id": "transfer_to_agent",
            "name": "Transfer to Agent",
            "description": "Transfers call to a human loan specialist for complex queries or immediate applications.",
            "category": "escalation",
            "parameters": ["reason"],
            "has_webhook": False,
        },
    ]
