import {useEffect,useState} from "react";
import {API_BASE,api,type Quote} from "../api";
export function useMarketData(){
 const [quotes,setQuotes]=useState<Quote[]>([]);const [status,setStatus]=useState("Connecting");
 useEffect(()=>{let alive=true;let socket:WebSocket|undefined;let retry:number|undefined;
 const load=async()=>{try{const data=await api<{provider:{connected:boolean;message:string};quotes:Quote[]}>("/v1/market/quotes");if(!alive)return;setQuotes(data.quotes);setStatus(data.provider.connected?"Live provider connected":"Market data disconnected");}catch{if(alive)setStatus("API unavailable");}};
 void load();const connect=()=>{const base=API_BASE||window.location.origin;const url=base.replace(/^http/,"ws")+"/v1/market/stream";socket=new WebSocket(url);socket.onmessage=e=>{try{const msg=JSON.parse(e.data);if(msg.type==="quote"){setQuotes(old=>[msg.data,...old.filter(q=>q.symbol!==msg.data.symbol)]);setStatus("Live provider connected");}}catch{}};socket.onopen=()=>{};socket.onclose=()=>{if(alive)retry=window.setTimeout(connect,4000);};socket.onerror=()=>socket?.close();};
 connect();const refresh=window.setInterval(load,30000);return()=>{alive=false;window.clearInterval(refresh);if(retry)window.clearTimeout(retry);socket?.close();};
 },[]);
 return {quotes,status};
}
