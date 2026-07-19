"""Source clients for the Science Radar aggregator.

Each fetcher returns a list of unified item dicts:

    {id, source, source_type, title, authors, summary, url, published, topic}

Every fetcher is defensive: on any network/parse error it returns [] so a
single slow or broken source never blocks the aggregate.
"""

from __future__ import annotations

import xml.etree.ElementTree as ET
from typing import Optional

import httpx

# --- shared RSS science/tech feeds (used by fetch_rss) ------------------
SCIENCE_RSS_FEEDS: list[tuple[str, str]] = [
    ("Nature", "https://www.nature.com/nature.rss"),
    ("ScienceDaily", "https://www.sciencedaily.com/rss/top/science.xml"),
    ("PLOS Biology", "https://journals.plos.org/plosbiology/feed/atom"),
    ("Phys.org biology", "https://phys.org/rss-feed/biology-news/"),
]

_UA = {"User-Agent": "TenbioScienceRadar/1.0 (mailto:info@tenbio.local)"}


def _item(
    *,
    id: str,
    source: str,
    source_type: str,
    title: str,
    url: Optional[str],
    summary: Optional[str] = None,
    authors: Optional[list[str]] = None,
    published: Optional[str] = None,
    topic: Optional[str] = None,
) -> dict:
    return {
        "id": id,
        "source": source,
        "source_type": source_type,
        "title": (title or "").strip(),
        "authors": authors or [],
        "summary": (summary or "").strip() or None,
        "url": url,
        "published": published,
        "topic": topic,
    }


def _text(el: Optional[ET.Element]) -> str:
    return (el.text or "").strip() if el is not None and el.text else ""


# ============================ PubMed (NCBI) ============================
_PUBMED_SEARCH = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi"
_PUBMED_FETCH = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi"


async def fetch_pubmed(query: str, days: int, limit: int, topic: Optional[str] = None) -> list[dict]:
    """Recent PubMed papers for a query, newest first."""
    try:
        async with httpx.AsyncClient(timeout=25.0, headers=_UA) as client:
            search = await client.get(
                _PUBMED_SEARCH,
                params={
                    "db": "pubmed",
                    "term": query,
                    "retmax": limit,
                    "retmode": "json",
                    "sort": "date",
                    "datetype": "pdat",
                    "reldate": days,
                },
            )
            search.raise_for_status()
            ids = search.json().get("esearchresult", {}).get("idlist", [])
            if not ids:
                return []
            fetch = await client.get(
                _PUBMED_FETCH,
                params={"db": "pubmed", "id": ",".join(ids), "retmode": "xml"},
            )
            fetch.raise_for_status()
            return _parse_pubmed(fetch.text, topic)
    except Exception:
        return []


def _parse_pubmed(xml_text: str, topic: Optional[str]) -> list[dict]:
    out: list[dict] = []
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError:
        return out
    for art in root.findall(".//PubmedArticle"):
        pmid = _text(art.find(".//PMID"))
        title = _text(art.find(".//ArticleTitle"))
        if not title:
            continue
        abstract = " ".join(_text(a) for a in art.findall(".//AbstractText")).strip()
        authors = []
        for a in art.findall(".//Author"):
            last = _text(a.find("LastName"))
            initials = _text(a.find("Initials"))
            if last:
                authors.append(f"{last} {initials}".strip())
        # Publication date
        y = _text(art.find(".//PubDate/Year")) or _text(art.find(".//PubDate/MedlineDate"))[:4]
        m = _text(art.find(".//PubDate/Month"))
        d = _text(art.find(".//PubDate/Day"))
        published = _compose_date(y, m, d)
        out.append(
            _item(
                id=f"pmid:{pmid}",
                source="PubMed",
                source_type="paper",
                title=title,
                url=f"https://pubmed.ncbi.nlm.nih.gov/{pmid}/" if pmid else None,
                summary=abstract,
                authors=authors[:8],
                published=published,
                topic=topic,
            )
        )
    return out


_MONTHS = {
    "jan": "01", "feb": "02", "mar": "03", "apr": "04", "may": "05", "jun": "06",
    "jul": "07", "aug": "08", "sep": "09", "oct": "10", "nov": "11", "dec": "12",
}


def _compose_date(y: str, m: str, d: str) -> Optional[str]:
    if not y or not y.isdigit():
        return None
    mm = "01"
    if m:
        mm = _MONTHS.get(m[:3].lower(), m.zfill(2) if m.isdigit() else "01")
    dd = d.zfill(2) if d and d.isdigit() else "01"
    return f"{y}-{mm}-{dd}"


# ==================== Preprints (Europe PMC, SRC:PPR) ====================
_EUROPEPMC = "https://www.ebi.ac.uk/europepmc/webservices/rest/search"


async def fetch_preprints(query: str, days: int, limit: int, topic: Optional[str] = None) -> list[dict]:
    """bioRxiv/medRxiv (and other) preprints via Europe PMC, newest first."""
    try:
        async with httpx.AsyncClient(timeout=25.0, headers=_UA) as client:
            r = await client.get(
                _EUROPEPMC,
                params={
                    "query": f"({query}) AND (SRC:PPR)",
                    "format": "json",
                    "pageSize": limit,
                    "resultType": "core",
                    "sort": "P_PDATE_D desc",
                },
            )
            r.raise_for_status()
            results = r.json().get("resultList", {}).get("result", [])
    except Exception:
        return []

    out: list[dict] = []
    for res in results:
        title = (res.get("title") or "").strip()
        if not title:
            continue
        doi = res.get("doi")
        pub = res.get("bookOrReportDetails", {}).get("publisher") or res.get("publisher") or "Preprint"
        url = f"https://doi.org/{doi}" if doi else None
        authors = [a.strip() for a in (res.get("authorString") or "").split(",") if a.strip()]
        out.append(
            _item(
                id=f"ppr:{res.get('id') or doi or title[:40]}",
                source=pub if "rxiv" in pub.lower() else "Preprint",
                source_type="preprint",
                title=title,
                url=url,
                summary=res.get("abstractText"),
                authors=authors[:8],
                published=res.get("firstPublicationDate"),
                topic=topic,
            )
        )
    return out


# ============================ arXiv (q-bio) ============================
_ARXIV = "http://export.arxiv.org/api/query"
_ATOM = "{http://www.w3.org/2005/Atom}"


async def fetch_arxiv(query: str, limit: int, topic: Optional[str] = None) -> list[dict]:
    """Recent arXiv q-bio preprints for a query, newest first."""
    try:
        async with httpx.AsyncClient(timeout=25.0, headers=_UA) as client:
            r = await client.get(
                _ARXIV,
                params={
                    "search_query": f"cat:q-bio* AND all:{query}",
                    "start": 0,
                    "max_results": limit,
                    "sortBy": "submittedDate",
                    "sortOrder": "descending",
                },
            )
            r.raise_for_status()
            root = ET.fromstring(r.text)
    except Exception:
        return []

    out: list[dict] = []
    for entry in root.findall(f"{_ATOM}entry"):
        title = _text(entry.find(f"{_ATOM}title")).replace("\n", " ").strip()
        if not title:
            continue
        url = _text(entry.find(f"{_ATOM}id"))
        summary = _text(entry.find(f"{_ATOM}summary")).replace("\n", " ").strip()
        published = _text(entry.find(f"{_ATOM}published"))[:10] or None
        authors = [_text(a.find(f"{_ATOM}name")) for a in entry.findall(f"{_ATOM}author")]
        out.append(
            _item(
                id=f"arxiv:{url}",
                source="arXiv q-bio",
                source_type="preprint",
                title=title,
                url=url,
                summary=summary,
                authors=[a for a in authors if a][:8],
                published=published,
                topic=topic,
            )
        )
    return out


# ============================ Science RSS ============================
async def fetch_rss(topics: list[str], limit: int) -> list[dict]:
    """Science/tech news from a built-in set of RSS/Atom feeds.

    News feeds are broad, so items are keyword-filtered against the topics
    (case-insensitive) to keep the radar on-subject.
    """
    terms = [t.lower() for t in topics if t.strip()]
    out: list[dict] = []
    for label, url in SCIENCE_RSS_FEEDS:
        try:
            async with httpx.AsyncClient(timeout=20.0, headers=_UA, follow_redirects=True) as client:
                r = await client.get(url)
                r.raise_for_status()
                root = ET.fromstring(r.text)
        except Exception:
            continue
        out.extend(_parse_feed(root, label, terms, limit))
    # newest first, then cap
    out.sort(key=lambda x: x.get("published") or "", reverse=True)
    return out[: limit * 2]


def _matches(text: str, terms: list[str]) -> bool:
    if not terms:
        return True
    low = text.lower()
    return any(t in low for t in terms)


def _parse_feed(root: ET.Element, label: str, terms: list[str], limit: int) -> list[dict]:
    items: list[dict] = []
    # RSS 2.0: channel/item
    for it in root.findall(".//item"):
        title = _text(it.find("title"))
        link = _text(it.find("link"))
        desc = _text(it.find("description"))
        date = _text(it.find("pubDate"))
        if title and _matches(f"{title} {desc}", terms):
            items.append(
                _item(
                    id=f"rss:{link or title[:40]}",
                    source=label,
                    source_type="news",
                    title=title,
                    url=link or None,
                    summary=_strip_html(desc),
                    published=_rss_date(date),
                )
            )
    # Atom: entry
    for it in root.findall(f"{_ATOM}entry"):
        title = _text(it.find(f"{_ATOM}title"))
        link_el = it.find(f"{_ATOM}link")
        link = link_el.get("href") if link_el is not None else None
        summary = _text(it.find(f"{_ATOM}summary")) or _text(it.find(f"{_ATOM}content"))
        date = _text(it.find(f"{_ATOM}updated")) or _text(it.find(f"{_ATOM}published"))
        if title and _matches(f"{title} {summary}", terms):
            items.append(
                _item(
                    id=f"rss:{link or title[:40]}",
                    source=label,
                    source_type="news",
                    title=title,
                    url=link,
                    summary=_strip_html(summary),
                    published=(date[:10] or None) if date else None,
                )
            )
    return items[:limit]


def _strip_html(text: str) -> Optional[str]:
    if not text:
        return None
    import re

    clean = re.sub(r"<[^>]+>", "", text).strip()
    return clean[:600] or None


_RSS_MONTHS = _MONTHS


def _rss_date(raw: str) -> Optional[str]:
    # RFC 822: "Wed, 02 Oct 2024 13:00:00 GMT"
    if not raw:
        return None
    parts = raw.replace(",", "").split()
    try:
        # find day, month, year among tokens
        day = next(p for p in parts if p.isdigit() and len(p) <= 2)
        month = next(_RSS_MONTHS[p[:3].lower()] for p in parts if p[:3].lower() in _RSS_MONTHS)
        year = next(p for p in parts if p.isdigit() and len(p) == 4)
        return f"{year}-{month}-{day.zfill(2)}"
    except StopIteration:
        return None
