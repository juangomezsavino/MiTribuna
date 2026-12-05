# MiTribuna

Tu historial de cancha: cargá cada partido al que fuiste (resultado, goleadores, fotos, reseña), seguí a tus amigos, comentá sus partidos y compará estadísticas.

## Cómo está armada

- **La app**: `index.html`, `app.js`, `datos.js`. Es una página web que se puede instalar en el celular.
- **La base de datos**: Supabase. Guarda las cuentas, perfiles, partidos, fotos, seguidores, me gusta y comentarios.
- **La conexión**: `config.js` tiene la dirección del proyecto de Supabase y su clave pública.

## Puesta en marcha (una sola vez)

1. En Supabase, abrí **SQL Editor → New query**, pegá todo el contenido de `supabase/schema.sql` y tocá **Run**.
2. En Supabase, en **Authentication → Sign In / Providers → Email**, desactivá **Confirm email** para que tus amigos puedan entrar sin esperar un mail.
3. Completá `config.js` con la **Project URL** y la clave **anon / publishable**.
4. Publicá la carpeta (por ejemplo con GitHub Pages).

## Instalarla en el celular

- **iPhone (Safari)**: abrí el link, tocá Compartir → "Agregar a inicio".
- **Android (Chrome)**: abrí el link, menú ⋮ → "Instalar app" o "Agregar a la pantalla principal".
