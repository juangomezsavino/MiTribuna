-- MiTribuna: mensajes entre perfiles
-- Pegá todo este archivo en Supabase > SQL Editor y tocá "Run". Se puede correr más de una vez.

create table if not exists public.mensajes (
  id uuid primary key default gen_random_uuid(),
  de uuid not null references public.profiles(id) on delete cascade,
  para uuid not null references public.profiles(id) on delete cascade,
  texto text not null check (char_length(texto) between 1 and 1000),
  leido boolean not null default false,
  created_at timestamptz not null default now(),
  check (de <> para)
);
create index if not exists mensajes_para on public.mensajes (para, leido);
create index if not exists mensajes_de on public.mensajes (de, created_at desc);

alter table public.mensajes enable row level security;

-- Solo el que manda y el que recibe pueden ver un mensaje
drop policy if exists "ver mis mensajes" on public.mensajes;
create policy "ver mis mensajes" on public.mensajes for select to authenticated using (de = auth.uid() or para = auth.uid());
drop policy if exists "mandar mensajes" on public.mensajes;
create policy "mandar mensajes" on public.mensajes for insert to authenticated with check (de = auth.uid());
-- El que recibe solo puede marcarlo como leído
drop policy if exists "marcar leido" on public.mensajes;
create policy "marcar leido" on public.mensajes for update to authenticated using (para = auth.uid()) with check (para = auth.uid());
drop policy if exists "borrar mis mensajes" on public.mensajes;
create policy "borrar mis mensajes" on public.mensajes for delete to authenticated using (de = auth.uid());

grant select, insert, delete on public.mensajes to authenticated;
grant update (leido) on public.mensajes to authenticated;
