// AMP Postgres (Meko's Postgres inside the datapack): asks, the prover queue, Learnings and their review history.
import { q } from './db.mjs';
export { q };
let ready = null;
export const migrate = () => (ready ||= (async () => {
  await q(`create table if not exists vt_learnings (
    memory_id uuid primary key, issue int not null, text text not null, proven jsonb not null, runs_ref text,
    written_at timestamptz default now(), state text not null default 'private', decided_at timestamptz, decided_by text, note text,
    supersedes uuid, superseded_by uuid)`);
  await q('create index if not exists vt_learnings_issue on vt_learnings(issue)');
  await q(`create table if not exists vt_asks (
    id bigserial primary key, at timestamptz default now(), agent text, input jsonb, issue int, release text,
    outcome text, verdict text, memory_id uuid, conversation text, trace jsonb, ms int, tokens int)`);
  // what happened to the ask's trace write into its Meko conversation (lib/mekotrace.mjs)
  await q('alter table vt_asks add column if not exists meko_write jsonb');
  await q(`create table if not exists vt_queue (
    id bigserial primary key, at timestamptz default now(), ask_id bigint, issue int, release text, text text,
    state text not null default 'queued', done_at timestamptz, result jsonb)`);
  await q('create unique index if not exists vt_queue_open on vt_queue(issue, release) where state = \'queued\' and issue is not null');
  await q(`create table if not exists vt_proofs (issue int primary key, proof jsonb not null, updated_at timestamptz default now())`);
  await q(`create table if not exists vt_events (
    id bigserial primary key, at timestamptz default now(), agent text, action text, memory_id uuid, issue int, detail jsonb)`);
})().catch(e => { ready = null; throw e; }));
