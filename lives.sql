-- =============================================================
-- LIVES (página extra do painel, só da Zamaro: não faz parte do modelo do curso)
-- Cole no Supabase: SQL Editor > New query > Run. Pode rodar de novo: não apaga nada.
-- =============================================================

create table if not exists public.lives (
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  room_id       text not null check (char_length(room_id) <= 40),
  conta         text not null default '' check (char_length(conta) <= 40),
  titulo        text check (char_length(titulo) <= 300),
  inicio        timestamp,
  fim           timestamp,
  duracao_min   integer,
  gmv           numeric(12, 2) not null default 0,
  pedidos       integer not null default 0,
  dados         jsonb not null default '{}'::jsonb,   -- todas as outras colunas da planilha do TikTok
  obs           text check (char_length(obs) <= 1000), -- a sua anotação sobre a live (a importação não apaga)
  importado_em  timestamptz not null default now(),
  primary key (user_id, room_id)
);
create index if not exists lives_user_inicio on public.lives (user_id, inicio);

alter table public.lives enable row level security;
drop policy if exists "so o dono" on public.lives;
create policy "so o dono" on public.lives for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update, delete on public.lives to authenticated;
revoke all on public.lives from anon;

notify pgrst, 'reload schema';
