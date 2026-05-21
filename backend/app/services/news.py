import html
import re
import logging
import asyncio
import urllib.parse
from datetime import datetime, timezone
from .cache import cache

logger = logging.getLogger(__name__)

# Flux statiques généraux (sources EN fiables)
RSS_FEEDS_STATIC = {
    "bloomberg": {
        "url": "https://feeds.bloomberg.com/markets/news.rss",
        "source": "Bloomberg",
        "lang": "en",
    },
}

POSITIVE_WORDS = [
    "beat", "record", "growth", "profit", "surge", "rally", "gain",
    "rise", "up", "high", "strong", "exceed", "outperform", "boost",
    "hausse", "croissance", "bénéfice", "progresse", "rebond", "succès",
]
NEGATIVE_WORDS = [
    "miss", "loss", "fall", "drop", "decline", "cut", "warn", "risk",
    "down", "low", "weak", "below", "crash", "plunge", "baisse",
    "perte", "chute", "recul", "avertissement", "risque", "crise",
]


def _strip_html(text: str | None) -> str | None:
    """Supprime les balises HTML et décode les entités (Google News envoie du HTML dans summary)."""
    if not text:
        return None
    text = html.unescape(text)            # &lt; → <  &amp; → &  etc.
    text = re.sub(r"<[^>]+>", " ", text)  # retire les balises <a>, <font>, etc.
    text = re.sub(r"\s+", " ", text).strip()
    return text or None


def compute_sentiment(text: str) -> str:
    t = text.lower()
    pos = sum(1 for w in POSITIVE_WORDS if w in t)
    neg = sum(1 for w in NEGATIVE_WORDS if w in t)
    if pos > neg:
        return "positive"
    if neg > pos:
        return "negative"
    return "neutral"


def _parse_date(entry) -> str:
    try:
        t = entry.get("published_parsed") or entry.get("updated_parsed")
        if t:
            return datetime(*t[:6], tzinfo=timezone.utc).isoformat()
    except Exception:
        pass
    return datetime.now(timezone.utc).isoformat()


def _entry_matches_ticker(entry: dict, ticker: str, company_name: str | None) -> bool:
    ticker_short = ticker.split(".")[0].upper()
    search_terms = [ticker_short]
    if company_name:
        words = [w for w in company_name.split() if len(w) > 3]
        search_terms.extend(words[:2])
    text = (
        (entry.get("title") or "") + " " +
        (entry.get("summary") or "") +
        (entry.get("description") or "")
    ).lower()
    return any(term.lower() in text for term in search_terms)


def _google_news_url(ticker: str, company_name: str | None, lang: str) -> str:
    """
    Construit une URL Google News RSS ciblée sur le ticker/entreprise.
    Ex: https://news.google.com/rss/search?q=LVMH+MC&hl=fr&gl=FR&ceid=FR:fr
    """
    ticker_short = ticker.split(".")[0]
    parts = [ticker_short]
    if company_name:
        first = [w for w in company_name.split() if len(w) > 3]
        if first:
            parts.append(first[0])
    query = urllib.parse.quote(" ".join(parts[:2]))

    hl   = "fr" if lang == "fr" else "en"
    gl   = "FR" if lang == "fr" else "US"
    ceid = f"{gl}:{hl}"
    return f"https://news.google.com/rss/search?q={query}&hl={hl}&gl={gl}&ceid={ceid}"


async def _fetch_rss_feed(
    feed_name: str,
    feed_config: dict,
    all_direct: bool = False,
) -> list[dict]:
    """
    Récupère et parse un flux RSS.
    all_direct=True : toutes les entrées sont marquées 'direct' (ex: Google News déjà filtré).
    """
    try:
        import feedparser
        import httpx

        async with httpx.AsyncClient(timeout=10, follow_redirects=True) as client:
            response = await client.get(
                feed_config["url"],
                headers={"User-Agent": "Mozilla/5.0 InvestApp/1.0"},
            )
            response.raise_for_status()
            content = response.text

        feed = feedparser.parse(content)
        items = []
        for entry in feed.entries[:30]:
            title = _strip_html(entry.get("title", "")) or ""
            items.append({
                "title":        title,
                "summary":      _strip_html(entry.get("summary") or entry.get("description")),
                "url":          entry.get("link", ""),
                "source":       feed_config["source"],
                "lang":         feed_config["lang"],
                "published_at": _parse_date(entry),
                "sentiment":    compute_sentiment(title),
                "thumbnail":    None,
                "feed":         feed_name,
                "relevance":    "direct" if all_direct else "general",
            })
        return items

    except Exception as e:
        logger.warning(f"RSS feed error [{feed_name}]: {e}")
        return []


async def get_news(
    ticker: str,
    company_name: str | None = None,
    limit: int = 30,
) -> list[dict]:
    """
    Retourne les news fusionnées :
    1. yfinance — news directes ticker (EN)
    2. Google News FR — recherche ticker/entreprise (FR, toutes directes)
    3. Google News EN — recherche ticker/entreprise (EN, toutes directes)
    4. Bloomberg — feed général (EN, filtrées par pertinence)
    """
    cache_key = cache.make_key("news", ticker, company_name or "", limit)
    cached = cache.get(cache_key)
    if cached:
        return cached

    news_items = []

    # --- 1. yfinance ---
    try:
        import yfinance as yf
        yf_news = yf.Ticker(ticker).news or []
        for item in yf_news:
            title = item.get("title", "")
            thumbnail = None
            try:
                resolutions = item.get("thumbnail", {}).get("resolutions", [])
                if resolutions:
                    thumbnail = resolutions[len(resolutions) // 2].get("url")
            except Exception:
                pass
            news_items.append({
                "title":        title,
                "summary":      item.get("summary"),
                "url":          item.get("link", ""),
                "source":       item.get("publisher", "Yahoo Finance"),
                "lang":         "en",
                "published_at": datetime.fromtimestamp(
                    item.get("providerPublishTime", 0), tz=timezone.utc
                ).isoformat(),
                "sentiment":    compute_sentiment(title),
                "thumbnail":    thumbnail,
                "relevance":    "direct",
            })
    except Exception as e:
        logger.warning(f"yfinance news error [{ticker}]: {e}")

    # --- 2+3. Google News FR + EN (dynamique, résultats déjà filtrés par la recherche) ---
    gn_fr = {"url": _google_news_url(ticker, company_name, "fr"), "source": "Google News", "lang": "fr"}
    gn_en = {"url": _google_news_url(ticker, company_name, "en"), "source": "Google News", "lang": "en"}

    # --- 4. Flux statiques généraux ---
    static_tasks = [
        _fetch_rss_feed(name, cfg, all_direct=False)
        for name, cfg in RSS_FEEDS_STATIC.items()
    ]

    rss_results = await asyncio.gather(
        _fetch_rss_feed("google_fr", gn_fr, all_direct=True),
        _fetch_rss_feed("google_en", gn_en, all_direct=True),
        *static_tasks,
        return_exceptions=True,
    )

    for i, result in enumerate(rss_results):
        if not isinstance(result, list):
            continue
        is_static = i >= 2
        for item in result:
            if is_static:
                item["relevance"] = "direct" if _entry_matches_ticker(item, ticker, company_name) else "general"
            news_items.append(item)

    # Déduplication par titre
    seen, unique = set(), []
    for item in news_items:
        key = item["title"][:80].lower().strip()
        if key and key not in seen:
            seen.add(key)
            unique.append(item)

    # Tri : directes d'abord, puis date décroissante
    unique.sort(
        key=lambda x: (0 if x["relevance"] == "direct" else 1, x["published_at"]),
        reverse=True,
    )

    direct  = [x for x in unique if x["relevance"] == "direct"][:20]
    general = [x for x in unique if x["relevance"] == "general"][:10]
    final   = direct + general

    cache.set(cache_key, final, 1800)
    return final
