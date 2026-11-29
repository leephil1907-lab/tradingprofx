import {useEffect,useRef,useState} from "react";
import {CandlestickSeries,ColorType,createChart} from "lightweight-charts";
import {api,type Candle} from "../api";
type Props={symbol:string;interval:string};
export default function MarketChart({symbol,interval}:Props){
 const host=useRef<HTMLDivElement>(null);const [error,setError]=useState("");
 useEffect(()=>{if(!host.current)return;let disposed=false;let chart:any;let series:any;
 const load=async()=>{try{const data=await api<{candles:Candle[]}>(`/v1/market/candles/${encodeURIComponent(symbol)}?interval=${interval}&limit=300`);if(disposed)return;if(!data.candles.length){setError("No historical candles returned by the market-data provider.");return;}setError("");chart=createChart(host.current!,{autoSize:true,layout:{background:{type:ColorType.Solid,color:"#101820"},textColor:"#91a0ad"},grid:{vertLines:{color:"#202c35"},horzLines:{color:"#202c35"}},rightPriceScale:{borderColor:"#293640"},timeScale:{borderColor:"#293640",timeVisible:true}});series=chart.addSeries(CandlestickSeries,{upColor:"#a9db70",downColor:"#e58b82",borderUpColor:"#a9db70",borderDownColor:"#e58b82",wickUpColor:"#a9db70",wickDownColor:"#e58b82"});series.setData(data.candles.map(c=>({time:c.time as any,open:c.open,high:c.high,low:c.low,close:c.close})));chart.timeScale().fitContent();}catch(e){if(!disposed)setError(e instanceof Error?e.message:"Unable to load chart");}};
 void load();return()=>{disposed=true;chart?.remove();};
 },[symbol,interval]);
 return <div className="real-chart-wrap"><div ref={host} className="real-chart"/>{error&&<div className="chart-empty">{error}</div>}</div>;
}
