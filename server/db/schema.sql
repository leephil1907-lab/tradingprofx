CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE IF NOT EXISTS users (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), email TEXT NOT NULL UNIQUE,
 password_hash TEXT NOT NULL, display_name TEXT NOT NULL DEFAULT '',
 role TEXT NOT NULL DEFAULT 'client' CHECK(role IN ('client','admin','support','risk')),
 status TEXT NOT NULL DEFAULT 'active',
 referred_by TEXT,
 email_verified_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE users ADD COLUMN IF NOT EXISTS referred_by TEXT;
CREATE TABLE IF NOT EXISTS trading_accounts (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id),
 account_type TEXT NOT NULL CHECK(account_type IN ('demo','live')),
 currency CHAR(3) NOT NULL DEFAULT 'USD', leverage INTEGER NOT NULL DEFAULT 100 CHECK(leverage BETWEEN 1 AND 500),
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended','closed')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS accounts_user_idx ON trading_accounts(user_id);
CREATE TABLE IF NOT EXISTS instruments (
 symbol TEXT PRIMARY KEY, name TEXT NOT NULL, asset_class TEXT NOT NULL DEFAULT 'forex',
 base_currency TEXT, quote_currency TEXT, price_precision SMALLINT NOT NULL DEFAULT 5,
 quantity_precision SMALLINT NOT NULL DEFAULT 2, contract_size NUMERIC(24,8) NOT NULL DEFAULT 100000,
 margin_rate NUMERIC(12,8) NOT NULL DEFAULT 0.01, enabled BOOLEAN NOT NULL DEFAULT true
);
INSERT INTO instruments(symbol,name,asset_class,base_currency,quote_currency,price_precision,quantity_precision,contract_size,margin_rate) VALUES
 ('EURUSD','Euro / US Dollar','forex','EUR','USD',5,2,100000,0.01),
 ('GBPUSD','British Pound / US Dollar','forex','GBP','USD',5,2,100000,0.01),
 ('USDJPY','US Dollar / Japanese Yen','forex','USD','JPY',3,2,100000,0.01),
 ('USDCHF','US Dollar / Swiss Franc','forex','USD','CHF',5,2,100000,0.01),
 ('USDCAD','US Dollar / Canadian Dollar','forex','USD','CAD',5,2,100000,0.01),
 ('AUDUSD','Australian Dollar / US Dollar','forex','AUD','USD',5,2,100000,0.01),
 ('EURGBP','Euro / British Pound','forex','EUR','GBP',5,2,100000,0.01),
 ('XAUUSD','Gold / US Dollar','metal','XAU','USD',2,2,100,0.02),
 ('XAGUSD','Silver / US Dollar','metal','XAG','USD',3,2,5000,0.02),
 ('USOIL','Crude Oil WTI / US Dollar','energy','WTI','USD',2,2,1000,0.05),
 ('BTCUSD','Bitcoin / US Dollar','crypto','BTC','USD',2,6,1,0.10),
 ('ETHUSD','Ethereum / US Dollar','crypto','ETH','USD',2,6,1,0.10),
 ('SOLUSD','Solana / US Dollar','crypto','SOL','USD',2,6,1,0.10),
 ('US500','S&P 500 Index','index','USD','USD',2,2,1,0.02),
 ('NAS100','Nasdaq 100 Index','index','USD','USD',2,2,1,0.02),
 ('GER40','DAX 40 Index','index','EUR','EUR',2,2,1,0.02)
ON CONFLICT(symbol) DO NOTHING;
CREATE TABLE IF NOT EXISTS ledger_entries (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), account_id UUID NOT NULL REFERENCES trading_accounts(id),
 entry_type TEXT NOT NULL, amount NUMERIC(28,10) NOT NULL, currency CHAR(3) NOT NULL,
 reference_type TEXT NOT NULL, reference_id UUID, idempotency_key TEXT NOT NULL,
 metadata JSONB NOT NULL DEFAULT '{}', created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE(account_id,idempotency_key)
);
CREATE INDEX IF NOT EXISTS ledger_account_created_idx ON ledger_entries(account_id,created_at DESC);
CREATE TABLE IF NOT EXISTS orders (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), account_id UUID NOT NULL REFERENCES trading_accounts(id),
 instrument TEXT NOT NULL REFERENCES instruments(symbol), side TEXT NOT NULL CHECK(side IN ('buy','sell')),
 order_type TEXT NOT NULL CHECK(order_type IN ('market','limit','stop')),
 quantity NUMERIC(24,8) NOT NULL CHECK(quantity > 0), requested_price NUMERIC(24,10),
 stop_loss NUMERIC(24,10), take_profit NUMERIC(24,10),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','filled','cancelled','rejected')),
 fill_price NUMERIC(24,10), idempotency_key TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 filled_at TIMESTAMPTZ, UNIQUE(account_id,idempotency_key)
);
CREATE INDEX IF NOT EXISTS orders_account_idx ON orders(account_id,created_at DESC);
CREATE TABLE IF NOT EXISTS positions (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), account_id UUID NOT NULL REFERENCES trading_accounts(id),
 order_id UUID NOT NULL UNIQUE REFERENCES orders(id), instrument TEXT NOT NULL REFERENCES instruments(symbol),
 side TEXT NOT NULL CHECK(side IN ('buy','sell')), quantity NUMERIC(24,8) NOT NULL,
 entry_price NUMERIC(24,10) NOT NULL, stop_loss NUMERIC(24,10), take_profit NUMERIC(24,10),
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')),
 realized_pnl NUMERIC(28,10) NOT NULL DEFAULT 0, closed_price NUMERIC(24,10),
 opened_at TIMESTAMPTZ NOT NULL DEFAULT now(), closed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS positions_account_status_idx ON positions(account_id,status);
CREATE TABLE IF NOT EXISTS market_quotes (
 instrument TEXT PRIMARY KEY REFERENCES instruments(symbol), mid NUMERIC(24,10) NOT NULL,
 bid NUMERIC(24,10), ask NUMERIC(24,10), execution_ready BOOLEAN NOT NULL DEFAULT false, execution_source TEXT NOT NULL DEFAULT 'none',
 provider TEXT NOT NULL, source_time TIMESTAMPTZ NOT NULL, received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS market_candles (
 instrument TEXT NOT NULL REFERENCES instruments(symbol), timeframe TEXT NOT NULL,
 open_time TIMESTAMPTZ NOT NULL, open NUMERIC(24,10) NOT NULL, high NUMERIC(24,10) NOT NULL,
 low NUMERIC(24,10) NOT NULL, close NUMERIC(24,10) NOT NULL, volume NUMERIC(28,10),
 provider TEXT NOT NULL, PRIMARY KEY(instrument,timeframe,open_time)
);
CREATE TABLE IF NOT EXISTS idempotency_keys (
 account_id UUID NOT NULL REFERENCES trading_accounts(id), key TEXT NOT NULL,
 response JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(account_id,key)
);
CREATE TABLE IF NOT EXISTS audit_events (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), actor_id UUID REFERENCES users(id),
 action TEXT NOT NULL, resource_type TEXT NOT NULL, resource_id TEXT,
 ip_address INET, metadata JSONB NOT NULL DEFAULT '{}', created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS funding_requests (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id),
 account_id UUID NOT NULL REFERENCES trading_accounts(id), direction TEXT NOT NULL CHECK(direction IN ('deposit','withdrawal')),
 amount NUMERIC(28,10) NOT NULL CHECK(amount>0), currency CHAR(3) NOT NULL DEFAULT 'USD',
 method TEXT NOT NULL, reference TEXT, status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','cancelled')),
 reviewed_by UUID REFERENCES users(id), reviewed_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS funding_user_idx ON funding_requests(user_id,created_at DESC);
CREATE TABLE IF NOT EXISTS kyc_submissions (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id),
 legal_name TEXT NOT NULL, country_code CHAR(2) NOT NULL, document_type TEXT NOT NULL,
 document_storage_key TEXT, status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','needs_information')),
 reviewer_id UUID REFERENCES users(id), review_note TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), reviewed_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS support_tickets (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id),
 subject TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'general',
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','pending','resolved','closed')),
 priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('low','normal','high','urgent')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS support_messages (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), ticket_id UUID NOT NULL REFERENCES support_tickets(id),
 sender_id UUID NOT NULL REFERENCES users(id), body TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS notifications (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id),
 title TEXT NOT NULL, body TEXT NOT NULL, read_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS referral_codes (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL UNIQUE REFERENCES users(id),
 code TEXT NOT NULL UNIQUE, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS copy_relationships (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), follower_id UUID NOT NULL REFERENCES users(id),
 provider_id UUID NOT NULL REFERENCES users(id), allocation NUMERIC(12,4) NOT NULL CHECK(allocation>0 AND allocation<=100),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','paused','cancelled')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(follower_id,provider_id)
);
CREATE TABLE IF NOT EXISTS trading_strategies (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id),
 name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', config JSONB NOT NULL DEFAULT '{}',
 visibility TEXT NOT NULL DEFAULT 'private' CHECK(visibility IN ('private','public')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS backtest_runs (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id),
 strategy_id UUID REFERENCES trading_strategies(id), instrument TEXT NOT NULL REFERENCES instruments(symbol),
 timeframe TEXT NOT NULL, from_time TIMESTAMPTZ NOT NULL, to_time TIMESTAMPTZ NOT NULL,
 status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','completed','failed')),
 metrics JSONB NOT NULL DEFAULT '{}', created_at TIMESTAMPTZ NOT NULL DEFAULT now(), completed_at TIMESTAMPTZ
);

-- Late additions (safe on both fresh and existing databases)
ALTER TABLE positions ADD COLUMN IF NOT EXISTS close_reason TEXT;
ALTER TABLE funding_requests ADD COLUMN IF NOT EXISTS provider_ref TEXT;
ALTER TABLE funding_requests ADD COLUMN IF NOT EXISTS method_details TEXT;
CREATE INDEX IF NOT EXISTS orders_status_idx ON orders(status) WHERE status='pending';
CREATE INDEX IF NOT EXISTS funding_status_idx ON funding_requests(status,created_at DESC);

-- ===========================================================================
-- Funded programme (prop trading): challenge plans, prop accounts, risk
-- events, payout requests and the trader journal.
-- ===========================================================================
CREATE TABLE IF NOT EXISTS challenge_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  phase TEXT NOT NULL DEFAULT 'evaluation' CHECK (phase IN ('evaluation','instant')),
  account_size NUMERIC(14,2) NOT NULL,
  price NUMERIC(10,2) NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'USD',
  profit_target NUMERIC(14,2) NOT NULL DEFAULT 0,
  max_daily_loss NUMERIC(14,2) NOT NULL DEFAULT 0,
  daily_loss_type TEXT NOT NULL DEFAULT 'soft' CHECK (daily_loss_type IN ('soft','hard')),
  max_drawdown NUMERIC(14,2) NOT NULL DEFAULT 0,
  drawdown_type TEXT NOT NULL DEFAULT 'static' CHECK (drawdown_type IN ('static','trailing')),
  min_trading_days INT NOT NULL DEFAULT 0,
  consistency_pct NUMERIC(5,2),
  max_lots NUMERIC(10,2) NOT NULL DEFAULT 5,
  max_positions INT NOT NULL DEFAULT 10,
  profit_split_pct NUMERIC(5,2) NOT NULL DEFAULT 80,
  payout_frequency TEXT NOT NULL DEFAULT 'anytime' CHECK (payout_frequency IN ('anytime','daily','weekly')),
  min_payout NUMERIC(10,2) NOT NULL DEFAULT 100,
  live_eligibility_payouts NUMERIC(14,2) NOT NULL DEFAULT 12000,
  enabled BOOLEAN NOT NULL DEFAULT true,
  sort INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS prop_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  plan_id UUID NOT NULL REFERENCES challenge_plans(id),
  trading_account_id UUID NOT NULL REFERENCES trading_accounts(id),
  phase TEXT NOT NULL DEFAULT 'evaluation' CHECK (phase IN ('evaluation','funded')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','passed','failed','breached','completed')),
  account_size NUMERIC(14,2) NOT NULL,
  start_balance NUMERIC(14,2) NOT NULL,
  profit_target NUMERIC(14,2) NOT NULL DEFAULT 0,
  max_daily_loss NUMERIC(14,2) NOT NULL DEFAULT 0,
  daily_loss_type TEXT NOT NULL DEFAULT 'soft',
  max_drawdown NUMERIC(14,2) NOT NULL DEFAULT 0,
  drawdown_type TEXT NOT NULL DEFAULT 'static',
  min_trading_days INT NOT NULL DEFAULT 0,
  consistency_pct NUMERIC(5,2),
  max_lots NUMERIC(10,2) NOT NULL DEFAULT 5,
  max_positions INT NOT NULL DEFAULT 10,
  profit_split_pct NUMERIC(5,2) NOT NULL DEFAULT 80,
  payout_frequency TEXT NOT NULL DEFAULT 'anytime',
  min_payout NUMERIC(10,2) NOT NULL DEFAULT 100,
  live_eligibility_payouts NUMERIC(14,2) NOT NULL DEFAULT 12000,
  trading_days INT NOT NULL DEFAULT 0,
  last_trading_day DATE,
  high_water_equity NUMERIC(14,2),
  day_start_equity NUMERIC(14,2),
  day_date DATE,
  day_locked BOOLEAN NOT NULL DEFAULT false,
  breach_reason TEXT,
  payout_total NUMERIC(14,2) NOT NULL DEFAULT 0,
  passed_at TIMESTAMPTZ,
  failed_at TIMESTAMPTZ,
  live_eligible_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS prop_accounts_user_idx ON prop_accounts(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS prop_accounts_status_idx ON prop_accounts(status, phase);

CREATE TABLE IF NOT EXISTS challenge_purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  plan_id UUID NOT NULL REFERENCES challenge_plans(id),
  amount NUMERIC(10,2) NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'USD',
  method TEXT NOT NULL DEFAULT 'card',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','failed','cancelled')),
  provider_ref TEXT,
  prop_account_id UUID REFERENCES prop_accounts(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS payout_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  prop_account_id UUID NOT NULL REFERENCES prop_accounts(id),
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  trader_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  currency CHAR(3) NOT NULL DEFAULT 'USD',
  method TEXT NOT NULL DEFAULT 'crypto',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','paid')),
  note TEXT,
  reviewed_by UUID REFERENCES users(id),
  reviewed_at TIMESTAMPTZ,
  provider_ref TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payout_user_idx ON payout_requests(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS payout_status_idx ON payout_requests(status, created_at DESC);

CREATE TABLE IF NOT EXISTS risk_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prop_account_id UUID NOT NULL REFERENCES prop_accounts(id),
  kind TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info','warning','breach')),
  details JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS risk_events_account_idx ON risk_events(prop_account_id, created_at DESC);

CREATE TABLE IF NOT EXISTS journal_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  account_id UUID REFERENCES trading_accounts(id),
  position_id UUID,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  tags TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS journal_user_idx ON journal_entries(user_id, created_at DESC);

-- Allow prop accounts to use the paper engine alongside demo accounts.
ALTER TABLE trading_accounts DROP CONSTRAINT IF EXISTS trading_accounts_account_type_check;
ALTER TABLE trading_accounts ADD CONSTRAINT trading_accounts_account_type_check CHECK (account_type IN ('demo','live','prop'));

-- Default challenge plans (adapted from public prop-firm conventions; fully editable in the admin panel).
INSERT INTO challenge_plans (code,name,phase,account_size,price,profit_target,max_daily_loss,daily_loss_type,max_drawdown,drawdown_type,min_trading_days,consistency_pct,max_lots,max_positions,profit_split_pct,payout_frequency,min_payout,live_eligibility_payouts,sort) VALUES
 ('EVAL-10K','10K Evaluation','evaluation',10000,79,1000,300,'soft',500,'static',0,NULL,2,10,80,'anytime',200,12000,1),
 ('EVAL-25K','25K Evaluation','evaluation',25000,153,2000,600,'soft',1000,'static',0,NULL,5,15,80,'anytime',400,12000,2),
 ('EVAL-50K','50K Evaluation','evaluation',50000,263,3500,900,'soft',1500,'static',0,NULL,10,20,80,'anytime',600,12000,3),
 ('INST-10K','10K Instant Funding','instant',10000,129,0,300,'soft',500,'static',0,NULL,2,10,80,'anytime',200,12000,4),
 ('INST-25K','25K Instant Funding','instant',25000,249,0,600,'soft',1000,'static',0,NULL,5,15,80,'anytime',400,12000,5),
 ('INST-50K','50K Instant Funding','instant',50000,429,0,900,'soft',1500,'static',0,NULL,10,20,80,'anytime',600,12000,6)
ON CONFLICT(code) DO NOTHING;
