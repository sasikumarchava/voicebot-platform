"""
Pipecat VoiceBot Orchestration Platform
Entry point for the FastAPI backend.
"""

import sys
import os
sys.path.insert(0, os.path.dirname(__file__))

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pathlib import Path
from loguru import logger

from routes import bots_router, settings_router, calls_router, webhooks_router, bolna_router, campaigns_router

app = FastAPI(
    title="Pipecat VoiceBot Platform",
    description="Orchestration platform for Pipecat voice bots with Twilio, Bolna AI, and Cartesia",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# API routes
app.include_router(bots_router)
app.include_router(settings_router)
app.include_router(calls_router)
app.include_router(webhooks_router)
app.include_router(bolna_router)
app.include_router(campaigns_router)


@app.get("/health")
async def health():
    return {"status": "ok", "service": "pipecat-voicebot-platform"}


# Serve React frontend from /frontend/dist
FRONTEND_DIST = Path(__file__).parent.parent / "frontend" / "dist"

if FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        # API routes handled above; everything else → React SPA
        if full_path.startswith("api/") or full_path.startswith("twilio/"):
            from fastapi import HTTPException
            raise HTTPException(status_code=404)
        index = FRONTEND_DIST / "index.html"
        return FileResponse(index)
else:
    logger.warning("Frontend dist not found — run `npm run build` in /frontend")


if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", 8081))
    reload = os.environ.get("ENVIRONMENT", "development") == "development"
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=reload, log_level="info")
