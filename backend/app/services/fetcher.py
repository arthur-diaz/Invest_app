import logging
import hashlib
import json
import math
import os
from typing import Optional
import diskcache
import pandas as pd
import yfinance as yf
from ..config import settings

logger = logging.getLogger(__name__)

os.makedirs(settings.CACHE_DIR, exist_ok=True)
_cache = diskcache.Cache(settings.CACHE_DIR)


def _v(val):
    """Convertit NaN / Inf / pandas NA en None pour la sérialisation JSON."""
    if val is None:
        return None
    try:
        if pd.isna(val):
            return None
    except (TypeError, ValueError):
        pass
    if isinstance(val, float) and (math.isnan(val) or math.isinf(val)):
        return None
    return val


def _cache_key(method: str, ticker: str, **params) -> str:
    raw = f"{method}_{ticker}_{json.dumps(params, sort_keys=True)}"
    return hashlib.sha256(raw.encode()).hexdigest()


def _cached(key: str, ttl: int, fn):
    if key in _cache:
        logger.debug("Cache HIT: %s", key)
        return _cache[key]
    logger.debug("Cache MISS: %s", key)
    result = fn()
    _cache.set(key, result, expire=ttl)
    return result


class MarketDataFetcher:
    def get_quote(self, ticker: str) -> dict:
        key = _cache_key("quote", ticker)

        def fetch():
            try:
                t = yf.Ticker(ticker)
                info = t.info
                fast = t.fast_info
                return {
                    "ticker": ticker,
                    "price": self._safe(fast, "last_price") or self._safe(info, "currentPrice"),
                    "change": self._safe(info, "regularMarketChange"),
                    "change_pct": self._safe(info, "regularMarketChangePercent"),
                    "volume": self._safe(fast, "three_month_average_volume") or self._safe(info, "volume"),
                    "market_cap": self._safe(fast, "market_cap") or self._safe(info, "marketCap"),
                    "pe_ratio": self._safe(info, "trailingPE"),
                    "pb_ratio": self._safe(info, "priceToBook"),
                    "dividend_yield": self._safe(info, "dividendYield"),
                    "week_52_high": self._safe(fast, "year_high") or self._safe(info, "fiftyTwoWeekHigh"),
                    "week_52_low": self._safe(fast, "year_low") or self._safe(info, "fiftyTwoWeekLow"),
                    "name": self._safe(info, "longName") or self._safe(info, "shortName"),
                    "currency": self._safe(info, "currency"),
                }
            except Exception as e:
                logger.error("get_quote(%s): %s", ticker, e)
                return self._empty_quote(ticker)

        return _cached(key, settings.CACHE_TTL_PRICES, fetch)

    def get_history(
        self, ticker: str, period: str = "1y", interval: str = "1d"
    ) -> pd.DataFrame:
        key = _cache_key("history", ticker, period=period, interval=interval)

        def fetch():
            try:
                df = yf.download(ticker, period=period, interval=interval, progress=False, auto_adjust=True)
                if df.empty:
                    return pd.DataFrame()
                df = df.reset_index()
                # Flatten multi-level columns if present
                if isinstance(df.columns, pd.MultiIndex):
                    df.columns = [col[0] if col[1] == "" else col[0] for col in df.columns]
                return df
            except Exception as e:
                logger.error("get_history(%s): %s", ticker, e)
                return pd.DataFrame()

        return _cached(key, settings.CACHE_TTL_PRICES, fetch)

    def get_fundamentals(self, ticker: str) -> dict:
        key = _cache_key("fundamentals", ticker)

        def fetch():
            try:
                t = yf.Ticker(ticker)
                info = t.info
                fs = t.financials
                bs = t.balance_sheet
                cf = t.cashflow

                revenue = self._sheet_val(fs, "Total Revenue")
                net_income = self._sheet_val(fs, "Net Income")
                total_debt = self._sheet_val(bs, "Total Debt")
                free_cash_flow = self._sheet_val(cf, "Free Cash Flow")

                return {
                    "ticker": ticker,
                    "sector": self._safe(info, "sector"),
                    "industry": self._safe(info, "industry"),
                    "country": self._safe(info, "country"),
                    "currency": self._safe(info, "currency"),
                    "description": self._safe(info, "longBusinessSummary"),
                    "revenue": revenue,
                    "net_income": net_income,
                    "total_debt": total_debt,
                    "free_cash_flow": free_cash_flow,
                    "roe": self._safe(info, "returnOnEquity"),
                    "roa": self._safe(info, "returnOnAssets"),
                    "gross_margin": self._safe(info, "grossMargins"),
                    "operating_margin": self._safe(info, "operatingMargins"),
                    "beta": self._safe(info, "beta"),
                    "shares_outstanding": self._safe(info, "sharesOutstanding"),
                    "pe_ratio": self._safe(info, "trailingPE"),
                    "pb_ratio": self._safe(info, "priceToBook"),
                    "ps_ratio": self._safe(info, "priceToSalesTrailing12Months"),
                    "ev_ebitda": self._safe(info, "enterpriseToEbitda"),
                }
            except Exception as e:
                logger.error("get_fundamentals(%s): %s", ticker, e)
                return {"ticker": ticker}

        return _cached(key, settings.CACHE_TTL_FUNDAMENTALS, fetch)

    def get_dividends(self, ticker: str) -> pd.DataFrame:
        key = _cache_key("dividends", ticker)

        def fetch():
            try:
                t = yf.Ticker(ticker)
                divs = t.dividends
                if divs.empty:
                    return pd.DataFrame()
                df = divs.reset_index()
                df.columns = ["Date", "Dividend"]
                df["Date"] = pd.to_datetime(df["Date"]).dt.tz_localize(None)
                return df
            except Exception as e:
                logger.error("get_dividends(%s): %s", ticker, e)
                return pd.DataFrame()

        return _cached(key, settings.CACHE_TTL_FUNDAMENTALS, fetch)

    def search_ticker(self, query: str) -> list[dict]:
        key = _cache_key("search", query, v=1)

        def fetch():
            try:
                results = []
                t = yf.Search(query, max_results=10)
                quotes = t.quotes
                for q in quotes[:10]:
                    results.append({
                        "ticker": q.get("symbol", ""),
                        "name": q.get("longname") or q.get("shortname", ""),
                        "exchange": q.get("exchange", ""),
                        "type": q.get("quoteType", ""),
                    })
                return results
            except Exception as e:
                logger.error("search_ticker(%s): %s", query, e)
                return []

        return _cached(key, 300, fetch)

    # Exchange TradingView → suffixe yfinance
    _EXCHANGE_SUFFIX: dict = {
        # France
        "EPA": ".PA", "EURONEXT": "",  # EURONEXT ambigu → résolu par _COUNTRY_SUFFIX
        # Germany
        "XETRA": ".DE", "ETR": ".DE", "FWB": ".F", "XFRA": ".DE",
        # UK
        "LSE": ".L", "LON": ".L", "XLON": ".L",
        # Netherlands
        "AMS": ".AS", "ENXTAM": ".AS", "XAMS": ".AS",
        # Belgium
        "EBR": ".BR", "ENXTBR": ".BR", "XBRU": ".BR",
        # Portugal
        "ELI": ".LS", "XLIS": ".LS",
        # Spain
        "BME": ".MC", "SIBE": ".MC", "XMAD": ".MC",
        # Italy
        "MIL": ".MI", "BIT": ".MI", "XMIL": ".MI",
        # Switzerland
        "SWX": ".SW", "XSWX": ".SW", "EBS": ".SW",
        # Japan
        "TSE": ".T", "TYO": ".T", "XTKS": ".T",
        # Canada
        "TSX": ".TO", "XTSE": ".TO", "TSXV": ".V",
        # Australia
        "ASX": ".AX", "XASX": ".AX",
        # Hong Kong
        "HKEX": ".HK", "XHKG": ".HK",
        # Sweden
        "ST": ".ST", "XSTO": ".ST", "NGM": ".ST",
        # Norway
        "OSL": ".OL", "XOSL": ".OL",
        # Denmark
        "CPH": ".CO", "XCSE": ".CO",
        # Finland
        "HEL": ".HE", "XHEL": ".HE",
        # Austria
        "VIE": ".VI", "XWBO": ".VI",
        # Singapore
        "SGX": ".SI", "XSES": ".SI",
        # US — pas de suffixe
        "NYSE": "", "NASDAQ": "", "AMEX": "", "NYSEARCA": "",
        "BATS": "", "OTC": "", "XNYS": "", "XNAS": "",
    }

    # Pays → suffixe yfinance (fallback quand exchange est ambigu)
    _COUNTRY_SUFFIX: dict = {
        "United States":  "",
        "United Kingdom": ".L",
        "Germany":        ".DE",
        "France":         ".PA",
        "Japan":          ".T",
        "Canada":         ".TO",
        "India":          ".NS",
        "Hong Kong":      ".HK",
        "Mainland China": ".SS",
        "China":          ".SS",
        "Australia":      ".AX",
        "New Zealand":    ".NZ",
        "Singapore":      ".SI",
        "South Korea":    ".KS",
        "Taiwan":         ".TW",
        "Indonesia":      ".JK",
        "Malaysia":       ".KL",
        "Thailand":       ".BK",
        "Italy":          ".MI",
        "Spain":          ".MC",
        "Netherlands":    ".AS",
        "Switzerland":    ".SW",
        "Belgium":        ".BR",
        "Portugal":       ".LS",
        "Sweden":         ".ST",
        "Norway":         ".OL",
        "Denmark":        ".CO",
        "Finland":        ".HE",
        "Austria":        ".VI",
        "Greece":         ".AT",
        "Poland":         ".WA",
        "Russia":         ".ME",
        "Turkey":         ".IS",
        "Israel":         ".TA",
        "Saudi Arabia":   ".SR",
        "South Africa":   ".JO",
        "Brazil":         ".SA",
        "Argentina":      ".BA",
        "Mexico":         ".MX",
        "Egypt":          ".CA",
    }

    def _build_yf_ticker(self, raw_tv: str, country: str | None) -> str:
        """Convertit 'EURONEXT:MC' + pays='France' → 'MC.PA' pour yfinance."""
        if ":" not in raw_tv:
            return raw_tv
        exchange, sym = raw_tv.split(":", 1)
        exchange_up = exchange.upper()

        # Suffixe direct depuis le code exchange
        if exchange_up in self._EXCHANGE_SUFFIX:
            suffix = self._EXCHANGE_SUFFIX[exchange_up]
            if suffix:                              # suffixe connu non vide
                return sym + suffix
            if exchange_up not in ("EURONEXT",):    # US et assimilés
                return sym                          # pas de suffixe

        # EURONEXT est ambigu : utiliser le pays
        if country:
            suffix = self._COUNTRY_SUFFIX.get(country, "")
            return sym + suffix

        return sym

    # Mapping pays (UI) → code marché TradingView
    _MARKET_MAP = {
        "United States":  "america",
        "United Kingdom": "uk",
        "Germany":        "germany",
        "France":         "france",
        "Japan":          "japan",
        "Canada":         "canada",
        "India":          "india",
        "Hong Kong":      "hongkong",
        "Mainland China": "china",
        "Australia":      "australia",
        "New Zealand":    "newzealand",
        "Singapore":      "singapore",
        "South Korea":    "korea",
        "Taiwan":         "taiwan",
        "Indonesia":      "indonesia",
        "Malaysia":       "malaysia",
        "Thailand":       "thailand",
        "Philippines":    "philippines",
        "Vietnam":        "vietnam",
        "Pakistan":       "pakistan",
        "Bangladesh":     "bangladesh",
        "Sri Lanka":      "srilanka",
        "Italy":          "italy",
        "Spain":          "spain",
        "Netherlands":    "netherlands",
        "Switzerland":    "switzerland",
        "Belgium":        "belgium",
        "Portugal":       "portugal",
        "Sweden":         "sweden",
        "Norway":         "norway",
        "Denmark":        "denmark",
        "Finland":        "finland",
        "Austria":        "austria",
        "Greece":         "greece",
        "Ireland":        "ireland",
        "Luxembourg":     "luxembourg",
        "Iceland":        "iceland",
        "Poland":         "poland",
        "Czech Republic": "czech",
        "Hungary":        "hungary",
        "Romania":        "romania",
        "Bulgaria":       "bulgaria",
        "Croatia":        "croatia",
        "Serbia":         "serbia",
        "Slovakia":       "slovakia",
        "Slovenia":       "slovenia",
        "Cyprus":         "cyprus",
        "Estonia":        "estonia",
        "Latvia":         "latvia",
        "Lithuania":      "lithuania",
        "Russia":         "russia",
        "Turkey":         "turkey",
        "Israel":         "israel",
        "Saudi Arabia":   "saudi",
        "UAE":            "uae",
        "Qatar":          "qatar",
        "Kuwait":         "kuwait",
        "Bahrain":        "bahrain",
        "Egypt":          "egypt",
        "Morocco":        "morocco",
        "Tunisia":        "tunisia",
        "Kenya":          "kenya",
        "Nigeria":        "nigeria",
        "South Africa":   "southafrica",
        "Brazil":         "brazil",
        "Argentina":      "argentina",
        "Mexico":         "mexico",
        "Colombia":       "colombia",
        "Chile":          "chile",
        "Peru":           "peru",
        "Venezuela":      "venezuela",
    }

    # Suffixe yfinance par marché TV — prioritaire sur le pays de l'entreprise.
    # Quand markets=["france"], TOUT est coté à Paris → .PA, même si l'entreprise
    # est immatriculée aux Pays-Bas (Airbus, STM, Stellantis…).
    _MARKET_EXCHANGE_SUFFIX = {
        # Europe occidentale
        "france":      ".PA",
        "germany":     ".DE",
        "uk":          ".L",
        "netherlands": ".AS",
        "switzerland": ".SW",
        "spain":       ".MC",
        "italy":       ".MI",
        "belgium":     ".BR",
        "portugal":    ".LS",
        "sweden":      ".ST",
        "norway":      ".OL",
        "denmark":     ".CO",
        "finland":     ".HE",
        "austria":     ".VI",
        "ireland":     ".IR",
        "luxembourg":  ".LU",
        # Europe de l'Est
        "poland":      ".WA",
        "czech":       ".PR",
        "hungary":     ".BD",
        "greece":      ".AT",
        "romania":     ".RO",
        "bulgaria":    ".BG",
        "croatia":     ".ZG",
        "serbia":      ".SB",
        # Amérique du Nord
        "america":     "",
        "canada":      ".TO",
        # Amérique latine
        "brazil":      ".SA",
        "argentina":   ".BA",
        "mexico":      ".MX",
        "chile":       ".SN",
        "colombia":    ".CL",
        "peru":        ".LM",
        # Asie-Pacifique
        "japan":       ".T",
        "australia":   ".AX",
        "newzealand":  ".NZ",
        "hongkong":    ".HK",
        "china":       ".SS",
        "korea":       ".KS",
        "taiwan":      ".TW",
        "india":       ".NS",
        "singapore":   ".SI",
        "malaysia":    ".KL",
        "indonesia":   ".JK",
        "thailand":    ".BK",
        # Moyen-Orient / Afrique
        "turkey":      ".IS",
        "israel":      ".TA",
        "saudi":       ".SR",
        "southafrica": ".JO",
        "russia":      ".ME",
        "egypt":       ".CA",
    }

    # Taux de conversion EUR→USD approximatif (TV travaille en USD)
    _EUR_TO_USD = 1.08

    def screen_stocks(self, filters: dict) -> list[dict]:
        try:
            from tradingview_screener import Query, col

            q = Query().select(
                "name", "description", "close", "change", "volume", "market_cap_basic",
                "price_earnings_ttm", "dividends_yield_current",
                "RSI", "SMA200", "sector", "industry", "country", "type",
            )

            # Filtre capitalisation boursière (en EUR, converti en USD pour TV)
            cap_min_eur = filters.get("market_cap_min")
            cap_max_eur = filters.get("market_cap_max")
            if cap_min_eur is not None:
                q = q.where(col("market_cap_basic") > cap_min_eur * self._EUR_TO_USD)
            if cap_max_eur is not None:
                q = q.where(col("market_cap_basic") < cap_max_eur * self._EUR_TO_USD)

            sector = filters.get("sector")
            if sector:
                sectors = [s.strip() for s in sector.split(",") if s.strip()]
                if len(sectors) == 1:
                    q = q.where(col("sector") == sectors[0])
                else:
                    q = q.where(col("sector").isin(sectors))

            industry = filters.get("industry")
            if industry:
                industries = [i.strip() for i in industry.split(",") if i.strip()]
                if len(industries) == 1:
                    q = q.where(col("industry") == industries[0])
                else:
                    q = q.where(col("industry").isin(industries))

            pe_max = filters.get("pe_max")
            if pe_max is not None:
                q = q.where(col("price_earnings_ttm") < pe_max)

            div_min = filters.get("dividend_yield_min")
            if div_min is not None:
                q = q.where(col("dividends_yield_current") > div_min)

            rsi_min = filters.get("rsi_min")
            if rsi_min is not None:
                q = q.where(col("RSI") > rsi_min)

            rsi_max = filters.get("rsi_max")
            if rsi_max is not None:
                q = q.where(col("RSI") < rsi_max)

            if filters.get("above_ma200"):
                q = q.where(col("close") > col("SMA200"))

            # Pas de limite arbitraire — on récupère tout ce que TV renvoie
            q = q.limit(10_000)

            # Filtre pays via `markets` (API-level) — retourne tous les instruments
            # du marché, contrairement à col("country") qui filtre post-fetch
            filter_country = filters.get("country")
            market_code = None
            if filter_country:
                market_code = self._MARKET_MAP.get(filter_country, filter_country.lower())
                q.query["markets"] = [market_code]

            q.url = "https://scanner.tradingview.com/global/scan"

            _, df = q.get_scanner_data()
            if df is None or df.empty:
                return []

            # Suffixe de la bourse de cotation (prioritaire sur le pays de l'entreprise).
            # Ex : markets=["france"] → .PA pour TOUS les résultats, y compris Airbus (NL) et STM (CH)
            market_suffix = self._MARKET_EXCHANGE_SUFFIX.get(market_code) if market_code else None

            results = []
            for _, row in df.iterrows():
                ticker  = _v(row.get("name")) or _v(row.get("ticker")) or ""
                country = _v(row.get("country"))

                # 1. Suffixe marché (ex: .PA pour Euronext Paris) — prioritaire
                # 2. Fallback : pays de domiciliation de l'entreprise
                if market_suffix is not None:
                    yf_ticker = ticker + market_suffix
                else:
                    suffix    = self._COUNTRY_SUFFIX.get(country, "") if country else ""
                    yf_ticker = ticker + suffix

                close  = _v(row.get("close"))
                sma200 = _v(row.get("SMA200"))
                above  = None
                if close is not None and sma200 is not None:
                    above = bool(close > sma200)

                # Éligibilité PEA
                from .pea_eligibility import check_pea_eligibility
                asset_type = "etf" if str(_v(row.get("type")) or "").lower() == "fund" else "stock"
                pea = check_pea_eligibility(yf_ticker, country=country, asset_type=asset_type)

                results.append({
                    "ticker":           ticker,
                    "yf_ticker":        yf_ticker,
                    "name":             _v(row.get("description")) or "",
                    "price":            close,
                    "change_pct":       _v(row.get("change")),
                    "volume":           _v(row.get("volume")),
                    "market_cap":       _v(row.get("market_cap_basic")),
                    "pe_ratio":         _v(row.get("price_earnings_ttm")),
                    "dividend_yield":   _v(row.get("dividends_yield_current")),
                    "rsi":              _v(row.get("RSI")),
                    "above_ma200":      above,
                    "sector":           _v(row.get("sector")),
                    "industry":         _v(row.get("industry")),
                    "country":          country,
                    "pea_eligible":     pea["eligible"],
                    "pea_confidence":   pea["confidence"],
                    "pea_reason":       pea["reason"],
                })
            return results
        except Exception as e:
            logger.error("screen_stocks: %s", e)
            return []

    def get_etf_info(self, ticker: str) -> dict:
        key = _cache_key("etf", ticker)

        def fetch():
            try:
                t = yf.Ticker(ticker)
                info = t.info
                holdings = []
                try:
                    h = t.funds_data
                    if h and hasattr(h, "top_holdings"):
                        top = h.top_holdings
                        if top is not None and not top.empty:
                            for sym, row in top.head(10).iterrows():
                                holdings.append({
                                    "ticker": sym,
                                    "name": row.get("holdingName", sym),
                                    "weight": row.get("holdingPercent"),
                                })
                except Exception:
                    pass

                return {
                    "ticker": ticker,
                    "name": self._safe(info, "longName"),
                    "category": self._safe(info, "category"),
                    "expense_ratio": self._safe(info, "annualReportExpenseRatio"),
                    "aum": self._safe(info, "totalAssets"),
                    "currency": self._safe(info, "currency"),
                    "holdings": holdings,
                    "nav": self._safe(info, "navPrice"),
                    "ytd_return": self._safe(info, "ytdReturn"),
                    "three_year_average_return": self._safe(info, "threeYearAverageReturn"),
                }
            except Exception as e:
                logger.error("get_etf_info(%s): %s", ticker, e)
                return {"ticker": ticker}

        return _cached(key, settings.CACHE_TTL_FUNDAMENTALS, fetch)

    def get_market_overview(self) -> dict:
        key = _cache_key("market_overview", "all")

        def fetch():
            indices = {
                "sp500": "^GSPC",
                "cac40": "^FCHI",
                "dax": "^GDAXI",
                "euronext100": "^N100",
                "dow": "^DJI",
                "nasdaq": "^IXIC",
                "vix": "^VIX",
                "us10y": "^TNX",
                "us3m": "^IRX",
                "eurusd": "EURUSD=X",
                "gbpusd": "GBPUSD=X",
            }
            result = {}
            tickers_str = " ".join(indices.values())
            try:
                data = yf.download(tickers_str, period="2d", interval="1d", progress=False, auto_adjust=True)
                close = data["Close"] if "Close" in data else pd.DataFrame()

                for name, sym in indices.items():
                    try:
                        if sym in close.columns:
                            vals = close[sym].dropna()
                            if len(vals) >= 2:
                                curr = float(vals.iloc[-1])
                                prev = float(vals.iloc[-2])
                                chg = curr - prev
                                chg_pct = (chg / prev * 100) if prev else 0
                                result[name] = {
                                    "symbol": sym,
                                    "price": round(curr, 2),
                                    "change": round(chg, 2),
                                    "change_pct": round(chg_pct, 2),
                                }
                            elif len(vals) == 1:
                                result[name] = {
                                    "symbol": sym,
                                    "price": round(float(vals.iloc[-1]), 2),
                                    "change": None,
                                    "change_pct": None,
                                }
                        else:
                            result[name] = {"symbol": sym, "price": None, "change": None, "change_pct": None}
                    except Exception as e:
                        logger.error("market_overview %s: %s", sym, e)
                        result[name] = {"symbol": sym, "price": None, "change": None, "change_pct": None}
            except Exception as e:
                logger.error("get_market_overview batch: %s", e)
                for name, sym in indices.items():
                    result[name] = {"symbol": sym, "price": None, "change": None, "change_pct": None}

            return result

        return _cached(key, settings.CACHE_TTL_PRICES, fetch)

    def _safe(self, obj, key):
        try:
            val = obj.get(key) if isinstance(obj, dict) else getattr(obj, key, None)
            if val is None or (isinstance(val, float) and pd.isna(val)):
                return None
            return val
        except Exception:
            return None

    def _sheet_val(self, df, row_name):
        try:
            if df is None or df.empty or row_name not in df.index:
                return None
            val = df.loc[row_name].iloc[0]
            return float(val) if pd.notna(val) else None
        except Exception:
            return None

    def _empty_quote(self, ticker):
        return {
            "ticker": ticker,
            "price": None, "change": None, "change_pct": None,
            "volume": None, "market_cap": None, "pe_ratio": None,
            "pb_ratio": None, "dividend_yield": None,
            "week_52_high": None, "week_52_low": None,
            "name": None, "currency": None,
        }


fetcher = MarketDataFetcher()
