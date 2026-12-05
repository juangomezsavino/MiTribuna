-- MiTribuna: base de datos
-- Pegá todo este archivo en Supabase > SQL Editor > New query y tocá "Run".
-- Se puede correr más de una vez sin romper nada.

-- ---------- Perfiles ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  usuario text not null unique check (usuario ~ '^[a-z0-9._]{3,30}$'),
  nombre text not null default '' check (char_length(nombre) <= 40),
  club text not null default '' check (char_length(club) <= 60),
  bio text not null default '' check (char_length(bio) <= 120),
  foto_url text not null default '',
  created_at timestamptz not null default now()
);

-- ---------- Partidos ----------
create table if not exists public.partidos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  fecha date not null,
  local text not null check (char_length(local) between 1 and 60),
  visitante text not null check (char_length(visitante) between 1 and 60),
  gl smallint not null default 0 check (gl between 0 and 50),
  gv smallint not null default 0 check (gv between 0 and 50),
  gol_l text not null default '' check (char_length(gol_l) <= 300),
  gol_v text not null default '' check (char_length(gol_v) <= 300),
  estadio text not null default '' check (char_length(estadio) <= 80),
  torneo text not null default '' check (char_length(torneo) <= 60),
  con_quien text not null default '' check (char_length(con_quien) <= 200),
  puntaje smallint not null default 0 check (puntaje between 0 and 5),
  resena text not null default '' check (char_length(resena) <= 1000),
  titulo text not null default '' check (char_length(titulo) <= 60),
  intl boolean not null default false,
  pais text not null default '' check (char_length(pais) <= 40),
  campeon boolean not null default false,
  fijado boolean not null default false,
  fotos text[] not null default '{}' check (cardinality(fotos) <= 4),
  created_at timestamptz not null default now()
);
create index if not exists partidos_user_fecha on public.partidos (user_id, fecha desc);

-- ---------- Seguidores ----------
create table if not exists public.follows (
  follower uuid not null references public.profiles(id) on delete cascade,
  followee uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower, followee),
  check (follower <> followee)
);

-- ---------- Me gusta ----------
create table if not exists public.likes (
  user_id uuid not null references public.profiles(id) on delete cascade,
  partido_id uuid not null references public.partidos(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, partido_id)
);

-- ---------- Comentarios ----------
create table if not exists public.comentarios (
  id uuid primary key default gen_random_uuid(),
  partido_id uuid not null references public.partidos(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  texto text not null check (char_length(texto) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists comentarios_partido on public.comentarios (partido_id, created_at);

-- ---------- Permisos (cada uno edita solo lo suyo; los usuarios con cuenta ven todo) ----------
alter table public.profiles enable row level security;
alter table public.partidos enable row level security;
alter table public.follows enable row level security;
alter table public.likes enable row level security;
alter table public.comentarios enable row level security;

drop policy if exists "ver perfiles" on public.profiles;
create policy "ver perfiles" on public.profiles for select to authenticated using (true);
drop policy if exists "crear mi perfil" on public.profiles;
create policy "crear mi perfil" on public.profiles for insert to authenticated with check (id = auth.uid());
drop policy if exists "editar mi perfil" on public.profiles;
create policy "editar mi perfil" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "ver partidos" on public.partidos;
create policy "ver partidos" on public.partidos for select to authenticated using (true);
drop policy if exists "crear mis partidos" on public.partidos;
create policy "crear mis partidos" on public.partidos for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "editar mis partidos" on public.partidos;
create policy "editar mis partidos" on public.partidos for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "borrar mis partidos" on public.partidos;
create policy "borrar mis partidos" on public.partidos for delete to authenticated using (user_id = auth.uid());

drop policy if exists "ver seguidores" on public.follows;
create policy "ver seguidores" on public.follows for select to authenticated using (true);
drop policy if exists "seguir" on public.follows;
create policy "seguir" on public.follows for insert to authenticated with check (follower = auth.uid());
drop policy if exists "dejar de seguir" on public.follows;
create policy "dejar de seguir" on public.follows for delete to authenticated using (follower = auth.uid());

drop policy if exists "ver likes" on public.likes;
create policy "ver likes" on public.likes for select to authenticated using (true);
drop policy if exists "dar like" on public.likes;
create policy "dar like" on public.likes for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "sacar like" on public.likes;
create policy "sacar like" on public.likes for delete to authenticated using (user_id = auth.uid());

drop policy if exists "ver comentarios" on public.comentarios;
create policy "ver comentarios" on public.comentarios for select to authenticated using (true);
drop policy if exists "comentar" on public.comentarios;
create policy "comentar" on public.comentarios for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "borrar comentario" on public.comentarios;
create policy "borrar comentario" on public.comentarios for delete to authenticated using (
  user_id = auth.uid()
  or exists (select 1 from public.partidos p where p.id = partido_id and p.user_id = auth.uid())
);

-- ---------- Fotos ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', true, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists "subir mis fotos" on storage.objects;
create policy "subir mis fotos" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "borrar mis fotos" on storage.objects;
create policy "borrar mis fotos" on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- Acceso de la app a las tablas (los permisos de arriba siguen controlando qué ve y edita cada uno) ----------
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.profiles, public.partidos, public.follows, public.likes, public.comentarios to authenticated;
