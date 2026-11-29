import { useEffect, useRef, useState } from "react";
import { CandlestickSeries, ColorType, HistogramSeries, createChart } from "lightweight-charts";
import { api, type Candle } from "../api";

type Props = { symbol: string; interval: string; height?: number };

export default function MarketChart({ symbol, interval, height = 300 }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!host.current) return;
    let disposed = false;
    let chart: ReturnType<typeof createChart> | undefined;
    setError("");
    setLoading(true);
    const load = async () => {
      try {
        const data = await api<{ candles: Candle[] }>(`/v1/market/candles/${encodeURIComponent(symbol)}?interval=${interval}&limit=300`);
        if (disposed) return;
        if (!data.candles.length) {
          setError("No historical candles returned for this instrument and interval.");
          setLoading(false);
          return;
        }
        chart = createChart(host.current!, {
          autoSize: true,
          layout: { background: { type: ColorType.Solid, color: "#101820" }, textColor: "#91a0ad", fontFamily: "'DM Sans', sans-serif", fontSize: 10 },
          grid: { vertLines: { color: "#1a2530" }, horzLines: { color: "#1a2530" } },
          rightPriceScale: { borderColor: "#293640", scaleMargins: { top: 0.08, bottom: 0.22 } },
          timeScale: { borderColor: "#293640", timeVisible: true, secondsVisible: false },
        });
        const series = chart.addSeries(CandlestickSeries, {
          upColor: "#a9db70", downColor: "#e58b82", borderUpColor: "#a9db70", borderDownColor: "#e58b82",
          wickUpColor: "#a9db70", wickDownColor: "#e58b82",
        });
        series.setData(data.candles.map((c) => ({ time: c.time as never, open: c.open, high: c.high, low: c.low, close: c.close })));
        const volume = chart.addSeries(HistogramSeries, { priceScaleId: "vol", priceFormat: { type: "volume" }, color: "#2c4257" });
        volume.priceScale().applyOptions({ scaleMargins: { top: 0.86, bottom: 0 } });
        volume.setData(data.candles.map((c) => ({ time: c.time as never, value: c.volume, color: c.close >= c.open ? "#33481f" : "#4a2a27" })));
        chart.timeScale().fitContent();
        setLoading(false);
      } catch (e) {
        if (!disposed) {
          setError(e instanceof Error ? e.message : "Unable to load chart");
          setLoading(false);
        }
      }
    };
    void load();
    return () => {
      disposed = true;
      chart?.remove();
    };
  }, [symbol, interval]);

  return (
    <div className="real-chart-wrap" style={{ height }}>
      <div ref={host} className="real-chart" />
      {loading && !error ? <div className="chart-empty" style={{ background: "transparent" }}><span className="spinner" /></div> : null}
      {error ? <div className="chart-empty">{error}</div> : null}
    </div>
  );
}
