-- Private RAG — initial schema
-- Tables: documents, document_chunks (pgvector 384), chat_sessions, chat_messages, query_audit_log
-- All tables RLS-enforced: user_id = auth.uid()

create extension if not exists "vector";
create extension if not exists "pgcrypto";

-- ============================================================
-- documents
-- ============================================================
create table if not exists public.documents (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  name          text not null,
  mime_type     text not null,
  size_bytes    bigint not null,
  storage_path  text not null,
  processed_at  timestamptz,
  error         text,
  created_at    timestamptz not null default now()
);

create index if not exists documents_user_id_idx on public.documents(user_id);
create index if not exists documents_created_at_idx on public.documents(created_at desc);

alter table public.documents enable row level security;

drop policy if exists "documents_select_own" on public.documents;
create policy "documents_select_own" on public.documents
  for select using (user_id = auth.uid());

drop policy if exists "documents_insert_own" on public.documents;
create policy "documents_insert_own" on public.documents
  for insert with check (user_id = auth.uid());

drop policy if exists "documents_update_own" on public.documents;
create policy "documents_update_own" on public.documents
  for update using (user_id = auth.uid());

drop policy if exists "documents_delete_own" on public.documents;
create policy "documents_delete_own" on public.documents
  for delete using (user_id = auth.uid());

-- ============================================================
-- document_chunks (pgvector embeddings — 384 dims for BGE-small-en-v1.5)
-- ============================================================
create table if not exists public.document_chunks (
  id            uuid primary key default gen_random_uuid(),
  document_id   uuid not null references public.documents(id) on delete cascade,
  user_id       uuid not null references auth.users(id) on delete cascade,
  chunk_index   integer not null,
  content       text not null,
  embedding     vector(384),
  token_count   integer not null default 0,
  metadata      jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now(),
  unique (document_id, chunk_index)
);

create index if not exists document_chunks_document_id_idx on public.document_chunks(document_id);
create index if not exists document_chunks_user_id_idx on public.document_chunks(user_id);

-- IVFFLAT cosine index for vector similarity
create index if not exists document_chunks_embedding_idx
  on public.document_chunks using ivfflat (embedding vector_cosine_ops)
  with (lists = 100);

alter table public.document_chunks enable row level security;

drop policy if exists "chunks_select_own" on public.document_chunks;
create policy "chunks_select_own" on public.document_chunks
  for select using (user_id = auth.uid());

drop policy if exists "chunks_insert_own" on public.document_chunks;
create policy "chunks_insert_own" on public.document_chunks
  for insert with check (user_id = auth.uid());

drop policy if exists "chunks_delete_own" on public.document_chunks;
create policy "chunks_delete_own" on public.document_chunks
  for delete using (user_id = auth.uid());

-- ============================================================
-- chat_sessions
-- ============================================================
create table if not exists public.chat_sessions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  name        text not null default 'New chat',
  created_at  timestamptz not null default now()
);

create index if not exists chat_sessions_user_id_idx on public.chat_sessions(user_id);

alter table public.chat_sessions enable row level security;

drop policy if exists "sessions_all_own" on public.chat_sessions;
create policy "sessions_all_own" on public.chat_sessions
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ============================================================
-- chat_messages
-- ============================================================
create table if not exists public.chat_messages (
  id                    uuid primary key default gen_random_uuid(),
  session_id            uuid not null references public.chat_sessions(id) on delete cascade,
  user_id               uuid not null references auth.users(id) on delete cascade,
  role                  text not null check (role in ('user','assistant','system')),
  content               text not null,
  citations             jsonb not null default '[]'::jsonb,
  retrieval_confidence  numeric,
  model_used            text,
  created_at            timestamptz not null default now()
);

create index if not exists chat_messages_session_id_idx on public.chat_messages(session_id, created_at);

alter table public.chat_messages enable row level security;

drop policy if exists "messages_all_own" on public.chat_messages;
create policy "messages_all_own" on public.chat_messages
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ============================================================
-- query_audit_log — privacy panel transparency
-- ============================================================
create table if not exists public.query_audit_log (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references auth.users(id) on delete cascade,
  query               text not null,
  retrieved_chunk_ids uuid[] not null default '{}'::uuid[],
  confidence          numeric,
  latency_ms          integer,
  model_used          text,
  backend             text,
  created_at          timestamptz not null default now()
);

create index if not exists audit_log_user_id_idx on public.query_audit_log(user_id, created_at desc);

alter table public.query_audit_log enable row level security;

drop policy if exists "audit_select_own" on public.query_audit_log;
create policy "audit_select_own" on public.query_audit_log
  for select using (user_id = auth.uid());

drop policy if exists "audit_insert_own" on public.query_audit_log;
create policy "audit_insert_own" on public.query_audit_log
  for insert with check (user_id = auth.uid());

-- ============================================================
-- user_settings
-- ============================================================
create table if not exists public.user_settings (
  user_id              uuid primary key references auth.users(id) on delete cascade,
  inference_backend    text not null default 'groq' check (inference_backend in ('groq','ollama')),
  embedding_model      text not null default 'Xenova/bge-small-en-v1.5',
  chunk_size           integer not null default 500,
  chunk_overlap        integer not null default 50,
  top_k                integer not null default 6,
  confidence_threshold numeric not null default 0.65,
  updated_at           timestamptz not null default now()
);

alter table public.user_settings enable row level security;

drop policy if exists "settings_all_own" on public.user_settings;
create policy "settings_all_own" on public.user_settings
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ============================================================
-- match_chunks RPC — cosine similarity search (RLS auto-enforced via SECURITY INVOKER)
-- ============================================================
create or replace function public.match_chunks(
  query_embedding vector(384),
  match_count integer default 6,
  filter_user_id uuid default null
)
returns table (
  id uuid,
  document_id uuid,
  chunk_index integer,
  content text,
  similarity float,
  metadata jsonb
)
language sql
security invoker
stable
as $$
  select
    c.id,
    c.document_id,
    c.chunk_index,
    c.content,
    1 - (c.embedding <=> query_embedding) as similarity,
    c.metadata
  from public.document_chunks c
  where (filter_user_id is null or c.user_id = filter_user_id)
  order by c.embedding <=> query_embedding
  limit match_count;
$$;

-- ============================================================
-- Storage bucket + policies
-- ============================================================
insert into storage.buckets (id, name, public)
values ('documents', 'documents', false)
on conflict (id) do nothing;

drop policy if exists "storage_documents_own_select" on storage.objects;
create policy "storage_documents_own_select" on storage.objects
  for select using (
    bucket_id = 'documents' and auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists "storage_documents_own_insert" on storage.objects;
create policy "storage_documents_own_insert" on storage.objects
  for insert with check (
    bucket_id = 'documents' and auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists "storage_documents_own_delete" on storage.objects;
create policy "storage_documents_own_delete" on storage.objects
  for delete using (
    bucket_id = 'documents' and auth.uid()::text = (storage.foldername(name))[1]
  );

-- ============================================================
-- Auto-create user_settings row on signup
-- ============================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.user_settings (user_id) values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ============================================================
-- Explicit privilege grants
-- Required when "Automatically expose new tables" is DISABLED at project
-- creation: PostgREST roles get NO default table privileges, so we grant
-- them here. RLS policies above still gate every row (user_id = auth.uid()),
-- so these grants only open the door — the lock stays on.
-- ============================================================
grant usage on schema public to anon, authenticated;

-- authenticated users: full DML (RLS narrows to own rows)
grant select, insert, update, delete on table public.documents        to authenticated;
grant select, insert, update, delete on table public.document_chunks  to authenticated;
grant select, insert, update, delete on table public.chat_sessions    to authenticated;
grant select, insert, update, delete on table public.chat_messages    to authenticated;
grant select, insert, update, delete on table public.query_audit_log  to authenticated;
grant select, insert, update, delete on table public.user_settings    to authenticated;

-- anon role gets nothing on data tables (auth required to use the app).

-- RPC: only logged-in users may run similarity search.
grant execute on function public.match_chunks(vector(384), integer, uuid) to authenticated;
