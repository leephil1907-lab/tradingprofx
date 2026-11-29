import "dotenv/config";
import bcrypt from "bcryptjs";
import { pool } from "../../dist-server/db.js";

const hash = bcrypt.hashSync("Admin12345!", 12);
const u = await pool.query(
  "INSERT INTO users(email,password_hash,display_name,role,status) VALUES('admin@tradingprofx.local',$1,'Platform Administrator','admin','active') ON CONFLICT(email) DO UPDATE SET role='admin', password_hash=EXCLUDED.password_hash, status='active' RETURNING id,email,role",
  [hash]
);
const a = await pool.query("SELECT id FROM trading_accounts WHERE user_id=$1", [u.rows[0].id]);
if (!a.rowCount) {
  const acct = await pool.query("INSERT INTO trading_accounts(user_id,account_type,currency,leverage) VALUES($1,'demo','USD',100) RETURNING id", [u.rows[0].id]);
  await pool.query("INSERT INTO ledger_entries(account_id,entry_type,amount,currency,reference_type,idempotency_key,metadata) VALUES($1,'demo_seed',10000,'USD','account',$2,'{}')", [acct.rows[0].id, "seed:" + acct.rows[0].id]);
}
console.log("admin ready:", u.rows[0].email, u.rows[0].role);
await pool.end();
