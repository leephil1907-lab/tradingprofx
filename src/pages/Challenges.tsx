import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ShieldCheck, Target, TrendingUp, Wallet } from "lucide-react";
import { get, post } from "../api";
import { useAuth, toast } from "../lib/store";
import { Button } from "../components/UI";

type Plan = {
  id: string; slug: string; name: string; account_size: string; fee_amount: string;
  profit_target_pct: string; daily_loss_pct: string; max_loss_pct: string;
  min_trading_days: number; max_duration_days: number; reward_split_pct: string;
};

export default function ChallengesPage() {
  const { user } = useAuth();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => { get<Plan[]>("/v1/prop/plans").then(setPlans).catch(() => toast("error", "Challenge plans unavailable")); }, []);
  const enroll = async (plan: Plan) => {
    if (!user) { window.location.href = "/login?next=/challenges"; return; }
    setBusy(plan.id);
    try {
      const result = await post<{ id: string; status: string }>("/v1/prop/evaluations", { planId: plan.id });
      toast("success", "Challenge request created", "Payment verification is required before an evaluation account can be activated.");
      window.location.href = "/app/prop";
    } catch (e) {
      toast("error", "Could not create challenge", e instanceof Error ? e.message : "Please try again.");
    } finally { setBusy(null); }
  };
  return <main className="marketing-page" style={{ padding: "56px 0 90px" }}>
    <div className="container">
      <div className="eyebrow">TRADINGPROFX · FUNDED TRADER PROGRAMME</div>
      <div style={{ maxWidth: 760, margin: "18px 0 38px" }}>
        <h1 style={{ fontSize: "clamp(38px,6vw,68px)", lineHeight: 1.02, letterSpacing: "-.055em" }}>Trade with a plan.<br/><span className="brand-accent">Prove your edge.</span></h1>
        <p className="muted" style={{ fontSize: 16, lineHeight: 1.7, maxWidth: 620, marginTop: 18 }}>Choose a simulated evaluation size, follow clear risk parameters and track your progress from one TradingProFX workspace.</p>
      </div>
      <div className="grid-4" style={{ marginBottom: 34 }}>
        {[{icon:Target,label:"Profit objective",value:"8%"},{icon:ShieldCheck,label:"Daily loss limit","value":"5%"},{icon:TrendingUp,label:"Maximum loss","value":"10%"},{icon:Wallet,label:"Reward split","value":"Up to 90%"}].map(x=><article className="stat-card" key={x.label}><div className="stat-top"><span>{x.label}</span><x.icon size={16}/></div><div className="stat-value">{x.value}</div><div className="stat-foot muted">Programme rules</div></article>)}
      </div>
      <div className="section-head"><div><div className="eyebrow">CHOOSE YOUR EVALUATION</div><h2>Challenge accounts</h2></div><span className="muted">Forex · Gold · Crypto</span></div>
      <div className="grid-4">
        {plans.map((p,i)=><article className="feature-card" key={p.id} style={{padding:22,borderColor:i===2?"#a9db7055":undefined,display:"flex",flexDirection:"column",gap:14}}>
          <div className="eyebrow">{p.name.toUpperCase()} ACCOUNT</div>
          <div style={{fontSize:34,fontWeight:750,letterSpacing:"-.05em"}}>${Number(p.account_size).toLocaleString("en-US")}</div>
          <div className="muted">Evaluation capital · simulated</div>
          <div style={{fontSize:26,fontWeight:700}}>${Number(p.fee_amount).toFixed(0)} <small className="muted" style={{fontSize:11,fontWeight:500}}>one-time fee</small></div>
          <div className="kv"><span>Profit target</span><b>{p.profit_target_pct}%</b></div>
          <div className="kv"><span>Daily loss limit</span><b>{p.daily_loss_pct}%</b></div>
          <div className="kv"><span>Maximum loss</span><b>{p.max_loss_pct}%</b></div>
          <div className="kv"><span>Minimum trading days</span><b>{p.min_trading_days}</b></div>
          <div className="kv"><span>Time limit</span><b>{p.max_duration_days} days</b></div>
          <div className="kv"><span>Reward split</span><b>{p.reward_split_pct}%</b></div>
          <button className="primary-btn btn-block" disabled={busy!==null} onClick={()=>enroll(p)}>{busy===p.id?"Creating request…":"Choose challenge"} <ArrowRight size={15}/></button>
        </article>)}
      </div>
      <div className="panel" style={{marginTop:28,padding:22}}>
        <h3>How it works</h3>
        <div className="grid-3" style={{marginTop:16}}>
          <div><b>01 · Select a plan</b><p className="muted">Choose an evaluation size and review the published risk parameters.</p></div>
          <div><b>02 · Complete evaluation</b><p className="muted">Trade in the platform's simulated environment while the rules and progress are monitored.</p></div>
          <div><b>03 · Review and progression</b><p className="muted">Eligible accounts are reviewed before any funded-stage decision or reward approval.</p></div>
        </div>
      </div>
      <p className="muted" style={{fontSize:11,lineHeight:1.6,marginTop:16}}>All evaluation capital is simulated. A challenge request is not a live brokerage deposit or a guarantee of funding or payout. Payment processing and automated rule enforcement must be enabled and verified before public challenge sales begin.</p>
    </div>
  </main>;
}
