# Pipecat VoiceBot Platform

A generic, UI-configurable voice bot orchestration framework built on [Pipecat](https://github.com/pipecat-ai/pipecat).

## Stack

| Component | Technology |
|-----------|-----------|
| **Framework** | Pipecat 1.x |
| **Telephony** | Twilio Media Streams |
| **Transcription (STT)** | Bolna AI (WebSocket real-time) |
| **LLM (default)** | OpenAI GPT-4o / GPT-4o Mini |
| **LLM (optional)** | Anthropic Claude |
| **Voice (TTS)** | Cartesia Sonic |
| **Backend** | FastAPI + Python 3.13 |
| **Frontend** | React + TypeScript + Tailwind |

## Pipeline Flow

```
Caller → Twilio Phone
  → WebSocket (Media Streams)
  → Pipecat Bot
    → Bolna AI STT  (speech → text)
    → OpenAI LLM    (text → response)
    → Cartesia TTS  (response → voice)
  → Caller
```

## Project Structure

```
Pipecat-demo/
├── backend/
│   ├── main.py                   FastAPI app + SPA serving
│   ├── pipeline/
│   │   ├── bot.py                Pipecat pipeline assembly
│   │   └── services/
│   │       └── bolna_stt.py      Custom Bolna AI STT service
│   ├── routes/
│   │   ├── config_routes.py      Bot CRUD API
│   │   ├── settings_routes.py    Global settings + voice/model lists
│   │   ├── call_routes.py        Call management + outbound calls
│   │   └── webhook_routes.py     Twilio webhooks + WebSocket handler
│   ├── storage/
│   │   └── db.py                 JSON file-based storage
│   └── models/schemas.py         Pydantic models
├── frontend/
│   └── src/pages/
│       ├── Dashboard.tsx          Overview + quick setup
│       ├── BotsPage.tsx           Bot list
│       ├── BotEditor.tsx          Full bot configuration UI
│       ├── CallsPage.tsx          Call logs + outbound dialer
│       ├── CallDetail.tsx         Call transcript viewer
│       └── SettingsPage.tsx       Global API keys + Twilio setup
└── start.sh                       Dev server launcher
```

## Quick Start

### 1. Install Dependencies

```bash
# Backend
pip3 install -r backend/requirements.txt

# Frontend
cd frontend && npm install
```

### 2. Configure API Keys

Start the server, open [http://localhost:3000/settings](http://localhost:3000/settings), and enter:

- **OpenAI API Key** — `sk-...` (required for default LLM)
- **Bolna AI API Key** — from your Bolna dashboard
- **Cartesia API Key** — from [cartesia.ai](https://cartesia.ai)
- **Twilio** — Account SID, Auth Token, Phone Number
- **Server URL** — your public ngrok URL (see step 3)

### 3. Expose Local Server (for Twilio Webhooks)

```bash
ngrok http 8000
```

Copy the `https://xxxx.ngrok.io` URL and paste it into Settings → Server URL.

### 4. Start Servers

```bash
# Start both backend + frontend
./start.sh

# Or separately:
cd backend && python3 main.py    # :8000
cd frontend && npm run dev        # :3000
```

### 5. Configure Twilio

Go to your [Twilio Console](https://console.twilio.com) → Phone Numbers → Active Numbers → your number:

- **Voice webhook (POST):** `https://your-ngrok.io/twilio/voice`
- **Status callback (POST):** `https://your-ngrok.io/twilio/status`

Or route to a specific bot: `https://your-ngrok.io/twilio/voice?bot_id=YOUR_BOT_ID`

### 6. Create Your First Bot

Open [http://localhost:3000/bots/new](http://localhost:3000/bots/new) and configure:

- **System Prompt** — the bot's personality and role
- **LLM** — provider + model (OpenAI default: GPT-4o Mini)
- **Transcription** — Bolna AI settings (language, encoding)
- **Voice** — Cartesia voice + speed + emotion

Call your Twilio number to test!

## API Reference

```
GET  /api/bots          List all bots
POST /api/bots          Create bot
GET  /api/bots/:id      Get bot
PATCH /api/bots/:id     Update bot
DEL  /api/bots/:id      Delete bot

GET  /api/settings      Get settings (masked)
PUT  /api/settings      Save all settings
GET  /api/settings/cartesia/voices   List Cartesia voices
GET  /api/settings/llm/models        List LLM models

GET  /api/calls         List call logs
GET  /api/calls/:id     Get call + transcript
POST /api/calls/outbound  Start outbound call

POST /twilio/voice      Twilio voice webhook (returns TwiML)
POST /twilio/status     Call status callback
WS   /twilio/ws/:bot_id Pipecat bot WebSocket
GET  /docs              OpenAPI docs
```

## Customization

### Adding a New STT Provider

Extend `WebsocketSTTService` from `pipecat.services.stt_service`:

```python
class MySTTService(WebsocketSTTService):
    async def _connect_websocket(self): ...
    async def _disconnect_websocket(self): ...
    async def _receive_messages(self): ...
    async def run_stt(self, audio: bytes): ...
```

### Adding a New LLM Provider

Add a branch in `pipeline/bot.py` → `run_bot()`:

```python
elif provider == "myProvider":
    from pipecat.services.myprovider.llm import MyLLMService
    llm = MyLLMService(api_key=..., model=...)
```

### Switching to a Different TTS

Replace `CartesiaTTSService` in `pipeline/bot.py` with any `TTSService` subclass.
