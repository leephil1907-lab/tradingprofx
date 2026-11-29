import type { FastifyRequest, FastifyReply } from "fastify";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { pool } from "./db.js";
const secret=()=>{if(!process.env.JWT_SECRET&&process.env.NODE_ENV==="production")throw new Error("JWT_SECRET is required in production");return new TextEncoder().encode(process.env.JWT_SECRET || "development-only-change-this-secret-before-deploying");};
export async function hashPassword(value:string){return bcrypt.hash(value,12);}
export async function verifyPassword(value:string,hash:string){return bcrypt.compare(value,hash);}
export async function issueToken(user:{id:string;email:string;role:string}) {
 if(!process.env.JWT_SECRET && process.env.NODE_ENV==="production") throw new Error("JWT_SECRET is required in production");
 return new SignJWT({email:user.email,role:user.role}).setProtectedHeader({alg:"HS256"}).setSubject(user.id).setIssuedAt().setExpirationTime("12h").sign(secret());
}
export async function requireAuth(req:FastifyRequest,reply:FastifyReply){
 const header=req.headers.authorization;
 if(!header?.startsWith("Bearer ")){reply.code(401).send({error:"Authentication required"});return;}
 try{
  const {payload}=await jwtVerify(header.slice(7),secret());
  const account=await pool.query("SELECT status,role,email FROM users WHERE id=$1",[payload.sub]);
  if(!account.rowCount){reply.code(401).send({error:"Invalid or expired session"});return;}
  if(account.rows[0].status==="suspended"){reply.code(403).send({error:"Account suspended. Contact support."});return;}
  (req as any).user={id:payload.sub,email:account.rows[0].email,role:account.rows[0].role};
 }
 catch{reply.code(401).send({error:"Invalid or expired session"});}
}
export async function requireAdmin(req:FastifyRequest,reply:FastifyReply){
 await requireAuth(req,reply); if(reply.sent)return;
 if((req as any).user?.role!=="admin"){reply.code(403).send({error:"Administrator access required"});}
}
export async function recordAudit(actorId:string|null,action:string,resourceType:string,resourceId:string|null,metadata:Record<string,unknown>={}) {
 await pool.query("INSERT INTO audit_events(actor_id,action,resource_type,resource_id,metadata) VALUES($1,$2,$3,$4,$5)",[actorId,action,resourceType,resourceId,JSON.stringify(metadata)]);
}
