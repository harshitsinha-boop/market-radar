-- 001_additions.sql — additions on top of the base schema already applied in Neon.
-- Idempotent: safe to re-run.

create extension if not exists pg_trgm;
create index if not exists companies_name_trgm_idx on companies using gin (name gin_trgm_ops);

alter table funding_events add column if not exists event_type text default 'funding';
alter table funding_events add column if not exists expansion_cities text[];
alter table funding_events add column if not exists other_sources text[] default '{}';
alter table funding_events add column if not exists confidential boolean default false;

alter table companies add column if not exists careers_url text;
alter table companies add column if not exists linkedin_url text;
alter table companies add column if not exists last_checked_jobs_at timestamptz;

alter table job_posts add column if not exists salary_text text;
alter table job_posts add column if not exists last_seen_at timestamptz;

alter table stories add column if not exists pattern_tags text[];
alter table stories add column if not exists relevance numeric;

create table if not exists newsletter_items (
  id bigserial primary key,
  gmail_message_id text unique,
  sender text,
  subject text,
  received_at timestamptz,
  companies text[],
  event_type text,
  sector text,
  market text,
  summary text,
  why_it_matters text,
  url text,
  confidential boolean default true,
  created_at timestamptz default now()
);

create table if not exists eval_labels (
  id bigserial primary key,
  item_type text not null,
  item_ref text not null,
  field text not null,
  expected text,
  created_at timestamptz default now(),
  unique (item_type, item_ref, field)
);

create table if not exists eval_results (
  id bigserial primary key,
  run_at timestamptz default now(),
  metric text not null,
  value numeric,
  details jsonb
);

-- Brief usefulness feedback (eval #6)
create table if not exists brief_feedback (
  id bigserial primary key,
  week_start date not null,
  company_id bigint references companies(id),
  verdict text not null check (verdict in ('useful','already_known','irrelevant')),
  created_at timestamptz default now(),
  unique (week_start, company_id)
);

-- Scoring weights live HERE (single source of truth, mirrored read-only in lib/config.ts).
-- Max 110: recency 30, round size 15, stage 10, corridor 15, matched roles 20, pay bar 10, fit 10.
drop view if exists company_scores;
create view company_scores as
with f as (
  select company_id,
         max(announced_on) as last_funding_on,
         max(amount_usd) as max_round_usd,
         bool_or(gcc_expansion) as any_gcc_expansion,
         (array_agg(round order by announced_on desc nulls last))[1] as last_round
  from funding_events
  group by company_id
), j as (
  select company_id,
         count(*) filter (where active) as open_roles,
         count(*) filter (where active and role_bucket like 'P0%') as p0_roles,
         count(*) filter (where active and pay_meets_bar) as roles_meeting_bar
  from job_posts
  group by company_id
), parts as (
  select c.*,
    f.last_funding_on, f.max_round_usd, f.last_round,
    coalesce(j.open_roles,0) as open_roles,
    coalesce(j.p0_roles,0) as p0_roles,
    coalesce(j.roles_meeting_bar,0) as roles_meeting_bar,
    case when f.last_funding_on >= current_date - 30 then 30
         when f.last_funding_on >= current_date - 90 then 22
         when f.last_funding_on >= current_date - 180 then 12
         when f.last_funding_on is not null then 5 else 0 end as s_recency,
    case when f.max_round_usd >= 50000000 then 15
         when f.max_round_usd >= 20000000 then 11
         when f.max_round_usd >= 8000000 then 7
         when f.max_round_usd > 0 then 3 else 0 end as s_round,
    case when c.stage in ('series_c_plus','public') then 10
         when c.stage = 'series_b' then 9
         when c.stage = 'series_a' then 6 else 0 end as s_stage,
    case when c.corridor_flag or coalesce(f.any_gcc_expansion,false) then 15
         when c.uae_presence then 8 else 0 end as s_corridor,
    least(coalesce(j.p0_roles,0)*8 + (coalesce(j.open_roles,0)-coalesce(j.p0_roles,0))*5, 20)::int as s_roles,
    case when coalesce(j.roles_meeting_bar,0) > 0 then 10 else 0 end as s_pay,
    case when c.sector in ('edtech','creator_economy','consumer','d2c','fintech','ai_saas','b2b_saas','marketplace','proptech') then 10 else 3 end as s_fit
  from companies c
  left join f on f.company_id = c.id
  left join j on j.company_id = c.id
)
select
  p.id, p.name, p.slug, p.website, p.hq_country, p.sector, p.business_model, p.stage,
  p.total_raised_usd, p.markets, p.india_presence, p.uae_presence, p.corridor_flag,
  p.ats_type, p.ats_slug, p.fit_notes, p.created_at, p.updated_at,
  p.careers_url, p.linkedin_url,
  p.last_funding_on, p.max_round_usd, p.last_round,
  p.open_roles, p.p0_roles, p.roles_meeting_bar,
  (p.s_recency + p.s_round + p.s_stage + p.s_corridor + p.s_roles + p.s_pay + p.s_fit) as score,
  jsonb_build_object(
    'funding_recency', jsonb_build_object('points', p.s_recency, 'max', 30, 'why', coalesce('last funding ' || p.last_funding_on::text, 'no funding event')),
    'round_size',      jsonb_build_object('points', p.s_round,   'max', 15, 'why', coalesce('largest round $' || round(p.max_round_usd/1e6,1)::text || 'M', 'no amount known')),
    'stage',           jsonb_build_object('points', p.s_stage,   'max', 10, 'why', coalesce(p.stage, 'unknown stage')),
    'corridor',        jsonb_build_object('points', p.s_corridor,'max', 15, 'why', case when p.corridor_flag then 'India→UAE/GCC corridor' when p.uae_presence then 'UAE presence' else 'no corridor signal' end),
    'matched_roles',   jsonb_build_object('points', p.s_roles,   'max', 20, 'why', p.p0_roles::text || ' P0 / ' || p.open_roles::text || ' open roles'),
    'pay_bar',         jsonb_build_object('points', p.s_pay,     'max', 10, 'why', p.roles_meeting_bar::text || ' roles meet the pay bar'),
    'experience_fit',  jsonb_build_object('points', p.s_fit,     'max', 10, 'why', coalesce(p.sector, 'unknown sector'))
  ) as score_breakdown
from parts p;
