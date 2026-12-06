-- MiTribuna: reportes, bloqueos y borrar cuenta
-- Pegá todo este archivo en Supabase > SQL Editor y tocá "Run". Se puede correr más de una vez.

-- ---------- Reportes (los revisás en Table Editor > reportes) ----------
create table if not exists public.reportes (
  id uuid primary key default gen_random_uuid(),
  autor uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  tipo text not null check (tipo in ('partido','comentario','perfil','mensaje')),
  objetivo text not null check (char_length(objetivo) <= 100),
  motivo text not null check (char_length(motivo) between 1 and 60),
  detalle text not null default '' check (char_length(detalle) <= 500),
  created_at timestamptz not null default now()
);
alter table public.reportes enable row level security;
drop policy if exists "reportar" on public.reportes;
create policy "reportar" on public.reportes for insert to authenticated with check (autor = auth.uid());
grant insert on public.reportes to authenticated;

-- ---------- Bloqueos ----------
create table if not exists public.bloqueos (
  bloqueador uuid not null references public.profiles(id) on delete cascade,
  bloqueado uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (bloqueador, bloqueado),
  check (bloqueador <> bloqueado)
);
alter table public.bloqueos enable row level security;
drop policy if exists "ver mis bloqueos" on public.bloqueos;
create policy "ver mis bloqueos" on public.bloqueos for select to authenticated using (bloqueador = auth.uid());
drop policy if exists "bloquear" on public.bloqueos;
create policy "bloquear" on public.bloqueos for insert to authenticated with check (bloqueador = auth.uid());
drop policy if exists "desbloquear" on public.bloqueos;
create policy "desbloquear" on public.bloqueos for delete to authenticated using (bloqueador = auth.uid());
grant select, insert, delete on public.bloqueos to authenticated;

-- ¿Alguno de los dos bloqueó al otro?
create or replace function public.hay_bloqueo(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.bloqueos where (bloqueador = a and bloqueado = b) or (bloqueador = b and bloqueado = a));
$$;
revoke all on function public.hay_bloqueo(uuid, uuid) from public;
grant execute on function public.hay_bloqueo(uuid, uuid) to authenticated;

-- No se pueden mandar mensajes, comentar ni seguir si hay un bloqueo
drop policy if exists "mandar mensajes" on public.mensajes;
create policy "mandar mensajes" on public.mensajes for insert to authenticated
  with check (de = auth.uid() and not public.hay_bloqueo(de, para));
drop policy if exists "comentar" on public.comentarios;
create policy "comentar" on public.comentarios for insert to authenticated
  with check (user_id = auth.uid() and not exists (select 1 from public.partidos p where p.id = partido_id and public.hay_bloqueo(auth.uid(), p.user_id)));
drop policy if exists "seguir" on public.follows;
create policy "seguir" on public.follows for insert to authenticated
  with check (follower = auth.uid() and not public.hay_bloqueo(follower, followee));
-- Poder sacarte un seguidor (se usa al bloquear)
drop policy if exists "sacar seguidor" on public.follows;
create policy "sacar seguidor" on public.follows for delete to authenticated using (followee = auth.uid());

-- ---------- Borrar mi cuenta ----------
-- Borra el usuario; todo lo suyo (perfil, partidos, comentarios, mensajes, etc.) se borra en cascada.
create or replace function public.borrar_mi_cuenta() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'sin sesión'; end if;
  delete from auth.users where id = auth.uid();
end;
$$;
revoke all on function public.borrar_mi_cuenta() from public;
grant execute on function public.borrar_mi_cuenta() to authenticated;

-- Poder listar tus propias fotos (para borrarlas al borrar la cuenta)
drop policy if exists "ver mis fotos" on storage.objects;
create policy "ver mis fotos" on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);
