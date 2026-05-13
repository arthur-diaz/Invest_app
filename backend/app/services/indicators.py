import logging
import pandas as pd
import pandas_ta as ta

logger = logging.getLogger(__name__)


class TechnicalIndicators:
    def compute_all(self, df: pd.DataFrame) -> pd.DataFrame:
        if df.empty or "Close" not in df.columns:
            return df
        try:
            df = df.copy()
            close = df["Close"]
            high = df.get("High", close)
            low = df.get("Low", close)
            volume = df.get("Volume", pd.Series([0] * len(df)))

            df["RSI_14"] = ta.rsi(close, length=14)

            macd = ta.macd(close, fast=12, slow=26, signal=9)
            if macd is not None and not macd.empty:
                df["MACD"] = macd.get("MACD_12_26_9")
                df["MACD_signal"] = macd.get("MACDs_12_26_9")
                df["MACD_hist"] = macd.get("MACDh_12_26_9")

            bbands = ta.bbands(close, length=20, std=2)
            if bbands is not None and not bbands.empty:
                df["BB_upper"] = bbands.get("BBU_20_2.0")
                df["BB_middle"] = bbands.get("BBM_20_2.0")
                df["BB_lower"] = bbands.get("BBL_20_2.0")

            df["SMA_50"] = ta.sma(close, length=50)
            df["SMA_200"] = ta.sma(close, length=200)
            df["EMA_20"] = ta.ema(close, length=20)
            df["ATR_14"] = ta.atr(high, low, close, length=14)
            df["Volume_SMA_20"] = ta.sma(volume.astype(float), length=20)

        except Exception as e:
            logger.error("compute_all: %s", e)
        return df

    def get_signals(self, df: pd.DataFrame) -> dict:
        signals = {
            "trend": "neutral",
            "rsi_signal": "neutral",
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

            close = last.get("Close")
            sma200 = last.get("SMA_200")
            sma50 = last.get("SMA_50")

            if close and sma200 and pd.notna(close) and pd.notna(sma200):
                signals["above_ma200"] = float(close) > float(sma200)

            if sma50 and sma200 and pd.notna(sma50) and pd.notna(sma200):
                signals["golden_cross"] = float(sma50) > float(sma200)

            if signals["above_ma200"] and signals["golden_cross"]:
                signals["trend"] = "bullish"
            elif not signals["above_ma200"] and not signals["golden_cross"]:
                signals["trend"] = "bearish"

            macd = last.get("MACD")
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
