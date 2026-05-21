import logging
import asyncio
from datetime import datetime, timezone
from .cache import cache

logger = logging.getLogger(__name__)

RSS_FEEDS = {
    "boursorama": {
        "url": "https://www.boursorama.com/bourse/actualites/rss/",
        "source": "Boursorama",
        "lang": "fr",
    },
    "bfm_bourse": {
        "url": "https://bfmbusiness.bfmtv.com/rss/info/flux-rss/flux-toutes-les-actualites/",
        "source": "BFM Business",
        "lang": "fr",
    },
    "lesechos": {
        "url": "https://www.lesechos.fr/rss/rss_finance.xml",
        "source": "Les Echos",
        "lang": "fr",
    },
    "reuters": {
        "url": "https://feeds.reuters.com/reuters/businessNews",
        "source": "Reuters",
        "lang": "en",
    },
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


async def _fetch_rss_feed(feed_name: str, feed_config: dict) -> list[dict]:
    try:
        import feedparser
        import httpx

        async with httpx.AsyncClient(timeout=10) as client:
            response = await client.get(
                feed_config["url"],
                headers={"User-Agent": "Mozilla/5.0 InvestApp/1.0"},
            )
            response.raise_for_status()
            content = response.text

        feed = feedparser.parse(content)
        items = []
        for entry in feed.entries[:30]:
            items.append({
                "title":        entry.get("title", "").strip(),
                "summary":      entry.get("summary") or entry.get("description"),
                "url":          entry.get("link", ""),
                "source":       feed_config["source"],
                "lang":         feed_config["lang"],
                "published_at": _parse_date(entry),
                "sentiment":    compute_sentiment(entry.get("title", "")),
                "thumbnail":    None,
                "feed":         feed_name,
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
    cache_key = cache.make_key("news", ticker, limit)
    cached = cache.get(cache_key)
    if cached:
        return cached

    news_items = []

    # --- yfinance : news directement liées au ticker ---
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

    # --- RSS feeds en parallèle ---
    rss_results = await asyncio.gather(
        *[_fetch_rss_feed(name, cfg) for name, cfg in RSS_FEEDS.items()],
        return_exceptions=True,
    )
    for result in rss_results:
        if not isinstance(result, list):
            continue
        for item in result:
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
    unique.sort(key=lambda x: (0 if x["relevance"] == "direct" else 1, x["published_at"]), reverse=True)

    direct  = [x for x in unique if x["relevance"] == "direct"][:20]
    general = [x for x in unique if x["relevance"] == "general"][:10]
    final   = direct + general

    cache.set(cache_key, final, 1800)  # 30 min
    return final