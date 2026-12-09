/* MiTribuna: la app. Usa datos.js (equipos, dibujos) y config.js (conexión a Supabase). */
(() => {
const $ = s => document.querySelector(s);
const cfg = window.TRIBUNEANDO_CONFIG || {};
const okUrl = u => typeof u === 'string' && /^https:\/\//.test(u);
const seedOf = id => { let h = 7; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) % 997; return h + 3; };
const main = $('#main');

/* ---------- estado ---------- */
const S = { uid: null, me: null, follows: new Set(), bloq: new Set(), mine: [], draft: null, editPerfil: false, pfoto: undefined, scroll: {}, cache: {}, tok: 0, recovery: false };
let sb = null;

function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 2800); }
function fail(e, msg) { console.error(e); toast(msg || 'Algo falló. Revisá tu conexión y probá de nuevo.'); }
const loading = () => { main.innerHTML = '<p class="note" style="text-align:center;padding:40px 0">Cargando…</p>'; };
async function q(p) { const { data, error, count } = await p; if (error) throw error; return count !== undefined && count !== null && data === null ? count : data; }

/* ---------- arranque ---------- */
if (!cfg.url || !cfg.key || cfg.url.includes('PEGAR') || !window.supabase) {
  main.innerHTML = `<div class="empty"><h2>Falta conectar la base de datos</h2><p>Completá <b>config.js</b> con la Project URL y la clave pública de Supabase.</p></div>`;
  $('#nav').hidden = true; $('#st').textContent = '';
  return;
}
sb = window.supabase.createClient(cfg.url, cfg.key);

sb.auth.onAuthStateChange((ev, session) => {
  if (ev === 'PASSWORD_RECOVERY') { S.recovery = true; }
  const uid = session?.user?.id || null;
  if (ev === 'INITIAL_SESSION' || uid !== S.uid || ev === 'PASSWORD_RECOVERY') { S.uid = uid; setTimeout(boot, 0); }
});

async function boot() {
  S.me = null; S.mine = []; S.cache = {}; S.follows = new Set(); S.bloq = new Set(); $('#msgb').hidden = true;
  if (!S.uid) { $('#nav').hidden = true; $('#st').textContent = ''; return vAuth(); }
  if (S.recovery) { $('#nav').hidden = true; return vNuevaClave(); }
  loading();
  try {
    S.me = await q(sb.from('profiles').select('*').eq('id', S.uid).maybeSingle());
    if (!S.me) { $('#nav').hidden = true; return vOnboarding(); }
    const [f, b] = await Promise.all([
      q(sb.from('follows').select('followee').eq('follower', S.uid)),
      q(sb.from('bloqueos').select('bloqueado').eq('bloqueador', S.uid)).catch(() => []),
      loadMine(),
    ]);
    S.follows = new Set(f.map(x => x.followee));
    S.bloq = new Set(b.map(x => x.bloqueado));
  } catch (e) { fail(e); const m = String(e?.message || e?.code || e || ''); const falta = /does not exist|schema cache|PGRST20[25]|42P01/i.test(m + ' ' + (e?.code || '')); main.innerHTML = `<div class="empty"><p>${falta ? 'La base de datos todavía no tiene las tablas. Falta correr el archivo schema.sql en Supabase.' : 'No se pudo conectar con la base de datos.'}</p><p class="note">Detalle: ${esc(m)}</p><button class="btn" data-act="reintentar">Reintentar</button> <button class="btn ghost" data-act="salir">Cerrar sesión</button></div>`; return; }
  $('#nav').hidden = false; $('#msgb').hidden = false; $('#st').textContent = '@' + S.me.usuario; updUnread(); clearInterval(S.tUnread); S.tUnread = setInterval(updUnread, 30000);
  route();
}
async function loadMine() { S.mine = await q(sb.from('partidos').select('*').eq('user_id', S.uid).order('fecha', { ascending: false })); }

/* ---------- pantallas de cuenta ---------- */
function vAuth(modo = 'entrar', msg = '') {
  main.innerHTML = `<section class="hero" style="grid-template-columns:1fr"><div><h2>Tu historial de cancha</h2><p>Cargá cada partido al que fuiste, con fotos y reseña, y mirá los de tus amigos.</p></div></section>
  <form class="frm" id="fauth" data-modo="${modo}"><h2>${modo === 'crear' ? 'Crear cuenta' : modo === 'olvide' ? 'Recuperar contraseña' : 'Entrar'}</h2>
  ${msg ? `<p class="note" style="margin:0">${esc(msg)}</p>` : ''}
  <label>Mail<input type="email" name="email" required autocomplete="email" inputmode="email"></label>
  ${modo !== 'olvide' ? `<label>Contraseña<input type="password" name="pass" required minlength="6" autocomplete="${modo === 'crear' ? 'new-password' : 'current-password'}"></label>` : ''}
  <button class="btn">${modo === 'crear' ? 'Crear cuenta' : modo === 'olvide' ? 'Mandarme el mail' : 'Entrar'}</button>
  <div class="bar">${modo !== 'entrar' ? `<button type="button" class="btn ghost" data-act="authmodo" data-m="entrar">Ya tengo cuenta</button>` : `<button type="button" class="btn ghost" data-act="authmodo" data-m="crear">Crear cuenta nueva</button><button type="button" class="btn ghost" data-act="authmodo" data-m="olvide">Me olvidé la contraseña</button>`}</div>
  <p class="note" style="margin:0">Al crear una cuenta aceptás la <a href="privacidad.html" style="color:inherit">política de privacidad</a>.</p></form>`;
}
function vNuevaClave() {
  main.innerHTML = `<form class="frm" id="fclave"><h2>Nueva contraseña</h2><label>Contraseña nueva<input type="password" name="pass" required minlength="6" autocomplete="new-password"></label><button class="btn">Guardar</button></form>`;
}
function vOnboarding() {
  main.innerHTML = `<form class="frm" id="fperfil" data-nuevo="1"><h2>Armá tu perfil</h2><p class="note" style="margin:0">Así te van a encontrar tus amigos.</p>${perfilCampos({ usuario: '', nombre: '', club: '', bio: '' })}<button class="btn">Empezar</button><button type="button" class="btn ghost" data-act="salir">Salir</button></form>
  ${datalists()}`;
}
const perfilCampos = p => `
 <label>Usuario<input name="usuario" value="${esc(p.usuario)}" required pattern="[a-z0-9._]{3,30}" maxlength="30" autocapitalize="none" placeholder="ej: juancho.cancha"><small class="note" style="margin:0;font-weight:400">Minúsculas, números, punto o guion bajo.</small></label>
 <label>Nombre<input name="nombre" value="${esc(p.nombre)}" required maxlength="40" placeholder="Tu nombre"></label>
 <label>Club del que sos hincha<input name="club" list="dlteams" value="${esc(p.club)}" maxlength="60" placeholder="ej: Racing Club"></label>
 <label>Sobre vos<input name="bio" value="${esc(p.bio)}" maxlength="120" placeholder="ej: Socio desde 2010, popular sur"></label>`;
const datalists = () => `<datalist id="dlteams">${LISTA.map(t => `<option value="${esc(t)}">`).join('')}</datalist><datalist id="dlpais">${PAISES.map(t => `<option value="${esc(t)}">`).join('')}</datalist><datalist id="dlest">${ESTADIOS.map(t => `<option value="${esc(t)}">`).join('')}</datalist>`;

/* ---------- rutas: #inicio  #cargar  #editar/ID  #amigos  #u/USUARIO[/stats|/tags]  #p/ID ---------- */
window.addEventListener('hashchange', e => {
  const old = (e.oldURL.split('#')[1] || 'inicio'); S.scroll[old] = scrollY; route();
});
function route() {
  if (!S.me) return;
  closeOv();
  const h = decodeURIComponent(location.hash.slice(1)) || 'inicio';
  const [v, a, b] = h.split('/');
  const tok = ++S.tok;
  clearInterval(S.tChat);
  const navOn = v === 'u' && a === S.me.usuario ? 'perfil' : v === 'u' ? 'amigos' : v === 'editar' ? 'cargar' : v;
  document.querySelectorAll('nav button').forEach(x => x.classList.toggle('on', x.dataset.go === navOn));
  const done = () => { if (tok !== S.tok) return false; const y = S.scroll[h]; scrollTo(0, (v === 'inicio' || v === 'u') && y ? y : 0); return true; };
  const run = async (fn) => {
    const c = S.cache[h];
    if (c) { main.innerHTML = c; done(); } else loading();
    try {
      const html = (await fn()) + datalists(); if (tok !== S.tok) return;
      S.cache[h] = html;
      if (html === c) return;
      const ae = document.activeElement;
      if (c && main.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return;
      const y = scrollY; main.innerHTML = html; if (c) scrollTo(0, y); else done();
    } catch (e) { if (tok === S.tok) { fail(e); main.innerHTML = `<div class="empty"><p>No se pudo cargar.</p><p class="note">Detalle: ${esc(e?.message || e?.code || e)}</p><button class="btn" data-act="reintentar">Reintentar</button></div>`; } } };
  if (v === 'cargar') { S.busq = null; S.draft = nuevoDraft(); main.innerHTML = vCargar() + datalists(); scrollTo(0, 0); }
  else if (v === 'editar') { const p = S.mine.find(x => x.id === a); if (!p) { location.hash = 'inicio'; return; } S.draft = { ...p, fotos: p.fotos.map(url => ({ url })) }; main.innerHTML = vCargar() + datalists(); scrollTo(0, 0); }
  else if (v === 'amigos') run(vAmigos);
  else if (v === 'u') run(() => vPerfil(a, b || 'partidos'));
  else if (v === 'p') run(() => vPost(a));
  else if (v === 'mensajes') run(vMensajes);
  else if (v === 'm') run(() => vChat(a)).then(() => { const c = $('#chatend'); if (c) c.scrollIntoView(); });
  else if (v === 'perfil') location.replace('#u/' + S.me.usuario);
  else run(vInicio);
}
const go = h => { if (location.hash.slice(1) === h) route(); else location.hash = h; };

/* ---------- tarjetas ---------- */
const av = u => { u = u || {}; const c = tc(u.club); return `<div class="av" style="background:${c[0] === '#ffffff' ? c[1] : c[0]}">${okUrl(u.foto_url) ? `<img src="${esc(u.foto_url)}" alt="" loading="lazy" decoding="async">` : esc(ini(u.nombre || u.usuario))}</div>`; };
function tagged(t) { return esc(t).replace(/@([a-z0-9._]{3,30})/g, (m, h) => { const hh = h.replace(/\.+$/, ''); return `<a href="#u/${hh}" class="tag">@${hh}</a>${h.slice(hh.length)}`; }); }
const cnt = x => Array.isArray(x) ? (x[0]?.count || 0) : 0;
function card(p, opts = {}) {
  const u = p.autor || {}, mine = p.user_id === S.uid, fotos = (p.fotos || []).filter(okUrl), liked = opts.liked, nl = cnt(p.likes), nc = cnt(p.comentarios);
  const pics = fotos.length ? fotos.map(f => `<img src="${esc(f)}" alt="Foto del partido" loading="lazy" decoding="async">`).join('') : tribuna(p.local, p.visitante, seedOf(p.id));
  const chip = n => `<i class="chip" style="background:linear-gradient(90deg,${tc(n)[0]} 50%,${tc(n)[1]} 50%)"></i>`;
  return `<article class="tk" ${opts.detalle ? '' : `data-post="${esc(p.id)}"`}><div class="who">${av(u)}<a href="#u/${esc(u.usuario)}" class="whon"><b>${esc(u.nombre || u.usuario)}</b><small>@${esc(u.usuario)} · ${esc(fdate(p.fecha))}</small></a>${mine ? `<a class="btn ghost" href="#editar/${esc(p.id)}" style="display:grid;place-items:center;text-decoration:none">Editar</a>` : ''}</div>
 <div class="ph"><div class="car">${pics}</div>${fotos.length > 1 ? `<span class="cnt">${fotos.length} fotos ›</span>` : ''}</div>
 <div class="stub">${p.campeon ? `<span class="camp">${CUP}Campeón${p.torneo ? ' · ' + esc(p.torneo) : ''}</span>` : ''}${p.titulo ? `<p class="ttl">${esc(p.titulo)}</p>` : ''}<div class="score"><div class="tm">${chip(p.local)}${esc(p.local)}</div><div class="res num">${esc(p.gl)} - ${esc(p.gv)}</div><div class="tm r">${esc(p.visitante)}${chip(p.visitante)}</div></div>
 ${(p.gol_l || p.gol_v) ? `<div class="gol"><div>${glist(p.gol_l).map(x => `<span>⚽ ${esc(x)}</span>`).join('')}</div><div>${glist(p.gol_v).map(x => `<span>${esc(x)} ⚽</span>`).join('')}</div></div>` : ''}
 <div class="meta">${p.intl ? `<span class="pill">Internacional${p.pais ? ' · ' + flag(p.pais) + esc(p.pais) : ''}</span>` : ''}<span>${esc(p.estadio)}</span>${p.torneo ? `<span>${esc(p.torneo)}</span>` : ''}${p.con_quien ? `<span>Con ${tagged(p.con_quien)}</span>` : ''}</div>
 ${p.puntaje ? `<div class="stars" aria-label="${p.puntaje} de 5">${stars(+p.puntaje)}</div>` : ''}
 ${p.resena ? `<p class="rev">${esc(p.resena)}</p>` : ''}
 <div class="acts"><button class="ic ${liked ? 'on' : ''}" data-act="like" data-id="${esc(p.id)}" data-n="${nl}" aria-label="Me gusta"><svg viewBox="0 0 24 24" fill="${liked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg><span class="n">${nl || ''}</span></button>
 <a class="ic" href="#p/${esc(p.id)}" aria-label="Comentarios"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 5h16v11H9l-5 4z"/></svg>${nc || ''}</a>
 <button class="ic" data-act="compartir" data-id="${esc(p.id)}" aria-label="Compartir"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v12M7 8l5-5 5 5M5 14v6h14v-6"/></svg>Compartir</button>
 ${mine ? `<button class="ic" data-act="historia" data-id="${esc(p.id)}" aria-label="Historia de Instagram"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="3" width="16" height="18" rx="4"/><circle cx="12" cy="12" r="3.5"/><circle cx="16.5" cy="7" r="1" fill="currentColor"/></svg>Historia</button>` : ''}
 ${mine ? `<button class="ic ${p.fijado ? 'on' : ''}" data-act="fijar" data-id="${esc(p.id)}">${PIN}${p.fijado ? 'Fijado' : 'Fijar'}</button>` : ''}</div></div></article>`;
}
const SEL = '*,autor:profiles!partidos_user_id_fkey(*),likes(count),comentarios(count)';
async function myLikes(ids) { if (!ids.length) return new Set(); const r = await q(sb.from('likes').select('partido_id').eq('user_id', S.uid).in('partido_id', ids)); return new Set(r.map(x => x.partido_id)); }

/* ---------- inicio ---------- */
async function vInicio() {
  const ids = [S.uid, ...S.follows];
  const [feed, ppl] = await Promise.all([
    q(sb.from('partidos').select(SEL).in('user_id', ids).order('fecha', { ascending: false }).order('created_at', { ascending: false }).limit(30)),
    S.follows.size < 3 ? q(sb.from('profiles').select('*').neq('id', S.uid).order('created_at', { ascending: false }).limit(8)) : Promise.resolve([]),
  ]);
  const lk = await myLikes(feed.map(p => p.id));
  const s = stats(S.mine, S.me.club);
  let sug = '';
  if (S.follows.size < 3) {
    const nuevos = ppl.filter(u => !S.follows.has(u.id) && !S.bloq.has(u.id)).slice(0, 4);
    if (nuevos.length) sug = `<h3>Gente para seguir</h3><div class="ppl" style="margin-bottom:18px">${nuevos.map(personaRow).join('')}</div>`;
  }
  return `<section class="hero"><div><h2>${s.n ? `Tu temporada: ${s.n} ${s.n === 1 ? 'partido' : 'partidos'}` : '¿Fuiste a la cancha?'}</h2><p>${s.n ? `${s.est.size} ${s.est.size === 1 ? 'estadio' : 'estadios'} · ${s.goles} goles vistos` : 'Cargá el partido con resultado, fotos y tu reseña.'}</p></div><a class="btn w" href="#cargar" style="display:grid;place-items:center;text-decoration:none">Cargar partido</a></section>
  ${sug}
  ${feed.length ? feed.map(p => card(p, { liked: lk.has(p.id) })).join('') : `<div class="empty"><p>Todavía no hay partidos. Cargá el tuyo o seguí a tus amigos.</p></div>`}`;
}

/* ---------- estadísticas ---------- */
function stats(ps, club) {
  const est = new Set(ps.map(p => p.estadio).filter(Boolean));
  const goles = ps.reduce((s, p) => s + (+p.gl || 0) + (+p.gv || 0), 0);
  let g = 0, e = 0, d = 0;
  ps.forEach(p => { if (!club || (p.local !== club && p.visitante !== club)) return; const a = p.local === club ? +p.gl : +p.gv, b = p.local === club ? +p.gv : +p.gl; a > b ? g++ : a < b ? d++ : e++; });
  const con = ps.filter(p => p.puntaje), pr = con.length ? con.reduce((s, p) => s + +p.puntaje, 0) / con.length : 0;
  const cg = {}; ps.forEach(p => [...gnames(p.gol_l), ...gnames(p.gol_v)].forEach(n => { cg[n] = (cg[n] || 0) + 1; }));
  const top = Object.entries(cg).sort((a, b) => b[1] - a[1])[0];
  const pi = {}; ps.filter(p => (!p.intl || p.pais) && (!club || p.local === club || p.visitante === club)).forEach(p => { const c = p.intl ? p.pais : 'Argentina'; pi[c] = (pi[c] || 0) + 1; });
  return { n: ps.length, est, goles, g, e, d, pr, top, camp: ps.filter(p => p.campeon).length, paises: Object.entries(pi).sort((a, b) => b[1] - a[1]) };
}

/* ---------- perfil ---------- */
async function vPerfil(h, tab) {
  const u = await q(sb.from('profiles').select('*').eq('usuario', h).maybeSingle());
  if (!u) return `<div class="empty"><p>No existe el usuario @${esc(h)}.</p></div>`;
  const mine = u.id === S.uid;
  if (!mine && S.bloq.has(u.id)) return `<section class="prof"><div class="ph-h">${av(u)}<div><h2>${esc(u.nombre || u.usuario)}</h2><div class="note" style="margin:2px 0">@${esc(u.usuario)}</div></div></div><p>Bloqueaste a este usuario. No ves sus publicaciones y no te puede escribir ni comentar.</p><button class="btn sec" data-act="desbloquear" data-id="${esc(u.id)}">Desbloquear</button></section>`;
  const [ps, seg, sig] = await Promise.all([
    mine ? Promise.resolve(S.mine) : q(sb.from('partidos').select('*').eq('user_id', u.id).order('fecha', { ascending: false })),
    q(sb.from('follows').select('follower', { count: 'exact', head: true }).eq('followee', u.id)),
    q(sb.from('follows').select('followee', { count: 'exact', head: true }).eq('follower', u.id)),
  ]);
  const s = stats(ps, u.club), sigo = S.follows.has(u.id);
  const tile = (p) => { const f = (p.fotos || []).find(okUrl); return `<a class="tile" href="#p/${esc(p.id)}" aria-label="${esc(p.local + ' ' + p.gl + ' a ' + p.gv + ' ' + p.visitante)}">${f ? `<img src="${esc(f)}" alt="" loading="lazy" decoding="async">` : tribuna(p.local, p.visitante, seedOf(p.id))}${p.fijado && p.user_id === u.id ? `<i class="pin" style="color:#fff">${PIN}</i>` : ''}${p.campeon ? `<i class="cupt">${CUP}</i>` : ''}<span>${p.titulo ? esc(p.titulo) : `${esc(p.gl)}-${esc(p.gv)} ${esc(p.local.split(' ')[0])}`}</span></a>`; };
  let body = '';
  if (tab === 'tags') {
    const like = '%@' + u.usuario.replace(/[\\%_]/g, '\\$&') + '%';
    const re = new RegExp('@' + u.usuario.replace(/[.]/g, '\\.') + '(?![a-z0-9_])');
    const r = (await q(sb.from('partidos').select('*').ilike('con_quien', like).neq('user_id', u.id).order('fecha', { ascending: false }).limit(60))).filter(p => re.test(p.con_quien) && !S.bloq.has(p.user_id));
    body = r.length ? `<div class="grid">${r.map(tile).join('')}</div>` : `<div class="empty"><p>${mine ? 'Cuando un amigo te etiquete en un partido, aparece acá.' : 'Nadie lo etiquetó todavía.'}</p></div>`;
  } else if (tab === 'stats') {
    const est = {}; ps.forEach(p => { if (p.estadio) est[p.estadio] = (est[p.estadio] || 0) + 1; }); const el = Object.entries(est).sort((a, b) => b[1] - a[1]);
    let cmp = '';
    if (!mine) {
      const a = stats(S.mine, S.me.club), b = s, mx = (x, y) => Math.max(x, y, 1);
      const bar = (lbl, x, y, fx = v => v) => `<div><p>${lbl}</p><div class="br">Vos<i style="width:${x / mx(x, y) * 100}%;background:var(--acc)"></i><b>${fx(x)}</b></div><div class="br">${esc((u.nombre || u.usuario).split(' ')[0])}<i style="width:${y / mx(x, y) * 100}%;background:var(--g)"></i><b>${fx(y)}</b></div></div>`;
      const comunes = [...a.est].filter(e => b.est.has(e));
      const juntos = S.mine.filter(p => ps.some(x => x.fecha === p.fecha && x.local === p.local && x.visitante === p.visitante));
      cmp = `<h3>Comparar conmigo</h3><div class="prof cmp">${bar('Partidos', a.n, b.n)}${bar('Estadios distintos', a.est.size, b.est.size)}${bar('Goles vistos', a.goles, b.goles)}${bar('Puntaje promedio', a.pr, b.pr, v => v.toFixed(1))}
      <div><p>Estadios que conocen los dos</p>${comunes.length ? `<div class="tags">${comunes.map(e => `<span>${esc(e)}</span>`).join('')}</div>` : '<span class="note">Ninguno todavía.</span>'}</div>
      <div><p>Partidos que vieron en la misma cancha</p>${juntos.length ? `<div class="tags">${juntos.map(p => `<span>${esc(p.local)} ${esc(p.gl)}-${esc(p.gv)} ${esc(p.visitante)}, ${esc(fdate(p.fecha))}</span>`).join('')}</div>` : '<span class="note">Si los dos cargan el mismo partido (misma fecha y equipos), aparece acá.</span>'}</div></div>`;
    }
    body = `<div class="prof"><div class="stats" style="margin-top:0"><div><span class="num">${s.n}</span><small>Partidos</small></div><div><span class="num">${s.est.size}</span><small>Estadios</small></div><div><span class="num">${s.goles}</span><small>Goles vistos</small></div><div><span class="num">${s.pr ? s.pr.toFixed(1) : '–'}</span><small>Puntaje</small></div></div>
    ${u.club && (s.g + s.e + s.d) ? `<div class="rec">Con ${esc(u.club)} en la cancha: <b>${s.g}</b> ganados, <b>${s.e}</b> empatados, <b>${s.d}</b> perdidos</div>` : ''}
    ${s.camp ? `<div class="rec"><span class="camp" style="margin:0">${CUP}${s.camp} ${s.camp === 1 ? 'vuelta olímpica' : 'vueltas olímpicas'} en la cancha</span></div>` : ''}
    ${s.top && s.top[1] > 1 ? `<div class="rec">El que más goles ${mine ? 'te' : 'le'} hizo ver: <b>${esc(s.top[0])}</b> (${s.top[1]})</div>` : ''}
    ${s.paises.length ? `<h3>Países donde ${mine ? 'seguiste' : 'siguió'} ${u.club ? 'a ' + esc(u.club) : 'partidos'}</h3><ul class="lst">${s.paises.map(([c, n]) => `<li><span>${flag(c)}${esc(c)}</span><b>${n} ${n === 1 ? 'partido' : 'partidos'}</b></li>`).join('')}</ul>` : ''}
    ${el.length ? `<h3>Estadios visitados</h3><ul class="lst">${el.map(([e, n]) => `<li><span>${esc(e)}</span><b>${n}</b></li>`).join('')}</ul>` : ''}</div>${cmp}`;
  } else {
    const t = [...ps].sort((a, b) => (b.fijado ? 1 : 0) - (a.fijado ? 1 : 0)).map(tile).join('');
    body = t ? `<div class="grid">${t}</div>` : mine ? `<div class="empty">${tribuna('Racing Club', 'Boca Juniors', 3).replace('<svg', '<svg style="width:100%;height:140px;border-radius:10px"')}<p>Todavía no cargaste ningún partido.</p><a class="btn" href="#cargar" style="display:inline-grid;place-items:center;text-decoration:none">Cargar mi primer partido</a></div>` : '<div class="empty"><p>Sin partidos todavía.</p></div>';
  }
  const base = '#u/' + esc(u.usuario);
  return `<section class="prof"><div class="ph-h">${av(u)}<div><h2>${esc(u.nombre || u.usuario)}</h2><div class="note" style="margin:2px 0">@${esc(u.usuario)}${u.club ? ` · Hincha de ${esc(u.club)}` : ''}</div>${u.bio ? `<div>${esc(u.bio)}</div>` : ''}<div class="note" style="margin:4px 0 0"><b>${seg}</b> ${seg === 1 ? 'seguidor' : 'seguidores'} · <b>${sig}</b> seguidos</div></div></div>
  <div class="bar" style="margin-top:14px">${mine ? `<button class="btn sec" data-act="editperfil">Editar perfil</button><a class="btn" href="#cargar" style="display:grid;place-items:center;text-decoration:none">Cargar partido</a>` : `<button class="btn ${sigo ? 'sec' : ''}" data-act="seguir" data-id="${esc(u.id)}">${sigo ? 'Siguiendo' : 'Seguir'}</button><a class="btn sec" href="#m/${esc(u.usuario)}" style="display:grid;place-items:center;text-decoration:none">Mensaje</a>`}</div>
  ${mine ? '' : `<div class="bar" style="margin-top:8px"><button class="btn ghost" data-act="reportar" data-t="perfil" data-id="${esc(u.id)}">Reportar</button><button class="btn ghost" data-act="bloquear" data-id="${esc(u.id)}">Bloquear</button></div>`}</section>
  ${S.editPerfil && mine ? vEditPerfil() : ''}
  <div class="tabs" role="tablist">${[['partidos', 'Partidos'], ['stats', 'Estadísticas'], ['tags', 'Etiquetado']].map(([k, l]) => `<a role="tab" aria-selected="${tab === k}" class="${tab === k ? 'on' : ''}" href="${base}${k === 'partidos' ? '' : '/' + k}">${l}</a>`).join('')}</div>
  ${body}`;
}
function vEditPerfil() {
  const p = S.me, f = S.pfoto === undefined ? p.foto_url : S.pfoto;
  return `<form class="frm" id="fperfil" style="margin-bottom:16px"><h2>Editar perfil</h2>
  <div class="pfp" id="pfp">${pfpInner(f)}</div>
  ${perfilCampos(p)}
  <div class="bar"><button class="btn">Guardar</button><button class="btn ghost" type="button" data-act="cancelperfil">Cancelar</button></div>
  <div class="bar"><button class="btn ghost" type="button" data-act="salir">Cerrar sesión</button><a class="btn ghost" href="privacidad.html" style="display:grid;place-items:center;text-decoration:none">Privacidad</a></div>
  <button class="btn ghost" type="button" data-act="borrarcuenta" style="justify-self:start;color:var(--acc);border-color:var(--acc)">Borrar mi cuenta</button></form>`;
}
const pfpInner = f => `${av({ ...S.me, foto_url: f && f.preview ? f.preview : f })}<label class="add" style="width:auto;height:44px;padding:0 14px">Cambiar foto<input type="file" accept="image/*" id="fperfoto"></label>${f ? `<button type="button" class="btn ghost" data-act="quitarpfoto">Quitar</button>` : ''}`;

/* ---------- publicación ---------- */
async function vPost(id) {
  const [p, cs] = await Promise.all([
    q(sb.from('partidos').select(SEL).eq('id', id).maybeSingle()),
    q(sb.from('comentarios').select('*,autor:profiles!comentarios_user_id_fkey(*)').eq('partido_id', id).order('created_at')),
  ]);
  if (!p) return `<button class="btn sec" data-act="volver">‹ Volver</button><div class="empty"><p>Esta publicación ya no existe.</p></div>`;
  const lk = await myLikes([p.id]);
  const puedoBorrar = c => c.user_id === S.uid || p.user_id === S.uid;
  const csv = cs.filter(c => !S.bloq.has(c.user_id));
  if (S.bloq.has(p.user_id)) return `<button class="btn sec" data-act="volver">‹ Volver</button><div class="empty"><p>Bloqueaste a quien publicó esto.</p></div>`;
  return `<button class="btn sec" data-act="volver" style="margin-bottom:12px">‹ Volver</button>${card(p, { liked: lk.has(p.id), detalle: true })}
  ${p.user_id !== S.uid ? `<div class="bar" style="margin:-8px 0 16px"><button class="btn ghost" data-act="reportar" data-t="partido" data-id="${esc(p.id)}">Reportar publicación</button></div>` : ''}
  <section class="coms"><h3 style="margin:12px 0 4px">Comentarios</h3>
  ${csv.length ? csv.map(c => `<div class="com">${av(c.autor)}<div><a href="#u/${esc(c.autor?.usuario)}" class="whon"><b>${esc(c.autor?.nombre || c.autor?.usuario)}</b></a> <small>· ${esc(fdate(String(c.created_at).slice(0, 10)))}</small><p>${tagged(c.texto)}</p></div>${puedoBorrar(c) ? `<button class="del" data-act="borrarcom" data-id="${esc(c.id)}">Borrar</button>` : ''}${c.user_id !== S.uid ? `<button class="del" data-act="reportar" data-t="comentario" data-id="${esc(c.id)}">Reportar</button>` : ''}</div>`).join('') : '<p class="note">Todavía no hay comentarios. ¡Sé el primero!</p>'}
  <form class="cform" id="fcom" data-id="${esc(p.id)}"><textarea name="t" id="ctxt" maxlength="500" required placeholder="Escribí un comentario…" aria-label="Comentario"></textarea><button class="btn">Enviar</button></form></section>`;
}

/* ---------- mensajes ---------- */
const postUrl = id => location.origin + location.pathname + '#p/' + id;
function msgText(t) { return tagged(t).replace(/https?:\/\/[^\s<]*#p\/([0-9a-f-]{36})/g, (m, id) => `<a href="#p/${id}">Ver publicación</a>`); }
const hora = ts => { const d = new Date(ts); const hoy = new Date(); const hm = d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === hoy.toDateString() ? hm : fdate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`) + ' ' + hm; };
async function updUnread() { if (document.hidden) return; try { const n = await q(sb.from('mensajes').select('id', { count: 'exact', head: true }).eq('para', S.uid).eq('leido', false)); $('#badge').textContent = n ? (n > 9 ? '9+' : n) : ''; } catch (e) { } }
const MSEL = '*,de_p:profiles!mensajes_de_fkey(*),para_p:profiles!mensajes_para_fkey(*)';
async function vMensajes() {
  const ms = await q(sb.from('mensajes').select(MSEL).or(`de.eq.${S.uid},para.eq.${S.uid}`).order('created_at', { ascending: false }).limit(300));
  const conv = new Map();
  for (const m of ms) { const o = m.de === S.uid ? m.para_p : m.de_p; if (!o || S.bloq.has(o.id)) continue; const c = conv.get(o.id) || { o, last: m, n: 0 }; if (m.para === S.uid && !m.leido) c.n++; conv.set(o.id, c); }
  const rows = [...conv.values()].map(c => `<a class="conv" href="#m/${esc(c.o.usuario)}">${av(c.o)}<div><b>${esc(c.o.nombre || c.o.usuario)}</b><small>${c.last.de === S.uid ? 'Vos: ' : ''}${esc(c.last.texto)}</small></div>${c.n ? `<span class="badge">${c.n}</span>` : `<small class="note" style="margin:0">${esc(hora(c.last.created_at))}</small>`}</a>`).join('');
  return `<h2 style="font-size:32px;margin-bottom:12px">Mensajes</h2>${rows || '<div class="empty"><p>Todavía no tenés mensajes. Entrá al perfil de un amigo y tocá "Mensaje".</p></div>'}`;
}
async function chatMsgs(oid) { return q(sb.from('mensajes').select('*').or(`and(de.eq.${S.uid},para.eq.${oid}),and(de.eq.${oid},para.eq.${S.uid})`).order('created_at').limit(300)); }
const bubbles = ms => ms.map(m => `<div class="bub ${m.de === S.uid ? 'yo' : ''}">${msgText(m.texto)}<small>${esc(hora(m.created_at))}</small></div>`).join('') || '<p class="note" style="text-align:center">Mandale el primer mensaje.</p>';
async function vChat(h) {
  const o = await q(sb.from('profiles').select('*').eq('usuario', h).maybeSingle());
  if (!o) return `<div class="empty"><p>No existe el usuario @${esc(h)}.</p></div>`;
  if (o.id === S.uid) return `<div class="empty"><p>No podés mandarte mensajes a vos mismo.</p></div>`;
  if (S.bloq.has(o.id)) return `<div class="empty"><p>Bloqueaste a @${esc(o.usuario)}. Desbloqueálo desde su perfil para escribirle.</p></div>`;
  const ms = await chatMsgs(o.id);
  if (ms.some(m => m.para === S.uid && !m.leido)) { await sb.from('mensajes').update({ leido: true }).eq('de', o.id).eq('para', S.uid).eq('leido', false); updUnread(); }
  const tok = S.tok; let last = ms.length ? ms[ms.length - 1].id : '';
  S.tChat = setInterval(async () => {
    if (tok !== S.tok) return clearInterval(S.tChat);
    if (document.hidden) return;
    try { const r = await chatMsgs(o.id); const l = r.length ? r[r.length - 1].id : ''; if (l !== last && tok === S.tok) { last = l; $('#chat').innerHTML = bubbles(r); $('#chatend').scrollIntoView(); if (r.some(m => m.para === S.uid && !m.leido)) { await sb.from('mensajes').update({ leido: true }).eq('de', o.id).eq('para', S.uid).eq('leido', false); updUnread(); } } } catch (e) { }
  }, 8000);
  return `<div class="chathead"><a class="btn sec" href="#mensajes" style="display:grid;place-items:center;text-decoration:none">‹</a>${av(o)}<a href="#u/${esc(o.usuario)}" class="whon" style="flex:1"><b>${esc(o.nombre || o.usuario)}</b><small>@${esc(o.usuario)}</small></a><button class="btn ghost" data-act="reportar" data-t="mensaje" data-id="${esc(o.id)}">Reportar</button></div>
  <div class="chat" id="chat">${bubbles(ms)}</div><div id="chatend"></div>
  <form class="cform" id="fmsg" data-id="${esc(o.id)}"><textarea name="t" id="mtxt" maxlength="1000" required placeholder="Escribí un mensaje…" aria-label="Mensaje"></textarea><button class="btn">Enviar</button></form>`;
}

/* ---------- compartir ---------- */
function closeOv() { const o = $('.ov'); if (o) o.remove(); }
function ov(html) { closeOv(); const o = document.createElement('div'); o.className = 'ov'; o.innerHTML = `<div>${html}</div>`; o.addEventListener('click', e => { if (e.target === o) closeOv(); }); document.body.appendChild(o); }
async function compartir(id) {
  const ppl = S.follows.size ? await q(sb.from('profiles').select('*').in('id', [...S.follows]).order('nombre').limit(50)) : [];
  ov(`<div class="sheet"><h3>Compartir publicación</h3>
  <div class="bar">${navigator.share ? `<button class="btn" data-act="sharenativo" data-id="${esc(id)}">Compartir en otra app</button>` : ''}<button class="btn sec" data-act="copiarlink" data-id="${esc(id)}">Copiar link</button></div>
  <p class="note" style="margin:6px 0 0">Mandarla por mensaje a:</p>
  ${ppl.length ? `<div class="ppl">${ppl.map(u => `<div class="who">${av(u)}<span class="whon" style="flex:1"><b>${esc(u.nombre || u.usuario)}</b><small>@${esc(u.usuario)}</small></span><button class="btn sec" data-act="enviarpost" data-id="${esc(id)}" data-u="${esc(u.id)}">Enviar</button></div>`).join('')}</div>` : '<p class="note">Cuando sigas a alguien, vas a poder mandársela por mensaje.</p>'}
  <button class="btn ghost" data-act="cerrarov">Cerrar</button></div>`);
}

/* ---------- imagen para historias ---------- */
const cargarImg = src => new Promise((r, j) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => r(i); i.onerror = j; i.src = src; });
function cubrir(ctx, img, x, y, w, h) { const k = Math.max(w / img.width, h / img.height), iw = img.width * k, ih = img.height * k; ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih); }
function ajustar(ctx, t, maxW, size, peso = 800, fam = '"Barlow Condensed"') { let s = size; do { ctx.font = `${peso} ${s}px ${fam}`; s -= 2; } while (ctx.measureText(t).width > maxW && s > 20); }
function rrect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
async function crearHistoria(p) {
  const W = 1080, H = 1920, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  try { await Promise.all(['800 100px "Barlow Condensed"', 'italic 800 100px "Barlow Condensed"', '600 40px Barlow'].map(f => document.fonts.load(f))); } catch (e) { }
  const hx = h => { h = h.replace('#', ''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
  const [c1, c2] = S.me.club && TEAMS[S.me.club] ? TEAMS[S.me.club] : ['#0b5d36', '#ffffff'];
  const BG = c1 === '#ffffff' ? c2 : c1, AC = c1 === '#ffffff' ? '#ffffff' : c2, [r0, g0, b0] = hx(BG);
  x.fillStyle = BG; x.fillRect(0, 0, W, H);
  const foto = (p.fotos || []).find(okUrl);
  let img = null;
  const dib = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(tribuna(p.local, p.visitante, seedOf(p.id)).replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="810"'));
  if (foto) { try { img = await cargarImg(foto); } catch (e) { } }
  if (!img) { try { img = await cargarImg(dib); } catch (e) { } }
  if (img) cubrir(x, img, 0, 0, W, 1250);
  let g = x.createLinearGradient(0, 700, 0, 1320); g.addColorStop(0, `rgba(${r0},${g0},${b0},0)`); g.addColorStop(1, `rgba(${r0},${g0},${b0},1)`); x.fillStyle = g; x.fillRect(0, 700, W, 620);
  g = x.createLinearGradient(0, 0, 0, 260); g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, W, 260);
  // logo
  x.fillStyle = '#fff'; rrect(x, 70, 92, 84, 54, 8); x.fill(); x.strokeStyle = BG; x.lineWidth = 7; x.beginPath(); x.arc(104, 119, 15, 0, 7); x.stroke();
  x.font = 'italic 800 64px "Barlow Condensed"'; x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.fillText('MiTribuna', 172, 121);
  // entrada
  const top = 1140, L = 60, Wc = W - 120; let y = top;
  x.fillStyle = AC; x.fillRect(0, 1060, W, 44);
  x.fillStyle = '#ffffff'; rrect(x, L, top, Wc, 700, 36); x.fill();
  x.fillStyle = BG; x.beginPath(); x.arc(L, top + 250, 30, 0, 7); x.arc(L + Wc, top + 250, 30, 0, 7); x.fill();
  x.setLineDash([14, 12]); x.strokeStyle = '#c9d3cc'; x.lineWidth = 4; x.beginPath(); x.moveTo(L + 40, top + 250); x.lineTo(L + Wc - 40, top + 250); x.stroke(); x.setLineDash([]);
  x.textAlign = 'center'; x.fillStyle = BG; x.font = '800 44px "Barlow Condensed"';
  x.fillText(p.campeon ? '🏆 ¡CAMPEONES! · FUI A LA CANCHA' : 'FUI A LA CANCHA', W / 2, top + 70);
  x.fillStyle = '#14201a'; ajustar(x, p.titulo || `${p.local} vs ${p.visitante}`, Wc - 100, 72); x.fillText(p.titulo || `${p.local} vs ${p.visitante}`, W / 2, top + 150);
  x.fillStyle = '#5b6b61'; ajustar(x, `${p.estadio} · ${fdate(p.fecha)}`, Wc - 100, 40, 600, 'Barlow'); x.fillText(`${p.estadio} · ${fdate(p.fecha)}`, W / 2, top + 212);
  // marcador
  y = top + 400; const chip = (cx, n) => { const [a, b] = tc(n); x.fillStyle = a; rrect(x, cx - 22, y - 120, 22, 40, 4); x.fill(); x.fillStyle = b; rrect(x, cx, y - 120, 22, 40, 4); x.fill(); };
  x.fillStyle = '#14201a'; x.font = '800 170px "Barlow Condensed"'; x.fillText(`${p.gl} - ${p.gv}`, W / 2, y);
  x.font = '800 46px "Barlow Condensed"';
  const nom = (t, cx) => { ajustar(x, t.toUpperCase(), 250, 46); x.fillText(t.toUpperCase(), cx, y); };
  chip(L + 160, p.local); chip(L + Wc - 160, p.visitante); x.fillStyle = '#14201a'; nom(p.local, L + 160); nom(p.visitante, L + Wc - 160);
  // goleadores
  x.font = '600 34px Barlow'; x.fillStyle = '#3d4b42';
  const gl = glist(p.gol_l), gv = glist(p.gol_v), filas = Math.min(3, Math.max(gl.length, gv.length));
  for (let i = 0; i < filas; i++) { x.textAlign = 'left'; if (gl[i]) { ajustar(x, '⚽ ' + gl[i], Wc / 2 - 70, 34, 600, 'Barlow'); x.fillText('⚽ ' + gl[i], L + 50, y + 90 + i * 48); } x.textAlign = 'right'; if (gv[i]) { ajustar(x, gv[i] + ' ⚽', Wc / 2 - 70, 34, 600, 'Barlow'); x.fillText(gv[i] + ' ⚽', L + Wc - 50, y + 90 + i * 48); } }
  if (p.puntaje) { x.textAlign = 'center'; x.fillStyle = '#f2b705'; x.font = '48px sans-serif'; x.fillText('★'.repeat(p.puntaje) + '☆'.repeat(5 - p.puntaje), W / 2, top + 650); }
  x.textAlign = 'center'; x.fillStyle = AC; x.font = '600 38px Barlow'; x.fillText('@' + S.me.usuario + ' en MiTribuna', W / 2, 1880 - 20);
  return new Promise(r => c.toBlob(b => r(b), 'image/png'));
}
async function historia(id, btn) {
  const p = S.mine.find(m => m.id === id); if (!p) return;
  btn.disabled = true; const t = btn.lastChild.textContent; btn.lastChild.textContent = 'Armando…';
  try {
    const blob = await crearHistoria(p); if (!blob) throw new Error('sin imagen');
    const file = new File([blob], `mitribuna-${p.fecha}.png`, { type: 'image/png' }), url = URL.createObjectURL(blob);
    S.historia = { file, url };
    const puede = navigator.canShare && navigator.canShare({ files: [file] });
    ov(`<div class="sheet" style="text-align:center"><h3>Tu historia</h3><img src="${url}" alt="Imagen para la historia" style="width:100%;max-width:300px;margin:0 auto;border-radius:12px;display:block">
    <div class="bar" style="justify-content:center">${puede ? `<button class="btn" data-act="sharehist">Compartir en Instagram</button>` : ''}<a class="btn ${puede ? 'sec' : ''}" href="${url}" download="mitribuna-${esc(p.fecha)}.png" style="display:grid;place-items:center;text-decoration:none">Descargar</a></div>
    <p class="note" style="margin:0">${puede ? 'En Instagram elegí "Historia".' : 'Descargala y subila como historia desde Instagram.'}</p><button class="btn ghost" data-act="cerrarov">Cerrar</button></div>`);
  } catch (e) { fail(e, 'No pude armar la imagen. Probá de nuevo.'); }
  btn.disabled = false; btn.lastChild.textContent = t;
}

/* ---------- reportar, bloquear, borrar cuenta ---------- */
const MOTIVOS = ['Spam o publicidad', 'Contenido ofensivo o violento', 'Acoso o insultos', 'Se hace pasar por otra persona', 'Otro'];
function reportar(t, id) {
  ov(`<form class="sheet" id="frep" data-t="${esc(t)}" data-id="${esc(id)}"><h3>Reportar</h3><p class="note" style="margin:0">¿Qué pasa con ${t === 'perfil' ? 'este perfil' : t === 'mensaje' ? 'esta conversación' : t === 'comentario' ? 'este comentario' : 'esta publicación'}?</p>
  ${MOTIVOS.map((m, i) => `<label class="chk" style="font-weight:500"><input type="radio" name="motivo" value="${esc(m)}" ${i ? '' : 'required'}>${esc(m)}</label>`).join('')}
  <label>Contanos más (opcional)<textarea name="detalle" maxlength="500" style="min-height:70px"></textarea></label>
  <div class="bar"><button class="btn">Enviar reporte</button><button type="button" class="btn ghost" data-act="cerrarov">Cancelar</button></div></form>`);
}
async function bloquear(id) {
  await q(sb.from('bloqueos').insert({ bloqueador: S.uid, bloqueado: id }));
  await sb.from('follows').delete().eq('follower', S.uid).eq('followee', id);
  await sb.from('follows').delete().eq('follower', id).eq('followee', S.uid);
  S.bloq.add(id); S.follows.delete(id); toast('Usuario bloqueado'); route();
}
function confirmarBorrado() {
  ov(`<form class="sheet" id="fborrar"><h3>Borrar mi cuenta</h3><p style="margin:0">Se borran para siempre tu perfil, tus partidos, fotos, comentarios, me gusta y mensajes. No se puede deshacer.</p>
  <label>Escribí BORRAR para confirmar<input name="ok" required autocomplete="off" autocapitalize="characters"></label>
  <div class="bar"><button class="btn">Borrar todo</button><button type="button" class="btn ghost" data-act="cerrarov">Cancelar</button></div></form>`);
}

/* ---------- amigos ---------- */
const personaRowF = l => l.filter(u => !S.bloq.has(u.id)).map(personaRow).join('');
const personaRow = u => { const sg = S.follows.has(u.id); return `<div class="who">${av(u)}<a href="#u/${esc(u.usuario)}" class="whon" style="flex:1"><b>${esc(u.nombre || u.usuario)}</b><small>@${esc(u.usuario)}${u.club ? ' · ' + esc(u.club) : ''}</small></a><button class="btn ${sg ? 'sec' : ''}" data-act="seguir" data-id="${esc(u.id)}">${sg ? 'Siguiendo' : 'Seguir'}</button></div>`; };
async function buscarGente(t) {
  const clean = String(t || '').toLowerCase().replace(/[^a-z0-9._ áéíóúüñ]/g, '').trim();
  let qq = sb.from('profiles').select('*').neq('id', S.uid).limit(30);
  qq = clean ? qq.or(`usuario.ilike.%${clean}%,nombre.ilike.%${clean}%`) : qq.order('created_at', { ascending: false });
  return q(qq);
}
async function vAmigos() {
  const ppl = await buscarGente('');
  return `<h2 style="font-size:32px;margin-bottom:10px">Amigos</h2><label style="margin-bottom:12px">Buscar hinchas<input id="buscar" placeholder="Nombre o usuario" autocomplete="off"></label>
  <p class="note">Pasales el link de la app a tus amigos para que se creen una cuenta.</p>
  <div class="ppl" id="ppl">${personaRowF(ppl) || '<p class="note">Todavía no hay nadie más. ¡Invitá a tus amigos!</p>'}</div>`;
}

/* ---------- cargar partido ---------- */
const nuevoDraft = () => ({ titulo: '', intl: false, pais: '', campeon: false, fecha: today(), local: '', visitante: '', gl: '', gv: '', gol_l: '', gol_v: '', estadio: '', torneo: '', con_quien: '', puntaje: 0, resena: '', fotos: [] });
const fotoSrc = f => f.preview || f.url;
function vCargar() {
  const d = S.draft, ed = !!d.id;
  return `<form class="frm" id="fpart"><h2>${ed ? 'Editar partido' : 'Cargar partido'}</h2>
  <label>Título (opcional)<input name="titulo" value="${esc(d.titulo)}" maxlength="60" placeholder="ej: El clásico de mi vida"></label>
  <label>Fecha<input type="date" name="fecha" value="${esc(d.fecha)}" required max="${today()}"></label>
  <div class="busq">${enVentana(d.fecha) ? `<button type="button" class="btn sec" data-act="buscarp" style="width:100%">Buscar los partidos de esa fecha</button>${S.busq ? busqHTML() : ''}` : `<p class="note" style="margin:0">La búsqueda automática funciona con partidos de ayer, hoy o mañana. Este cargalo a mano.</p>`}</div>
  <div class="row"><label>Local<input name="local" list="dlteams" value="${esc(d.local)}" required maxlength="60" placeholder="Equipo local"></label><label>Goles<input type="number" name="gl" min="0" max="50" inputmode="numeric" value="${esc(d.gl)}" required></label></div>
  <div class="row"><label>Visitante<input name="visitante" list="dlteams" value="${esc(d.visitante)}" required maxlength="60" placeholder="Equipo visitante"></label><label>Goles<input type="number" name="gv" min="0" max="50" inputmode="numeric" value="${esc(d.gv)}" required></label></div>
  <div class="two"><label>Goleadores local<input name="gol_l" value="${esc(d.gol_l)}" maxlength="300" placeholder="ej: Martínez 23', Romero 70'"></label><label>Goleadores visitante<input name="gol_v" value="${esc(d.gol_v)}" maxlength="300" placeholder="Separados por coma"></label></div>
  <label class="chk"><input type="checkbox" name="campeon" ${d.campeon ? 'checked' : ''}>Salimos campeones en este partido</label>
  <label class="chk"><input type="checkbox" name="intl" ${d.intl ? 'checked' : ''}>Partido internacional (jugado en otro país)</label>
  ${d.intl ? `<label>País<input name="pais" list="dlpais" value="${esc(d.pais)}" required maxlength="40" placeholder="ej: Brasil"></label>` : ''}
  <label>Estadio<input name="estadio" list="dlest" value="${esc(d.estadio)}" required maxlength="80" placeholder="ej: La Bombonera"></label>
  <div class="two"><label>Torneo<input name="torneo" value="${esc(d.torneo)}" maxlength="60" placeholder="ej: Copa Argentina"></label><label>Con quién fuiste<input name="con_quien" id="conq" autocomplete="off" maxlength="200" value="${esc(d.con_quien)}" placeholder="Escribí @ para etiquetar"><div class="sug" id="sug"></div></label></div>
  <div><label style="margin-bottom:2px">Puntaje del partido</label><div class="starpick">${[1, 2, 3, 4, 5].map(i => `<button type="button" data-act="star" data-n="${i}" class="${i <= d.puntaje ? 'on' : ''}" aria-label="${i} estrellas">★</button>`).join('')}</div></div>
  <label>Reseña<textarea name="resena" placeholder="¿Cómo estuvo? El ambiente, los goles, la previa…" maxlength="1000">${esc(d.resena)}</textarea></label>
  <div><label style="margin-bottom:6px">Fotos (hasta 4)</label><div class="fotos">${d.fotos.map((f, i) => `<div><img src="${esc(fotoSrc(f))}" alt="Foto ${i + 1}"><button type="button" data-act="quitarfoto" data-i="${i}" aria-label="Quitar foto">×</button></div>`).join('')}${d.fotos.length < 4 ? `<label class="add">+ Agregar<input type="file" accept="image/*" multiple id="ffotos"></label>` : ''}</div></div>
  <div class="bar"><button class="btn" id="bpub">${ed ? 'Guardar cambios' : 'Publicar partido'}</button>${ed ? `<button class="btn ghost" type="button" data-act="borrar">Borrar partido</button>` : ''}</div></form>`;
}
function readDraft() {
  const f = $('#fpart'); if (!f) return; const fd = new FormData(f);
  for (const k of ['titulo', 'fecha', 'local', 'visitante', 'gl', 'gv', 'gol_l', 'gol_v', 'estadio', 'torneo', 'con_quien', 'resena']) S.draft[k] = fd.get(k) ?? '';
  S.draft.intl = fd.get('intl') === 'on'; S.draft.campeon = fd.get('campeon') === 'on'; if (fd.has('pais')) S.draft.pais = fd.get('pais') || '';
}
const redraw = () => { const y = scrollY; main.innerHTML = vCargar() + datalists(); scrollTo(0, y); };

/* ---------- buscar partido en API-Football ---------- */
const diaRel = n => { const t = new Date(); t.setDate(t.getDate() + n); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
const enVentana = f => f >= diaRel(-1) && f <= diaRel(1);
const ARG = new Set(EQ.slice(0, 30).map(x => x[0]));
const kn = t => norm(t).replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
const ALIAS = { 'estudiantes lp': 'Estudiantes de La Plata', 'estudiantes de la plata': 'Estudiantes de La Plata', 'estudiantes rio cuarto': 'Estudiantes de Río Cuarto', 'newells old boys': "Newell's Old Boys", 'velez sarsfield': 'Vélez Sarsfield', 'talleres cordoba': 'Talleres', 'argentinos jrs': 'Argentinos Juniors', 'gimnasia lp': 'Gimnasia de La Plata', 'gimnasia la plata': 'Gimnasia de La Plata', 'gimnasia mendoza': 'Gimnasia de Mendoza', 'union santa fe': 'Unión', 'sarmiento junin': 'Sarmiento de Junín', 'central cordoba de santiago': 'Central Córdoba', 'instituto cordoba': 'Instituto', 'independ rivadavia': 'Independiente Rivadavia', 'belgrano cordoba': 'Belgrano', 'racing club': 'Racing Club', 'boca juniors': 'Boca Juniors', 'river plate': 'River Plate' };
const KN = new Map(LISTA.map(n => [kn(n), n]));
const apiTeam = n => KN.get(kn(n)) || ALIAS[kn(n)] || n;
const esArg = r => r.pais_liga === 'Argentina' || ARG.has(apiTeam(r.local)) || ARG.has(apiTeam(r.visitante));
function busqLista() {
  const f = kn(S.bfil || ''); let l = S.busq || [];
  l = f ? l.filter(r => kn(r.local + ' ' + r.visitante + ' ' + r.torneo).includes(f)) : l.filter(esArg);
  return l.sort((a, b) => (b.pais_liga === 'Argentina') - (a.pais_liga === 'Argentina') || a.hora.localeCompare(b.hora)).slice(0, 40)
    .map(r => `<button type="button" class="conv" data-act="elegirp" data-id="${esc(r.id)}" style="width:100%;border:1.5px solid var(--line);text-align:left"><div><b>${esc(apiTeam(r.local))} ${r.gl ?? '-'} - ${r.gv ?? '-'} ${esc(apiTeam(r.visitante))}</b><small>${esc(r.torneo)} · ${esc(r.hora)} · ${esc(r.estadio)}</small></div></button>`).join('')
    || `<p class="note">${f ? 'Ningún partido con ese nombre ese día.' : 'Ese día no hubo partidos de equipos argentinos. Escribí un equipo para buscar otros.'}</p>`;
}
const busqHTML = () => `<div style="margin-top:10px"><input id="bfiltro" value="${esc(S.bfil || '')}" placeholder="Filtrar por equipo (ej: Boca)" autocomplete="off" style="margin-bottom:8px"><div id="busqlist">${busqLista()}</div></div>`;
async function llamarApi(body) {
  const { data, error } = await sb.functions.invoke('partidos', { body });
  if (error) { let m = error.message; try { const j = await error.context.json(); m = j.error || m; } catch (e) { } throw new Error(m); }
  if (data?.error) throw new Error(data.error);
  return data;
}
async function buscarPartidos(btn) {
  readDraft(); if (!S.draft.fecha) { toast('Elegí primero la fecha'); return; }
  btn.disabled = true; btn.textContent = 'Buscando…';
  try { const d = await llamarApi({ fecha: S.draft.fecha }); S.busq = d.partidos || []; S.bfil = ''; redraw(); }
  catch (e) { btn.disabled = false; btn.textContent = 'Buscar los partidos de esa fecha'; toast('No pude buscar: ' + e.message); console.error(e); }
}
async function elegirPartido(id, btn) {
  btn.disabled = true; btn.style.opacity = .6;
  try {
    const { partido: p, goles } = await llamarApi({ id: +id });
    readDraft(); const d = S.draft, loc = apiTeam(p.local), vis = apiTeam(p.visitante);
    const g = l => goles.filter(x => x.equipo === l).map(x => `${x.jugador}${x.minuto ? ' ' + x.minuto + "'" : ''}${/own/i.test(x.tipo) ? ' (e/c)' : /penalty/i.test(x.tipo) ? ' (p)' : ''}`).join(', ');
    Object.assign(d, { local: loc, visitante: vis, gl: p.gl ?? '', gv: p.gv ?? '', gol_l: g('L'), gol_v: g('V'), torneo: p.torneo });
    const neutral = /copa argentina|supercopa|trofeo|final/i.test(p.torneo);
    d.estadio = CASA[loc] && ARG.has(loc) && !neutral ? CASA[loc] : p.estadio;
    if (!ARG.has(loc) && p.pais_liga !== 'Argentina' && loc !== 'Argentina') { d.intl = true; }
    S.busq = null; redraw(); toast(d.intl && !d.pais ? 'Listo. Completá el país donde se jugó.' : 'Listo. Revisá los datos y agregá tus fotos.');
  } catch (e) { btn.disabled = false; btn.style.opacity = 1; toast('No pude traer el partido: ' + e.message); console.error(e); }
}

/* ---------- fotos ---------- */
async function comp(file, M = 1400, Q = 0.8) {
  let img; const url = URL.createObjectURL(file);
  try {
    try { img = await createImageBitmap(file); } catch (e) { img = new Image(); await new Promise((r, j) => { img.onload = r; img.onerror = j; img.src = url; }); }
    const w = img.width || img.naturalWidth, h = img.height || img.naturalHeight; if (!w || !h) throw new Error('vacía');
    const k = Math.min(1, M / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', Q)); if (!blob) throw new Error('sin blob');
    return { blob, preview: URL.createObjectURL(blob) };
  } finally { URL.revokeObjectURL(url); }
}
async function subir(blob, nombre) {
  const path = `${S.uid}/${nombre}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.jpg`;
  const { error } = await sb.storage.from('fotos').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
  if (error) throw error;
  return sb.storage.from('fotos').getPublicUrl(path).data.publicUrl;
}
function pathDe(url) { const m = String(url).split('/storage/v1/object/public/fotos/')[1]; return m && m.startsWith(S.uid + '/') ? decodeURIComponent(m) : null; }
async function borrarArchivos(urls) { const ps = urls.map(pathDe).filter(Boolean); if (ps.length) await sb.storage.from('fotos').remove(ps).catch(() => {}); }

/* ---------- eventos ---------- */
document.addEventListener('click', async e => {
  const g = e.target.closest('[data-go]'); if (g) { e.preventDefault(); go(g.dataset.go === 'perfil' ? 'u/' + (S.me?.usuario || '') : g.dataset.go); return; }
  const a = e.target.closest('[data-act]');
  if (!a) { const t = e.target.closest('[data-post]'); if (t && !e.target.closest('button,a,input,textarea,label')) go('p/' + t.dataset.post); return; }
  const act = a.dataset.act;
  if (!/^(volver|reintentar|authmodo|compartir|historia|tab)$/.test(act)) S.cache = {};
  try {
    if (act === 'reintentar') boot();
    else if (act === 'authmodo') vAuth(a.dataset.m);
    else if (act === 'salir') { await sb.auth.signOut(); location.hash = ''; }
    else if (act === 'volver') { if (history.length > 1) history.back(); else go('inicio'); }
    else if (act === 'like') {
      const id = a.dataset.id, on = !a.classList.contains('on'); let n = +a.dataset.n + (on ? 1 : -1);
      a.classList.toggle('on', on); a.dataset.n = n; a.querySelector('svg').setAttribute('fill', on ? 'currentColor' : 'none'); a.querySelector('.n').textContent = n || '';
      if (on) await q(sb.from('likes').insert({ user_id: S.uid, partido_id: id })); else await q(sb.from('likes').delete().eq('user_id', S.uid).eq('partido_id', id));
    }
    else if (act === 'seguir') {
      const id = a.dataset.id, on = !S.follows.has(id); a.disabled = true;
      if (on) await q(sb.from('follows').insert({ follower: S.uid, followee: id })); else await q(sb.from('follows').delete().eq('follower', S.uid).eq('followee', id));
      on ? S.follows.add(id) : S.follows.delete(id);
      document.querySelectorAll(`[data-act="seguir"][data-id="${CSS.escape(id)}"]`).forEach(b => { b.textContent = on ? 'Siguiendo' : 'Seguir'; b.classList.toggle('sec', on); b.disabled = false; });
    }
    else if (act === 'fijar') {
      const p = S.mine.find(x => x.id === a.dataset.id); if (!p) return;
      if (!p.fijado && S.mine.filter(x => x.fijado).length >= 3) { toast('Podés fijar hasta 3 partidos'); return; }
      await q(sb.from('partidos').update({ fijado: !p.fijado }).eq('id', p.id)); p.fijado = !p.fijado;
      toast(p.fijado ? 'Fijado arriba en tu perfil' : 'Partido desfijado'); route();
    }
    else if (act === 'buscarp') await buscarPartidos(a);
    else if (act === 'elegirp') await elegirPartido(a.dataset.id, a);
    else if (act === 'star') { readDraft(); S.draft.puntaje = +a.dataset.n; redraw(); }
    else if (act === 'quitarfoto') { readDraft(); S.draft.fotos.splice(+a.dataset.i, 1); redraw(); }
    else if (act === 'tag') { const i = $('#conq'); if (!i) return; const c = i.selectionStart, pre = i.value.slice(0, c).replace(/@([a-z0-9._]*)$/i, '@' + a.dataset.u + ' '); i.value = pre + i.value.slice(c); i.focus(); i.setSelectionRange(pre.length, pre.length); $('#sug').innerHTML = ''; }
    else if (act === 'borrar') {
      if (!a.dataset.ok) { a.dataset.ok = '1'; a.textContent = 'Tocá de nuevo para borrar'; a.style.borderColor = 'var(--acc)'; a.style.color = 'var(--acc)'; return; }
      const id = S.draft.id, fotos = (S.mine.find(x => x.id === id) || {}).fotos || [];
      await q(sb.from('partidos').delete().eq('id', id)); await borrarArchivos(fotos); await loadMine();
      toast('Partido borrado'); go('u/' + S.me.usuario);
    }
    else if (act === 'editperfil') { S.pfoto = undefined; S.editPerfil = true; route(); }
    else if (act === 'cancelperfil') { S.pfoto = undefined; S.editPerfil = false; route(); }
    else if (act === 'quitarpfoto') { S.pfoto = ''; $('#pfp').innerHTML = pfpInner(''); }
    else if (act === 'compartir') await compartir(a.dataset.id);
    else if (act === 'reportar') reportar(a.dataset.t, a.dataset.id);
    else if (act === 'bloquear') { if (!a.dataset.ok) { a.dataset.ok = '1'; a.textContent = 'Tocá de nuevo para bloquear'; a.style.color = 'var(--acc)'; a.style.borderColor = 'var(--acc)'; return; } await bloquear(a.dataset.id); }
    else if (act === 'desbloquear') { await q(sb.from('bloqueos').delete().eq('bloqueador', S.uid).eq('bloqueado', a.dataset.id)); S.bloq.delete(a.dataset.id); toast('Usuario desbloqueado'); route(); }
    else if (act === 'borrarcuenta') confirmarBorrado();
    else if (act === 'historia') await historia(a.dataset.id, a);
    else if (act === 'sharehist') { try { await navigator.share({ files: [S.historia.file], title: 'MiTribuna' }); } catch (err) { } }
    else if (act === 'cerrarov') closeOv();
    else if (act === 'copiarlink') { try { await navigator.clipboard.writeText(postUrl(a.dataset.id)); toast('Link copiado'); } catch (err) { prompt('Copiá este link:', postUrl(a.dataset.id)); } }
    else if (act === 'sharenativo') { try { await navigator.share({ title: 'MiTribuna', text: 'Mirá este partido en MiTribuna', url: postUrl(a.dataset.id) }); closeOv(); } catch (err) { } }
    else if (act === 'enviarpost') { a.disabled = true; await q(sb.from('mensajes').insert({ de: S.uid, para: a.dataset.u, texto: 'Mirá este partido: ' + postUrl(a.dataset.id) })); a.textContent = 'Enviado'; }
    else if (act === 'borrarcom') { await q(sb.from('comentarios').delete().eq('id', a.dataset.id)); route(); }
  } catch (err) { fail(err); route(); }
});

document.addEventListener('submit', async e => {
  S.cache = {};
  e.preventDefault(); const f = e.target, fd = new FormData(f), btn = f.querySelector('button:not([type=button])');
  const busy = on => { if (btn) { btn.disabled = on; btn.style.opacity = on ? .6 : 1; } };
  busy(true);
  try {
    if (f.id === 'fauth') {
      const modo = f.dataset.modo, email = String(fd.get('email')).trim(), pass = String(fd.get('pass') || '');
      if (modo === 'crear') {
        const { data, error } = await sb.auth.signUp({ email, password: pass });
        if (error) throw error;
        if (!data.session) vAuth('entrar', 'Te mandamos un mail para confirmar la cuenta. Confirmala y después entrá.');
      } else if (modo === 'olvide') {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
        if (error) throw error; vAuth('entrar', 'Si el mail tiene cuenta, te llegó un link para cambiar la contraseña.');
      } else {
        const { error } = await sb.auth.signInWithPassword({ email, password: pass });
        if (error) throw error;
      }
    }
    else if (f.id === 'fclave') {
      const { error } = await sb.auth.updateUser({ password: String(fd.get('pass')) }); if (error) throw error;
      S.recovery = false; toast('Contraseña cambiada'); boot();
    }
    else if (f.id === 'fperfil') {
      const row = { id: S.uid, usuario: String(fd.get('usuario') || '').trim().toLowerCase().replace(/^@/, ''), nombre: String(fd.get('nombre') || '').trim(), club: String(fd.get('club') || '').trim(), bio: String(fd.get('bio') || '').trim() };
      if (S.pfoto !== undefined) {
        if (S.pfoto && S.pfoto.blob) row.foto_url = await subir(S.pfoto.blob, 'perfil'); else row.foto_url = '';
        if (S.me?.foto_url) await borrarArchivos([S.me.foto_url]);
      }
      const { data, error } = await sb.from('profiles').upsert(row).select().single();
      if (error) { if (error.code === '23505') { toast('Ese usuario ya está en uso. Probá con otro.'); busy(false); return; } throw error; }
      const nuevo = !!f.dataset.nuevo; S.me = data; S.pfoto = undefined; S.editPerfil = false;
      if (nuevo) { location.hash = 'amigos'; boot(); } else { $('#st').textContent = '@' + S.me.usuario; toast('Perfil guardado'); go('u/' + S.me.usuario); }
    }
    else if (f.id === 'frep') {
      await q(sb.from('reportes').insert({ autor: S.uid, tipo: f.dataset.t, objetivo: f.dataset.id, motivo: String(fd.get('motivo') || 'Otro'), detalle: String(fd.get('detalle') || '').trim() }));
      closeOv(); toast('Gracias, recibimos tu reporte'); return;
    }
    else if (f.id === 'fborrar') {
      if (String(fd.get('ok') || '').trim().toUpperCase() !== 'BORRAR') { toast('Escribí BORRAR para confirmar'); busy(false); return; }
      const st = sb.storage.from('fotos'); try { const { data: l } = await st.list(S.uid, { limit: 1000 }); if (l?.length) await st.remove(l.map(o => S.uid + '/' + o.name)); } catch (e) { }
      const { error } = await sb.rpc('borrar_mi_cuenta'); if (error) throw error;
      closeOv(); await sb.auth.signOut(); location.hash = ''; toast('Tu cuenta fue borrada'); return;
    }
    else if (f.id === 'fmsg') {
      const t = String(fd.get('t') || '').trim(); if (!t) { busy(false); return; }
      await q(sb.from('mensajes').insert({ de: S.uid, para: f.dataset.id, texto: t }));
      f.reset(); const h = decodeURIComponent(location.hash.slice(1)).split('/')[1]; const o = await q(sb.from('profiles').select('id').eq('usuario', h).maybeSingle());
      if (o) { $('#chat').innerHTML = bubbles(await chatMsgs(o.id)); $('#chatend').scrollIntoView(); }
      busy(false); $('#mtxt')?.focus(); return;
    }
    else if (f.id === 'fcom') {
      const t = String(fd.get('t') || '').trim(); if (!t) { busy(false); return; }
      await q(sb.from('comentarios').insert({ partido_id: f.dataset.id, user_id: S.uid, texto: t })); route();
    }
    else if (f.id === 'fpart') {
      readDraft(); const d = S.draft;
      toast(d.fotos.some(x => x.blob) ? 'Subiendo fotos…' : 'Guardando…');
      const urls = []; for (const x of d.fotos) urls.push(x.blob ? await subir(x.blob, 'partido') : x.url);
      const row = { user_id: S.uid, fecha: d.fecha, local: d.local.trim(), visitante: d.visitante.trim(), gl: Math.max(0, parseInt(d.gl) || 0), gv: Math.max(0, parseInt(d.gv) || 0), gol_l: d.gol_l.trim(), gol_v: d.gol_v.trim(), estadio: d.estadio.trim(), torneo: d.torneo.trim(), con_quien: d.con_quien.trim(), puntaje: d.puntaje || 0, resena: d.resena.trim(), titulo: d.titulo.trim(), intl: !!d.intl, pais: d.intl ? (d.pais || '').trim() : '', campeon: !!d.campeon, fotos: urls };
      let id = d.id;
      if (id) { const viejas = (S.mine.find(x => x.id === id) || {}).fotos || []; await q(sb.from('partidos').update(row).eq('id', id)); await borrarArchivos(viejas.filter(u => !urls.includes(u))); }
      else id = (await q(sb.from('partidos').insert(row).select('id').single())).id;
      await loadMine(); toast(d.id ? 'Cambios guardados' : '¡Partido publicado!'); go('p/' + id);
    }
  } catch (err) {
    const m = String(err?.message || '');
    fail(err, /Invalid login/i.test(m) ? 'Mail o contraseña incorrectos.' : /already registered/i.test(m) ? 'Ese mail ya tiene cuenta. Entrá con tu contraseña.' : /Password should/i.test(m) ? 'La contraseña tiene que tener al menos 6 caracteres.' : /rate limit/i.test(m) ? 'Demasiados intentos. Esperá un rato y probá de nuevo.' : undefined);
  }
  busy(false);
});

let tBus, tSug;
document.addEventListener('input', e => {
  if (e.target.id === 'bfiltro') { S.bfil = e.target.value; $('#busqlist').innerHTML = busqLista(); return; }
  if (e.target.id === 'buscar') { clearTimeout(tBus); const v = e.target.value; tBus = setTimeout(async () => { try { const r = await buscarGente(v); const b = $('#ppl'); if (b) b.innerHTML = personaRowF(r) || '<p class="note">Nadie con ese nombre.</p>'; } catch (err) { fail(err); } }, 300); }
  if (e.target.id === 'conq') {
    clearTimeout(tSug); const i = e.target, m = i.value.slice(0, i.selectionStart).match(/@([a-z0-9._]*)$/i), b = $('#sug');
    if (!m) { b.innerHTML = ''; return; }
    tSug = setTimeout(async () => { try { const qv = m[1].toLowerCase().replace(/[\\%_]/g, '\\$&'); const r = await q(sb.from('profiles').select('*').neq('id', S.uid).ilike('usuario', qv + '%').limit(5)); r.sort((x, y) => (S.follows.has(y.id) ? 1 : 0) - (S.follows.has(x.id) ? 1 : 0)); b.innerHTML = r.map(u => `<button type="button" data-act="tag" data-u="${esc(u.usuario)}">${av(u)}@${esc(u.usuario)}</button>`).join(''); } catch (err) { } }, 200);
  }
});

document.addEventListener('change', async e => {
  if (e.target.id === 'fperfoto') { const f = e.target.files?.[0]; if (!f) return; try { S.pfoto = await comp(f, 500, .8); $('#pfp').innerHTML = pfpInner(S.pfoto); toast('Tocá Guardar para usar esta foto'); } catch (err) { toast('No pude abrir esa foto. Probá con una captura de pantalla de la foto.'); } return; }
  if (e.target.name === 'local' && e.target.form?.id === 'fpart') { const es = e.target.form.estadio, c = CASA[e.target.value.trim()]; if (es && c && (!es.value || es.dataset.auto)) { es.value = c; es.dataset.auto = '1'; } return; }
  if (e.target.name === 'fecha' && e.target.form?.id === 'fpart') { readDraft(); S.busq = null; redraw(); return; }
  if (e.target.name === 'intl' && e.target.form?.id === 'fpart') { readDraft(); redraw(); return; }
  if (e.target.id !== 'ffotos') return;
  readDraft(); const files = [...(e.target.files || [])].slice(0, 4 - S.draft.fotos.length); if (!files.length) return;
  toast('Preparando fotos…'); let mal = 0;
  for (const f of files) { try { S.draft.fotos.push(await comp(f)); } catch (err) { mal++; } }
  redraw(); if (mal) toast(mal === files.length ? 'No pude abrir esa foto. Si es de iPhone (HEIC), probá con una captura de pantalla.' : 'Una de las fotos no se pudo abrir.');
});

document.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && e.target.id === 'mtxt') { e.preventDefault(); e.target.form.requestSubmit(); } if (e.key === 'Escape') closeOv(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.me) updUnread(); });
