import { useEffect, useState } from "react";
import { CheckCircle2, RefreshCw } from "lucide-react";
import { get, post } from "../../api";
import { Badge, Button, Spinner } from "../../components/UI";
import { toast } from "../../lib/store";

type Item={id:string;user_id:string;email:string;display_name:string;plan_name:string;initial_balance:string;fee_amount:string;status:string;payment_status:string;created_at:string;payment_reference:string|null};
export default function AdminProp() {
 const [items,setItems]=useState<Item[]>([]); const [loading,setLoading]=useState(true); const [busy,setBusy]=useState<string|null>(null);
 const refresh=()=>get<Item[]>("/v1/admin/prop/evaluations").then(setItems).catch(e=>toast("error","Could not load prop requests",e instanceof Error?e.message:undefined)).finally(()=>setLoading(false));
 useEffect(()=>{void refresh();},[]);
 const verify=async(item:Item)=>{const ref=window.prompt("Enter the verified external payment transaction reference. Verify the payment in your provider dashboard first.");if(!ref)return;setBusy(item.id);try{await post("/v1/admin/prop/evaluations/"+item.id+"/verify-payment",{providerReference:ref.trim()});toast("success","Payment marked verified");await refresh();}catch(e){toast("error","Verification failed",e instanceof Error?e.message:undefined)}finally{setBusy(null)}};
 const activate=async(item:Item)=>{setBusy(item.id);try{await post("/v1/admin/prop/evaluations/"+item.id+"/activate",{});toast("success","Evaluation activated");await refresh();}catch(e){toast("error","Activation failed",e instanceof Error?e.message:undefined)}finally{setBusy(null)}};
 return <div><div className="page-head"><div><div className="eyebrow">ADMINISTRATION · PROP TRADING</div><h1>Challenge requests</h1><p>Review external payment evidence and activate simulated evaluation accounts.</p></div><Button variant="outline" onClick={refresh}><RefreshCw size={14}/> Refresh</Button></div>
 {loading?<Spinner/>:<section className="panel"><div className="panel-heading"><div><h2>Evaluation applications</h2><p>{items.length} total requests</p></div></div>
 {items.length===0?<div className="empty-state">No challenge requests yet.</div>:<div className="table-wrap"><table className="data-table"><thead><tr><th>Trader</th><th>Plan</th><th>Capital</th><th>Payment</th><th>Status</th><th>Actions</th></tr></thead><tbody>{items.map(item=><tr key={item.id}><td><b>{item.display_name||item.email}</b><small style={{display:"block"}}>{item.email}</small></td><td>{item.plan_name}</td><td>${Number(item.initial_balance).toLocaleString("en-US")}</td><td><Badge tone={item.payment_status==="paid"?"green":"amber"}>{item.payment_status}</Badge></td><td><Badge>{item.status}</Badge></td><td><div style={{display:"flex",gap:6,flexWrap:"wrap"}}>{item.status==="awaiting_payment"&&item.payment_status!=="paid"?<Button size="sm" variant="outline" busy={busy===item.id} onClick={()=>verify(item)}>Verify payment</Button>:null}{item.status==="awaiting_payment"&&item.payment_status==="paid"?<Button size="sm" busy={busy===item.id} onClick={()=>activate(item)}><CheckCircle2 size={13}/> Activate</Button>:null}</div></td></tr>)}</tbody></table></div>}
 </section>}
 <p className="muted" style={{fontSize:11,marginTop:14}}>Only mark a payment verified after confirming the exact transaction in the payment provider dashboard. Challenge capital is simulated, not customer cash.</p>
 </div>;
}
