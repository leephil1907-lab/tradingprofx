import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, ShieldCheck } from "lucide-react";
import { get } from "../../api";
import { Badge, EmptyState, Spinner } from "../../components/UI";

type Evaluation = {
  id: string; status: string; phase: string; initial_balance: string; rules_snapshot: Record<string,string|number>;
  payment_status: string; start_at: string|null; end_at: string|null; failure_reason: string|null;
  plan_name: string; slug: string; reward_split_pct: string; trading_account_id: string|null;
};

export default function PropDashboard() {
  const [items,setItems] = useState<Evaluation[]>([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState("");
  const refresh=()=>get<Evaluation[]>("/v1/prop/evaluations").then(setItems).catch(e=>setError(e instanceof Error?e.message:"Could not load evaluations")).finally(()=>setLoading(false));
  useEffect(()=>{void refresh();},[]);
  return <div>
    <div className="page-head"><div><div className="eyebrow">TRADER HUB · FUNDED PROGRAMME</div><h1>Prop trading</h1><p>Track evaluation requests, account status and programme rules.</p></div><Link to="/challenges" className="primary-btn">Explore challenges <ArrowUpRight size={14}/></Link></div>
    <div className="panel" style={{padding:20,marginBottom:18}}>
      <div style={{display:"flex",gap:12,alignItems:"center"}}><ShieldCheck size={20}/><div><b>Evaluation capital is simulated</b><p className="muted" style={{margin:"4px 0 0"}}>Challenge requests require verified payment before activation. Account progression and reward approval are subject to programme review.</p></div></div>
    </div>
    {loading?<Spinner/>:error?<div className="panel">{error}</div>:items.length===0?<EmptyState title="No challenge accounts yet" body="Choose an evaluation plan to create your first challenge request." action={<Link to="/challenges" className="primary-btn">View challenge plans</Link>}/>:<div className="grid-2">{items.map(e=><article className="panel" key={e.id} style={{padding:20}}>
      <div className="panel-heading"><div><div className="eyebrow">{e.phase.toUpperCase()}</div><h2>{e.plan_name}</h2></div><Badge tone={e.status==="active"?"green":e.status==="failed"?"red":"amber"}>{e.status.replace(/_/g," ")}</Badge></div>
      <div className="stat-value" style={{margin:"18px 0 4px"}}>${Number(e.initial_balance).toLocaleString("en-US")}</div><div className="muted">Simulated evaluation balance</div>
      <div className="kv" style={{marginTop:18}}><span>Profit target</span><b>{e.rules_snapshot.profitTargetPct}%</b></div>
      <div className="kv"><span>Daily loss limit</span><b>{e.rules_snapshot.dailyLossPct}%</b></div>
      <div className="kv"><span>Maximum loss</span><b>{e.rules_snapshot.maxLossPct}%</b></div>
      <div className="kv"><span>Payment status</span><b>{e.payment_status}</b></div>
      {e.failure_reason?<p style={{color:"#e58b82",marginTop:12}}>{e.failure_reason}</p>:null}
      {e.trading_account_id?<Link to="/app/terminal" className="subtle-btn" style={{display:"inline-flex",marginTop:16}}>Open trading terminal <ArrowUpRight size={13}/></Link>:<p className="muted" style={{fontSize:12,marginTop:14}}>Waiting for payment verification and administrator activation.</p>}
    </article>)}</div>}
  </div>;
}
