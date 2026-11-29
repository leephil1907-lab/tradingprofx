export const API_BASE=(import.meta.env.VITE_API_BASE_URL||"").replace(/\/$/,"");
export type Quote={symbol:string;name:string;bid:string|null;ask:string|null;last:string;provider:string;execution_ready:boolean;execution_source:string;source_time:string;received_at:string};
export type Candle={time:number;open:number;high:number;low:number;close:number;volume:number};
export async function api<T>(path:string,init:RequestInit={}):Promise<T>{const response=await fetch(API_BASE+path,{...init,headers:{"Content-Type":"application/json",...(init.headers||{})}});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||`API error ${response.status}`);return data as T;}
