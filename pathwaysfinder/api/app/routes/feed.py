"""Science Radar routes — aggregate current science/development news."""

from datetime import datetime, timezone

from fastapi import APIRouter

from app.schemas.feed import FeedDefaults, FeedItem, FeedRequest, FeedResponse
from app.services import news_aggregator

router = APIRouter(prefix="/api/v1/feed", tags=["Science Radar"])

# Curated defaults anchored to Tenbio's domains (users add their own on top).
DEFAULT_TOPICS = [
    "synthetic biology",
    "metabolic engineering",
    "nitrogen fixation ammonia removal",
    "cyanobacteria photosynthetic hydrogen production",
    "PFAS biodegradation enzyme",
    "precision fermentation protein",
    "recombinant blood plasma production",
    "minimal synthetic cell chassis",
]


@router.get("/defaults", response_model=FeedDefaults)
def get_defaults() -> FeedDefaults:
    """Default Tenbio topics + enabled sources for a first-run radar."""
    return FeedDefaults(topics=DEFAULT_TOPICS, sources=["pubmed", "preprints", "arxiv", "rss"])


@router.post("", response_model=FeedResponse)
async def build_feed(request: FeedRequest) -> FeedResponse:
    """Aggregate recent items across sources, then optionally cluster via Gemma."""
    topics = [t.strip() for t in request.topics if t.strip()]
    items_raw = await news_aggregator.aggregate(
        topics=topics,
        sources=request.sources,
        days=request.days,
        limit_per_source=request.limit_per_source,
    )
    clusters_raw, llm_used, notes = await news_aggregator.cluster_items(items_raw, request.summarize)

    items = [FeedItem(**it) for it in items_raw]
    clusters = [
        {
            "theme": c["theme"],
            "whats_new": c["whats_new"],
            "items": [FeedItem(**it) for it in c["items"]],
        }
        for c in clusters_raw
    ]

    if not items:
        notes.append("Geen recente items gevonden — verruim de periode of pas de onderwerpen aan.")

    return FeedResponse(
        generated_at=datetime.now(timezone.utc).isoformat(),
        total=len(items),
        llm_used=llm_used,
        clusters=clusters,
        items=items,
        notes=notes,
    )
