import "dotenv/config";
import { pool } from "../db.js";
const email=process.env.ADMIN_EMAIL?.trim().toLowerCase();
if(!email){console.error("Set ADMIN_EMAIL to an existing registered account email.");process.exitCode=1;}
else{
 const r=await pool.query("UPDATE users SET role='admin' WHERE email=$1 RETURNING id,email,role",[email]);
 if(!r.rowCount){console.error("No registered user found for ADMIN_EMAIL.");process.exitCode=1;}
 else{await pool.query("INSERT INTO audit_events(actor_id,action,resource_type,resource_id,metadata) VALUES($1,'admin.bootstrap','user',$1,'{}')",[r.rows[0].id]);console.log("Administrator role granted:",r.rows[0].email);}
}
await pool.end();
