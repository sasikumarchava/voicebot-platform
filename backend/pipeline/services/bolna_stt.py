"""
Bolna AI Speech-to-Text service for Pipecat 1.x.

Extends WebsocketSTTService to integrate with Bolna AI's real-time
WebSocket transcription API (wss://api.bolna.dev/transcribe).
"""

import asyncio
import json
import base64
from collections.abc import AsyncGenerator

from loguru import logger

from pipecat.frames.frames import (
    AudioRawFrame,
    CancelFrame,
    EndFrame,
    Frame,
    InterimTranscriptionFrame,
    StartFrame,
    TranscriptionFrame,
)
from pipecat.services.stt_service import WebsocketSTTService
from pipecat.transcriptions.language import Language

from websockets.asyncio.client import connect as ws_connect
from websockets.exceptions import ConnectionClosed


BOLNA_LANGUAGE_MAP = {
    "en": Language.EN,
    "hi": Language.HI,
    "es": Language.ES,
    "fr": Language.FR,
    "de": Language.DE,
    "pt": Language.PT,
    "ar": Language.AR,
    "ja": Language.JA,
    "zh": Language.ZH,
}


class BolnaSTTService(WebsocketSTTService):
    """
    Bolna AI real-time speech-to-text via WebSocket.
    """

    def __init__(
        self,
        *,
        api_key: str,
        api_url: str = "wss://api.bolna.dev/transcribe",
        language: str = "en",
        sample_rate: int = 8000,
        encoding: str = "mulaw",
        call_id: str = "",
        **kwargs,
    ):
        super().__init__(**kwargs)
        self._api_key = api_key
        self._api_url = api_url
        self._language = language
        self._encoding = encoding
        self._send_sample_rate = sample_rate
        self._call_id = call_id
        self._audio_chunks_sent = 0
        self._messages_received = 0

    async def _connect_websocket(self):
        """Open the WebSocket connection to Bolna AI."""
        cid = self._call_id
        logger.info(f"[{cid}] BolnaSTT: Connecting to {self._api_url}...")
        logger.info(f"[{cid}] BolnaSTT:   language={self._language} sample_rate={self._send_sample_rate} encoding={self._encoding}")
        logger.info(f"[{cid}] BolnaSTT:   api_key={'SET ('+str(len(self._api_key))+' chars)' if self._api_key else 'MISSING!'}")

        if not self._api_key:
            logger.error(f"[{cid}] BolnaSTT: No API key — transcription will NOT work!")

        try:
            self._ws = await ws_connect(
                self._api_url,
                additional_headers={"Authorization": f"Bearer {self._api_key}"},
                ping_interval=20,
                ping_timeout=20,
            )
            logger.info(f"[{cid}] BolnaSTT: WebSocket connected successfully")

            config = {
                "type": "config",
                "language": self._language,
                "sample_rate": self._send_sample_rate,
                "encoding": self._encoding,
                "interim_results": True,
                "punctuate": True,
                "utterance_end_ms": 1000,
            }
            await self._ws.send(json.dumps(config))
            logger.info(f"[{cid}] BolnaSTT: Config sent: {config}")

        except Exception as e:
            logger.error(f"[{cid}] BolnaSTT: Connection FAILED: {type(e).__name__}: {e}")
            raise

    async def _disconnect_websocket(self):
        """Close the Bolna WebSocket connection."""
        cid = self._call_id
        if self._ws:
            try:
                await self._ws.send(json.dumps({"type": "stop"}))
                await self._ws.close()
            except Exception as e:
                logger.debug(f"[{cid}] BolnaSTT: Error during disconnect (ok): {e}")
            self._ws = None
        logger.info(f"[{cid}] BolnaSTT: Disconnected (sent {self._audio_chunks_sent} audio chunks, received {self._messages_received} messages)")

    async def _receive_messages(self):
        """Receive and process transcription messages from Bolna AI."""
        cid = self._call_id
        logger.info(f"[{cid}] BolnaSTT: Listening for transcription messages...")
        try:
            async for raw in self._ws:
                self._messages_received += 1
                logger.debug(f"[{cid}] BolnaSTT: Raw message #{self._messages_received}: {str(raw)[:200]}")
                try:
                    msg = json.loads(raw)
                    await self._handle_bolna_message(msg)
                except json.JSONDecodeError:
                    logger.warning(f"[{cid}] BolnaSTT: Non-JSON message: {raw[:100]}")
        except ConnectionClosed as e:
            logger.warning(f"[{cid}] BolnaSTT: Connection closed by server: code={e.code} reason={e.reason}")
        except Exception as e:
            logger.error(f"[{cid}] BolnaSTT: Receive loop error: {type(e).__name__}: {e}")

    async def run_stt(self, audio: bytes) -> AsyncGenerator[Frame, None]:
        """Send audio chunk to Bolna AI for transcription."""
        cid = self._call_id
        if self._ws is None:
            logger.warning(f"[{cid}] BolnaSTT: run_stt called but WebSocket is None — skipping")
            return

        try:
            audio_b64 = base64.b64encode(audio).decode("utf-8")
            payload = {
                "type": "audio",
                "data": audio_b64,
                "encoding": self._encoding,
                "sample_rate": self._send_sample_rate,
            }
            await self._ws.send(json.dumps(payload))
            self._audio_chunks_sent += 1

            if self._audio_chunks_sent % 100 == 1:
                logger.debug(f"[{cid}] BolnaSTT: Sent audio chunk #{self._audio_chunks_sent} ({len(audio)} bytes raw)")

        except Exception as e:
            logger.error(f"[{cid}] BolnaSTT: Failed to send audio chunk #{self._audio_chunks_sent}: {type(e).__name__}: {e}")

        return
        yield  # make this an async generator

    async def _handle_bolna_message(self, msg: dict):
        cid = self._call_id
        msg_type = msg.get("type", "")
        text = msg.get("text", "") or msg.get("transcript", "")
        is_final = msg.get("is_final", False) or msg_type in ("final", "utterance_end")

        if not text:
            logger.debug(f"[{cid}] BolnaSTT: Empty text in message type={msg_type}")
            return

        language = BOLNA_LANGUAGE_MAP.get(self._language, Language.EN)

        if is_final:
            logger.info(f"[{cid}] BolnaSTT: FINAL transcript: '{text}'")
            frame = TranscriptionFrame(
                text=text,
                user_id="",
                timestamp="",
                language=language,
            )
            await self.push_frame(frame)
        elif msg_type in ("interim", "partial"):
            logger.debug(f"[{cid}] BolnaSTT: interim: '{text}'")
            frame = InterimTranscriptionFrame(
                text=text,
                user_id="",
                timestamp="",
                language=language,
            )
            await self.push_frame(frame)
        else:
            logger.debug(f"[{cid}] BolnaSTT: Unhandled message type={msg_type} text='{text}'")
