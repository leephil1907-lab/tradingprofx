import "dotenv/config";
import { migrate, pool } from "./db.js";
try { await migrate(); console.log("Database schema applied."); } catch (error) { console.error("Migration failed:", error); process.exitCode = 1; } finally { await pool.end(); }
