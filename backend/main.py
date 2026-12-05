
import json
import logging
import os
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


# ==========================================
# JESSY AI V4.0
# UBINTZE TECHNOLOGIES
# Founder: TEJAS GOWDA C
# Co-Founder & CEO: BINDHUSHREE L
# ==========================================


# ------------------------------------------
# PROJECT CONFIGURATION
# ------------------------------------------

PROJECT_ROOT = Path(__file__).resolve().parent.parent

load_dotenv(PROJECT_ROOT / ".env")

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("jessy_ai")

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
MODEL = os.getenv("GEMINI_MODEL", "gemini-3.8-flash")

FALLBACK_MODEL = os.getenv(
    "GEMINI_FALLBACK_MODEL",
    "gemini-3.8-flash"
)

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
                http_status_codes=[408, 429, 500, 502, 503, 504],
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

OSM_USER_AGENT = "JESSY-AI/4.0 (https://jesssy-ai.vercel.app)"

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
    description="JESSY AI V4.0 by UBINTZE TECHNOLOGIES",
    version="4.0.0"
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
        max_length=20
    )

    language: str = "auto"
    web_search: bool = False


class PlaceSearchRequest(BaseModel):
    location: str = Field(min_length=2, max_length=120)
    category: Literal["hotel", "restaurant"]


# ------------------------------------------
# JESSY AI IDENTITY AND PERSONALITY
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

IMPORTANT IDENTITY RULES:

1. The founder of UBINTZE TECHNOLOGIES is TEJAS GOWDA C.
2. The co-founder and CEO is BINDHUSHREE L.
3. JESSY AI was developed by UBINTZE TECHNOLOGIES.
4. Never contradict the company information above.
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
# GEMINI HELPERS
# ------------------------------------------

def require_gemini():
    if gemini_client is None:
        raise HTTPException(
            status_code=503,
            detail="Gemini is not configured. Check GEMINI_API_KEY in Render."
        )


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


def build_gemini_config(request: ChatRequest):
    language_instruction = (
        "Automatically detect the user's language and respond "
        "in the same language."
        if request.language.lower() == "auto"
        else f"Respond in {request.language}."
    )

    config_options = {
        "system_instruction": (
            JESSY_INSTRUCTIONS
            + "\n\n"
            + language_instruction
        ),
        "temperature": 0.7,
        "max_output_tokens": 4096,
    }

    if request.web_search:
        config_options["tools"] = [
            types.Tool(
                google_search=types.GoogleSearch()
            )
        ]

    return types.GenerateContentConfig(**config_options)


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
            "version": "4.0.0",
            "message": "JESSY AI Backend is running."
        }

    return FileResponse(file_path)


# ------------------------------------------
# CSS FILE
# ------------------------------------------

@app.get("/style.css")
def stylesheet():
    file_path = PROJECT_ROOT / "style.css"

    if not file_path.exists():
        raise HTTPException(
            status_code=404,
            detail="CSS file not found"
        )

    return FileResponse(
        file_path,
        media_type="text/css"
    )


# ------------------------------------------
# JAVASCRIPT FILE
# ------------------------------------------

@app.get("/script.js")
def frontend_script():
    file_path = PROJECT_ROOT / "script.js"

    if not file_path.exists():
        raise HTTPException(
            status_code=404,
            detail="JavaScript file not found"
        )

    return FileResponse(
        file_path,
        media_type="text/javascript"
    )


# ------------------------------------------
# HEALTH CHECK
# ------------------------------------------

@app.get("/health")
def health():
    return {
        "status": "healthy",
        "assistant": "JESSY AI",
        "version": "4.0.0",
        "company": "UBINTZE TECHNOLOGIES",
        "founder": "TEJAS GOWDA C",
        "co_founder": "BINDHUSHREE L",
        "ceo": "BINDHUSHREE L",
        "ai_provider": "Gemini",
        "model": MODEL,
        "ai_configured": gemini_client is not None,
    }


# ------------------------------------------
# OPENSTREETMAP TRIP DISCOVERY
# ------------------------------------------

@app.post("/trip/places")
def search_trip_places(request: PlaceSearchRequest):

    location = request.location.strip()
    cache_key = (request.category, location.casefold())

    with _OSM_SEARCH_LOCK:

        now = time.monotonic()
        cached = _OSM_CACHE.get(cache_key)

        if cached and cached[0] > now:
            return cached[1]

        for key, value in list(_OSM_CACHE.items()):
            if value[0] <= now:
                _OSM_CACHE.pop(key, None)

        geocode_params = urlencode({
            "q": location,
            "limit": 1,
        })

        geocode_request = Request(
            f"{PHOTON_API_URL}?{geocode_params}",
            headers={
                "User-Agent": OSM_USER_AGENT,
                "Accept": "application/json",
            },
        )

        global _LAST_GEOCODER_REQUEST

        with _GEOCODER_RATE_LOCK:
            elapsed = time.monotonic() - _LAST_GEOCODER_REQUEST

            if elapsed < 1.05:
                time.sleep(1.05 - elapsed)

            _LAST_GEOCODER_REQUEST = time.monotonic()

        try:
            with urlopen(geocode_request, timeout=8) as response:
                geocode_data = json.loads(
                    response.read().decode("utf-8")
                )

        except HTTPError as error:
            logger.warning(
                "Geocoder returned HTTP %s",
                error.code
            )
            raise HTTPException(
                status_code=503,
                detail="OpenStreetMap search is busy. Try again shortly."
            ) from error

        except (URLError, TimeoutError, json.JSONDecodeError) as error:
            logger.warning(
                "Geocoding failed: %s",
                type(error).__name__
            )
            raise HTTPException(
                status_code=502,
                detail="OpenStreetMap search is temporarily unavailable."
            ) from error

        geocode_features = geocode_data.get("features", [])

        if not geocode_features:
            raise HTTPException(
                status_code=404,
                detail="Destination not found. Check the spelling."
            )

        try:
            coordinates = geocode_features[0]["geometry"]["coordinates"]
            longitude = float(coordinates[0])
            latitude = float(coordinates[1])

        except (KeyError, TypeError, ValueError) as error:
            raise HTTPException(
                status_code=502,
                detail="OpenStreetMap returned an invalid destination."
            ) from error

        if not (
            -90 <= latitude <= 90
            and -180 <= longitude <= 180
        ):
            raise HTTPException(
                status_code=502,
                detail="OpenStreetMap returned invalid coordinates."
            )

        place_filter = (
            '["tourism"~"^(hotel|hostel|guest_house|motel|apartment|chalet)$"]'
            if request.category == "hotel"
            else '["amenity"~"^(restaurant|cafe|fast_food|food_court)$"]'
        )

        overpass_query = (
            "[out:json][timeout:12];"
            f"(nwr(around:10000,{latitude},{longitude}){place_filter};);"
            "out center 30;"
        )

        provider_data = None
        last_overpass_error = None

        overpass_urls = list(dict.fromkeys([
            OVERPASS_API_URL,
            OVERPASS_FALLBACK_API_URL,
            OVERPASS_SECONDARY_API_URL,
        ]))

        for overpass_url in overpass_urls:

            overpass_request = Request(
                overpass_url,
                data=urlencode({
                    "data": overpass_query
                }).encode("utf-8"),
                headers={
                    "User-Agent": OSM_USER_AGENT,
                    "Accept": "application/json",
                    "Content-Type": "application/x-www-form-urlencoded",
                },
                method="POST",
            )

            try:
                with urlopen(overpass_request, timeout=15) as response:
                    provider_data = json.loads(
                        response.read().decode("utf-8")
                    )
                break

            except HTTPError as error:
                last_overpass_error = error
                logger.warning(
                    "Overpass returned HTTP %s",
                    error.code
                )

            except (URLError, TimeoutError, json.JSONDecodeError) as error:
                last_overpass_error = error
                logger.warning(
                    "Overpass failed: %s",
                    type(error).__name__
                )

        if provider_data is None:

            if isinstance(last_overpass_error, HTTPError):
                raise HTTPException(
                    status_code=503,
                    detail="OpenStreetMap search is busy. Try again shortly."
                ) from last_overpass_error

            raise HTTPException(
                status_code=502,
                detail="OpenStreetMap search is temporarily unavailable."
            ) from last_overpass_error

        properties = geocode_features[0].get("properties", {})

        resolved_location = ", ".join(filter(None, [
            properties.get("name"),
            properties.get("city") or properties.get("town"),
            properties.get("state"),
            properties.get("country"),
        ])) or location

        places = []

        for element in provider_data.get("elements", []):

            tags = element.get("tags") or {}

            name = (
                tags.get("name")
                or tags.get("brand")
                or tags.get("operator")
            )

            if not name:
                continue

            street = " ".join(filter(None, [
                tags.get("addr:housenumber"),
                tags.get("addr:street"),
            ]))

            address = ", ".join(filter(None, [
                street,
                tags.get("addr:city") or tags.get("addr:town"),
                tags.get("addr:postcode"),
            ]))

            osm_type = element.get("type")
            osm_id = element.get("id")

            if osm_type not in {"node", "way", "relation"} or not osm_id:
                continue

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
            result
        )

        return result


# ------------------------------------------
# GEMINI CHAT API
# ------------------------------------------

@app.post("/chat")
@app.post("/api/chat")
def chat(request: ChatRequest):

    require_gemini()

    try:
        response = gemini_client.models.generate_content(
            model=MODEL,
            contents=build_gemini_contents(request),
            config=build_gemini_config(request),
        )

        reply = response.text

        if not reply:
            raise ValueError("Gemini returned an empty response.")

        return {
            "reply": reply,
            "assistant": "JESSY AI",
            "company": "UBINTZE TECHNOLOGIES",
            "provider": "Gemini",
            "model": MODEL,
            "web_search": request.web_search,
            "status": "success",
        }

    except HTTPException:
        raise

    except Exception as error:
        logger.exception("Gemini chat request failed")

        raise HTTPException(
            status_code=502,
            detail=f"Gemini AI error: {type(error).__name__}"
        ) from error


# ------------------------------------------
# GEMINI STREAMING API
# ------------------------------------------

@app.post("/chat/stream")
@app.post("/api/chat/stream")
def chat_stream(request: ChatRequest):

    require_gemini()

    def generate():
        try:
            stream = gemini_client.models.generate_content_stream(
                model=MODEL,
                contents=build_gemini_contents(request),
                config=build_gemini_config(request),
            )

            for chunk in stream:
                if chunk.text:
                    yield chunk.text

        except Exception as error:
            logger.exception("Gemini streaming request failed")

            # The stream has already started, so return a readable
            # error message instead of pretending the response succeeded.
            yield (
                "\n\n[JESSY AI error: "
                f"{type(error).__name__}. Please try again.]"
            )

    return StreamingResponse(
        generate(),
        media_type="text/plain; charset=utf-8",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "X-Accel-Buffering": "no",
        },
    )
