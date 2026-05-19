import logging
import pandas as pd
import ta.momentum
import ta.trend
import ta.volatility

logger = logging.getLogger(__name__)


class TechnicalIndicators:
    def compute_all(self, df: pd.DataFrame) -> pd.DataFrame:
        if df.empty or "Close" not in df.columns:
            return df
        try:
            df = df.copy()
            close  = df["Close"]
            high   = df["High"]   if "High"   in df.columns else close
            low    = df["Low"]    if "Low"    in df.columns else close
            volume = df["Volume"] if "Volume" in df.columns else pd.Series([0.0] * len(df), index=df.index)

            # RSI
            df["RSI_14"] = ta.momentum.RSIIndicator(close=close, window=14).rsi()

            # MACD
            macd_ind = ta.trend.MACD(close=close, window_slow=26, window_fast=12, window_sign=9)
            df["MACD"]        = macd_ind.macd()
            df["MACD_signal"] = macd_ind.macd_signal()
            df["MACD_hist"]   = macd_ind.macd_diff()

            # Bollinger Bands
            bb = ta.volatility.BollingerBands(close=close, window=20, window_dev=2)
            df["BB_upper"]  = bb.bollinger_hband()
            df["BB_middle"] = bb.bollinger_mavg()
            df["BB_lower"]  = bb.bollinger_lband()

            # Moyennes mobiles
            df["SMA_50"]  = ta.trend.SMAIndicator(close=close, window=50).sma_indicator()
            df["SMA_200"] = ta.trend.SMAIndicator(close=close, window=200).sma_indicator()
            df["EMA_20"]  = ta.trend.EMAIndicator(close=close, window=20).ema_indicator()

            # ATR
            df["ATR_14"] = ta.volatility.AverageTrueRange(
                high=high, low=low, close=close, window=14
            ).average_true_range()

            # Volume SMA
            df["Volume_SMA_20"] = ta.trend.SMAIndicator(
                close=volume.astype(float), window=20
            ).sma_indicator()

        except Exception as e:
            logger.error("compute_all: %s", e)
        return df

    def get_signals(self, df: pd.DataFrame) -> dict:
        signals = {
            "trend":       "neutral",
            "rsi_signal":  "neutral",
            "above_ma200": False,
            "golden_cross": False,
            "macd_signal": "neutral",
        }
        if df.empty:
            return signals
        try:
            last = df.iloc[-1]

            rsi = last.get("RSI_14")
            if rsi is not None and pd.notna(rsi):
                if rsi > 70:
                    signals["rsi_signal"] = "overbought"
                elif rsi < 30:
                    signals["rsi_signal"] = "oversold"

            close  = last.get("Close")
            sma200 = last.get("SMA_200")
            sma50  = last.get("SMA_50")

            if close and sma200 and pd.notna(close) and pd.notna(sma200):
                signals["above_ma200"] = float(close) > float(sma200)

            if sma50 and sma200 and pd.notna(sma50) and pd.notna(sma200):
                signals["golden_cross"] = float(sma50) > float(sma200)

            if signals["above_ma200"] and signals["golden_cross"]:
                signals["trend"] = "bullish"
            elif not signals["above_ma200"] and not signals["golden_cross"]:
                signals["trend"] = "bearish"

            macd     = last.get("MACD")
            macd_sig = last.get("MACD_signal")
            if macd is not None and macd_sig is not None and pd.notna(macd) and pd.notna(macd_sig):
                if float(macd) > float(macd_sig):
                    signals["macd_signal"] = "buy"
                elif float(macd) < float(macd_sig):
                    signals["macd_signal"] = "sell"

        except Exception as e:
            logger.error("get_signals: %s", e)
        return signals


indicators = TechnicalIndicators()
