"""Schemas for the Science Radar aggregator feed."""

from typing import Literal, Optional

from pydantic import BaseModel, Field

SourceId = Literal["pubmed", "preprints", "arxiv", "rss"]


class FeedItem(BaseModel):
    id: str
    source: str  # human label, e.g. "PubMed", "bioRxiv", "arXiv", "News"
    source_type: Literal["paper", "preprint", "news"]
    title: str
    authors: list[str] = Field(default_factory=list)
    summary: Optional[str] = None
    url: Optional[str] = None
    published: Optional[str] = None  # ISO date (YYYY-MM-DD) when known
    topic: Optional[str] = None  # which query surfaced it


class FeedCluster(BaseModel):
    theme: str
    whats_new: str
    items: list[FeedItem] = Field(default_factory=list)


class FeedRequest(BaseModel):
    topics: list[str] = Field(..., min_length=1, max_length=25)
    sources: list[SourceId] = Field(default_factory=lambda: ["pubmed", "preprints", "arxiv", "rss"])
    days: int = Field(14, ge=1, le=365)
    limit_per_source: int = Field(8, ge=1, le=25)
    summarize: bool = True


class FeedResponse(BaseModel):
    generated_at: str
    total: int
    llm_used: bool
    clusters: list[FeedCluster] = Field(default_factory=list)
    items: list[FeedItem] = Field(default_factory=list)  # flat, newest first
    notes: list[str] = Field(default_factory=list)


class FeedDefaults(BaseModel):
    topics: list[str]
    sources: list[SourceId]
