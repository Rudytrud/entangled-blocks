-- Entangled Blocks: initial schema.
-- Lives in its own schema inside the shared Supabase Postgres.
-- Only the server (Vercel functions + VPS worker) talks to it, through DATABASE_URL.
-- RLS is enabled with no policies, so the public Supabase API (anon/authenticated) can read nothing.

create schema if not exists entangled;

-- Every Bitcoin block the monitor has seen. A height can have more than one row after a reorg;
-- exactly one row per height is "active".
create table if not exists entangled.bitcoin_blocks (
  hash            text primary key check (hash ~ '^[0-9a-f]{64}$'),
  height          integer not null check (height >= 0),
  prev_hash       text check (prev_hash is null or prev_hash ~ '^[0-9a-f]{64}$'),
  merkle_root     text,
  block_time      timestamptz not null,           -- miner-set header timestamp
  tx_count        integer,
  detected_at     timestamptz not null default now(),
  active          boolean not null default true,  -- false once reorganised out
  orphaned_at     timestamptz
);
create unique index if not exists bitcoin_blocks_one_active_per_height
  on entangled.bitcoin_blocks (height) where active;
create index if not exists bitcoin_blocks_height_idx on entangled.bitcoin_blocks (height desc);

-- Quantum randomness records. Raw provider output is kept so anyone can audit it.
create table if not exists entangled.quantum_records (
  id              bigserial primary key,
  provider        text not null check (provider in ('curby-q', 'anu-aqn', 'anu-legacy')),
  value_hex       text not null check (value_hex ~ '^[0-9a-f]{64,}$'),
  provider_ref    text,             -- CURBy round + pulse CID, or ANU request id
  provider_time   timestamptz,      -- time the provider says the value was produced
  raw             jsonb not null,   -- the provider's response, trimmed to what we used
  fetched_at      timestamptz not null default now()
);
-- A quantum value can identify only one generation.
create unique index if not exists quantum_records_value_uniq on entangled.quantum_records (value_hex);

-- One generation per Bitcoin height.
create table if not exists entangled.generations (
  height              integer primary key check (height >= 0),
  block_hash          text not null references entangled.bitcoin_blocks(hash),
  opened_at           timestamptz not null,       -- when the monitor first recorded this height
  sealed_at           timestamptz,                -- when the next height opened
  quantum_record_id   bigint references entangled.quantum_records(id),
  quantum_status      text not null default 'pending' check (quantum_status in ('pending', 'ready')),
  quantum_attempts    integer not null default 0,
  quantum_last_error  text,
  fingerprint         text check (fingerprint is null or fingerprint ~ '^[0-9a-f]{64}$'),
  fingerprint_version text,
  reorg_count         integer not null default 0,
  updated_at          timestamptz not null default now()
);
create index if not exists generations_opened_idx on entangled.generations (opened_at desc);

-- Fingerprint history, so a reorg never silently rewrites an identity.
create table if not exists entangled.fingerprint_history (
  id                bigserial primary key,
  height            integer not null references entangled.generations(height),
  block_hash        text not null,
  quantum_record_id bigint not null references entangled.quantum_records(id),
  fingerprint       text not null,
  version           text not null,
  created_at        timestamptz not null default now(),
  superseded_at     timestamptz,
  unique (height, block_hash, quantum_record_id, version)
);

-- Launch attempts: created when a transaction is prepared, completed once verified on chain.
create table if not exists entangled.launch_transactions (
  id               uuid primary key default gen_random_uuid(),
  mint             text not null,
  creator          text not null,
  signature        text unique,
  status           text not null default 'prepared'
                   check (status in ('prepared', 'submitted', 'confirmed', 'failed', 'expired')),
  error            text,
  metadata_id      uuid,
  metadata_uri     text not null,
  initial_buy_lamports bigint not null default 0,
  quoted_generation integer,      -- generation shown to the user when they prepared
  last_valid_block_height bigint,
  message_b64      text,           -- the exact message we built; signed submissions must match it
  client_ip_hash   text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists launch_tx_mint_idx on entangled.launch_transactions (mint);
create index if not exists launch_tx_created_idx on entangled.launch_transactions (created_at desc);

-- Verified tokens. A mint can only ever be recorded once.
create table if not exists entangled.tokens (
  mint              text primary key,
  generation_height integer not null references entangled.generations(height),
  name              text not null,
  symbol            text not null,
  description       text not null default '',
  image_url         text,
  metadata_uri      text not null,
  website           text,
  twitter           text,
  telegram          text,
  creator           text not null,
  signature         text not null unique,
  solana_slot       bigint not null,
  solana_block_time timestamptz not null,
  network           text not null check (network in ('mainnet', 'devnet')),
  launch_tx_id      uuid references entangled.launch_transactions(id),
  created_at        timestamptz not null default now()
);
create index if not exists tokens_generation_idx on entangled.tokens (generation_height, solana_block_time);
create index if not exists tokens_created_idx on entangled.tokens (solana_block_time desc);

-- Metadata + image hosted by us when the Pump.fun IPFS upload is unavailable (or by choice).
create table if not exists entangled.metadata_objects (
  id            uuid primary key default gen_random_uuid(),
  image_bytes   bytea,
  image_type    text,
  image_sha256  text,
  ipfs_image    text,
  ipfs_metadata text,
  json          jsonb not null,
  created_at    timestamptz not null default now()
);

-- OpenTimestamps commitments, one per sealed generation.
create table if not exists entangled.timestamp_proofs (
  height          integer primary key references entangled.generations(height),
  commitment_hex  text not null check (commitment_hex ~ '^[0-9a-f]{64}$'),
  commitment_json text not null,     -- exact canonical bytes that were hashed (text, not jsonb, to keep key order)
  ots_base64      text,
  status          text not null default 'pending' check (status in ('pending', 'confirmed', 'unavailable')),
  bitcoin_height  integer,          -- block the proof is anchored in, once confirmed
  attempts        integer not null default 0,
  last_error      text,
  submitted_at    timestamptz,
  confirmed_at    timestamptz,
  updated_at      timestamptz not null default now()
);

-- Fixed-window rate limiting for public write endpoints.
create table if not exists entangled.rate_limits (
  bucket       text not null,
  window_start timestamptz not null,
  hits         integer not null default 0,
  primary key (bucket, window_start)
);

-- Monitor heartbeat, shown in the UI so downtime is visible rather than hidden.
create table if not exists entangled.monitor_state (
  id            text primary key,
  last_seen_at  timestamptz not null,
  last_tip      integer,
  note          text
);

alter table entangled.bitcoin_blocks       enable row level security;
alter table entangled.quantum_records      enable row level security;
alter table entangled.generations          enable row level security;
alter table entangled.fingerprint_history  enable row level security;
alter table entangled.launch_transactions  enable row level security;
alter table entangled.tokens               enable row level security;
alter table entangled.metadata_objects     enable row level security;
alter table entangled.timestamp_proofs     enable row level security;
alter table entangled.rate_limits          enable row level security;
alter table entangled.monitor_state        enable row level security;

-- Supabase API roles get nothing (skipped on plain Postgres where these roles don't exist).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on schema entangled from anon;
    revoke all on all tables in schema entangled from anon;
    revoke all on all sequences in schema entangled from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on schema entangled from authenticated;
    revoke all on all tables in schema entangled from authenticated;
    revoke all on all sequences in schema entangled from authenticated;
  end if;
end $$;
