import "dotenv/config";
import { pool } from "../db.js";
const email=process.env.ADMIN_EMAIL?.trim().toLowerCase();
try {
 if(!email) throw new Error("Set ADMIN_EMAIL to an existing registered account email.");
 const r=await pool.query("UPDATE users SET role='admin' WHERE email=$1 RETURNING id,email,role",[email]);
 if(!r.rowCount) throw new Error("No registered user found for ADMIN_EMAIL.");
 await pool.query("INSERT INTO audit_events(actor_id,action,resource_type,resource_id,metadata) VALUES($1,'admin.bootstrap','user',$2,'{}')",[r.rows[0].id,r.rows[0].id]);
 console.log("Administrator role granted:",r.rows[0].email);
} catch(error) { console.error(error instanceof Error?error.message:error); process.exitCode=1; }
finally { await pool.end(); }
