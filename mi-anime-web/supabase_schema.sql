-- Esquema de referencia y permisos RLS para Anime Nexo en Supabase
CREATE TABLE IF NOT EXISTS public.perfiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  rol text NOT NULL DEFAULT 'usuario' CHECK (rol IN ('usuario', 'admin')),
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.catalogo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo text NOT NULL,
  descripcion text DEFAULT '',
  imagen_url text DEFAULT '',
  banner_url text DEFAULT '',
  tipo text DEFAULT 'Anime',
  genero text DEFAULT '',
  anio integer,
  calificacion numeric(3,1) DEFAULT 8.0,
  en_portada boolean DEFAULT false,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.capitulos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  catalogo_id uuid NOT NULL REFERENCES public.catalogo(id) ON DELETE CASCADE,
  numero integer NOT NULL DEFAULT 1,
  titulo text NOT NULL,
  duracion text DEFAULT '',
  video_url text NOT NULL,
  created_at timestamptz DEFAULT now()
);

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public.catalogo, public.capitulos TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.catalogo, public.capitulos TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.perfiles TO authenticated;

ALTER TABLE public.perfiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalogo ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.capitulos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Lectura pública catalogo" ON public.catalogo FOR SELECT USING (true);
CREATE POLICY "Lectura pública capitulos" ON public.capitulos FOR SELECT USING (true);
CREATE POLICY "Leer propio perfil" ON public.perfiles FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Insertar propio perfil" ON public.perfiles FOR INSERT WITH CHECK (auth.uid() = id AND rol = 'usuario');
CREATE POLICY "Actualizar propio perfil sin cambiar rol" ON public.perfiles
  FOR UPDATE USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND rol = (SELECT p.rol FROM public.perfiles p WHERE p.id = auth.uid())
  );

CREATE POLICY "Admin gestiona catalogo" ON public.catalogo
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.perfiles WHERE id = auth.uid() AND rol = 'admin')
  );

CREATE POLICY "Admin gestiona capitulos" ON public.capitulos
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.perfiles WHERE id = auth.uid() AND rol = 'admin')
  );

-- Tablas limpias para Chat en Vivo, Moderación, Métricas de Anuncios y Pagos VIP
DROP TABLE IF EXISTS public.comunidad_mensajes CASCADE;

CREATE TABLE IF NOT EXISTS public.chat_mensajes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id text NOT NULL DEFAULT 'global',
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  autor_nombre text NOT NULL,
  es_vip boolean NOT NULL DEFAULT false,
  mensaje text NOT NULL CHECK (char_length(mensaje) BETWEEN 1 AND 300),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chat_mensajes_room_created
  ON public.chat_mensajes (room_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.chat_bloqueados (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  usuario_nombre text DEFAULT '',
  motivo text DEFAULT 'Spam',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.chat_mensajes REPLICA IDENTITY FULL;
ALTER TABLE public.chat_bloqueados REPLICA IDENTITY FULL;

GRANT SELECT, INSERT, DELETE ON public.chat_mensajes TO authenticated;
GRANT SELECT ON public.chat_mensajes TO anon;
GRANT SELECT, INSERT, DELETE ON public.chat_bloqueados TO authenticated;

ALTER TABLE public.chat_mensajes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_bloqueados ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lectura publica chat" ON public.chat_mensajes;
CREATE POLICY "Lectura publica chat"
  ON public.chat_mensajes FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Usuarios envian chat sin bloqueo" ON public.chat_mensajes;
CREATE POLICY "Usuarios envian chat sin bloqueo"
  ON public.chat_mensajes FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND NOT EXISTS (
      SELECT 1 FROM public.chat_bloqueados b WHERE b.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Propio o Admin elimina mensaje chat" ON public.chat_mensajes;
CREATE POLICY "Propio o Admin elimina mensaje chat"
  ON public.chat_mensajes FOR DELETE
  USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.perfiles p WHERE p.id = auth.uid() AND p.rol = 'admin'
    )
  );

DROP POLICY IF EXISTS "Lectura bloqueados propio o Admin" ON public.chat_bloqueados;
CREATE POLICY "Lectura bloqueados propio o Admin"
  ON public.chat_bloqueados FOR SELECT
  USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.perfiles p WHERE p.id = auth.uid() AND p.rol = 'admin'
    )
  );

DROP POLICY IF EXISTS "Admin gestiona bloqueados chat" ON public.chat_bloqueados;
CREATE POLICY "Admin gestiona bloqueados chat"
  ON public.chat_bloqueados FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.perfiles p WHERE p.id = auth.uid() AND p.rol = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.perfiles p WHERE p.id = auth.uid() AND p.rol = 'admin'
    )
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'chat_mensajes'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_mensajes;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'chat_bloqueados'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_bloqueados;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.episodio_reacciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  capitulo_id text NOT NULL,
  likes integer NOT NULL DEFAULT 0,
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.pagos_vip (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  usuario_email text NOT NULL,
  plan text NOT NULL,
  monto numeric(10,2) NOT NULL DEFAULT 3.00,
  metodo text NOT NULL DEFAULT 'Yape',
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.metricas_anuncios (
  id integer PRIMARY KEY DEFAULT 1,
  impresiones bigint NOT NULL DEFAULT 0,
  updated_at timestamptz DEFAULT now()
);

-- Control de sesión única en perfiles
ALTER TABLE public.perfiles ADD COLUMN IF NOT EXISTS active_session_id text;

-- Buzón unificado de pedidos, reportes y mejoras
CREATE TABLE IF NOT EXISTS public.buzon_usuarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  usuario_email text DEFAULT '',
  categoria text NOT NULL DEFAULT 'Pedir Anime o Película',
  titulo text NOT NULL,
  episodio text DEFAULT '',
  nota text DEFAULT '',
  imagen_url text DEFAULT '',
  estado text NOT NULL DEFAULT 'Pendiente' CHECK (estado IN ('Pendiente', 'En proceso', 'Completado')),
  created_at timestamptz DEFAULT now()
);

ALTER TABLE public.buzon_usuarios ADD COLUMN IF NOT EXISTS imagen_url text DEFAULT '';

INSERT INTO storage.buckets (id, name, public)
VALUES ('reportes', 'reportes', true)
ON CONFLICT (id) DO NOTHING;

-- Configuración privada exclusiva para Administradores (API Tokens, etc.)
CREATE TABLE IF NOT EXISTS public.admin_privado (
  clave text PRIMARY KEY,
  valor text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_privado TO authenticated;
ALTER TABLE public.admin_privado ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Solo Admin gestiona secretos" ON public.admin_privado;
CREATE POLICY "Solo Admin gestiona secretos"
  ON public.admin_privado FOR ALL
  USING (
    EXISTS (SELECT 1 FROM public.perfiles p WHERE p.id = auth.uid() AND p.rol = 'admin')
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.perfiles p WHERE p.id = auth.uid() AND p.rol = 'admin')
  );

INSERT INTO public.admin_privado (clave, valor)
VALUES ('adsterra_api_token', '90abea12fb514f900f12fd68422ca6ad')
ON CONFLICT (clave) DO NOTHING;

-- Configuración Global de KronoAnime (lectura pública, escritura solo Admin)
CREATE TABLE IF NOT EXISTS public.configuracion_app (
  id integer PRIMARY KEY DEFAULT 1,
  banner_activo boolean NOT NULL DEFAULT false,
  banner_texto text NOT NULL DEFAULT '¡Bienvenido a KronoAnime! Nuevos episodios en HD.',
  precio_vip text NOT NULL DEFAULT 'S/ 3.00',
  precio_vip_4m text NOT NULL DEFAULT 'S/ 10.00',
  whatsapp_numero text NOT NULL DEFAULT '51900000000',
  yape_numero text NOT NULL DEFAULT '',
  yape_qr_url text NOT NULL DEFAULT './yape-qr.png',
  cpm_anuncios text NOT NULL DEFAULT '4.50',
  ad_banner_script text NOT NULL DEFAULT '',
  ad_interstitial_script text NOT NULL DEFAULT '',
  ad_preroll_enabled boolean NOT NULL DEFAULT false,
  ad_preroll_url text NOT NULL DEFAULT '',
  ad_midroll_enabled boolean NOT NULL DEFAULT false,
  ad_midroll_url text NOT NULL DEFAULT '',
  ad_midroll_percent text NOT NULL DEFAULT '50',
  ad_postroll_enabled boolean NOT NULL DEFAULT false,
  ad_postroll_url text NOT NULL DEFAULT '',
  modo_mantenimiento boolean NOT NULL DEFAULT false,
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.configuracion_app (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

GRANT SELECT ON public.configuracion_app TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.configuracion_app TO authenticated;

ALTER TABLE public.configuracion_app ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lectura publica configuracion_app" ON public.configuracion_app;
CREATE POLICY "Lectura publica configuracion_app"
  ON public.configuracion_app FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Admin gestiona configuracion_app" ON public.configuracion_app;
CREATE POLICY "Admin gestiona configuracion_app"
  ON public.configuracion_app FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.perfiles p WHERE p.id = auth.uid() AND p.rol = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.perfiles p WHERE p.id = auth.uid() AND p.rol = 'admin'
    )
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'configuracion_app'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.configuracion_app;
  END IF;
END $$;
