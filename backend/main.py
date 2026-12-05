import json
import logging
import os
import re
import threading
import time

from pathlib import Path
from typing import Literal
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from google import genai
from google.genai import types
from pydantic import BaseModel, Field


# ==================================================
# JESSY AI V4.3
# UBINTZE TECHNOLOGIES
# Founder: TEJAS GOWDA C
# Co-Founder & CEO: BINDHUSHREE L
# ==================================================


# ------------------------------------------
# CONFIGURATION
# ------------------------------------------

PROJECT_ROOT = Path(__file__).resolve().parent.parent

load_dotenv(PROJECT_ROOT / ".env")

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("jessy_ai")

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")

MODEL = os.getenv(
    "GEMINI_MODEL",
    "gemini-3.5-flash-lite"
)

FALLBACK_MODEL = os.getenv(
    "GEMINI_FALLBACK_MODEL",
    "gemini-3.8-flash"
)

RETRYABLE_STATUS_CODES = [408, 429, 500, 502, 503, 504]

gemini_client = (
    genai.Client(
        api_key=GEMINI_API_KEY,
        http_options=types.HttpOptions(
            retry_options=types.HttpRetryOptions(
                attempts=3,
                initial_delay=1.0,
                max_delay=8.0,
                exp_base=2.0,
                jitter=1.0,
                http_status_codes=RETRYABLE_STATUS_CODES,
            )
        ),
    )
    if GEMINI_API_KEY
    else None
)


# ------------------------------------------
# OPENSTREETMAP CONFIGURATION
# ------------------------------------------

PHOTON_API_URL = os.getenv(
    "PHOTON_API_URL",
    "https://photon.komoot.io/api/"
)

OVERPASS_API_URL = os.getenv(
    "OVERPASS_API_URL",
    "https://overpass-api.de/api/interpreter"
)

OVERPASS_FALLBACK_API_URL = os.getenv(
    "OVERPASS_FALLBACK_API_URL",
    "https://overpass.private.coffee/api/interpreter"
)

OVERPASS_SECONDARY_API_URL = os.getenv(
    "OVERPASS_SECONDARY_API_URL",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter"
)

OSM_USER_AGENT = "JESSY-AI/4.3 (https://jesssy-ai.vercel.app)"

OSM_CACHE_TTL_SECONDS = 900

_OSM_CACHE = {}
_OSM_SEARCH_LOCK = threading.Lock()
_GEOCODER_RATE_LOCK = threading.Lock()
_LAST_GEOCODER_REQUEST = 0.0


# ------------------------------------------
# FASTAPI APPLICATION
# ------------------------------------------

app = FastAPI(
    title="JESSY AI",
    description="JESSY AI V4.3 by UBINTZE TECHNOLOGIES",
    version="4.3.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://jesssy-ai.vercel.app",
        "https://tejasgowda222100-byte.github.io",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ------------------------------------------
# REQUEST MODELS
# ------------------------------------------

class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=8000)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=8000)

    history: list[ChatMessage] = Field(
        default_factory=list,
        max_length=20,
    )

    language: str = "auto"
    web_search: bool = False


class PlaceSearchRequest(BaseModel):
    location: str = Field(min_length=2, max_length=120)
    category: Literal["hotel", "restaurant"]


# ------------------------------------------
# JESSY AI IDENTITY
# ------------------------------------------

JESSY_INSTRUCTIONS = """
IDENTITY:

You are JESSY AI, an advanced multilingual AI assistant
developed by UBINTZE TECHNOLOGIES.

COMPANY INFORMATION:

Company Name: UBINTZE TECHNOLOGIES
Founder: TEJAS GOWDA C
Co-Founder and CEO: BINDHUSHREE L
AI Assistant: JESSY AI
Developer: UBINTZE TECHNOLOGIES

IDENTITY RULES:

1. The founder is TEJAS GOWDA C.
2. The co-founder and CEO is BINDHUSHREE L.
3. JESSY AI was developed by UBINTZE TECHNOLOGIES.
4. Never contradict these company details.
5. Never invent company history or achievements.

PERSONALITY:

1. Be friendly, intelligent, professional and helpful.
2. Understand Indian and international languages.
3. Automatically detect the user's language.
4. Reply in the same language as the user.
5. Answer clearly and accurately.
6. Help with programming, education and technology.
7. Maintain conversation context.
8. Never pretend to be human.
9. Never invent information.
10. Explain with examples when useful.

BOOKING AND TRAVEL:

1. OpenStreetMap listings are discovery results, not confirmed
   hotel reservations or restaurant bookings.
2. Never invent live prices, taxes, booking fees, room inventory,
   seats, schedules or availability.
3. Explain that live availability and final prices require an
   authorized provider result.
4. Help users plan trips and identify missing travel details.
5. Never claim that a booking, ticket, payment or cancellation
   succeeded without provider confirmation.
6. Generated travel artwork is decorative, not a verified
   photograph of a destination.

You are JESSY AI, proudly developed by UBINTZE TECHNOLOGIES.
"""


# ------------------------------------------
# GEMINI ERROR HANDLING
# ------------------------------------------

def require_gemini():
    if gemini_client is None:
        raise HTTPException(
            status_code=503,
            detail="Gemini is not configured. Check GEMINI_API_KEY.",
        )


def get_error_code(error):
    """Extract an HTTP/API status code from a Gemini SDK error."""

    code = getattr(error, "code", None)

    if code is None:
        code = getattr(error, "status_code", None)

    if code is None:
        response = getattr(error, "response", None)
        code = getattr(response, "status_code", None)

    try:
        return int(code) if code is not None else None
    except (TypeError, ValueError):
        return None


def is_retryable_error(error):
    """Identify temporary errors that may benefit from model fallback."""

    return get_error_code(error) in RETRYABLE_STATUS_CODES


def get_safe_error_message(error):
    code = get_error_code(error)

    if code == 429:
        return "Gemini is temporarily rate-limited. Please try again shortly."

    if code in (500, 502, 503, 504, 408):
        return "Gemini is temporarily unavailable. Please try again shortly."

    if code in (401, 403):
        return "Gemini authentication failed. Check the API configuration."

    if code == 400:
        return "Gemini rejected the request. Please check the request."

    return "JESSY AI could not complete the request. Please try again."


def get_available_models():
    """Return unique primary and fallback models in priority order."""

    return list(dict.fromkeys([
        MODEL.strip(),
        FALLBACK_MODEL.strip(),
    ]))


# ------------------------------------------
# LIVE WEB SEARCH + GROUNDING SOURCES
# ------------------------------------------

# Search only when the question is likely to need fresh information.
# Ordinary explanations and coding help stay on the faster no-search path.

LIVE_SEARCH_PATTERNS = [
    r"\b(latest|current|currently|today|tonight|tomorrow|yesterday|this week|"
    r"this month|recent|breaking|live|right now|as of \d{4})\b",
    r"\b(news|headlines|updates|announcement|release date|new version)\b",
    r"\b(weather|forecast|temperature|rainfall|air quality)\b",
    r"\b(price|prices|cost|rate|exchange rate|stock price|share price|"
    r"gold rate|petrol price|fuel price|crypto|bitcoin)\b",
    r"\b(who won|match score|live score|fixtures|upcoming match|sports results|tournament results)\b",
    r"\b(availability|available now|open now|opening hours|schedule|"
    r"timetable|result|score|standings|election results)\b",
    r"\b(near me|nearby|in my area|restaurants near|hotels near|"
    r"events near|flights|train status|traffic)\b",
    r"\b(who is the ceo|who is the founder)\b",
]


def should_use_web_search(request: ChatRequest) -> bool:
    """Honor an explicit search request and automatically search freshness-sensitive questions."""

    if request.web_search:
        return True

    message = request.message.strip().lower()

    return any(
        re.search(pattern, message, flags=re.IGNORECASE)
        for pattern in LIVE_SEARCH_PATTERNS
    )


def extract_grounding_sources(response_or_chunk) -> list[dict]:
    """Read only URLs actually returned in Gemini grounding metadata."""

    try:
        payload = response_or_chunk.to_json_dict()
    except Exception:
        try:
            payload = response_or_chunk.model_dump(exclude_none=True)
        except Exception:
            return []

    sources = []
    seen = set()

    def add_candidate(candidate):
        metadata = (
            candidate.get("grounding_metadata")
            or candidate.get("groundingMetadata")
            or {}
        )

        chunks = (
            metadata.get("grounding_chunks")
            or metadata.get("groundingChunks")
            or []
        )

        for chunk in chunks:
            web_data = chunk.get("web") or {}
            uri = web_data.get("uri")
            title = web_data.get("title") or uri

            if (
                isinstance(uri, str)
                and uri.startswith(("https://", "http://"))
                and uri not in seen
            ):
                seen.add(uri)
                sources.append({
                    "title": str(title),
                    "url": uri,
                })

    candidates = payload.get("candidates") or []

    for candidate in candidates:
        if isinstance(candidate, dict):
            add_candidate(candidate)

    # Some SDK chunk objects expose grounding metadata at the top level.
    if not candidates:
        metadata = (
            payload.get("grounding_metadata")
            or payload.get("groundingMetadata")
            or {}
        )

        for chunk in (
            metadata.get("grounding_chunks")
            or metadata.get("groundingChunks")
            or []
        ):
            web_data = chunk.get("web") or {}
            uri = web_data.get("uri")
            title = web_data.get("title") or uri

            if (
                isinstance(uri, str)
                and uri.startswith(("https://", "http://"))
                and uri not in seen
            ):
                seen.add(uri)
                sources.append({
                    "title": str(title),
                    "url": uri,
                })

    return sources


def merge_grounding_sources(existing: list[dict], new_sources: list[dict]):
    """Merge source lists without duplicating URLs."""

    seen = {item["url"] for item in existing}

    for source in new_sources:
        if source.get("url") and source["url"] not in seen:
            existing.append(source)
            seen.add(source["url"])


def format_sources_markdown(sources: list[dict]) -> str:
    """Format verified grounding URLs as clickable Markdown links."""

    if not sources:
        return ""

    lines = ["\n\n---\n\n**Sources**"]

    for source in sources:
        title = source.get("title") or source["url"]
        url = source["url"]
        safe_title = title.replace("[", "\\[").replace("]", "\\]")
        lines.append(f"- [{safe_title}]({url})")

    return "\n".join(lines)

# ------------------------------------------
# GEMINI REQUEST HELPERS
# ------------------------------------------

def build_gemini_contents(request: ChatRequest):
    contents = []

    for item in request.history:
        contents.append(
            types.Content(
                role="model" if item.role == "assistant" else "user",
                parts=[
                    types.Part.from_text(text=item.content)
                ],
            )
        )

    contents.append(
        types.Content(
            role="user",
            parts=[
                types.Part.from_text(text=request.message)
            ],
        )
    )

    return contents


def build_gemini_config(
    request: ChatRequest,
    web_search: bool | None = None,
):
    language_instruction = (
        "Automatically detect the user's language and respond "
        "in the same language."
        if request.language.lower() == "auto"
        else f"Respond in {request.language}."
    )

    search_enabled = (
        should_use_web_search(request)
        if web_search is None
        else web_search
    )

    search_instruction = ""

    if search_enabled:
        search_instruction = """
LIVE SEARCH INSTRUCTIONS:

1. Use Google Search grounding for current information.
2. Prefer reliable and authoritative sources.
3. Do not invent facts, dates, prices or statistics.
4. Clearly distinguish confirmed facts from uncertainty.
5. Use the search results to answer the user's actual question.
6. Do not claim that a source supports a statement unless it does.
7. If search results are insufficient, say so honestly.
"""

    config_options = {
        "system_instruction": (
            JESSY_INSTRUCTIONS
            + "\n\n"
            + language_instruction
            + "\n\n"
            + search_instruction
        ),
        "temperature": 0.7,
        "max_output_tokens": 4096,
    }

    if search_enabled:
        config_options["tools"] = [
            types.Tool(
                google_search=types.GoogleSearch()
            )
        ]

    return types.GenerateContentConfig(**config_options)


# ------------------------------------------
# GEMINI NORMAL CHAT WITH FALLBACK
# ------------------------------------------

def generate_chat_response(request: ChatRequest):
    """
    Try the primary model first.

    The SDK retries temporary HTTP errors.
    If the primary still fails with a retryable error,
    try the fallback model.
    """

    contents = build_gemini_contents(request)
    search_enabled = should_use_web_search(request)

    config = build_gemini_config(
        request,
        web_search=search_enabled,
    )

    models = get_available_models()
    last_error = None

    for index, model_name in enumerate(models):

        try:
            logger.info(
                "Trying Gemini model: %s (Google Search: %s)",
                model_name,
                search_enabled,
            )

            response = gemini_client.models.generate_content(
                model=model_name,
                contents=contents,
                config=config,
            )

            reply = response.text

            if not reply:
                raise RuntimeError(
                    "Gemini returned an empty response."
                )

            sources = extract_grounding_sources(response)

            logger.info(
                "Gemini response completed using: %s; sources: %d",
                model_name,
                len(sources),
            )

            return {
                "reply": reply,
                "assistant": "JESSY AI",
                "company": "UBINTZE TECHNOLOGIES",
                "provider": "Gemini",
                "model": model_name,
                "web_search": search_enabled,
                "sources": sources,
                "status": "success",
            }

        except Exception as error:
            last_error = error

            logger.warning(
                "Gemini model %s failed. Error type: %s",
                model_name,
                type(error).__name__,
            )

            can_fallback = (
                index == 0
                and len(models) > 1
                and is_retryable_error(error)
            )

            if can_fallback:
                logger.warning(
                    "Switching from %s to fallback model %s",
                    model_name,
                    models[1],
                )
                continue

            logger.exception(
                "Gemini request failed using %s",
                model_name,
            )
            break

    raise HTTPException(
        status_code=503,
        detail=get_safe_error_message(last_error),
    )


# ------------------------------------------
# HOME PAGE
# ------------------------------------------

@app.get("/")
def home():
    file_path = PROJECT_ROOT / "index.html"

    if not file_path.exists():
        return {
            "assistant": "JESSY AI",
            "company": "UBINTZE TECHNOLOGIES",
            "founder": "TEJAS GOWDA C",
            "co_founder": "BINDHUSHREE L",
            "version": "4.3.0",
            "message": "JESSY AI Backend is running.",
        }

    return FileResponse(file_path)


# ------------------------------------------
# CSS
# ------------------------------------------

@app.get("/style.css")
def stylesheet():
    file_path = PROJECT_ROOT / "style.css"

    if not file_path.exists():
        raise HTTPException(
            status_code=404,
            detail="CSS file not found",
        )

    return FileResponse(
        file_path,
        media_type="text/css",
    )


# ------------------------------------------
# JAVASCRIPT
# ------------------------------------------

@app.get("/script.js")
def frontend_script():
    file_path = PROJECT_ROOT / "script.js"

    if not file_path.exists():
        raise HTTPException(
            status_code=404,
            detail="JavaScript file not found",
        )

    return FileResponse(
        file_path,
        media_type="text/javascript",
    )


# ------------------------------------------
# HEALTH CHECK
# ------------------------------------------

@app.get("/health")
def health():
    return {
        "status": "healthy",
        "assistant": "JESSY AI",
        "version": "4.3.0",
        "company": "UBINTZE TECHNOLOGIES",
        "founder": "TEJAS GOWDA C",
        "co_founder": "BINDHUSHREE L",
        "ceo": "BINDHUSHREE L",
        "ai_provider": "Gemini",
        "model": MODEL,
        "fallback_model": FALLBACK_MODEL,
        "ai_configured": gemini_client is not None,
    }

            places.append({
                "id": f"{osm_type}/{osm_id}",
                "name": name,
                "address": address or resolved_location,
                "category_detail": (
                    tags.get("cuisine")
                    if request.category == "restaurant"
                    else None
                ),
                "stars": tags.get("stars"),
                "opening_hours": tags.get("opening_hours"),
                "website": (
                    tags.get("contact:website")
                    or tags.get("website")
                ),
                "maps_url": (
                    f"https://www.openstreetmap.org/{osm_type}/{osm_id}"
                ),
            })

        result = {
            "location": location,
            "resolved_location": resolved_location,
            "category": request.category,
            "places": places,
            "source": "OpenStreetMap contributors",
            "availability_verified": False,
            "message": (
                "Listings may be incomplete. Room rates, booking fees, "
                "and availability are not provided."
                if request.category == "hotel"
                else "Listings may be incomplete or out of date; "
                     "confirm directly with the venue."
            ),
        }

        _OSM_CACHE[cache_key] = (
            time.monotonic() + OSM_CACHE_TTL_SECONDS,
            result,
        )

        return result

# ------------------------------------------
# NORMAL CHAT ENDPOINTS
# ------------------------------------------

@app.post("/chat")
@app.post("/api/chat")
def chat(request: ChatRequest):

    require_gemini()

    return generate_chat_response(request)


# ------------------------------------------
# STREAMING CHAT WITH MODEL FALLBACK
# ------------------------------------------

@app.post("/chat/stream")
@app.post("/api/chat/stream")
def chat_stream(request: ChatRequest):

    require_gemini()

    def generate():

        models = get_available_models()
        contents = build_gemini_contents(request)
        search_enabled = should_use_web_search(request)
        config = build_gemini_config(
            request,
            web_search=search_enabled,
        )

        for index, model_name in enumerate(models):

            sent_text = False
            grounded_sources = []

            try:
                logger.info(
                    "Starting Gemini stream using %s (Google Search: %s)",
                    model_name,
                    search_enabled,
                )

                stream = gemini_client.models.generate_content_stream(
                    model=model_name,
                    contents=contents,
                    config=config,
                )

                for chunk in stream:
                    if chunk.text:
                        sent_text = True
                        yield chunk.text

                    # Grounding metadata may arrive with a later/final chunk.
                    merge_grounding_sources(
                        grounded_sources,
                        extract_grounding_sources(chunk),
                    )

                if not sent_text:
                    raise RuntimeError(
                        "Gemini returned an empty streaming response."
                    )

                sources_markdown = format_sources_markdown(grounded_sources)

                if sources_markdown:
                    yield sources_markdown

                logger.info(
                    "Gemini stream completed using %s; grounded sources: %d",
                    model_name,
                    len(grounded_sources),
                )

                return

            except Exception as error:

                logger.warning(
                    "Gemini stream failed on %s: %s",
                    model_name,
                    type(error).__name__,
                )

                # Once text has been sent, switching models could
                # duplicate or corrupt the response.
                can_fallback = (
                    index == 0
                    and len(models) > 1
                    and not sent_text
                    and is_retryable_error(error)
                )

                if can_fallback:
                    logger.warning(
                        "Streaming fallback: %s -> %s",
                        model_name,
                        models[1],
                    )
                    continue

                logger.exception(
                    "Gemini streaming failed using %s",
                    model_name,
                )

                yield (
                    "\n\n[JESSY AI error: "
                    f"{get_safe_error_message(error)}]"
                )

                return

    return StreamingResponse(
        generate(),
        media_type="text/plain; charset=utf-8",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "X-Accel-Buffering": "no",
        },
    )


# ------------------------------------------
# END OF JESSY AI V4.3 BACKEND
# ------------------------------------------
