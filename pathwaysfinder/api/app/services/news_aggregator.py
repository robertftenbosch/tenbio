"""Science Radar aggregator: fan out to sources, dedupe, and cluster via LLM."""

from __future__ import annotations

import asyncio
import json
import re
from typing import Any

from app.external_apis import feeds, llm_client

MAX_LLM_ITEMS = 40  # cap items sent to Gemma so the prompt stays in context


async def aggregate(
    topics: list[str],
    sources: list[str],
    days: int,
    limit_per_source: int,
) -> list[dict]:
    """Fetch across every (topic × source), dedupe, and sort newest-first."""
    tasks: list[Any] = []
    for topic in topics:
        if "pubmed" in sources:
            tasks.append(feeds.fetch_pubmed(topic, days, limit_per_source, topic))
        if "preprints" in sources:
            tasks.append(feeds.fetch_preprints(topic, days, limit_per_source, topic))
        if "arxiv" in sources:
            tasks.append(feeds.fetch_arxiv(topic, limit_per_source, topic))
    # RSS is queried once across all topics (it is keyword-filtered internally).
    if "rss" in sources:
        tasks.append(feeds.fetch_rss(topics, limit_per_source))

    results = await asyncio.gather(*tasks, return_exceptions=True)

    seen: set[str] = set()
    items: list[dict] = []
    for res in results:
        if isinstance(res, Exception) or not res:
            continue
        for it in res:
            key = _norm(it.get("title", "")) or it.get("url") or it.get("id")
            if not key or key in seen:
                continue
            seen.add(key)
            items.append(it)

    items.sort(key=lambda x: x.get("published") or "0000-00-00", reverse=True)
    return items


def _norm(title: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", title.lower())


async def cluster_items(items: list[dict], summarize: bool) -> tuple[list[dict], bool, list[str]]:
    """Group items into themes with a short 'what's new' via Gemma.

    Returns (clusters, llm_used, notes). Falls back to no clusters (flat list)
    when the LLM is unavailable or its output cannot be parsed.
    """
    if not summarize or not items:
        return [], False, []

    subset = items[:MAX_LLM_ITEMS]
    lines = []
    for i, it in enumerate(subset):
        summary = (it.get("summary") or "")[:240]
        lines.append(f"[{i}] ({it.get('source')}) {it.get('title')} :: {summary}")
    listing = "\n".join(lines)

    system = (
        "You are a science-news editor for a synthetic-biology lab. Group the "
        "numbered items into 3-7 coherent themes. For each theme give a short "
        "Dutch 'wat is er nieuw' summary (1-2 sentences) and the item indices. "
        "Respond ONLY with JSON of the form "
        '{"clusters":[{"theme":"...","whats_new":"...","indices":[0,2]}]}. '
        "Every index must appear at most once; skip items that do not fit."
    )
    user = f"Items:\n{listing}"

    try:
        content = await llm_client.chat(
            [{"role": "system", "content": system}, {"role": "user", "content": user}],
            temperature=0.2,
            max_tokens=1600,
        )
    except llm_client.LLMServiceError as e:
        return [], False, [f"LLM niet beschikbaar voor clustering: {e}. Toon platte lijst."]

    parsed = _extract_json(content)
    if not parsed or "clusters" not in parsed:
        return [], False, ["LLM-antwoord kon niet geparset worden; toon platte lijst."]

    clusters: list[dict] = []
    used: set[int] = set()
    for c in parsed.get("clusters", []):
        idxs = [i for i in c.get("indices", []) if isinstance(i, int) and 0 <= i < len(subset) and i not in used]
        if not idxs:
            continue
        used.update(idxs)
        clusters.append(
            {
                "theme": str(c.get("theme", "Thema")).strip() or "Thema",
                "whats_new": str(c.get("whats_new", "")).strip(),
                "items": [subset[i] for i in idxs],
            }
        )

    # Anything the model skipped (plus items beyond the cap) goes to a catch-all.
    leftover = [it for i, it in enumerate(subset) if i not in used] + items[MAX_LLM_ITEMS:]
    if leftover:
        clusters.append({"theme": "Overig", "whats_new": "Overige recente items.", "items": leftover})

    return clusters, True, []


def _extract_json(text: str) -> dict | None:
    """Pull the first JSON object out of an LLM response."""
    if not text:
        return None
    start = text.find("{")
    end = text.rfind("}")
    if start == -1 or end == -1 or end <= start:
        return None
    try:
        return json.loads(text[start : end + 1])
    except json.JSONDecodeError:
        return None
