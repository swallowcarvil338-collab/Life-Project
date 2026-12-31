"""Build XAUUSD bias snapshots for H1, H4 and Daily candles."""
import json
import os
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import requests

API_KEY = os.environ.get("TWELVEDATA_API_KEY", "")
SYMBOL = "XAU/USD"
OUTPUT_PATH = os.path.join(os.path.dirname(__file__), "bias.json")
NY = ZoneInfo("America/New_York")
UTC = ZoneInfo("UTC")
TIMEFRAMES = {
    "H1": {"interval": "1h", "duration": timedelta(hours=1)},
    "H4": {"interval": "4h", "duration": timedelta(hours=4)},
    "D1": {"interval": "1day", "duration": timedelta(days=1)},
}


def fetch_candles(interval, outputsize=10):
    url = "https://api.twelvedata.com/time_series"
    params = {
        "symbol": SYMBOL,
        "interval": interval,
        "outputsize": outputsize,
        "apikey": API_KEY,
        "timezone": "America/New_York",
    }
    response = requests.get(url, params=params, timeout=20)
    response.raise_for_status()
    payload = response.json()
    if payload.get("status") != "ok" or "values" not in payload:
        raise RuntimeError(f"Twelve Data error for {interval}: {payload}")
    return payload["values"]


def parse_candle_time(value):
    value = str(value)
    try:
        parsed = datetime.strptime(value, "%Y-%m-%d %H:%M:%S")
    except ValueError:
        parsed = datetime.strptime(value, "%Y-%m-%d")
    return parsed.replace(tzinfo=NY)


def determine_bias(c1, c2):
    _, h1, l1, _ = (float(c1[k]) for k in ("open", "high", "low", "close"))
    o2, h2, l2, cl2 = (float(c2[k]) for k in ("open", "high", "low", "close"))

    swept_high = h2 > h1
    swept_low = l2 < l1
    is_bull2 = cl2 > o2
    is_bear2 = cl2 < o2

    if not swept_high and not swept_low:
        return "No Bias", "Candle kedua terkurung penuh di range candle pertama."
    if swept_high and swept_low:
        return "No Bias", "Candle kedua men-sweep kedua sisi candle pertama sekaligus."

    if swept_high and not swept_low:
        if cl2 > h1 and is_bull2:
            return "Bullish", "Continuation: body candle kedua break di atas high candle pertama dan candle-nya bullish."
        if cl2 <= h1:
            return "Bearish", "Reversal: high candle pertama di-sweep, close candle kedua balik masuk ke range candle pertama."
        return "No Bias", "Break di atas high candle pertama tapi warna candle tidak searah — kondisi tidak jelas."

    if swept_low and not swept_high:
        if cl2 < l1 and is_bear2:
            return "Bearish", "Continuation: body candle kedua break di bawah low candle pertama dan candle-nya bearish."
        if cl2 >= l1:
            return "Bullish", "Reversal: low candle pertama di-sweep, close candle kedua balik masuk ke range candle pertama."
        return "No Bias", "Break di bawah low candle pertama tapi warna candle tidak searah — kondisi tidak jelas."

    return "No Bias", "Kondisi tidak terklasifikasi."


def select_closed_candles(values, timeframe, now):
    duration = TIMEFRAMES[timeframe]["duration"]
    closed = []
    for candle in values:
        start = parse_candle_time(candle["datetime"])
        if start + duration <= now:
            closed.append((start, candle))
    closed.sort(key=lambda item: item[0], reverse=True)
    return [item[1] for item in closed]


def calculate_timeframe(timeframe, now):
    interval = TIMEFRAMES[timeframe]["interval"]
    values = fetch_candles(interval)
    if timeframe == "D1":
        # Keep the existing Daily candle selection behavior for compatibility.
        candles = values
    else:
        candles = select_closed_candles(values, timeframe, now)
    if len(candles) < 2:
        raise RuntimeError(f"Data candle tertutup untuk {timeframe} belum cukup.")

    c2, c1 = candles[0], candles[1]
    bias, reason = determine_bias(c1, c2)
    candle_time = c2.get("datetime", "")
    if timeframe == "D1":
        label = f"Daily Bias · candle terakhir {candle_time}"
    else:
        label = f"{timeframe} Bias · candle terakhir ditutup {candle_time}"

    return {
        "timeframe": timeframe,
        "label": label,
        "date": now.date().isoformat(),
        "bias": bias,
        "reason": reason,
        "reference_candles": {
            "candle1_date": c1.get("datetime", ""),
            "candle2_date": c2.get("datetime", ""),
        },
        "updated_at": datetime.now(UTC).isoformat(),
    }


def main():
    if not API_KEY:
        print("TWELVEDATA_API_KEY belum diset. Berhenti tanpa menulis bias.json.")
        return

    now = datetime.now(NY)
    results = {}
    errors = {}
    for timeframe in ("H1", "H4", "D1"):
        try:
            results[timeframe] = calculate_timeframe(timeframe, now)
            print(f"{timeframe}: {results[timeframe]['bias']}")
        except Exception as error:
            errors[timeframe] = str(error)
            print(f"{timeframe} gagal diperbarui: {error}")

    if not results:
        raise RuntimeError("Semua timeframe gagal diperbarui; bias.json lama tidak diubah.")

    output = {
        "default_timeframe": "H4",
        "timeframes": results,
        "errors": errors,
        "updated_at": datetime.now(UTC).isoformat(),
    }
    # Retain the former top-level Daily properties for older clients/fallbacks.
    if "D1" in results:
        output.update(results["D1"])
        output["timeframes"] = results

    temporary_path = OUTPUT_PATH + ".tmp"
    with open(temporary_path, "w", encoding="utf-8") as file:
        json.dump(output, file, indent=2)
    os.replace(temporary_path, OUTPUT_PATH)


if __name__ == "__main__":
    main()
