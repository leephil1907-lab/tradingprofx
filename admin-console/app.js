(() => {
  const $ = (id) => document.getElementById(id);
  const state = { api: sessionStorage.getItem("tpfx_admin_api") || "", token: sessionStorage.getItem("tpfx_admin_token") || "", view: "overview" };
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
  const money = (v) => "$" + Number(v || 0).toLocaleString("en-US", {minimumFractionDigits:2,maximumFractionDigits:2});
  const date = (v) => v ? new Date(v).toLocaleString() : "—";
  const notice = (message, bad=false) => { $("notice").textContent=message; $("notice").className="notice"+(bad?" bad":""); };
  const hideNotice = () => $("notice").classList.add("hidden");
  const api = async (path, options={}) => {
    const res = await fetch(state.api.replace(/\/$/,"") + path, { ...options, headers: { "Content-Type":"application/json", ...(state.token?{Authorization:"Bearer "+state.token}:{}), ...(options.headers||{}) } });
    const raw = await res.text(); let data={}; try { data=raw?JSON.parse(raw):{}; } catch { data={error:raw||"Unexpected server response"}; }
    if (!res.ok) throw new Error(data.error || "Request failed ("+res.status+")");
    return data;
  };
  const table = (headers, rows, empty="No records found") => rows.length ? '<div class="table-wrap"><table><thead><tr>'+headers.map(h=>'<th>'+h+'</th>').join("")+'</tr></thead><tbody>'+rows.join("")+'</tbody></table></div>' : '<div class="empty">'+empty+'</div>';
  const btn = (label, action, kind="") => '<button class="small '+kind+'" data-action="'+esc(action)+'">'+esc(label)+'</button>';
  const cell = (v) => '<td>'+esc(v)+'</td>';
  const metric = (label,value,detail="") => '<article class="metric"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong><small>'+esc(detail)+'</small></article>';
  const load = async (view=state.view) => {
    state.view=view; hideNotice(); $("view-content").innerHTML='<div class="loading">Loading '+esc(view)+'…</div>';
    $("view-title").textContent=({overview:"Overview",users:"Users",funding:"Funding review",prop:"Prop challenges",kyc:"KYC review",tickets:"Support queue",instruments:"Market instruments"})[view]||view;
    $("view-subtitle").textContent=({overview:"Live operational snapshot",users:"Account access and customer records",funding:"Review pending deposits and withdrawal requests",prop:"Challenge payments and evaluation activation",kyc:"Identity verification submissions",tickets:"Customer support and response queue",instruments:"Tradable instrument availability and margin settings"})[view]||"Private operations";
    document.querySelectorAll("#nav button").forEach(b=>b.classList.toggle("active",b.dataset.view===view));
    try {
      if(view==="overview"){
        const d=await api("/v1/admin/overview");
        $("view-content").innerHTML='<div class="metrics">'+metric("Registered users",d.users?.total,d.users?.new_week+" new in 7 days")+metric("Open positions",d.positions?.open,money(d.positions?.realized)+" realised P/L")+metric("Pending funding",d.funding?.pending,money(d.funding?.deposits)+" approved deposits")+metric("KYC pending",d.kycPending,"Awaiting review")+metric("Open support tickets",d.openTickets,"Customer queue")+metric("Fresh market quotes",d.liveQuotes,"Updated within 120 seconds")+'</div><section class="panel"><div class="panel-head"><h2>Market data health</h2><span class="pill">'+esc(d.marketData?.status||d.marketData?.provider||"Checking")+'</span></div><pre>'+esc(JSON.stringify(d.marketData,null,2))+'</pre></section><section class="panel"><div class="panel-head"><h2>Account distribution</h2></div><p>'+esc((d.accounts||[]).map(x=>x.account_type+": "+x.count).join(" · ")||"No accounts")+'</p></section>';
      } else if(view==="users"){
        const d=await api("/v1/admin/users?limit=100");
        $("view-content").innerHTML='<section class="panel"><div class="panel-head"><h2>Customer accounts</h2><input id="user-search" class="search" placeholder="Search email or name"></div><div id="users-table">'+table(["Customer","Role","Status","Joined","Action"],d.map(u=>'<tr>'+cell(u.display_name||u.email)+cell(u.role)+cell(u.status)+cell(date(u.created_at))+'<td>'+btn(u.status==="suspended"?"Reactivate":"Suspend","user:"+u.id+":"+(u.status==="suspended"?"active":"suspended"))+'</td></tr>'))+'</div></section>';
        $("user-search").addEventListener("input",async e=>{const q=e.target.value.trim();if(q.length<2){$("users-table").innerHTML=table(["Customer","Role","Status","Joined","Action"],d.map(u=>'<tr>'+cell(u.display_name||u.email)+cell(u.role)+cell(u.status)+cell(date(u.created_at))+'<td>'+btn(u.status==="suspended"?"Reactivate":"Suspend","user:"+u.id+":"+(u.status==="suspended"?"active":"suspended"))+'</td></tr>'));return;}try{const list=await api("/v1/admin/users?limit=100&search="+encodeURIComponent(q));$("users-table").innerHTML=table(["Customer","Role","Status","Joined","Action"],list.map(u=>'<tr>'+cell(u.display_name||u.email)+cell(u.role)+cell(u.status)+cell(date(u.created_at))+'<td>'+btn(u.status==="suspended"?"Reactivate":"Suspend","user:"+u.id+":"+(u.status==="suspended"?"active":"suspended"))+'</td></tr>'));}catch(err){notice(err.message,true);}});
      } else if(view==="funding"){
        const d=await api("/v1/admin/funding/requests?status=pending");
        $("view-content").innerHTML=table(["Customer","Direction","Amount","Method","Created","Review"],d.map(x=>'<tr>'+cell(x.display_name||x.email)+cell(x.direction)+cell(money(x.amount))+cell(x.method)+cell(date(x.created_at))+'<td>'+btn("Approve","fund:"+x.id+":approved:"+x.direction,"good")+' '+btn("Reject","fund:"+x.id+":rejected:"+x.direction,"danger")+'</td></tr>'),"No pending funding requests.");
      } else if(view==="prop"){
        const d=await api("/v1/admin/prop/evaluations");
        $("view-content").innerHTML=table(["Trader","Plan","Capital","Payment","Status","Actions"],d.map(x=>'<tr>'+cell(x.display_name||x.email)+cell(x.plan_name)+cell(money(x.initial_balance))+cell(x.payment_status)+cell(x.status)+'<td>'+(x.status==="awaiting_payment"&&x.payment_status!=="paid"?btn("Verify external payment","propverify:"+x.id):x.status==="awaiting_payment"&&x.payment_status==="paid"?btn("Activate evaluation","propactivate:"+x.id,"good"):"—")+'</td></tr>'),"No challenge applications.");
      } else if(view==="kyc"){
        const d=await api("/v1/admin/kyc?status=pending");
        $("view-content").innerHTML=table(["Applicant","Legal name","Country","Document","Submitted","Actions"],d.map(x=>'<tr>'+cell(x.display_name||x.email)+cell(x.legal_name)+cell(x.country_code)+cell(x.document_type)+cell(date(x.created_at))+'<td>'+btn("View document","kycdoc:"+x.id)+' '+btn("Approve","kyc:"+x.id+":approved","good")+' '+btn("Reject","kyc:"+x.id+":rejected","danger")+'</td></tr>'),"No pending KYC submissions.");
      } else if(view==="tickets"){
        const d=await api("/v1/admin/tickets");
        $("view-content").innerHTML=table(["Customer","Subject","Category","Priority","Status","Action"],d.map(x=>'<tr>'+cell(x.display_name||x.email)+cell(x.subject)+cell(x.category)+cell(x.priority)+cell(x.status)+'<td>'+btn("Open / reply","ticket:"+x.id)+'</td></tr>'),"No support tickets.");
      } else if(view==="instruments"){
        const d=await api("/v1/admin/instruments");
        $("view-content").innerHTML=table(["Symbol","Asset","Last price","Provider","Enabled","Action"],d.map(x=>'<tr>'+cell(x.symbol)+cell(x.asset_class)+cell(x.mid||"—")+cell(x.provider||"—")+cell(x.enabled?"Enabled":"Disabled")+'<td>'+btn(x.enabled?"Disable":"Enable","instrument:"+x.symbol+":"+(x.enabled?"false":"true"))+'</td></tr>'));
      }
    } catch(e) { $("view-content").innerHTML='<div class="error-panel">'+esc(e.message)+'</div>'; }
  };
  const action = async (value) => {
    const p=value.split(":"); const type=p[0], id=p[1];
    try {
      if(type==="user"){await api("/v1/admin/users/"+id+"/status",{method:"POST",body:JSON.stringify({status:p[2]})});notice("User status updated.");}
      if(type==="fund"){const providerReference=p[2]==="approved"&&p[3]==="deposit"?prompt("Enter the external payment transaction reference after confirming settlement in the provider dashboard."):undefined;if(p[2]==="approved"&&p[3]==="deposit"&&!providerReference)return;const note=prompt("Optional review note:")||"";await api("/v1/admin/funding/requests/"+id+"/review",{method:"POST",body:JSON.stringify({decision:p[2],note,...(providerReference?{providerReference}: {})})});notice("Funding request reviewed.");}
      if(type==="propverify"){const providerReference=prompt("Enter the verified payment transaction reference. Check the actual payment provider dashboard first.");if(!providerReference)return;await api("/v1/admin/prop/evaluations/"+id+"/verify-payment",{method:"POST",body:JSON.stringify({providerReference})});notice("Payment reference recorded as manually verified.");}
      if(type==="propactivate"){if(!confirm("Activate this simulated evaluation account? Automated risk controls must already be deployed and verified."))return;await api("/v1/admin/prop/evaluations/"+id+"/activate",{method:"POST",body:"{}"});notice("Evaluation activated.");}
      if(type==="kyc"){const note=prompt("Optional review note:")||"";await api("/v1/admin/kyc/"+id+"/review",{method:"POST",body:JSON.stringify({decision:p[2],note})});notice("KYC decision saved.");}
      if(type==="kycdoc"){const response=await fetch(state.api.replace(/\/$/,"")+"/v1/admin/kyc/"+id+"/document",{headers:{Authorization:"Bearer "+state.token}});if(!response.ok)throw new Error("Document could not be retrieved ("+response.status+")");const blob=await response.blob();const url=URL.createObjectURL(blob);const link=document.createElement("a");link.href=url;link.download="kyc-document-"+id;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
      if(type==="ticket"){const d=await api("/v1/admin/tickets/"+id);const history=(d.messages||[]).map(m=>(m.display_name||m.role)+": "+m.body).join("\n\n");const message=prompt("Ticket: "+d.ticket.subject+"\n\n"+history+"\n\nWrite a reply:");if(!message)return;await api("/v1/admin/tickets/"+id+"/reply",{method:"POST",body:JSON.stringify({message})});notice("Support reply sent.");}
      if(type==="instrument"){await api("/v1/admin/instruments/"+id,{method:"PATCH",body:JSON.stringify({enabled:p[2]==="true"})});notice("Instrument setting updated.");}
      await load();
    } catch(e){notice(e.message,true);}
  };
  $("nav").addEventListener("click",e=>{const b=e.target.closest("button[data-view]");if(b)void load(b.dataset.view);});
  $("view-content").addEventListener("click",e=>{const b=e.target.closest("button[data-action]");if(b)void action(b.dataset.action);});
  $("refresh").addEventListener("click",()=>void load());
  $("logout").addEventListener("click",()=>{sessionStorage.removeItem("tpfx_admin_token");state.token="";$("console-view").classList.add("hidden");$("login-view").classList.remove("hidden");$("logout").classList.add("hidden");});
  $("api-url").value=state.api;
  $("login-form").addEventListener("submit",async e=>{e.preventDefault();$("login-error").textContent="";state.api=$("api-url").value.trim().replace(/\/$/,"");try{const result=await api("/v1/auth/login",{method:"POST",body:JSON.stringify({email:$("email").value,password:$("password").value})});state.token=result.token;const me=await api("/v1/me");if(me.role!=="admin"){state.token="";throw new Error("This account does not have administrator permissions.");}sessionStorage.setItem("tpfx_admin_api",state.api);sessionStorage.setItem("tpfx_admin_token",state.token);$("login-view").classList.add("hidden");$("console-view").classList.remove("hidden");$("logout").classList.remove("hidden");void load("overview");}catch(err){$("login-error").textContent=err.message;}});
  if(state.token&&state.api){api("/v1/me").then(me=>{if(me?.role!=="admin")throw new Error("Administrator role required");$("login-view").classList.add("hidden");$("console-view").classList.remove("hidden");$("logout").classList.remove("hidden");void load("overview");}).catch(()=>{$("logout").click();});}
})();