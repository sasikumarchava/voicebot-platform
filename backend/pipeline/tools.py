"""
Configurable tool registry for the loan bot.

Each tool can be enabled/disabled per-bot via the UI.
Tool handlers hit configurable webhook URLs or run built-in logic.

Supported tools:
  - check_eligibility    : Check loan eligibility for a customer
  - get_customer_details : Fetch CRM customer info by phone
  - create_lead          : Create a new lead in CRM
  - schedule_callback    : Book a callback slot
  - send_whatsapp        : Send WhatsApp/SMS with loan details
  - transfer_to_agent    : Transfer call to a human agent
  - handle_dtmf          : React to DTMF keypad input
"""

import httpx
from loguru import logger
from typing import Any


# --------------------------------------------------------------------------- #
# Built-in tool handlers                                                        #
# Each handler receives (function_name, tool_call, **kwargs)                   #
# and must return a dict that gets serialized back to the LLM as a tool result  #
# --------------------------------------------------------------------------- #

async def _webhook_call(url: str, payload: dict) -> dict:
    """POST payload to a webhook URL and return the JSON response."""
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(url, json=payload)
            resp.raise_for_status()
            return resp.json()
    except httpx.HTTPStatusError as e:
        logger.error(f"Tool webhook error {e.response.status_code}: {e.response.text}")
        return {"error": f"Webhook returned {e.response.status_code}", "success": False}
    except Exception as e:
        logger.error(f"Tool webhook failed: {e}")
        return {"error": str(e), "success": False}


async def handle_check_eligibility(function_name, tool_call, **kwargs):
    """Check if a customer is eligible for a loan."""
    args = tool_call.arguments
    phone = args.get("phone_number", "")
    amount = args.get("requested_amount", 0)
    employment = args.get("employment_type", "salaried")
    income = args.get("monthly_income", 0)
    tool_cfg = kwargs.get("tool_cfg", {})

    logger.info(f"Tool: check_eligibility phone={phone} amount={amount}")

    if tool_cfg.get("webhook_url"):
        return await _webhook_call(tool_cfg["webhook_url"], {
            "phone_number": phone, "requested_amount": amount,
            "employment_type": employment, "monthly_income": income,
        })

    # Built-in mock logic (replace with real CRM/scoring API)
    eligible = income >= 15000 and amount <= income * 60
    max_amount = min(amount * 1.2, income * 60) if eligible else 0
    return {
        "eligible": eligible,
        "max_eligible_amount": int(max_amount),
        "interest_rate": "12.5% per annum",
        "max_tenure_months": 60,
        "message": "Pre-approved" if eligible else "Currently not eligible",
    }


async def handle_get_customer_details(function_name, tool_call, **kwargs):
    """Fetch customer details from CRM by phone number."""
    args = tool_call.arguments
    phone = args.get("phone_number", "")
    tool_cfg = kwargs.get("tool_cfg", {})

    logger.info(f"Tool: get_customer_details phone={phone}")

    if tool_cfg.get("webhook_url"):
        return await _webhook_call(tool_cfg["webhook_url"], {"phone_number": phone})

    # Mock response — replace with real CRM call
    return {
        "found": True,
        "name": "Customer",
        "phone": phone,
        "existing_loans": 0,
        "credit_score": 720,
        "kyc_status": "verified",
    }


async def handle_create_lead(function_name, tool_call, **kwargs):
    """Create a new loan lead in the CRM."""
    args = tool_call.arguments
    tool_cfg = kwargs.get("tool_cfg", {})

    logger.info(f"Tool: create_lead {args}")

    if tool_cfg.get("webhook_url"):
        return await _webhook_call(tool_cfg["webhook_url"], args)

    # Mock — replace with real CRM API
    import uuid
    lead_id = str(uuid.uuid4())[:8].upper()
    return {
        "success": True,
        "lead_id": lead_id,
        "message": f"Lead {lead_id} created. Specialist will call within 2 hours.",
    }


async def handle_schedule_callback(function_name, tool_call, **kwargs):
    """Schedule a callback for the customer."""
    args = tool_call.arguments
    tool_cfg = kwargs.get("tool_cfg", {})

    logger.info(f"Tool: schedule_callback {args}")

    if tool_cfg.get("webhook_url"):
        return await _webhook_call(tool_cfg["webhook_url"], args)

    return {
        "success": True,
        "scheduled_time": args.get("preferred_time", "within 24 hours"),
        "message": "Callback scheduled successfully.",
    }


async def handle_send_whatsapp(function_name, tool_call, **kwargs):
    """Send WhatsApp/SMS with loan offer details."""
    args = tool_call.arguments
    tool_cfg = kwargs.get("tool_cfg", {})

    logger.info(f"Tool: send_whatsapp to={args.get('phone_number')}")

    if tool_cfg.get("webhook_url"):
        return await _webhook_call(tool_cfg["webhook_url"], args)

    return {"success": True, "message": "Loan details sent on WhatsApp/SMS."}


async def handle_transfer_to_agent(function_name, tool_call, **kwargs):
    """Signal to transfer the call to a human agent."""
    args = tool_call.arguments
    reason = args.get("reason", "customer request")
    logger.info(f"Tool: transfer_to_agent reason={reason}")
    return {
        "success": True,
        "action": "transfer",
        "reason": reason,
        "message": "Transferring to loan specialist now.",
    }


# --------------------------------------------------------------------------- #
# Tool definitions (OpenAI function-calling format)                            #
# --------------------------------------------------------------------------- #

TOOL_DEFINITIONS = {
    "check_eligibility": {
        "name": "check_eligibility",
        "description": "Check if a customer is eligible for a loan based on their income, employment type, and requested amount. Call this after collecting basic financial details.",
        "parameters": {
            "type": "object",
            "properties": {
                "phone_number": {"type": "string", "description": "Customer phone number"},
                "requested_amount": {"type": "number", "description": "Loan amount requested in INR"},
                "employment_type": {"type": "string", "enum": ["salaried", "self_employed", "business"], "description": "Type of employment"},
                "monthly_income": {"type": "number", "description": "Monthly income in INR"},
            },
            "required": ["phone_number", "requested_amount", "employment_type", "monthly_income"],
        },
        "handler": handle_check_eligibility,
    },
    "get_customer_details": {
        "name": "get_customer_details",
        "description": "Fetch existing customer details from CRM database using their phone number. Call this at the start of the conversation.",
        "parameters": {
            "type": "object",
            "properties": {
                "phone_number": {"type": "string", "description": "Customer's phone number"},
            },
            "required": ["phone_number"],
        },
        "handler": handle_get_customer_details,
    },
    "create_lead": {
        "name": "create_lead",
        "description": "Create a new loan lead in the CRM when customer shows interest. Call this when customer agrees to proceed.",
        "parameters": {
            "type": "object",
            "properties": {
                "name": {"type": "string", "description": "Customer full name"},
                "phone_number": {"type": "string", "description": "Customer phone number"},
                "loan_amount": {"type": "number", "description": "Requested loan amount in INR"},
                "loan_purpose": {"type": "string", "description": "Purpose of the loan"},
                "employment_type": {"type": "string", "description": "Employment type"},
                "monthly_income": {"type": "number", "description": "Monthly income in INR"},
                "language": {"type": "string", "description": "Language customer is speaking in"},
            },
            "required": ["phone_number", "loan_amount"],
        },
        "handler": handle_create_lead,
    },
    "schedule_callback": {
        "name": "schedule_callback",
        "description": "Schedule a callback when customer is busy or wants to talk later.",
        "parameters": {
            "type": "object",
            "properties": {
                "phone_number": {"type": "string", "description": "Customer phone number"},
                "preferred_time": {"type": "string", "description": "Preferred callback time e.g. 'tomorrow morning', '3pm today'"},
                "notes": {"type": "string", "description": "Any notes about the customer interest"},
            },
            "required": ["phone_number", "preferred_time"],
        },
        "handler": handle_schedule_callback,
    },
    "send_whatsapp": {
        "name": "send_whatsapp",
        "description": "Send loan offer details to customer via WhatsApp or SMS. Use when customer asks for details to be sent.",
        "parameters": {
            "type": "object",
            "properties": {
                "phone_number": {"type": "string", "description": "Customer phone number"},
                "message_type": {"type": "string", "enum": ["loan_details", "emi_calculator", "apply_link"], "description": "Type of message to send"},
            },
            "required": ["phone_number", "message_type"],
        },
        "handler": handle_send_whatsapp,
    },
    "transfer_to_agent": {
        "name": "transfer_to_agent",
        "description": "Transfer the call to a human loan specialist. Use when customer has complex questions or is ready to apply immediately.",
        "parameters": {
            "type": "object",
            "properties": {
                "reason": {"type": "string", "description": "Reason for transfer"},
            },
            "required": ["reason"],
        },
        "handler": handle_transfer_to_agent,
    },
}


def get_tools_for_llm(enabled_tools: list[str]) -> list[dict]:
    """Return OpenAI-format tool definitions for enabled tools."""
    tools = []
    for name in enabled_tools:
        if name in TOOL_DEFINITIONS:
            defn = TOOL_DEFINITIONS[name]
            tools.append({
                "type": "function",
                "function": {
                    "name": defn["name"],
                    "description": defn["description"],
                    "parameters": defn["parameters"],
                },
            })
    return tools


def register_tools(llm, enabled_tools: list[str], tool_configs: dict):
    """Register all enabled tool handlers with the LLM service."""
    for name in enabled_tools:
        if name not in TOOL_DEFINITIONS:
            logger.warning(f"Unknown tool: {name}")
            continue
        defn = TOOL_DEFINITIONS[name]
        tool_cfg = tool_configs.get(name, {})

        async def make_handler(handler_fn, cfg):
            async def _handler(function_name, tool_call, **kwargs):
                return await handler_fn(function_name, tool_call, tool_cfg=cfg, **kwargs)
            return _handler

        import asyncio
        handler = asyncio.get_event_loop().run_until_complete(
            make_handler(defn["handler"], tool_cfg)
        ) if False else None

        # Use closure to capture the right handler + config
        def _register(tool_name, fn, cfg):
            async def _h(function_name, tool_call, **kw):
                return await fn(function_name, tool_call, tool_cfg=cfg, **kw)
            llm.register_function(tool_name, _h)
            logger.info(f"Tool registered: {tool_name}")

        _register(name, defn["handler"], tool_cfg)
