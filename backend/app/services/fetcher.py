import logging
import hashlib
import json
import math
import os
import re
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
                import warnings
                with warnings.catch_warnings():
                    warnings.simplefilter("ignore")
                    df = yf.download(ticker, period=period, interval=interval, progress=False, auto_adjust=True, actions=False)
                if df.empty:
                    return pd.DataFrame()
                df = df.reset_index()
                if isinstance(df.columns, pd.MultiIndex):
                    df.columns = [col[0] if col[1] == "" else col[0] for col in df.columns]
                return df
            except Exception:
                # Ticker non reconnu (ETF européen absent de yfinance)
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

    def get_sector_medians(self, sector: str, market: str) -> dict:
        key = _cache_key("sector_medians", sector, market=market)

        def fetch():
            try:
                from tradingview_screener import Query, col
                _, df = (
                    Query()
                    .select("price_earnings_ttm", "price_book_fq", "enterprise_value_ebitda_ttm")
                    .where(
                        col("sector") == sector,
                        col("price_earnings_ttm").not_empty(),
                        col("price_book_fq").not_empty(),
                        col("enterprise_value_ebitda_ttm").not_empty(),
                    )
                    .set_markets(market)
                    .limit(200)
                    .get_scanner_data()
                )
                if df is None or df.empty:
                    return {}
                return {
                    "pe_median":        _v(df["price_earnings_ttm"].median()),
                    "pb_median":        _v(df["price_book_fq"].median()),
                    "ev_ebitda_median": _v(df["enterprise_value_ebitda_ttm"].median()),
                }
            except Exception as e:
                logger.error("get_sector_medians(%s, %s): %s", sector, market, e)
                return {}

        return _cached(key, 86_400, fetch)

    def get_piotroski_data(self, ticker: str) -> dict:
        key = _cache_key("piotroski", ticker)

        def fetch():
            try:
                t = yf.Ticker(ticker)
                fin  = t.financials
                bal  = t.balance_sheet
                cf   = t.cashflow
                shares_df = t.get_shares_full(start="2019-01-01")

                def safe(df, row, col_idx=0):
                    try:
                        v = df.loc[row].iloc[col_idx]
                        return float(v) if v is not None and not pd.isna(v) else None
                    except Exception:
                        return None

                # Tendance financière sur 4 ans (index 0 = le plus récent)
                revenues, net_incomes, fcfs = [], [], []
                gross_margins, operating_margins, net_margins_trend = [], [], []
                years = min(4, fin.shape[1] if fin is not None else 0)
                for i in range(years):
                    rev  = safe(fin, "Total Revenue", i)
                    ni   = safe(fin, "Net Income", i)
                    gp   = safe(fin, "Gross Profit", i)
                    oi   = safe(fin, "Operating Income", i)
                    revenues.append(rev)
                    net_incomes.append(ni)
                    gross_margins.append(gp / rev * 100 if gp and rev else None)
                    operating_margins.append(oi / rev * 100 if oi and rev else None)
                    net_margins_trend.append(ni / rev * 100 if ni and rev else None)

                cf_years = min(4, cf.shape[1] if cf is not None else 0)
                for i in range(cf_years):
                    fcfs.append(safe(cf, "Free Cash Flow", i))

                # Critères Piotroski N-1 (yfinance)
                roa_n1, debt_ratio_n1, cr_n1, gm_n1, rotation_n1, shares_n1 = (
                    None, None, None, None, None, None
                )
                ta_n1 = safe(bal, "Total Assets", 1)
                if ta_n1:
                    ni_n1 = safe(fin, "Net Income", 1)
                    roa_n1 = ni_n1 / ta_n1 * 100 if ni_n1 is not None else None

                    debt_n1 = safe(bal, "Total Debt", 1)
                    debt_ratio_n1 = debt_n1 / ta_n1 if debt_n1 is not None else None

                    ca_n1 = safe(bal, "Current Assets", 1)
                    cl_n1 = safe(bal, "Current Liabilities", 1)
                    cr_n1 = ca_n1 / cl_n1 if ca_n1 and cl_n1 else None

                    rev_n1 = safe(fin, "Total Revenue", 1)
                    gp_n1  = safe(fin, "Gross Profit", 1)
                    gm_n1  = gp_n1 / rev_n1 * 100 if gp_n1 and rev_n1 else None

                    rev_n1_v = safe(fin, "Total Revenue", 1)
                    rotation_n1 = rev_n1_v / ta_n1 if rev_n1_v else None

                if shares_df is not None and len(shares_df) >= 2:
                    shares_n1 = float(shares_df.iloc[-2])

                return {
                    "financial_trends": {
                        "revenues":           revenues,
                        "net_incomes":        net_incomes,
                        "fcfs":               fcfs,
                        "gross_margins":      gross_margins,
                        "operating_margins":  operating_margins,
                        "net_margins":        net_margins_trend,
                    },
                    "n1": {
                        "roa":          roa_n1,
                        "debt_ratio":   debt_ratio_n1,
                        "current_ratio": cr_n1,
                        "gross_margin": gm_n1,
                        "asset_rotation": rotation_n1,
                        "shares":       shares_n1,
                    },
                }
            except Exception as e:
                logger.error("get_piotroski_data(%s): %s", ticker, e)
                return {}

        return _cached(key, 86_400, fetch)

    # (screener_name, exchange_name) pour tradingview_ta
    # Plusieurs alias possibles pour le même exchange TV
    _EXCHANGE_TO_TA: dict = {
        "NASDAQ":   ("america", "NASDAQ"),
        "NYSE":     ("america", "NYSE"),
        "AMEX":     ("america", "AMEX"),
        "OTC":      ("america", "OTC"),
        "EURONEXT": ("france",  "EURONEXT"),
        "EPA":      ("france",  "EURONEXT"),
        "ENXTPA":   ("france",  "EURONEXT"),
        "XETRA":    ("germany", "XETRA"),
        "ETR":      ("germany", "XETRA"),
        "FWB":      ("germany", "FWB"),
        "XFRA":     ("germany", "XETRA"),
        "LSE":      ("uk",      "LSE"),
        "LON":      ("uk",      "LSE"),
        "XLON":     ("uk",      "LSE"),
        "TSE":      ("japan",   "TSE"),
        "TYO":      ("japan",   "TSE"),
        "XTKS":     ("japan",   "TSE"),
        "TSX":      ("canada",  "TSX"),
        "XTSE":     ("canada",  "TSX"),
        "NSE":      ("india",   "NSE"),
        "BSE":      ("india",   "BSE"),
        "HKEX":     ("hongkong","HKEX"),
        "XHKG":     ("hongkong","HKEX"),
        "SGX":      ("singapore","SGX"),
        "XSES":     ("singapore","SGX"),
        "ASX":      ("australia","ASX"),
        "XASX":     ("australia","ASX"),
        "SWX":      ("switzerland","SWX"),
        "XSWX":     ("switzerland","SWX"),
        "EBS":      ("switzerland","SWX"),
        "BME":      ("spain",   "BME"),
        "XMAD":     ("spain",   "BME"),
        "MIL":      ("italy",   "MIL"),
        "BIT":      ("italy",   "MIL"),
        "AMS":      ("netherlands","AMS"),
        "XAMS":     ("netherlands","AMS"),
        "ENXTAM":   ("netherlands","AMS"),
        "OSL":      ("norway",  "OSL"),
        "XOSL":     ("norway",  "OSL"),
        "ST":       ("sweden",  "ST"),
        "XSTO":     ("sweden",  "ST"),
        "CPH":      ("denmark", "CPH"),
        "XCSE":     ("denmark", "CPH"),
        "HEL":      ("finland", "HEL"),
        "XHEL":     ("finland", "HEL"),
        "VIE":      ("austria", "VIE"),
        "XWBO":     ("austria", "VIE"),
        "WSE":      ("poland",  "WSE"),
        "XWAR":     ("poland",  "WSE"),
        "KRX":      ("korea",   "KRX"),
        "EBR":      ("belgium", "EURONEXT"),
        "ENXTBR":   ("belgium", "EURONEXT"),
        "ELI":      ("portugal","EURONEXT"),
        "XLIS":     ("portugal","EURONEXT"),
        "ATHEX":    ("greece",  "ATHEX"),
        "KAL":      ("korea",   "KRX"),
    }

    _COUNTRY_TO_TA: dict = {
        "France":         ("france",      "EURONEXT"),
        "Germany":        ("germany",     "XETRA"),
        "United Kingdom": ("uk",          "LSE"),
        "Netherlands":    ("netherlands", "AMS"),
        "Belgium":        ("belgium",     "EURONEXT"),
        "Spain":          ("spain",       "BME"),
        "Italy":          ("italy",       "MIL"),
        "Switzerland":    ("switzerland", "SWX"),
        "Portugal":       ("portugal",    "EURONEXT"),
        "Sweden":         ("sweden",      "ST"),
        "Norway":         ("norway",      "OSL"),
        "Denmark":        ("denmark",     "CPH"),
        "Finland":        ("finland",     "HEL"),
        "Austria":        ("austria",     "VIE"),
        "Poland":         ("poland",      "WSE"),
        "Japan":          ("japan",       "TSE"),
        "Canada":         ("canada",      "TSX"),
        "Australia":      ("australia",   "ASX"),
        "Hong Kong":      ("hongkong",    "HKEX"),
        "India":          ("india",       "NSE"),
        "Singapore":      ("singapore",   "SGX"),
        "South Korea":    ("korea",       "KRX"),
        "United States":  ("america",     "NASDAQ"),
        "Mainland China": ("china",       "SSE"),
    }

    def get_ta_analysis(self, ticker: str, exchange: str, country: str = "") -> dict:
        key = _cache_key("ta", ticker, country=country, exchange=exchange)

        def fetch():
            try:
                from tradingview_ta import TA_Handler, Interval
            except ImportError:
                return {"error": "tradingview_ta non installé : pip install tradingview_ta"}

            # Priorité 1 : dériver depuis le pays (plus fiable)
            # Priorité 2 : dériver depuis l'exchange
            # Priorité 3 : fallback america/NASDAQ
            mapping = self._COUNTRY_TO_TA.get(country) \
                   or self._EXCHANGE_TO_TA.get(exchange.upper()) \
                   or ("america", "NASDAQ")

            screener_name, exchange_name = mapping
            logger.info("get_ta_analysis: ticker=%s country=%s exchange=%s → screener=%s exch=%s",
                        ticker, country, exchange, screener_name, exchange_name)

            def try_handler(scr, exch):
                h = TA_Handler(symbol=ticker, screener=scr, exchange=exch,
                               interval=Interval.INTERVAL_1_DAY)
                return h.get_analysis()

            # Séquence de tentatives
            attempts = [(screener_name, exchange_name), ("global", exchange_name)]
            last_err = None
            a = None
            for scr, exch in attempts:
                try:
                    a = try_handler(scr, exch)
                    break
                except Exception as e:
                    logger.warning("TA tentative (%s/%s): %s", scr, exch, e)
                    last_err = e

            if a is None:
                return {"error": str(last_err)}
            return {
                "summary":  a.summary or {},
                "indicators": {k: v for k, v in (a.indicators or {}).items()
                               if k in ("RSI", "MACD.macd", "MACD.signal", "ATR",
                                        "SMA20", "SMA50", "SMA200", "EMA20", "EMA50", "EMA200")},
                "moving_averages": {
                    "RECOMMENDATION": (a.moving_averages or {}).get("RECOMMENDATION"),
                    "BUY":     (a.moving_averages or {}).get("BUY", 0),
                    "SELL":    (a.moving_averages or {}).get("SELL", 0),
                    "NEUTRAL": (a.moving_averages or {}).get("NEUTRAL", 0),
                    "COMPUTE": (a.moving_averages or {}).get("COMPUTE", {}),
                },
                "oscillators": {
                    "RECOMMENDATION": (a.oscillators or {}).get("RECOMMENDATION"),
                    "BUY":     (a.oscillators or {}).get("BUY", 0),
                    "SELL":    (a.oscillators or {}).get("SELL", 0),
                    "NEUTRAL": (a.oscillators or {}).get("NEUTRAL", 0),
                    "COMPUTE": (a.oscillators or {}).get("COMPUTE", {}),
                },
            }

        return _cached(key, 3600, fetch)

    def resolve_etf_ticker(self, base_ticker: str) -> str | None:
        """Teste les suffixes yfinance dans l'ordre et retourne le premier qui renvoie des données."""
        key = _cache_key("etf_yf_ticker", base_ticker)

        def fetch():
            import warnings
            suffixes = [".PA", ".MI", ".DE", ".AS", ".L", ".BR", ".SW", ".SG",
                        ".MX", ".SA", ".TO", ".T", ".AX", ".HK", ".KS", ""]
            for suffix in suffixes:
                yf_ticker = f"{base_ticker}{suffix}"
                try:
                    with warnings.catch_warnings():
                        warnings.simplefilter("ignore")
                        hist = yf.Ticker(yf_ticker).history(period="3mo")
                    if not hist.empty:
                        logger.info("resolve_etf_ticker(%s) → %s", base_ticker, yf_ticker)
                        return yf_ticker
                except Exception:
                    continue
            logger.info("resolve_etf_ticker(%s): aucun suffixe valide trouvé", base_ticker)
            return None

        return _cached(key, 604_800, fetch)  # cache 7 jours

    def get_return_matrix(self, ticker: str) -> dict:
        key = _cache_key("return_matrix", ticker)

        def fetch():
            try:
                import warnings
                with warnings.catch_warnings():
                    warnings.simplefilter("ignore")
                    hist = yf.Ticker(ticker).history(period="max")
                if hist is None or hist.empty:
                    return {"error": "no_data"}

                current_year = pd.Timestamp.now().year
                current_price = float(hist["Close"].iloc[-1])

                # Premier prix disponible par année
                prix_par_annee: dict[int, float] = {}
                for annee in range(hist.index[0].year, current_year + 1):
                    premiers = hist[hist.index.year == annee]
                    if not premiers.empty:
                        prix_par_annee[annee] = float(premiers.iloc[0]["Close"])

                available_years = sorted(prix_par_annee.keys())
                if len(available_years) < 3:
                    return {"error": "insufficient_history"}

                cells = []
                annees_achat = available_years[:-1]  # on achète jusqu'à avant l'année courante

                for annee_achat in annees_achat:
                    prix_achat = prix_par_annee[annee_achat]
                    for duree in range(1, current_year - annee_achat + 1):
                        annee_fin = annee_achat + duree
                        if annee_fin > current_year:
                            continue
                        prix_fin = current_price if annee_fin == current_year else prix_par_annee.get(annee_fin)
                        if prix_fin is None:
                            continue
                        cagr = (prix_fin / prix_achat) ** (1 / duree) - 1
                        perf = prix_fin / prix_achat - 1
                        cells.append({
                            "annee_achat": annee_achat,
                            "duree":       duree,
                            "annee_fin":   annee_fin,
                            "cagr":        round(cagr * 100, 2),
                            "perf_totale": round(perf * 100, 2),
                        })

                return {
                    "cells":        cells,
                    "annees_achat": annees_achat,
                    "max_duree":    current_year - available_years[0],
                }
            except Exception as e:
                logger.error("get_return_matrix(%s): %s — %s", ticker, type(e).__name__, e)
                return {"error": str(e), "detail": type(e).__name__}

        return _cached(key, 86_400, fetch)

    def get_analyst_data(self, ticker: str) -> dict:
        key = _cache_key("analyst", ticker)

        def fetch():
            try:
                t    = yf.Ticker(ticker)
                info = t.info or {}

                rec_summary = {"strongBuy": 0, "buy": 0, "hold": 0, "sell": 0, "strongSell": 0}
                try:
                    rec_df = t.recommendations_summary
                    if rec_df is not None and not rec_df.empty:
                        row = rec_df.iloc[0]
                        for col_name in rec_summary:
                            if col_name in row.index:
                                v = row[col_name]
                                rec_summary[col_name] = int(v) if v is not None and not pd.isna(v) else 0
                except Exception:
                    pass

                return {
                    "target_mean":  info.get("targetMeanPrice"),
                    "target_low":   info.get("targetLowPrice"),
                    "target_high":  info.get("targetHighPrice"),
                    "n_analysts":   info.get("numberOfAnalystOpinions"),
                    "recommendations": rec_summary,
                }
            except Exception as e:
                logger.error("get_analyst_data(%s): %s", ticker, e)
                return {}

        return _cached(key, 86_400, fetch)

    def screen_stocks(self, filters: dict) -> list[dict]:
        try:
            from tradingview_screener import Query, col

            q = Query().select(
                "name", "description", "exchange", "close", "change", "volume", "market_cap_basic",
                "price_earnings_ttm", "dividends_yield_current",
                "RSI", "SMA200", "sector", "industry", "country", "type",
                "Perf.W", "Perf.1M", "Perf.3M", "Perf.6M", "Perf.Y", "Perf.5Y",
                "price_book_fq", "price_sales_ratio", "price_earnings_growth_ttm",
                "enterprise_value_ebitda_ttm",
                "return_on_equity", "return_on_assets", "return_on_invested_capital",
                "gross_margin", "operating_margin", "net_margin",
                "gross_margin_ttm", "operating_margin_ttm", "net_margin_ttm",
                "total_revenue", "net_income", "free_cash_flow", "free_cash_flow_ttm",
                "total_debt", "total_assets", "current_ratio", "debt_to_equity",
                "total_revenue_yoy_growth_ttm", "earnings_per_share_diluted_yoy_growth_ttm",
                "Recommend.All", "relative_volume_10d_calc", "recommendation_mark",
                "price_target_average", "piotroski_f_score_ttm", "altman_z_score_ttm",
                "MACD.macd", "MACD.signal", "ATR", "beta_1_year",
                "price_52_week_high", "price_52_week_low",
                "currency", "number_of_employees",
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

            rev_growth_min = filters.get("rev_growth_min")
            if rev_growth_min is not None:
                q = q.where(col("total_revenue_yoy_growth_ttm") > rev_growth_min)

            net_margin_min = filters.get("net_margin_min")
            if net_margin_min is not None:
                q = q.where(col("net_margin_ttm") > net_margin_min)

            roe_min = filters.get("roe_min")
            if roe_min is not None:
                q = q.where(col("return_on_equity") > roe_min)

            de_max = filters.get("de_max")
            if de_max is not None:
                q = q.where(col("debt_to_equity") < de_max)

            recommend_filter = filters.get("recommend_filter")
            if recommend_filter == "BUY_PLUS":
                q = q.where(col("Recommend.All") > 0.1)
            elif recommend_filter == "STRONG_BUY":
                q = q.where(col("Recommend.All") > 0.5)

            rec_mark_min = filters.get("rec_mark_min")
            if rec_mark_min is not None:
                q = q.where(col("recommendation_mark") > rec_mark_min)

            rel_vol_min = filters.get("rel_vol_min")
            if rel_vol_min is not None:
                q = q.where(col("relative_volume_10d_calc") > rel_vol_min)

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
                    "ticker":               ticker,
                    "yf_ticker":            yf_ticker,
                    "exchange":             _v(row.get("exchange")) or "",
                    "name":                 _v(row.get("description")) or "",
                    "price":                close,
                    "change_pct":           _v(row.get("change")),
                    "volume":               _v(row.get("volume")),
                    "market_cap":           _v(row.get("market_cap_basic")),
                    "pe_ratio":             _v(row.get("price_earnings_ttm")),
                    "dividend_yield":       _v(row.get("dividends_yield_current")),
                    "rsi":                  _v(row.get("RSI")),
                    "above_ma200":          above,
                    "sector":               _v(row.get("sector")),
                    "industry":             _v(row.get("industry")),
                    "country":              country,
                    "currency":             _v(row.get("currency")),
                    # Performances
                    "perf_w":               _v(row.get("Perf.W")),
                    "perf_1m":              _v(row.get("Perf.1M")),
                    "perf_3m":              _v(row.get("Perf.3M")),
                    "perf_6m":              _v(row.get("Perf.6M")),
                    "perf_1y":              _v(row.get("Perf.Y")),
                    "perf_5y":              _v(row.get("Perf.5Y")),
                    # Valorisation
                    "pb_ratio":             _v(row.get("price_book_fq")),
                    "ps_ratio":             _v(row.get("price_sales_ratio")),
                    "peg_ratio":            _v(row.get("price_earnings_growth_ttm")),
                    "ev_ebitda":            _v(row.get("enterprise_value_ebitda_ttm")),
                    "price_target":         _v(row.get("price_target_average")),
                    "piotroski":            _v(row.get("piotroski_f_score_ttm")),
                    "altman_z":             _v(row.get("altman_z_score_ttm")),
                    # Qualité financière
                    "roe":                  _v(row.get("return_on_equity")),
                    "roa":                  _v(row.get("return_on_assets")),
                    "roic":                 _v(row.get("return_on_invested_capital")),
                    "gross_margin":         _v(row.get("gross_margin_ttm")) or _v(row.get("gross_margin")),
                    "operating_margin":     _v(row.get("operating_margin_ttm")) or _v(row.get("operating_margin")),
                    "net_margin":           _v(row.get("net_margin_ttm")) or _v(row.get("net_margin")),
                    "rev_growth_yoy":       _v(row.get("total_revenue_yoy_growth_ttm")),
                    "eps_growth_yoy":       _v(row.get("earnings_per_share_diluted_yoy_growth_ttm")),
                    "total_revenue":        _v(row.get("total_revenue")),
                    "net_income":           _v(row.get("net_income")),
                    "free_cash_flow":       _v(row.get("free_cash_flow_ttm")) or _v(row.get("free_cash_flow")),
                    "total_debt":           _v(row.get("total_debt")),
                    "total_assets":         _v(row.get("total_assets")),
                    "current_ratio":        _v(row.get("current_ratio")),
                    "debt_to_equity":       _v(row.get("debt_to_equity")),
                    # Signaux
                    "recommend_all":        _v(row.get("Recommend.All")),
                    "rel_volume":           _v(row.get("relative_volume_10d_calc")),
                    "rec_mark":             _v(row.get("recommendation_mark")),
                    # Momentum
                    "sma200":               sma200,
                    "macd":                 _v(row.get("MACD.macd")),
                    "macd_signal_line":     _v(row.get("MACD.signal")),
                    "atr":                  _v(row.get("ATR")),
                    "beta":                 _v(row.get("beta_1_year")),
                    "high_52w":             _v(row.get("price_52_week_high")),
                    "low_52w":              _v(row.get("price_52_week_low")),
                    "employees":            _v(row.get("number_of_employees")),
                    # PEA
                    "pea_eligible":         pea["eligible"],
                    "pea_confidence":       pea["confidence"],
                    "pea_reason":           pea["reason"],
                })
            return results
        except Exception as e:
            logger.error("screen_stocks: %s", e)
            return []

    _ETF_ASSET_CLASS = {
        "c05f85d35d1cd0be6ebb2af4be16e06a": "Equity",
        "b6e443a6c4a8a2e7918c5dbf3d45c796": "Fixed Income",
        "8fe80395f389e29e3ea42210337f0350": "Commodities",
        "1af0389838508d7016a9841eb6273962": "Currency",
        "b090e99b8d95f5837ec178c2d3d3fc50": "Asset Allocation",
        "4071518f1736a5a43dae51b47590322f": "Alternatives",
    }
    _ETF_CATEGORY = {
        "4": "Agriculture", "3": "Asset allocation", "34": "Basket",
        "5": "Broad market", "57": "Broad market, asset-backed",
        "70": "Broad market, broad-based", "56": "Corporate, asset-backed",
        "69": "Corporate, bank loans", "68": "Corporate, broad-based",
        "66": "Corporate, convertible", "65": "Corporate, preferred",
        "6": "Energy", "64": "Government, agency", "63": "Government, broad-based",
        "62": "Government, inflation-linked",
        "61": "Government, local authority/municipal",
        "60": "Government, mortgage-backed",
        "59": "Government, non-native currency", "58": "Government, treasury",
        "1": "Hedge fund strategies", "44": "High dividend yield",
        "7": "Industrial metals", "50": "Metals", "71": "Pair",
        "8": "Precious metals", "27": "Sector", "26": "Size and style",
        "75": "Structured outcome", "35": "Tactical tools",
    }
    _ETF_FOCUS = {
        "2025": "Broad credit", "10": "Broad market", "2029": "Carbon credits",
        "2127": "Communication services", "105": "Consumer discretionary",
        "106": "Consumer staples", "25": "Copper", "13": "Corn", "20": "Crude oil",
        "2203": "Downside hedge", "59": "Energy", "2195": "Enhanced growth",
        "66": "Extended market", "54": "Financials", "123": "Gasoline",
        "1": "Global macro", "29": "Gold", "68": "Health care",
        "64": "High dividend yield", "78": "High yield", "2204": "Income",
        "61": "Industrials", "63": "Information technology",
        "73": "Investment grade", "53": "Large cap",
        "2034": "Long AUD, short USD", "2149": "Long AVAX, short USD",
        "2116": "Long Binance, short USD", "2121": "Long Bitcoin, short CAD",
        "2037": "Long Bitcoin, short SEK", "2111": "Long Bitcoin, short USD",
        "2040": "Long CAD, short USD", "2213": "Long Canton Coin, short USD",
        "2122": "Long Cardano, short USD", "2043": "Long CHF, short USD",
        "2113": "Long cryptocurrency basket, short USD",
        "2056": "Long emerging markets basket, short USD",
        "2120": "Long Ethereum, short CAD", "2125": "Long Ethereum, short USD",
        "2055": "Long EUR, short USD", "2059": "Long G10 basket, short USD",
        "2069": "Long GBP, short USD", "2071": "Long global basket, short USD",
        "2075": "Long JPY, short USD", "2153": "Long LINK, short USD",
        "2154": "Long LTC, short USD", "2119": "Long Polkadot, short USD",
        "2114": "Long Ripple, short USD", "2128": "Long Solana, short USD",
        "2123": "Long Stellar, short USD", "2129": "Long USD, short Bitcoin",
        "2004": "Long USD, short Ethereum", "2091": "Long USD, short EUR",
        "2092": "Long USD, short G10 basket", "2094": "Long USD, short global basket",
        "2096": "Long USD, short JPY", "2191": "Long XRP, short CAD",
        "87": "Long/short", "115": "Materials", "2103": "Micro cap",
        "56": "Mid cap", "2011": "Multi-strategy", "23": "Natural gas",
        "2186": "Pair long DOGE, short USD", "2180": "Pair long HBAR, short USD",
        "2430": "Pair long HYPE, short USD", "2181": "Pair long SUI, short USD",
        "30": "Palladium", "31": "Platinum", "62": "Real estate", "32": "Silver",
        "55": "Small cap", "91": "Soybeans", "2107": "Spreads", "18": "Sugar",
        "2108": "Target date", "94": "Target outcome", "9": "Target risk",
        "58": "Theme", "52": "Total market", "2183": "Uranium",
        "70": "Utilities", "6": "Volatility", "90": "Wheat",
    }
    _ETF_NICHE = {
        "1011": "2030", "1013": "2035", "1015": "2040", "1016": "2045",
        "1017": "2050", "1018": "2055", "1019": "2060", "1020": "2065",
        "1021": "2070", "1044": "5G", "11": "Absolute return", "9540": "Advertising",
        "83": "Aerospace & defense", "33": "Aggressive", "50": "Agriculture",
        "9564": "Alternative carriers", "9565": "Apparel accessories & luxury goods",
        "1078": "Application software", "1086": "Asset management & custody banks",
        "9566": "Auto parts & equipment", "169": "Automobile manufacturers",
        "9547": "Automotive retail", "85": "Banks", "1098": "Big Tech",
        "86": "Biotechnology", "1038": "Blockchain", "107": "Broad maturities",
        "1101": "Broad technology", "16": "Broad thematic", "13": "Broad-based",
        "9521": "Broadline retail", "9601": "Cable & Satellite", "1037": "Cannabis",
        "144": "Capital appreciation", "1087": "Capital markets", "53": "Casinos & gaming",
        "9574": "Coal & consumable fuels",
        "9606": "Commercial & Residential Mortgage Finance",
        "143": "Communications equipment", "9562": "Computer & electronics retail",
        "34": "Conservative", "55": "Construction & engineering", "150": "Consumer",
        "9861": "Consumer Finance", "9595": "Consumer staples merchandise retail",
        "56": "Copper miners", "9578": "Cryptocurrency", "174": "Cybersecurity",
        "42": "Derivative", "1043": "Digital economy", "9527": "Diversified Banks",
        "1077": "Diversified metals & mining", "9596": "DJ Internet", "9591": "DJIA",
        "9580": "EAFE", "9602": "Education Services", "9581": "EEM",
        "9528": "Electric Utilities", "9529": "Electrical Components & Equipment",
        "9866": "Electrical Equipment",
        "9587": "Electronic manufacturing services",
        "1091": "Energy equipment & services", "57": "Environment",
        "192": "Event-driven", "167": "Extended term",
        "9530": "Financial Exchanges & Data", "178": "Financial services",
        "1040": "FinTech", "126": "Floating rate",
        "88": "Food, beverage & tobacco", "36": "Front month",
        "1100": "Genomic advancements", "4": "Global macro", "9575": "Gold",
        "58": "Gold miners", "47": "Growth", "1084": "Health care equipment",
        "1085": "Health care equipment & services",
        "89": "Health care equipment & supplies",
        "90": "Health care providers & services",
        "9569": "Health care services", "1083": "Health care technology",
        "1068": "Heavy electrical equipment", "1095": "Hotels, resorts & cruise lines",
        "94": "Hotels, restaurants & leisure", "1075": "Housing", "40": "In specie",
        "14": "Income", "145": "Income & capital appreciation",
        "9563": "Independent power producers & energy traders",
        "9532": "Industrial Conglomerates", "1072": "Industrial REITs",
        "6": "Inflation", "43": "Infrastructure", "92": "Insurance",
        "9552": "Integrated oil & gas",
        "9534": "Interactive home entertainment",
        "9535": "Interactive media & services", "110": "Intermediate",
        "93": "Internet", "1096": "Internet services & infrastructure",
        "9536": "Investment Banking & Brokerage",
        "1097": "IT consulting & other services", "37": "Laddered",
        "9597": "Life & health insurance",
        "1082": "Life sciences tools & services", "111": "Long-term",
        "10": "Long/short", "18": "Long/short volatility", "171": "Low carbon",
        "127": "Managed futures", "9557": "Managed Health Care",
        "9": "Market neutral", "1094": "Media & entertainment",
        "9570": "Merchandise retail", "7": "Merger arbitrage",
        "49": "Metals & mining", "97": "MLPs", "1035": "Mobility",
        "35": "Moderate", "1028": "Moderately aggressive", "98": "Mortgage REITs",
        "9550": "Movies & Entertainment", "9553": "Multi-Sector Holdings",
        "193": "Multi-strategy", "9582": "Nasdaq100", "60": "Natural resources",
        "61": "Nuclear energy", "100": "Oil & gas equipment & services",
        "101": "Oil & gas exploration & production",
        "1092": "Oil & gas refining & marketing",
        "9558": "Oil & Gas Storage & Transportation",
        "141": "Oil, gas & consumable fuels", "38": "Optimized",
        "9522": "Passenger airlines", "9523": "Passenger ground transportation",
        "9592": "Personal care products",
        "1081": "Pharma, biotech & life sciences", "102": "Pharmaceuticals",
        "39": "Physically held", "1088": "Property & casualty insurance",
        "9598": "Real estate services", "1089": "Regional banks", "1073": "REITs",
        "65": "Renewable energy", "9604": "Research & Consulting Services",
        "161": "Restaurants", "1000": "Risk parity", "30": "Risk premia",
        "1034": "Robotics & AI", "9583": "Russell 2000", "12": "S&P 500",
        "19": "S&P 500 mid-term", "20": "S&P 500 short-term",
        "9594": "Semiconductor materials & equipment", "104": "Semiconductors",
        "9571": "Semiconductors & semiconductor equipment", "108": "Short-term",
        "9864": "Silver", "67": "Silver miners", "9607": "Single Stock",
        "105": "Software", "1079": "Software & services", "1066": "Space",
        "1074": "Specialized REITs", "9603": "Steel", "69": "Steel producers",
        "9549": "Systems Software",
        "9548": "Technology Hardware Storage & Peripheral", "1067": "Telecoms",
        "70": "Timber", "9590": "Tobacco", "9599": "Total Market",
        "9524": "Transaction & payment processing services",
        "106": "Transportation", "9584": "Treasury bonds",
        "116": "Ultra-short term", "48": "Value", "155": "Variable",
        "1033": "Video games & eSports", "72": "Water",
    }

    _ETF_HOLDINGS_REGION = {
        "2402e241d9f16aa08de32421e0fa211f": "Asia-Pacific",
        "176a9161fef684328415321c640ada1a": "Developed markets",
        "55a6587f79a2d84489e92e46d0a83f09": "Emerging markets",
        "7612e84033b6f5f1a8b8039d9e25d9b5": "Europe",
        "3e8961795f30b441beb6aa81b2478c76": "Frontier markets",
        "9c70933aff6b2a6d08c687a6cbb6b765": "Global",
        "cb2afe0cf8f6511856c8a73ea8de821e": "Global Ex-U.S.",
        "a48e5d3946d87117fc67cd7de5f2c02a": "Latin America",
        "96685265014af86dfee96774c03f6bab": "Middle East & Africa",
        "460491fc520f4dbfcff22d1a45f6b056": "North America",
    }

    def _resolve_etf_field(self, field: str, raw: str | None) -> str | None:
        if raw is None:
            return None
        mapping = {
            "asset_class":    self._ETF_ASSET_CLASS,
            "category":       self._ETF_CATEGORY,
            "focus":          self._ETF_FOCUS,
            "niche":          self._ETF_NICHE,
            "holdings_region": self._ETF_HOLDINGS_REGION,
        }.get(field, {})
        return mapping.get(raw, raw)

    def screen_etfs(self, filters: dict) -> list[dict]:
        try:
            from tradingview_screener import Query, col, And

            q = Query().select(
                "name", "description", "close", "change", "volume",
                "aum", "total_assets", "expense_ratio",
                "dividends_yield", "price_target_average",
                "RSI", "SMA200", "Recommend.All",
                "relative_volume_10d_calc",
                "country", "type", "typespecs",
                "Perf.W", "Perf.1M", "Perf.Y",
                "asset_class", "category", "focus", "niche", "market",
                "holdings_region", "actively_managed",
                "currency_hedged_flag", "leverage_ratio",
                "nav", "nav_discount_premium",
                "nav_total_return.1M", "nav_total_return.3M",
                "nav_total_return.6M", "nav_total_return.1Y",
                "nav_total_return.3Y", "nav_total_return.5Y",
                "weight_top_10", "weight_top_25", "weight_top_50",
                "fund_flows.1M", "fund_flows.3M", "fund_flows.1Y",
                "etf_holdings_count",
            )

            # Construire les conditions where2 dynamiquement
            # typespecs.has() doit obligatoirement passer par where2(And(...))
            where2_conds = [
                col("type") == "fund",
                col("typespecs").has(["etf"]),
            ]
            q = q.where2(And(*where2_conds))

            filter_country = filters.get("country")
            market_code = None
            if filter_country:
                market_code = self._MARKET_MAP.get(filter_country, filter_country.lower())
                q = q.set_markets(market_code)
                q = q.where(col("market") == market_code)

            for field in ["asset_class", "category", "focus", "niche"]:
                val = filters.get(field)
                if val:
                    names = [v.strip() for v in val.split(",") if v.strip()]
                    mapping = {
                        "asset_class": self._ETF_ASSET_CLASS,
                        "category":    self._ETF_CATEGORY,
                        "focus":       self._ETF_FOCUS,
                        "niche":       self._ETF_NICHE,
                    }.get(field, {})
                    inv = {v: k for k, v in mapping.items()}
                    ids = [inv.get(n, n) for n in names]
                    if len(ids) == 1:
                        q = q.where(col(field) == ids[0])
                    else:
                        q = q.where(col(field).isin(ids))

            # Région des actifs sous-jacents — convertir noms → IDs TV
            region = filters.get("holdings_region")
            if region:
                names = [r.strip() for r in region.split(",") if r.strip()]
                inv_region = {v: k for k, v in self._ETF_HOLDINGS_REGION.items()}
                ids = [inv_region.get(n, n) for n in names]
                if len(ids) == 1:
                    q = q.where(col("holdings_region") == ids[0])
                else:
                    q = q.where(col("holdings_region").isin(ids))

            # Exclure les iNAV (valeur liquidative indicative) dont le subtype == "ETFP"
            q = q.where(col("subtype") != "ETFP")

            # leverage_ratio et typespecs leveraged : gérés en post-traitement sur le df

            # AUM min
            aum_min = filters.get("aum_min")
            if aum_min is not None:
                q = q.where(col("aum") > aum_min)

            # Expense ratio max
            expense_max = filters.get("expense_ratio_max")
            if expense_max is not None:
                q = q.where(col("expense_ratio") < expense_max)

            div_min = filters.get("dividend_yield_min")
            if div_min is not None:
                q = q.where(col("dividends_yield") > div_min)

            recommend_filter = filters.get("recommend_filter")
            if recommend_filter == "BUY_PLUS":
                q = q.where(col("Recommend.All") > 0.1)
            elif recommend_filter == "STRONG_BUY":
                q = q.where(col("Recommend.All") > 0.5)

            if filters.get("above_ma200"):
                q = q.where(col("close") > col("SMA200"))

            q = q.limit(10_000)

            _, df = q.get_scanner_data()
            if df is None or df.empty:
                return []

            # Sécurité post-traitement : exclure les iNAV résiduels (ticker se terminant par "-ETFP")
            if "name" in df.columns:
                df = df[~df["name"].str.endswith("-ETFP", na=False)]
            if df.empty:
                return []

            # Post-traitement : TV renvoie des strings '0'/'1' pour les booléens, NaN/string pour le levier

            # TV renvoie '0'/'1' comme strings pour les booléens
            am = filters.get("actively_managed")
            if am is not None and "actively_managed" in df.columns:
                df = df[df["actively_managed"] == ('1' if int(am) == 1 else '0')]

            ch = filters.get("currency_hedged_flag")
            if ch is not None and "currency_hedged_flag" in df.columns:
                df = df[df["currency_hedged_flag"] == ('1' if int(ch) == 1 else '0')]

            # Levier : NaN = sans levier, string ("2x", "3x"...) = avec levier
            lf = filters.get("leverage_filter")
            if lf == "without" and "leverage_ratio" in df.columns:
                df = df[df["leverage_ratio"].isna()]
            elif lf == "with" and "leverage_ratio" in df.columns:
                df = df[df["leverage_ratio"].notna()]

            if df.empty:
                return []

            market_suffix = self._MARKET_EXCHANGE_SUFFIX.get(market_code) if market_code else None

            results = []
            for _, row in df.iterrows():
                ticker  = _v(row.get("name")) or ""
                country = _v(row.get("country"))

                # TV encode le marché dans le ticker ETF : 'IUSA-ETFP' → base 'IUSA'
                # Pattern observé : TICKER-ETF{lettre(s)} ou TICKER-{lettre(s)}
                base_ticker = re.sub(r'-ETF[A-Z0-9]*$', '', ticker)
                if not base_ticker:
                    base_ticker = ticker

                if market_suffix is not None:
                    yf_ticker = base_ticker + market_suffix
                else:
                    # Utiliser le marché de COTATION (pas le pays de domiciliation)
                    row_market = _v(row.get("market")) or ""
                    mkt_sfx = self._MARKET_EXCHANGE_SUFFIX.get(row_market, "")
                    if mkt_sfx:
                        yf_ticker = base_ticker + mkt_sfx
                    else:
                        yf_ticker = base_ticker + self._COUNTRY_SUFFIX.get(country, "")

                close  = _v(row.get("close"))
                sma200 = _v(row.get("SMA200"))
                above  = None
                if close is not None and sma200 is not None:
                    above = bool(close > sma200)

                from .pea_eligibility import check_pea_eligibility
                etf_name = _v(row.get("description")) or ""
                pea = check_pea_eligibility(yf_ticker, country=country, asset_type="etf", name=etf_name)

                results.append({
                    "ticker":              ticker,
                    "yf_ticker":           yf_ticker,
                    "name":                _v(row.get("description")) or "",
                    "price":               close,
                    "change_pct":          _v(row.get("change")),
                    "volume":              _v(row.get("volume")),
                    "aum":                 _v(row.get("aum")) or _v(row.get("total_assets")),
                    "expense_ratio":       _v(row.get("expense_ratio")),
                    "dividend_yield":      _v(row.get("dividends_yield")),
                    "price_target":        _v(row.get("price_target_average")),
                    "rsi":                 _v(row.get("RSI")),
                    "recommend_all":       _v(row.get("Recommend.All")),
                    "rel_volume":          _v(row.get("relative_volume_10d_calc")),
                    "above_ma200":         above,
                    "country":             country,
                    "market":              _v(row.get("market")),
                    "typespecs":           _v(row.get("typespecs")),
                    "perf_w":              _v(row.get("Perf.W")),
                    "perf_1m":             _v(row.get("Perf.1M")),
                    "perf_1y":             _v(row.get("Perf.Y")),
                    "asset_class":         self._resolve_etf_field("asset_class", _v(row.get("asset_class"))),
                    "category":            self._resolve_etf_field("category",    _v(row.get("category"))),
                    "focus":               self._resolve_etf_field("focus",        _v(row.get("focus"))),
                    "niche":               self._resolve_etf_field("niche",        _v(row.get("niche"))),
                    "holdings_region":     self._resolve_etf_field("holdings_region", _v(row.get("holdings_region"))),
                    "actively_managed":    _v(row.get("actively_managed")),
                    "currency_hedged_flag":_v(row.get("currency_hedged_flag")),
                    "leverage_ratio":      _v(row.get("leverage_ratio")),
                    "nav":                 _v(row.get("nav")),
                    "nav_premium":         _v(row.get("nav_discount_premium")),
                    "nav_tr_1m":           _v(row.get("nav_total_return.1M")),
                    "nav_tr_3m":           _v(row.get("nav_total_return.3M")),
                    "nav_tr_6m":           _v(row.get("nav_total_return.6M")),
                    "nav_tr_1y":           _v(row.get("nav_total_return.1Y")),
                    "nav_tr_3y":           _v(row.get("nav_total_return.3Y")),
                    "nav_tr_5y":           _v(row.get("nav_total_return.5Y")),
                    "weight_top_10":       _v(row.get("weight_top_10")),
                    "weight_top_25":       _v(row.get("weight_top_25")),
                    "weight_top_50":       _v(row.get("weight_top_50")),
                    "fund_flows_1m":       _v(row.get("fund_flows.1M")),
                    "fund_flows_3m":       _v(row.get("fund_flows.3M")),
                    "fund_flows_1y":       _v(row.get("fund_flows.1Y")),
                    "holdings_count":      _v(row.get("etf_holdings_count")),
                    "pea_eligible":        pea["eligible"],
                    "pea_confidence":      pea["confidence"],
                    "pea_reason":          pea["reason"],
                })
            return results
        except Exception as e:
            logger.error("screen_etfs: %s", e)
            return []

    def get_etf_taxonomy(self) -> dict:
        key = _cache_key("etf_taxonomy", "global")

        def fetch():
            try:
                from tradingview_screener import Query, col, And

                q = Query().select("asset_class", "category", "focus", "niche")
                q = q.where2(And(
                    col("type") == "fund",
                    col("typespecs").has(["etf"]),
                ))
                q = q.limit(50_000)

                _, df = q.get_scanner_data()
                if df is None or df.empty:
                    return {}

                taxonomy: dict = {}
                for _, row in df.iterrows():
                    ac  = self._resolve_etf_field("asset_class", _v(row.get("asset_class"))) or ""
                    cat = self._resolve_etf_field("category",    _v(row.get("category")))    or ""
                    foc = self._resolve_etf_field("focus",        _v(row.get("focus")))       or ""
                    nic = self._resolve_etf_field("niche",        _v(row.get("niche")))       or ""
                    if not ac:
                        continue
                    taxonomy.setdefault(ac, {})
                    if cat:
                        taxonomy[ac].setdefault(cat, {})
                        if foc:
                            taxonomy[ac][cat].setdefault(foc, [])
                            if nic and nic not in taxonomy[ac][cat][foc]:
                                taxonomy[ac][cat][foc].append(nic)
                return taxonomy
            except Exception as e:
                logger.error("get_etf_taxonomy: %s", e)
                return {}

        return _cached(key, 86_400, fetch)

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
