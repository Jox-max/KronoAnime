import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  Database,
  DollarSign,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Film,
  Flag,
  Inbox,
  Layers,
  ListVideo,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { REWARDED_AD_ID } from '../lib/admobService';
import {
  fetchAdImpressionsCount,
  getLocalAdStats,
  getLocalDailyAdStats,
} from '../lib/adManager';
import {
  deleteSupportTicket,
  fetchSupportTickets,
  TICKET_CATEGORIES,
  updateSupportTicketStatus,
} from '../lib/supportInbox';
import {
  buildCompactCatalogContext,
  extractEdgeFunctionErrorDetails,
  formatFriendlyAiError,
  isPlaceholderImageUrl,
  parseAiResponsePayload,
  validateAiRequestSize,
  validateAndNormalizeCatalogPayload,
  verifyImageUrlLoads,
} from '../lib/adminAiUtils';
import {
  normalizeCatalogItem,
  parseVideoSource,
  safeCacheChapters,
  sortChapters,
} from '../lib/videoUtils';

const EMPTY_TITLE_FORM = {
  titulo: '',
  descripcion: '',
  imagen_url: '',
  banner_url: '',
  tipo: 'Anime',
  genero: '',
  anio: new Date().getFullYear().toString(),
  calificacion: '8.5',
  en_portada: false,
  es_vip: false,
};

const EMPTY_CHAPTER_FORM = {
  numero: '1',
  titulo: '',
  temporada: 'Temporada 1',
  duracion: '24 min',
  video_url: '',
  es_vip: false,
};

const ADMIN_EXT_CONFIG_KEY = 'kronoanime_admin_ext_config_v1';

const DEFAULT_APP_CONFIG = {
  banner_activo: false,
  banner_texto: '¡Bienvenido a KronoAnime! Nuevos episodios en HD.',
  precio_vip: 'S/ 3.00',
  precio_vip_4m: 'S/ 10.00',
  whatsapp_numero: '51900000000',
  yape_numero: '',
  yape_qr_url: './yape-qr.png',
  cpm_anuncios: '4.50',
  ad_banner_script: '',
  ad_interstitial_script: '',
  ad_preroll_enabled: false,
  ad_preroll_url: '',
  ad_midroll_enabled: false,
  ad_midroll_url: '',
  ad_midroll_percent: '50',
  ad_postroll_enabled: false,
  ad_postroll_url: '',
  modo_mantenimiento: false,
};

const CONFIGURACION_APP_SQL = `-- Tabla de configuración global para KronoAnime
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

-- Asegura columnas extendidas si la tabla ya existía con esquema básico
ALTER TABLE public.configuracion_app
  ADD COLUMN IF NOT EXISTS precio_vip_4m text NOT NULL DEFAULT 'S/ 10.00',
  ADD COLUMN IF NOT EXISTS yape_numero text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS yape_qr_url text NOT NULL DEFAULT './yape-qr.png',
  ADD COLUMN IF NOT EXISTS cpm_anuncios text NOT NULL DEFAULT '4.50',
  ADD COLUMN IF NOT EXISTS ad_banner_script text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS ad_interstitial_script text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS ad_preroll_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS ad_preroll_url text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS ad_midroll_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS ad_midroll_url text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS ad_midroll_percent text NOT NULL DEFAULT '50',
  ADD COLUMN IF NOT EXISTS ad_postroll_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS ad_postroll_url text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS actualizado_en timestamptz NOT NULL DEFAULT now();

-- Fila inicial por defecto
INSERT INTO public.configuracion_app (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- Permisos base y seguridad RLS (lectura pública, escritura solo Admin)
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
  );`;

function loadExtConfigFallback() {
  try {
    const raw = localStorage.getItem(ADMIN_EXT_CONFIG_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function buildAppConfigState(data, ext = {}) {
  if (!data) {
    return {
      ...DEFAULT_APP_CONFIG,
      precio_vip_4m: ext.precio_vip_4m || DEFAULT_APP_CONFIG.precio_vip_4m,
      yape_numero: ext.yape_numero || DEFAULT_APP_CONFIG.yape_numero,
      yape_qr_url: ext.yape_qr_url || DEFAULT_APP_CONFIG.yape_qr_url,
      cpm_anuncios: String(ext.cpm_anuncios ?? DEFAULT_APP_CONFIG.cpm_anuncios),
      ad_banner_script: ext.ad_banner_script || DEFAULT_APP_CONFIG.ad_banner_script,
      ad_interstitial_script:
        ext.ad_interstitial_script || DEFAULT_APP_CONFIG.ad_interstitial_script,
      ad_preroll_enabled: Boolean(
        ext.ad_preroll_enabled ?? DEFAULT_APP_CONFIG.ad_preroll_enabled
      ),
      ad_preroll_url: ext.ad_preroll_url || DEFAULT_APP_CONFIG.ad_preroll_url,
      ad_midroll_enabled: Boolean(
        ext.ad_midroll_enabled ?? DEFAULT_APP_CONFIG.ad_midroll_enabled
      ),
      ad_midroll_url: ext.ad_midroll_url || DEFAULT_APP_CONFIG.ad_midroll_url,
      ad_midroll_percent: String(
        ext.ad_midroll_percent ?? DEFAULT_APP_CONFIG.ad_midroll_percent
      ),
      ad_postroll_enabled: Boolean(
        ext.ad_postroll_enabled ?? DEFAULT_APP_CONFIG.ad_postroll_enabled
      ),
      ad_postroll_url: ext.ad_postroll_url || DEFAULT_APP_CONFIG.ad_postroll_url,
    };
  }

  return {
    banner_activo: Boolean(data.banner_activo),
    banner_texto: data.banner_texto ?? '',
    precio_vip: data.precio_vip || DEFAULT_APP_CONFIG.precio_vip,
    precio_vip_4m:
      data.precio_vip_4m || ext.precio_vip_4m || DEFAULT_APP_CONFIG.precio_vip_4m,
    whatsapp_numero: data.whatsapp_numero ?? '',
    yape_numero: data.yape_numero || ext.yape_numero || '',
    yape_qr_url:
      data.yape_qr_url || ext.yape_qr_url || DEFAULT_APP_CONFIG.yape_qr_url,
    cpm_anuncios: String(
      data.cpm_anuncios ?? ext.cpm_anuncios ?? DEFAULT_APP_CONFIG.cpm_anuncios
    ),
    ad_banner_script: data.ad_banner_script || ext.ad_banner_script || '',
    ad_interstitial_script:
      data.ad_interstitial_script || ext.ad_interstitial_script || '',
    ad_preroll_enabled: Boolean(
      data.ad_preroll_enabled ?? ext.ad_preroll_enabled
    ),
    ad_preroll_url: data.ad_preroll_url || ext.ad_preroll_url || '',
    ad_midroll_enabled: Boolean(
      data.ad_midroll_enabled ?? ext.ad_midroll_enabled
    ),
    ad_midroll_url: data.ad_midroll_url || ext.ad_midroll_url || '',
    ad_midroll_percent: String(
      data.ad_midroll_percent ??
        ext.ad_midroll_percent ??
        DEFAULT_APP_CONFIG.ad_midroll_percent
    ),
    ad_postroll_enabled: Boolean(
      data.ad_postroll_enabled ?? ext.ad_postroll_enabled
    ),
    ad_postroll_url: data.ad_postroll_url || ext.ad_postroll_url || '',
    modo_mantenimiento: Boolean(data.modo_mantenimiento),
  };
}

function classifyConfigError(err, action = 'read') {
  if (!err) return null;
  const code = String(err.code || '').toUpperCase();
  const status = Number(err.status || err.statusCode || 0);
  const rawMessage = String(err.message || err.details || err.hint || '').trim();
  const msgLower = rawMessage.toLowerCase();

  if (code === 'PGRST116') {
    return {
      kind: 'empty',
      title: 'Sin configuración guardada en Supabase',
      message:
        'La tabla configuracion_app aún no tiene un registro (id = 1). Se cargaron valores por defecto listos para guardar.',
      needsSql: false,
    };
  }

  if (
    code === '42P01' ||
    code === 'PGRST205' ||
    msgLower.includes('could not find the table') ||
    (msgLower.includes('relation') && msgLower.includes('does not exist'))
  ) {
    return {
      kind: 'missing_table',
      title: 'Tabla configuracion_app no encontrada',
      message:
        'La tabla public.configuracion_app todavía no existe en tu proyecto de Supabase. Se cargaron valores por defecto; ejecuta el SQL de abajo en el SQL Editor de Supabase y luego guarda.',
      needsSql: true,
    };
  }

  if (
    code === '42501' ||
    status === 401 ||
    status === 403 ||
    msgLower.includes('row-level security') ||
    msgLower.includes('permission denied') ||
    msgLower.includes('insufficient_privilege') ||
    msgLower.includes('rls')
  ) {
    return {
      kind: 'rls',
      title:
        action === 'write'
          ? 'Permiso denegado al guardar (RLS)'
          : 'Permiso denegado al leer configuración (RLS)',
      message:
        'Supabase bloqueó la operación por políticas RLS o falta de permisos en public.configuracion_app. Verifica que tu usuario tenga rol = "admin" en perfiles y aplica las políticas SQL recomendadas.',
      needsSql: true,
    };
  }

  if (
    err.name === 'AbortError' ||
    msgLower.includes('timeout') ||
    msgLower.includes('tiempo de espera') ||
    msgLower.includes('failed to fetch') ||
    msgLower.includes('network') ||
    msgLower.includes('load failed')
  ) {
    return {
      kind: 'network',
      title: 'Error de conexión con Supabase',
      message:
        'No se pudo completar la conexión con Supabase (red lenta o sin respuesta). Se muestran los valores por defecto; puedes reintentar cuando tengas conexión.',
      needsSql: false,
    };
  }

  return {
    kind: 'unknown',
    title:
      action === 'write'
        ? 'No se pudo guardar la configuración'
        : 'No se pudo leer la configuración',
    message: rawMessage || 'Ocurrió un error inesperado al consultar configuracion_app.',
    needsSql: false,
  };
}

function isMissingColumnError(err, columnName) {
  if (!err) return false;
  const msg = String(err.message || '').toLowerCase();
  const code = String(err.code || '');
  const matchesCode = code === '42703' || code === 'PGRST204';
  if (!columnName) return matchesCode || msg.includes('does not exist') || msg.includes('schema cache');
  return matchesCode && msg.includes(columnName.toLowerCase());
}

function isValidHttpUrl(value) {
  if (!value) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function getNextChapterNumber(list, targetSeason) {
  const seasonClean = String(targetSeason || 'Temporada 1').trim().toLowerCase();
  const inSeason = (list || []).filter(
    (c) => String(c.temporada || 'Temporada 1').trim().toLowerCase() === seasonClean
  );
  const pool = inSeason.length > 0 ? inSeason : list || [];
  const maxNum = pool.reduce((max, c) => {
    const n = Number.parseInt(c.numero, 10);
    return Number.isFinite(n) && n > max ? n : max;
  }, 0);
  return maxNum + 1;
}

function parsePriceAmount(priceText) {
  const match = String(priceText || '').match(/\d+(?:[.,]\d+)?/);
  if (!match) return 3;
  const val = Number(match[0].replace(',', '.'));
  return Number.isFinite(val) && val > 0 ? val : 3;
}

export default function AdminPanel({
  isAdmin = false,
  catalog = [],
  onRefreshCatalog,
  onCatalogChange,
  onAppConfigChange,
}) {
  const [section, setSection] = useState('ia');

  // Estado local sincronizado del catálogo para reflejar cambios en vivo sin recargar
  const [localCatalog, setLocalCatalog] = useState(() =>
    (catalog || []).map(normalizeCatalogItem)
  );

  // Estado del Asistente IA Admin + Modelo activo dinámico
  const [activeModel, setActiveModel] = useState('Groq AI (Auto)');
  const [aiInput, setAiInput] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMsgs, setAiMsgs] = useState([
    {
      role: 'assistant',
      text: 'Hola Admin. Pídeme crear o editar animes, capítulos o cambiar ajustes de KronoAnime en vivo.',
    },
  ]);
  const aiChatEndRef = useRef(null);

  // Estado Pestaña Catálogo
  const [titleForm, setTitleForm] = useState(EMPTY_TITLE_FORM);
  const [editingId, setEditingId] = useState(null);
  const [savingTitle, setSavingTitle] = useState(false);
  const [featuringId, setFeaturingId] = useState(null);
  const [deletingTitleId, setDeletingTitleId] = useState(null);
  const [confirmDeleteTitleId, setConfirmDeleteTitleId] = useState(null);

  // Estado Pestaña Capítulos
  const [selectedCatalogId, setSelectedCatalogId] = useState('');
  const [chapters, setChapters] = useState([]);
  const [loadingChapters, setLoadingChapters] = useState(false);
  const [chapterForm, setChapterForm] = useState(EMPTY_CHAPTER_FORM);
  const [editingChapterId, setEditingChapterId] = useState(null);
  const [savingChapter, setSavingChapter] = useState(false);
  const [deletingChapterId, setDeletingChapterId] = useState(null);
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkUrls, setBulkUrls] = useState('');
  const [bulkStartNum, setBulkStartNum] = useState('1');
  const [bulkSeason, setBulkSeason] = useState('Temporada 1');

  // Estado Pestaña Usuarios & Métricas Ads
  const [profiles, setProfiles] = useState([]);
  const [loadingProfiles, setLoadingProfiles] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [adImpressions, setAdImpressions] = useState(0);

  // Estado Pestaña Ajustes App
  const [appConfig, setAppConfig] = useState(() =>
    buildAppConfigState(null, loadExtConfigFallback())
  );
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [showSensitiveConfig, setShowSensitiveConfig] = useState(false);
  const [configStatus, setConfigStatus] = useState(null);
  const [showConfigSql, setShowConfigSql] = useState(false);
  const [copiedConfigSql, setCopiedConfigSql] = useState(false);
  const onAppConfigChangeRef = useRef(onAppConfigChange);

  useEffect(() => {
    onAppConfigChangeRef.current = onAppConfigChange;
  }, [onAppConfigChange]);

  // Estado Pestaña Reportes y Buzón de Usuarios
  const [reports, setReports] = useState([]);
  const [loadingReports, setLoadingReports] = useState(false);
  const [resolvingReportId, setResolvingReportId] = useState(null);
  const [buzonTickets, setBuzonTickets] = useState([]);
  const [loadingBuzon, setLoadingBuzon] = useState(false);
  const [buzonFilter, setBuzonFilter] = useState('Todos');
  const [adminCatalogQuery, setAdminCatalogQuery] = useState('');
  const [adminCatalogFilter, setAdminCatalogFilter] = useState('Todos');
  const [lightboxImage, setLightboxImage] = useState('');

  const [feedback, setFeedback] = useState({ type: '', text: '' });

  useEffect(() => {
    setLocalCatalog((catalog || []).map(normalizeCatalogItem));
  }, [catalog]);

  useEffect(() => {
    if (localCatalog.length === 0) {
      if (selectedCatalogId) setSelectedCatalogId('');
      return;
    }
    const stillExists = localCatalog.some(
      (item) => String(item.id) === String(selectedCatalogId)
    );
    if (!selectedCatalogId || !stillExists) {
      setSelectedCatalogId(String(localCatalog[0].id));
    }
  }, [localCatalog, selectedCatalogId]);

  useEffect(() => {
    if (section === 'ia') {
      aiChatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [aiMsgs, section]);

  function handleExportCatalogBackup() {
    try {
      const payload = JSON.stringify(localCatalog, null, 2);
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `kronoanime_catalogo_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showNotice('success', `Respaldo JSON descargado (${localCatalog.length} títulos).`);
    } catch {
      showNotice('error', 'No se pudo exportar el respaldo JSON.');
    }
  }

  function showNotice(type, text) {
    setFeedback({ type, text });
  }

  function commitCatalogState(nextList) {
    const normalized = (nextList || []).map(normalizeCatalogItem);
    setLocalCatalog(normalized);
    onCatalogChange?.(normalized);
  }

  const loadChapters = useCallback(async (catalogoId) => {
    if (!catalogoId) {
      setChapters([]);
      return;
    }
    setLoadingChapters(true);
    try {
      let result = await supabase
        .from('capitulos')
        .select('*')
        .eq('catalogo_id', catalogoId)
        .order('temporada', { ascending: true })
        .order('numero', { ascending: true });

      if (result.error && isMissingColumnError(result.error)) {
        result = await supabase
          .from('capitulos')
          .select('*')
          .eq('catalogo_id', catalogoId)
          .order('numero', { ascending: true });
      }

      if (result.error && isMissingColumnError(result.error)) {
        result = await supabase
          .from('capitulos')
          .select('*')
          .eq('catalogo_id', catalogoId);
      }

      if (result.error) {
        showNotice('error', `Error al cargar capítulos: ${result.error.message}`);
        setChapters([]);
        return;
      }

      const sorted = sortChapters(result.data || []);
      setChapters(sorted);
      safeCacheChapters(catalogoId, sorted);

      setChapterForm((prev) => {
        const nextNum = getNextChapterNumber(sorted, prev.temporada);
        return { ...prev, numero: String(nextNum) };
      });
      setBulkStartNum((prevStart) => {
        const nextNum = getNextChapterNumber(sorted, bulkSeason);
        return String(nextNum || prevStart || 1);
      });
    } catch (err) {
      showNotice('error', err?.message || 'No se pudieron cargar los capítulos.');
      setChapters([]);
    } finally {
      setLoadingChapters(false);
    }
  }, [bulkSeason]);

  const loadProfiles = useCallback(async () => {
    setLoadingProfiles(true);
    try {
      let result = await supabase
        .from('perfiles')
        .select('*')
        .order('creado_en', { ascending: false });

      if (result.error && isMissingColumnError(result.error)) {
        result = await supabase
          .from('perfiles')
          .select('*')
          .order('created_at', { ascending: false });
      }

      if (result.error && isMissingColumnError(result.error)) {
        result = await supabase.from('perfiles').select('*');
      }

      if (result.error) {
        showNotice('error', `Error al cargar usuarios: ${result.error.message}`);
        setProfiles([]);
      } else {
        setProfiles(result.data || []);
      }
    } catch (err) {
      showNotice('error', err?.message || 'Error al cargar usuarios.');
      setProfiles([]);
    } finally {
      setLoadingProfiles(false);
    }
  }, []);

  const loadAppConfig = useCallback(async () => {
    setLoadingConfig(true);
    const ext = loadExtConfigFallback();
    const controller =
      typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timeoutId = null;

    try {
      const timeoutPromise = new Promise((_, reject) => {
        timeoutId = setTimeout(() => {
          if (controller) controller.abort();
          reject(
            new Error(
              'Tiempo de espera agotado al consultar configuracion_app en Supabase.'
            )
          );
        }, 10000);
      });

      let query = supabase
        .from('configuracion_app')
        .select('*')
        .eq('id', 1);

      if (controller && typeof query.abortSignal === 'function') {
        query = query.abortSignal(controller.signal);
      }

      const { data, error } = await Promise.race([
        query.maybeSingle(),
        timeoutPromise,
      ]);

      if (error) {
        const fallbackConfig = buildAppConfigState(null, ext);
        setAppConfig(fallbackConfig);

        const classified = classifyConfigError(error, 'read');
        setConfigStatus(classified);
        if (classified?.needsSql) {
          setShowConfigSql(true);
        }
        if (classified?.kind !== 'empty') {
          showNotice('error', classified?.message || `No se pudo leer configuracion_app: ${error.message}`);
        }
      } else if (!data) {
        const fallbackConfig = buildAppConfigState(null, ext);
        setAppConfig(fallbackConfig);
        setConfigStatus({
          kind: 'empty',
          title: 'Sin fila de configuración en Supabase',
          message:
            'No se encontró el registro id = 1 en configuracion_app. Se cargaron valores por defecto; pulsa "Guardar configuración" para crearlo con upsert.',
          needsSql: false,
        });
      } else {
        const normalizedConfig = buildAppConfigState(data, ext);
        setAppConfig(normalizedConfig);
        setConfigStatus(null);
        onAppConfigChangeRef.current?.({ ...data, ...normalizedConfig });
      }
    } catch (err) {
      const fallbackConfig = buildAppConfigState(null, ext);
      setAppConfig(fallbackConfig);
      const classified = classifyConfigError(err, 'read');
      setConfigStatus(classified);
      if (classified?.needsSql) {
        setShowConfigSql(true);
      }
      showNotice(
        'error',
        classified?.message || err?.message || 'No se pudo leer configuracion_app.'
      );
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      setLoadingConfig(false);
    }
  }, []);

  const loadMonetizationMetrics = useCallback(async () => {
    try {
      const impCount = await fetchAdImpressionsCount();
      setAdImpressions(Number(impCount) || 0);
    } catch {}
  }, []);

  const loadReports = useCallback(async () => {
    setLoadingReports(true);
    try {
      let result = await supabase
        .from('reportes_capitulos')
        .select('*')
        .order('creado_en', { ascending: false });

      if (result.error && isMissingColumnError(result.error)) {
        result = await supabase
          .from('reportes_capitulos')
          .select('*')
          .order('created_at', { ascending: false });
      }

      if (result.error && isMissingColumnError(result.error)) {
        result = await supabase.from('reportes_capitulos').select('*');
      }

      if (result.error) {
        showNotice('error', `Error al cargar reportes: ${result.error.message}`);
        setReports([]);
      } else {
        setReports(result.data || []);
      }
    } catch (err) {
      showNotice('error', err?.message || 'Error al cargar reportes.');
      setReports([]);
    } finally {
      setLoadingReports(false);
    }
  }, []);

  const loadBuzon = useCallback(async () => {
    setLoadingBuzon(true);
    try {
      const list = await fetchSupportTickets();
      setBuzonTickets(Array.isArray(list) ? list : []);
    } catch {
      setBuzonTickets([]);
    } finally {
      setLoadingBuzon(false);
    }
  }, []);

  useEffect(() => {
    if (section !== 'config') {
      setShowSensitiveConfig(false);
    }
    if (isAdmin !== true) return;
    loadProfiles();
    loadAppConfig();
    loadMonetizationMetrics();
    loadBuzon();
  }, [isAdmin]);

  useEffect(() => {
    if (section !== 'config') {
      setShowSensitiveConfig(false);
    }
    if (isAdmin !== true) return;
    if (section === 'capitulos' && selectedCatalogId) {
      loadChapters(selectedCatalogId);
    }
    if (section === 'usuarios') {
      loadProfiles();
      loadMonetizationMetrics();
    }
    if (section === 'config') {
      loadAppConfig();
    }
    if (section === 'reportes') {
      loadReports();
    }
    if (section === 'buzon') {
      loadBuzon();
    }
  }, [isAdmin, section, selectedCatalogId, loadChapters, loadProfiles, loadAppConfig, loadMonetizationMetrics, loadReports, loadBuzon]);

  async function unsetFeaturedInDb(excludeId = null) {
    let query = supabase.from('catalogo').update({ en_portada: false }).eq('en_portada', true);
    if (excludeId) {
      query = query.neq('id', excludeId);
    }
    const { error } = await query;
    if (error) {
      throw new Error(`No se pudo quitar la portada anterior: ${error.message}`);
    }
  }

  /**
   * Executes unapplied JSON actions recovered client-side (e.g. from raw markdown JSON)
   * with full catalog field validation.
   */
  async function executeRecoveredAiActions(parsedPayload) {
    const candidateActions = [];
    if (Array.isArray(parsedPayload?.actions)) {
      candidateActions.push(...parsedPayload.actions);
    }
    const extraCatalogItems =
      parsedPayload?.catalogo || parsedPayload?.items || parsedPayload?.titles;
    if (Array.isArray(extraCatalogItems)) {
      extraCatalogItems.forEach((item) => {
        candidateActions.push({ type: 'upsert_title', data: item });
      });
    }

    const pendingActions = candidateActions.filter(
      (act) => act && typeof act === 'object' && act.executed !== true
    );
    if (pendingActions.length === 0) {
      return { appliedCount: 0, warnings: [] };
    }

    let appliedCount = 0;
    const warnings = [];
    let workingCatalog = [...localCatalog];

    for (const action of pendingActions) {
      const kind = String(action.type || action.action || '').toLowerCase();
      const rawData = action.data || action.payload || action;

      if (
        kind === 'create_title' ||
        kind === 'add_title' ||
        kind === 'insert_title' ||
        kind === 'upsert_title' ||
        kind === 'create' ||
        (!kind && (rawData.titulo || rawData.title))
      ) {
        const validation = validateAndNormalizeCatalogPayload(rawData, {
          requireTitle: true,
          requireValidCover: true,
          requireCompleteMeta: true,
        });
        warnings.push(...validation.warnings);
        if (!validation.valid) {
          warnings.push(validation.error);
          continue;
        }

        const imageLoads = await verifyImageUrlLoads(validation.data.imagen_url);
        if (!imageLoads) {
          warnings.push('No encontré la portada oficial, sube una imagen válida');
          continue;
        }

        const payload = validation.data;
        const existingMatch = workingCatalog.find(
          (c) =>
            (rawData.id && String(c.id) === String(rawData.id)) ||
            c.titulo.trim().toLowerCase() === payload.titulo.toLowerCase()
        );

        if (payload.en_portada) {
          await unsetFeaturedInDb(existingMatch?.id || null);
          workingCatalog = workingCatalog.map((c) => ({ ...c, en_portada: false }));
        }

        if (existingMatch && (kind === 'upsert_title' || kind === 'update_title' || rawData.id)) {
          const { data: updated, error } = await supabase
            .from('catalogo')
            .update(payload)
            .eq('id', existingMatch.id)
            .select()
            .single();
          if (error) {
            warnings.push(`Error actualizando "${payload.titulo}": ${error.message}`);
            continue;
          }
          const norm = normalizeCatalogItem(updated);
          workingCatalog = workingCatalog.map((c) =>
            String(c.id) === String(norm.id) ? norm : c
          );
          appliedCount += 1;
        } else {
          const { data: inserted, error } = await supabase
            .from('catalogo')
            .insert(payload)
            .select()
            .single();
          if (error) {
            warnings.push(`Error creando "${payload.titulo}": ${error.message}`);
            continue;
          }
          const norm = normalizeCatalogItem(inserted);
          workingCatalog = [norm, ...workingCatalog];
          appliedCount += 1;
        }
      } else if (kind === 'update_title' || kind === 'edit_title') {
        const targetId = action.id || rawData.id;
        const targetTitle = String(rawData.titulo || rawData.title || '').trim();
        const existing = workingCatalog.find(
          (c) =>
            (targetId && String(c.id) === String(targetId)) ||
            (targetTitle && c.titulo.toLowerCase() === targetTitle.toLowerCase())
        );
        if (!existing) {
          warnings.push(`No se encontró título a actualizar (${targetTitle || targetId}).`);
          continue;
        }

        const validation = validateAndNormalizeCatalogPayload(
          { ...existing, ...rawData, titulo: rawData.titulo || rawData.title || existing.titulo },
          { requireTitle: true }
        );
        warnings.push(...validation.warnings);
        if (!validation.valid) {
          warnings.push(validation.error);
          continue;
        }
        if (
          (rawData.imagen_url || rawData.portada_url || rawData.poster_url || rawData.image_url) &&
          (!validation.data.imagen_url || !(await verifyImageUrlLoads(validation.data.imagen_url)))
        ) {
          warnings.push('No encontré la portada oficial, sube una imagen válida');
          continue;
        }

        if (validation.data.en_portada) {
          await unsetFeaturedInDb(existing.id);
          workingCatalog = workingCatalog.map((c) => ({ ...c, en_portada: false }));
        }

        const { data: updated, error } = await supabase
          .from('catalogo')
          .update(validation.data)
          .eq('id', existing.id)
          .select()
          .single();
        if (error) {
          warnings.push(`Error editando "${existing.titulo}": ${error.message}`);
          continue;
        }
        const norm = normalizeCatalogItem(updated);
        workingCatalog = workingCatalog.map((c) =>
          String(c.id) === String(norm.id) ? norm : c
        );
        appliedCount += 1;
      } else if (kind === 'delete_title') {
        const targetId = action.id || rawData.id;
        if (!targetId) continue;
        await supabase.from('capitulos').delete().eq('catalogo_id', targetId);
        const { data: deleted, error } = await supabase
          .from('catalogo')
          .delete()
          .eq('id', targetId)
          .select('id');
        if (error || !deleted?.length) {
          warnings.push(`No se pudo eliminar título ${targetId}.`);
          continue;
        }
        workingCatalog = workingCatalog.filter((c) => String(c.id) !== String(targetId));
        appliedCount += 1;
      } else if (kind === 'add_chapters' || kind === 'add_chapter') {
        const targetCatalogId = action.catalogo_id || rawData.catalogo_id || selectedCatalogId;
        const rawList = Array.isArray(action.chapters || rawData.chapters)
          ? action.chapters || rawData.chapters
          : [rawData];
        if (!targetCatalogId || rawList.length === 0) continue;

        const validRows = rawList
          .filter((ch) => ch && isValidHttpUrl(String(ch.video_url || '').trim()) && String(ch.video_url || '').trim())
          .map((ch, idx) => {
            const epNum = Math.max(1, Number.parseInt(ch.numero, 10) || idx + 1);
            return {
              catalogo_id: targetCatalogId,
              temporada: String(ch.temporada || 'Temporada 1').trim() || 'Temporada 1',
              numero: epNum,
              titulo: String(ch.titulo || `Episodio ${epNum}`).trim(),
              duracion: String(ch.duracion || '24 min').trim(),
              video_url: String(ch.video_url).trim(),
              es_vip: Boolean(ch.es_vip),
            };
          });

        if (validRows.length > 0) {
          const { error } = await supabase.from('capitulos').insert(validRows).select('id');
          if (error) {
            warnings.push(`Error agregando capítulos: ${error.message}`);
          } else {
            appliedCount += validRows.length;
          }
        }
      }
    }

    if (appliedCount > 0) {
      commitCatalogState(workingCatalog);
    }
    return { appliedCount, warnings };
  }

  async function sendAi(e) {
    e.preventDefault();
    const text = aiInput.trim();
    if (!text || aiBusy) return;

    const compactCatalog = buildCompactCatalogContext(localCatalog);
    const sizeCheck = validateAiRequestSize(text, compactCatalog);
    if (!sizeCheck.ok) {
      setAiMsgs((prev) => [
        ...prev,
        { role: 'user', text },
        { role: 'assistant', text: sizeCheck.message },
      ]);
      setAiInput('');
      return;
    }

    setAiInput('');
    setAiMsgs((prev) => [...prev, { role: 'user', text }]);
    setAiBusy(true);
    const prevCatalogIds = new Set(localCatalog.map((c) => String(c.id)));

    try {
      const { data, error } = await supabase.functions.invoke('admin-ai', {
        body: {
          prompt: text,
          catalog: compactCatalog,
          strictValidation: true,
        },
      });

      if (error) {
        const details = await extractEdgeFunctionErrorDetails(error);
        if (details.parsedBody && !details.parsedBody.error) {
          // Edge function returned non-2xx but included recoverable JSON
          const { appliedCount, warnings } = await executeRecoveredAiActions(details.parsedBody);
          const replyText =
            details.parsedBody.reply ||
            (appliedCount > 0
              ? `Se recuperaron y aplicaron ${appliedCount} cambios desde la respuesta de la IA.`
              : details.friendlyMessage);
          const warnSuffix = warnings.length > 0 ? `\n\nNotas: ${warnings.join(' · ')}` : '';
          setAiMsgs((prev) => [...prev, { role: 'assistant', text: `${replyText}${warnSuffix}` }]);
          if (appliedCount > 0) {
            await onRefreshCatalog?.({ silent: true });
          }
          return;
        }
        throw new Error(details.friendlyMessage);
      }

      if (data?.error) {
        throw new Error(formatFriendlyAiError(data.error));
      }

      const parsedInfo = parseAiResponsePayload(data);
      const payload = parsedInfo.parsed || data || {};

      if (payload?.provider) {
        setActiveModel(payload.provider);
      }

      let extraNotes = [];
      let shouldRefresh = Array.isArray(payload?.actions) && payload.actions.length > 0;
      let rejectedNoCover = false;

      // If client extracted/repaired raw JSON from markdown or truncated text, validate & apply pending actions
      if (parsedInfo.extractedFromText) {
        const { appliedCount, warnings } = await executeRecoveredAiActions(payload);
        if (appliedCount > 0) {
          shouldRefresh = true;
          extraNotes.push(`Se validaron y aplicaron ${appliedCount} acciones en la base de datos.`);
        }
        if (warnings.length > 0) {
          if (warnings.some((w) => w.includes('No encontré la portada oficial'))) {
            rejectedNoCover = true;
          }
          extraNotes.push(...warnings);
        }
      } else {
        // Verificar si el servidor insertó títulos nuevos sin portada oficial válida o con placeholder
        try {
          const { data: freshRows } = await supabase.from('catalogo').select('*');
          if (Array.isArray(freshRows)) {
            const newlyCreated = freshRows.filter((r) => !prevCatalogIds.has(String(r.id)));
            for (const row of newlyCreated) {
              const poster = String(row.imagen_url || row.portada_url || '').trim();
              const isBad =
                !poster ||
                isPlaceholderImageUrl(poster) ||
                !(await verifyImageUrlLoads(poster));
              if (isBad) {
                await supabase.from('capitulos').delete().eq('catalogo_id', row.id);
                await supabase.from('catalogo').delete().eq('id', row.id);
                rejectedNoCover = true;
                shouldRefresh = true;
              }
            }
          }
        } catch {
          // Ignorar errores de verificación secundaria
        }
      }

      if (parsedInfo.repaired) {
        extraNotes.push(
          'La respuesta fue muy larga y se recuperó automáticamente el JSON válido antes del corte.'
        );
      }

      let displayReply = payload?.reply;
      if (rejectedNoCover) {
        displayReply = 'No encontré la portada oficial, sube una imagen válida';
      } else if (!displayReply || (parsedInfo.extractedFromText && displayReply.includes('```'))) {
        displayReply =
          extraNotes.length > 0
            ? 'Respuesta JSON procesada y validada correctamente.'
            : 'Listo.';
      }

      if (!rejectedNoCover && extraNotes.length > 0) {
        displayReply = `${displayReply}\n\n${extraNotes.join('\n')}`;
      }

      setAiMsgs((prev) => [...prev, { role: 'assistant', text: displayReply }]);

      if (shouldRefresh) {
        await onRefreshCatalog?.({ silent: true });
        await loadAppConfig();
        if (selectedCatalogId) {
          await loadChapters(selectedCatalogId);
        }
      }
    } catch (err) {
      setAiMsgs((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: `Error: ${formatFriendlyAiError(err?.message)}`,
        },
      ]);
    } finally {
      setAiBusy(false);
    }
  }

  async function handleResolveReport(reportId) {
    if (resolvingReportId) return;
    setResolvingReportId(reportId);
    setFeedback({ type: '', text: '' });
    try {
      const { data, error } = await supabase
        .from('reportes_capitulos')
        .delete()
        .eq('id', reportId)
        .select('id');
      if (error) throw error;
      if (!data || data.length === 0) {
        throw new Error(
          'Supabase no permitió cerrar el reporte (verifica las políticas RLS de reportes_capitulos).'
        );
      }
      setReports((prev) => prev.filter((r) => r.id !== reportId));
      showNotice('success', 'Reporte marcado como resuelto y eliminado.');
    } catch (err) {
      showNotice('error', err?.message || 'No se pudo cerrar el reporte.');
    } finally {
      setResolvingReportId(null);
    }
  }

  async function handleSaveAppConfig(e) {
    e.preventDefault();
    setSavingConfig(true);
    setFeedback({ type: '', text: '' });

    const extLocal = {
      precio_vip_4m: appConfig.precio_vip_4m.trim() || 'S/ 10.00',
      yape_numero: appConfig.yape_numero.trim(),
      yape_qr_url: appConfig.yape_qr_url.trim() || './yape-qr.png',
      cpm_anuncios: String(appConfig.cpm_anuncios || '4.50').trim(),
      ad_banner_script: appConfig.ad_banner_script || '',
      ad_interstitial_script: appConfig.ad_interstitial_script || '',
      ad_preroll_enabled: Boolean(appConfig.ad_preroll_enabled),
      ad_preroll_url: appConfig.ad_preroll_url.trim(),
      ad_midroll_enabled: Boolean(appConfig.ad_midroll_enabled),
      ad_midroll_url: appConfig.ad_midroll_url.trim(),
      ad_midroll_percent: String(appConfig.ad_midroll_percent || '50').trim(),
      ad_postroll_enabled: Boolean(appConfig.ad_postroll_enabled),
      ad_postroll_url: appConfig.ad_postroll_url.trim(),
    };
    try {
      localStorage.setItem(ADMIN_EXT_CONFIG_KEY, JSON.stringify(extLocal));
    } catch {}

    const basePayload = {
      id: 1,
      banner_activo: Boolean(appConfig.banner_activo),
      banner_texto: appConfig.banner_texto.trim(),
      precio_vip: appConfig.precio_vip.trim() || 'S/ 3.00',
      whatsapp_numero: appConfig.whatsapp_numero.trim(),
      modo_mantenimiento: Boolean(appConfig.modo_mantenimiento),
    };
    const fullPayload = {
      ...basePayload,
      ...extLocal,
    };

    try {
      let result = await supabase
        .from('configuracion_app')
        .upsert(
          { ...fullPayload, actualizado_en: new Date().toISOString() },
          { onConflict: 'id' }
        )
        .select()
        .single();

      if (result.error && isMissingColumnError(result.error)) {
        result = await supabase
          .from('configuracion_app')
          .upsert(fullPayload, { onConflict: 'id' })
          .select()
          .single();
      }

      if (result.error && isMissingColumnError(result.error)) {
        result = await supabase
          .from('configuracion_app')
          .upsert(basePayload, { onConflict: 'id' })
          .select()
          .single();
      }

      if (result.error) throw result.error;
      if (!result.data) {
        const rlsErr = new Error(
          'No se confirmó el guardado en configuracion_app (verifica permisos RLS).'
        );
        rlsErr.code = '42501';
        throw rlsErr;
      }

      const saved = buildAppConfigState(result.data, extLocal);
      setAppConfig(saved);
      setConfigStatus(null);
      setShowConfigSql(false);
      onAppConfigChangeRef.current?.({ ...result.data, ...saved });
      showNotice('success', 'Ajustes globales y de monetización guardados.');
    } catch (err) {
      const classified = classifyConfigError(err, 'write');
      setConfigStatus(classified);
      if (classified?.needsSql) {
        setShowConfigSql(true);
      }
      showNotice('error', classified?.message || err?.message || 'Error al guardar ajustes globales.');
    } finally {
      setSavingConfig(false);
    }
  }

  function startEditTitle(item) {
    const norm = normalizeCatalogItem(item);
    setEditingId(norm.id);
    setConfirmDeleteTitleId(null);
    setTitleForm({
      titulo: norm.titulo || '',
      descripcion: norm.descripcion || '',
      imagen_url: norm.imagen_url || '',
      banner_url: norm.banner_url || '',
      tipo: norm.tipo || 'Anime',
      genero: norm.genero || '',
      anio: norm.anio ? String(norm.anio) : '',
      calificacion: norm.calificacion ? String(norm.calificacion) : '8.0',
      en_portada: Boolean(norm.en_portada),
      es_vip: Boolean(norm.es_vip),
    });
    setFeedback({ type: '', text: '' });
  }

  function cancelEditTitle() {
    setEditingId(null);
    setTitleForm(EMPTY_TITLE_FORM);
  }

  async function handleSaveTitle(e) {
    e.preventDefault();
    const validation = validateAndNormalizeCatalogPayload(titleForm, { requireTitle: true });
    if (!validation.valid) {
      showNotice('error', validation.error);
      return;
    }

    const posterRaw = titleForm.imagen_url.trim();
    const bannerRaw = titleForm.banner_url.trim();
    if (posterRaw && (!isValidHttpUrl(posterRaw) || isPlaceholderImageUrl(posterRaw))) {
      showNotice('error', 'No encontré la portada oficial, sube una imagen válida (sin placeholders ni claquetas).');
      return;
    }
    if (bannerRaw && (!isValidHttpUrl(bannerRaw) || isPlaceholderImageUrl(bannerRaw))) {
      showNotice('error', 'La URL del banner debe ser una imagen real con http:// o https://');
      return;
    }

    setSavingTitle(true);
    setFeedback({ type: '', text: '' });

    try {
      const payload = validation.data;
      if (payload.en_portada) {
        await unsetFeaturedInDb(editingId || null);
      }

      if (editingId) {
        const { data, error } = await supabase
          .from('catalogo')
          .update(payload)
          .eq('id', editingId)
          .select();

        if (error) throw error;
        if (!data || data.length === 0) {
          throw new Error(
            'Supabase no devolvió el registro actualizado (verifica las políticas RLS de catalogo).'
          );
        }

        const updatedItem = normalizeCatalogItem(data[0]);
        const nextList = localCatalog.map((item) => {
          if (String(item.id) === String(updatedItem.id)) return updatedItem;
          return payload.en_portada ? { ...item, en_portada: false } : item;
        });
        commitCatalogState(nextList);
        showNotice('success', `"${updatedItem.titulo}" actualizado en catálogo.`);
      } else {
        const { data, error } = await supabase
          .from('catalogo')
          .insert(payload)
          .select()
          .single();

        if (error) throw error;
        if (!data) {
          throw new Error('No se recibió confirmación al insertar en catalogo.');
        }

        const createdItem = normalizeCatalogItem(data);
        const baseList = payload.en_portada
          ? localCatalog.map((item) => ({ ...item, en_portada: false }))
          : localCatalog;
        commitCatalogState([createdItem, ...baseList]);
        showNotice('success', `"${createdItem.titulo}" agregado al catálogo.`);
      }

      cancelEditTitle();
      await onRefreshCatalog?.({ silent: true });
    } catch (err) {
      showNotice('error', err?.message || 'No se pudo guardar el título.');
    } finally {
      setSavingTitle(false);
    }
  }

  async function handleDeleteTitle(id) {
    if (deletingTitleId) return;
    if (String(confirmDeleteTitleId) !== String(id)) {
      setConfirmDeleteTitleId(id);
      return;
    }

    setDeletingTitleId(id);
    setConfirmDeleteTitleId(null);
    setFeedback({ type: '', text: '' });

    try {
      // Limpiar reportes asociados si existen (ignorar si la tabla no existiera)
      const { error: repErr } = await supabase
        .from('reportes_capitulos')
        .delete()
        .eq('catalogo_id', id);
      if (repErr && repErr.code !== '42P01' && repErr.code !== 'PGRST205') {
        console.warn('Aviso al limpiar reportes del título:', repErr.message);
      }

      const { error: capErr } = await supabase
        .from('capitulos')
        .delete()
        .eq('catalogo_id', id);
      if (capErr) throw capErr;

      const { data: deletedRows, error } = await supabase
        .from('catalogo')
        .delete()
        .eq('id', id)
        .select('id');
      if (error) throw error;
      if (!deletedRows || deletedRows.length === 0) {
        throw new Error(
          'No se pudo eliminar el título en Supabase (verifica permisos RLS).'
        );
      }

      try {
        localStorage.removeItem(`kronoanime_caps_${id}`);
      } catch {
        // Ignorar
      }

      if (editingId === id) cancelEditTitle();
      const nextList = localCatalog.filter((item) => String(item.id) !== String(id));
      commitCatalogState(nextList);

      if (String(selectedCatalogId) === String(id)) {
        setChapters([]);
        setSelectedCatalogId(nextList[0] ? String(nextList[0].id) : '');
      }

      showNotice('success', 'Título eliminado correctamente.');
      await onRefreshCatalog?.({ silent: true });
    } catch (err) {
      showNotice('error', err?.message || 'Error al eliminar el título.');
    } finally {
      setDeletingTitleId(null);
    }
  }

  async function handleMarkFeatured(item) {
    if (featuringId) return;
    setFeaturingId(item.id);
    setFeedback({ type: '', text: '' });
    try {
      await unsetFeaturedInDb(item.id);

      const { data, error } = await supabase
        .from('catalogo')
        .update({ en_portada: true })
        .eq('id', item.id)
        .select();

      if (error) throw error;
      if (!data || data.length === 0) {
        throw new Error(
          'Supabase no permitió actualizar la portada (verifica permisos RLS).'
        );
      }

      const nextList = localCatalog.map((entry) => ({
        ...entry,
        en_portada: String(entry.id) === String(item.id),
      }));
      commitCatalogState(nextList);
      showNotice('success', `"${item.titulo}" marcado En portada.`);
      await onRefreshCatalog?.({ silent: true });
    } catch (err) {
      showNotice('error', err?.message || 'No se pudo actualizar portada.');
    } finally {
      setFeaturingId(null);
    }
  }

  function startEditChapter(cap) {
    setBulkMode(false);
    setEditingChapterId(cap.id);
    setChapterForm({
      numero: String(cap.numero ?? 1),
      titulo: cap.titulo || '',
      temporada: String(cap.temporada || 'Temporada 1'),
      duracion: cap.duracion || '24 min',
      video_url: cap.video_url || '',
      es_vip: Boolean(cap.es_vip),
    });
    setFeedback({ type: '', text: '' });
  }

  function cancelEditChapter() {
    setEditingChapterId(null);
    setChapterForm((prev) => ({
      ...EMPTY_CHAPTER_FORM,
      temporada: prev.temporada || 'Temporada 1',
      numero: String(getNextChapterNumber(chapters, prev.temporada)),
    }));
  }

  async function handleAddChapter(e) {
    e.preventDefault();
    if (!selectedCatalogId) {
      showNotice('error', 'Selecciona primero un título del catálogo.');
      return;
    }

    setSavingChapter(true);
    setFeedback({ type: '', text: '' });

    try {
      if (bulkMode) {
        const rawLines = bulkUrls
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean);

        if (rawLines.length === 0) {
          throw new Error('Pega al menos un enlace válido (uno por línea).');
        }

        const seasonValue = bulkSeason.trim() || 'Temporada 1';
        const start = Math.max(1, Number.parseInt(bulkStartNum, 10) || 1);
        const rows = [];
        const invalidLines = [];

        rawLines.forEach((line, idx) => {
          // Soporta "URL" o "Título | URL"
          let customTitle = '';
          let urlCandidate = line;
          if (line.includes('|')) {
            const parts = line.split('|').map((p) => p.trim());
            const lastPart = parts[parts.length - 1];
            if (isValidHttpUrl(lastPart) && /^https?:\/\//i.test(lastPart)) {
              urlCandidate = lastPart;
              customTitle = parts.slice(0, -1).join(' | ').trim();
            }
          }

          if (!/^https?:\/\//i.test(urlCandidate) || !isValidHttpUrl(urlCandidate)) {
            invalidLines.push(idx + 1);
            return;
          }

          const epNum = start + rows.length;
          rows.push({
            catalogo_id: selectedCatalogId,
            temporada: seasonValue,
            numero: epNum,
            titulo: customTitle || `Episodio ${epNum}`,
            duracion: '24 min',
            video_url: urlCandidate,
            es_vip: false,
          });
        });

        if (invalidLines.length > 0) {
          throw new Error(
            `Líneas con enlace inválido (deben empezar con http:// o https://): línea ${invalidLines.join(', ')}.`
          );
        }

        const { data: insertedRows, error } = await supabase
          .from('capitulos')
          .insert(rows)
          .select();
        if (error) throw error;
        if (!insertedRows || insertedRows.length === 0) {
          throw new Error(
            'Supabase no guardó los capítulos (verifica políticas RLS de capitulos).'
          );
        }

        const merged = sortChapters([...chapters, ...insertedRows]);
        setChapters(merged);
        safeCacheChapters(selectedCatalogId, merged);

        setBulkUrls('');
        setBulkStartNum(String(start + rows.length));
        showNotice(
          'success',
          `${insertedRows.length} capítulos añadidos en "${seasonValue}" correctamente.`
        );
        await loadChapters(selectedCatalogId);
        return;
      }

      const rawUrl = chapterForm.video_url.trim();
      if (!rawUrl || !/^https?:\/\//i.test(rawUrl) || !isValidHttpUrl(rawUrl)) {
        throw new Error(
          'La URL del video (video_url) es obligatoria y debe comenzar con http:// o https://.'
        );
      }

      const epNumber = Math.max(1, Number.parseInt(chapterForm.numero, 10) || 1);
      const seasonValue = chapterForm.temporada.trim() || 'Temporada 1';
      const payload = {
        catalogo_id: selectedCatalogId,
        temporada: seasonValue,
        numero: epNumber,
        titulo: chapterForm.titulo.trim() || `Capítulo ${epNumber}`,
        duracion: chapterForm.duracion.trim() || '24 min',
        video_url: rawUrl,
        es_vip: false,
      };

      if (editingChapterId) {
        const { data: updated, error } = await supabase
          .from('capitulos')
          .update(payload)
          .eq('id', editingChapterId)
          .select()
          .single();

        if (error) throw error;
        if (!updated) {
          throw new Error('Supabase no confirmó la actualización del capítulo.');
        }

        const merged = sortChapters(
          chapters.map((c) => (String(c.id) === String(editingChapterId) ? updated : c))
        );
        setChapters(merged);
        safeCacheChapters(selectedCatalogId, merged);

        setEditingChapterId(null);
        setChapterForm({
          ...EMPTY_CHAPTER_FORM,
          temporada: seasonValue,
          numero: String(getNextChapterNumber(merged, seasonValue)),
        });
        showNotice('success', `Ep. ${epNumber} actualizado correctamente.`);
        await loadChapters(selectedCatalogId);
        return;
      }

      const { data: inserted, error } = await supabase
        .from('capitulos')
        .insert(payload)
        .select()
        .single();
      if (error) throw error;
      if (!inserted) {
        throw new Error('Supabase no confirmó la creación del capítulo.');
      }

      const merged = sortChapters([...chapters, inserted]);
      setChapters(merged);
      safeCacheChapters(selectedCatalogId, merged);

      showNotice('success', `Ep. ${epNumber} (${seasonValue}) añadido correctamente.`);
      setChapterForm({
        ...EMPTY_CHAPTER_FORM,
        temporada: seasonValue,
        duracion: chapterForm.duracion.trim() || '24 min',
        numero: String(getNextChapterNumber(merged, seasonValue)),
        es_vip: false,
      });
      await loadChapters(selectedCatalogId);
    } catch (err) {
      showNotice('error', err?.message || 'No se pudo guardar el capítulo.');
    } finally {
      setSavingChapter(false);
    }
  }

  async function handleDeleteChapter(chapterId) {
    if (deletingChapterId) return;
    setDeletingChapterId(chapterId);
    setFeedback({ type: '', text: '' });
    try {
      const { data, error } = await supabase
        .from('capitulos')
        .delete()
        .eq('id', chapterId)
        .select('id');
      if (error) throw error;
      if (!data || data.length === 0) {
        throw new Error('Supabase no permitió eliminar el capítulo.');
      }
      if (editingChapterId === chapterId) {
        cancelEditChapter();
      }
      const nextChapters = chapters.filter((c) => c.id !== chapterId);
      setChapters(nextChapters);
      safeCacheChapters(selectedCatalogId, nextChapters);
      showNotice('success', 'Capítulo eliminado.');
      await loadChapters(selectedCatalogId);
    } catch (err) {
      showNotice('error', err?.message || 'Error al eliminar capítulo.');
    } finally {
      setDeletingChapterId(null);
    }
  }

  const drivePreviewCheck = parseVideoSource(chapterForm.video_url);
  const filteredProfiles = profiles.filter((p) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (p.email || '').toLowerCase().includes(q) ||
      (p.rol || '').toLowerCase().includes(q)
    );
  });
  const adminCount = profiles.filter((p) => p.rol === 'admin').length;
  const cpmValue = Math.max(0, Number(String(appConfig.cpm_anuncios || '4.5').replace(',', '.')) || 0);
  const estimatedAdRevenue = (adImpressions / 1000) * cpmValue;
  const localAdBreakdown = getLocalAdStats();
  const dailyAdStats = getLocalDailyAdStats(7);
  const hasDailyAdData = dailyAdStats.some((d) => d.impressions > 0);
  const effectiveDailyAdStats = hasDailyAdData
    ? dailyAdStats
    : dailyAdStats.map((d, idx) =>
        idx === dailyAdStats.length - 1 ? { ...d, impressions: adImpressions } : d
      );
  const maxDailyAdImpressions = Math.max(1, ...effectiveDailyAdStats.map((d) => d.impressions));
  const adFormatRows = [
    { key: 'preroll', label: 'Pre-roll (Recompensado)', count: localAdBreakdown.preroll, color: 'bg-rose-500' },
    { key: 'interstitial', label: 'Interstitial', count: localAdBreakdown.interstitial, color: 'bg-amber-500' },
    { key: 'banner', label: 'Banner', count: localAdBreakdown.banner, color: 'bg-sky-500' },
    { key: 'midroll', label: 'Mid-roll', count: localAdBreakdown.midroll, color: 'bg-emerald-500' },
    { key: 'postroll', label: 'Post-roll', count: localAdBreakdown.postroll, color: 'bg-violet-500' },
  ];
  const totalFormatAds = Math.max(1, localAdBreakdown.total);
  const filteredBuzonTickets = buzonTickets.filter(
    (t) => buzonFilter === 'Todos' || t.categoria === buzonFilter
  );

  if (isAdmin !== true) {
    return null;
  }

  return (
    <div className="space-y-6 pb-28">
      {/* Dashboard superior: Recaudación e Ingresos (Solo Admin) */}
      <section className="rounded-3xl bg-gradient-to-br from-[#191919] via-[#141414] to-[#111111] border border-amber-500/25 p-4 sm:p-5 space-y-3 shadow-xl">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center">
              <DollarSign className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Recaudación e Ingresos</h3>
              <p className="text-[11px] text-zinc-400">Estadísticas de comunidad y publicidad en tiempo real</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              loadProfiles();
              loadMonetizationMetrics();
            }}
            title="Actualizar métricas"
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingProfiles ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="bg-[#0A0A0A] border border-white/10 rounded-2xl p-3.5">
            <p className="text-[11px] text-zinc-400 flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-amber-400" />
              Comunidad registrada
            </p>
            <p className="text-2xl font-black text-white mt-1">{profiles.length}</p>
            <p className="text-[10px] text-zinc-500 mt-0.5">
              {adminCount} {adminCount === 1 ? 'administrador' : 'administradores'} · Catálogo libre
            </p>
          </div>

          <div className="bg-[#0A0A0A] border border-white/10 rounded-2xl p-3.5">
            <p className="text-[11px] text-zinc-400 flex items-center gap-1">
              <BarChart3 className="w-3.5 h-3.5 text-rose-400" />
              Impresiones Ads · CPM S/ {cpmValue.toFixed(2)}
            </p>
            <p className="text-2xl font-black text-white mt-1">{adImpressions.toLocaleString('es-PE')}</p>
            <p className="text-[10px] text-emerald-300/90 mt-0.5">
              Est. Ads: S/ {estimatedAdRevenue.toFixed(2)} · Pre-roll: {localAdBreakdown.preroll}
            </p>
          </div>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                Monetización Google AdMob
              </h3>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                Anuncios recompensados completados por usuarios en Android
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              Producción activa
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="bg-black/40 border border-zinc-800 rounded-xl p-3">
              <p className="text-[11px] text-zinc-400">Anuncios recompensados vistos</p>
              <p className="text-xl font-black text-white mt-0.5">
                {adImpressions.toLocaleString('es-PE')}
              </p>
            </div>
            <div className="bg-black/40 border border-zinc-800 rounded-xl p-3">
              <p className="text-[11px] text-zinc-400">Ingreso estimado (CPM S/ {cpmValue.toFixed(2)})</p>
              <p className="text-xl font-black text-emerald-400 mt-0.5">
                S/ {estimatedAdRevenue.toFixed(2)}
              </p>
            </div>
            <div className="bg-black/40 border border-zinc-800 rounded-xl p-3">
              <p className="text-[11px] text-zinc-400">ID de unidad activo</p>
              <p className="text-[11px] font-mono text-zinc-200 mt-1 break-all">
                {REWARDED_AD_ID}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {/* Gráfico de barras: últimos 7 días */}
            <div className="bg-black/40 border border-zinc-800 rounded-xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-white flex items-center gap-1.5">
                  <BarChart3 className="w-3.5 h-3.5 text-rose-400" />
                  Impresiones AdMob (últimos 7 días)
                </p>
                <span className="text-[10px] text-zinc-500">
                  {hasDailyAdData ? 'Historial diario' : 'Resumen actual'}
                </span>
              </div>
              <div className="h-32 flex items-end justify-between gap-1.5 pt-3">
                {effectiveDailyAdStats.map((day) => {
                  const pct = Math.max(6, Math.round((day.impressions / maxDailyAdImpressions) * 100));
                  const dayRev = ((day.impressions / 1000) * cpmValue).toFixed(2);
                  return (
                    <div
                      key={day.date}
                      title={`${day.date}: ${day.impressions} impresiones (Est. S/ ${dayRev})`}
                      className="flex-1 flex flex-col items-center gap-1 h-full justify-end group"
                    >
                      <span className="text-[9px] text-zinc-400 opacity-0 group-hover:opacity-100 transition-opacity">
                        {day.impressions}
                      </span>
                      <div className="w-full max-w-[28px] flex-1 flex items-end">
                        <div
                          style={{ height: `${day.impressions === 0 ? 4 : pct}%` }}
                          className={`w-full rounded-t-md transition-all ${
                            day.impressions > 0
                              ? 'bg-gradient-to-t from-[#E50914] to-rose-400 group-hover:from-rose-500 group-hover:to-amber-300'
                              : 'bg-zinc-800/70'
                          }`}
                        />
                      </div>
                      <span className="text-[9px] text-zinc-500 truncate max-w-full">
                        {day.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Gráfico de distribución por formato */}
            <div className="bg-black/40 border border-zinc-800 rounded-xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-white">Distribución por formato</p>
                <span className="text-[10px] text-zinc-500">
                  Total local: {localAdBreakdown.total.toLocaleString('es-PE')}
                </span>
              </div>
              <div className="space-y-2">
                {adFormatRows.map((row) => {
                  const pct = localAdBreakdown.total > 0 ? Math.round((row.count / totalFormatAds) * 100) : 0;
                  return (
                    <div key={row.key} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-zinc-300">{row.label}</span>
                        <span className="text-zinc-400 font-medium">
                          {row.count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                        <div
                          style={{ width: `${pct}%` }}
                          className={`h-full rounded-full ${row.color} transition-all`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <a
            href="https://admob.google.com"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-4 py-2 rounded-xl bg-[#E50914] hover:bg-[#f40612] text-white text-xs font-bold transition-colors"
          >
            Ver ingresos reales en AdMob
          </a>
        </div>
      </section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Panel de Administración</h2>
          <p className="text-xs text-zinc-400">
            Gestión de catálogo, capítulos, usuarios y Apoya a Jox-max
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-2xl bg-[#161616] border border-white/10 overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => setSection('ia')}
            className={`px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 transition shrink-0 ${
              section === 'ia'
                ? 'bg-rose-600 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            IA Admin
          </button>
          <button
            type="button"
            onClick={() => setSection('catalogo')}
            className={`px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 transition shrink-0 ${
              section === 'catalogo'
                ? 'bg-rose-600 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            Catálogo
          </button>
          <button
            type="button"
            onClick={() => setSection('capitulos')}
            className={`px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 transition shrink-0 ${
              section === 'capitulos'
                ? 'bg-rose-600 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <ListVideo className="w-3.5 h-3.5" />
            Capítulos
          </button>
          <button
            type="button"
            onClick={() => setSection('usuarios')}
            className={`px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 transition shrink-0 ${
              section === 'usuarios'
                ? 'bg-amber-500 text-black font-semibold'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Usuarios
          </button>
          <button
            type="button"
            onClick={() => setSection('reportes')}
            className={`px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 transition shrink-0 ${
              section === 'reportes'
                ? 'bg-rose-600 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Flag className="w-3.5 h-3.5" />
            Reportes
          </button>
          <button
            type="button"
            onClick={() => setSection('buzon')}
            className={`px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 transition shrink-0 ${
              section === 'buzon'
                ? 'bg-rose-600 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Inbox className="w-3.5 h-3.5" />
            Buzón de Usuarios
          </button>
          <button
            type="button"
            onClick={() => setSection('config')}
            className={`px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 transition shrink-0 ${
              section === 'config'
                ? 'bg-rose-600 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            Ajustes App
          </button>
        </div>
      </div>

      {feedback.text && (
        <div
          className={`rounded-2xl px-4 py-3 text-xs border flex items-center justify-between gap-2 ${
            feedback.type === 'error'
              ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback({ type: '', text: '' })}
            className="text-[11px] opacity-70 hover:opacity-100 shrink-0"
          >
            Cerrar
          </button>
        </div>
      )}

      {section === 'ia' && (
        <div className="bg-[#161616] border border-white/10 rounded-3xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
            <h3 className="text-sm font-semibold text-white">
              Asistente IA Privado (Solo Admin)
            </h3>
            <span className="text-[11px] px-2.5 py-1 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/30 truncate max-w-[200px]">
              {activeModel}
            </span>
          </div>

          <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
            {aiMsgs.map((msg, idx) => (
              <div
                key={idx}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-rose-600 text-white'
                      : 'bg-white/5 border border-white/10 text-zinc-200'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            ))}
            <div ref={aiChatEndRef} />
          </div>

          <form onSubmit={sendAi} className="flex gap-2 pt-2 border-t border-white/10">
            <input
              type="text"
              value={aiInput}
              onChange={(ev) => setAiInput(ev.target.value)}
              placeholder="Ej: Agrega Blue Box o cambia el banner..."
              className="flex-1 bg-black/40 border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
            />
            <button
              type="submit"
              disabled={aiBusy}
              className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-xs font-semibold text-white shrink-0"
            >
              {aiBusy ? 'Pensando...' : 'Enviar'}
            </button>
          </form>
        </div>
      )}

      {section === 'catalogo' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleSaveTitle}
            className="lg:col-span-5 bg-[#161616] border border-white/10 rounded-3xl p-5 space-y-3.5 h-fit"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">
                {editingId ? 'Editar título' : 'Nuevo título'}
              </h3>
              {editingId && (
                <button
                  type="button"
                  onClick={cancelEditTitle}
                  className="text-xs text-zinc-400 hover:text-white"
                >
                  Cancelar
                </button>
              )}
            </div>

            <input
              type="text"
              placeholder="Título *"
              value={titleForm.titulo}
              onChange={(e) => setTitleForm({ ...titleForm, titulo: e.target.value })}
              className="w-full bg-[#0A0A0A] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-rose-500/60"
              required
            />

            <div className="grid grid-cols-3 gap-2.5">
              <select
                value={titleForm.tipo}
                onChange={(e) => setTitleForm({ ...titleForm, tipo: e.target.value })}
                className="bg-[#0A0A0A] border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-rose-500/60"
              >
                <option value="Anime">Anime</option>
                <option value="Película">Película</option>
              </select>

              <input
                type="number"
                placeholder="Año"
                value={titleForm.anio}
                onChange={(e) => setTitleForm({ ...titleForm, anio: e.target.value })}
                className="bg-[#0A0A0A] border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-rose-500/60"
              />

              <input
                type="number"
                step="0.1"
                min="0"
                max="10"
                placeholder="Calif."
                value={titleForm.calificacion}
                onChange={(e) =>
                  setTitleForm({ ...titleForm, calificacion: e.target.value })
                }
                className="bg-[#0A0A0A] border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-rose-500/60"
              />
            </div>

            <input
              type="text"
              placeholder="Géneros (ej. Acción, Fantasía)"
              value={titleForm.genero}
              onChange={(e) => setTitleForm({ ...titleForm, genero: e.target.value })}
              className="w-full bg-[#0A0A0A] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-rose-500/60"
            />

            <input
              type="text"
              placeholder="URL imagen póster (imagen_url)"
              value={titleForm.imagen_url}
              onChange={(e) => setTitleForm({ ...titleForm, imagen_url: e.target.value })}
              className="w-full bg-[#0A0A0A] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-rose-500/60"
            />

            <input
              type="text"
              placeholder="URL banner horizontal (opcional)"
              value={titleForm.banner_url}
              onChange={(e) => setTitleForm({ ...titleForm, banner_url: e.target.value })}
              className="w-full bg-[#0A0A0A] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-rose-500/60"
            />

            <textarea
              rows={3}
              placeholder="Sinopsis / descripción"
              value={titleForm.descripcion}
              onChange={(e) =>
                setTitleForm({ ...titleForm, descripcion: e.target.value })
              }
              className="w-full bg-[#0A0A0A] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-rose-500/60 resize-none"
            />

            <label className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[#0A0A0A] border border-white/10 cursor-pointer">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-rose-400" />
                <span className="text-xs font-medium text-zinc-200">
                  Mostrar &quot;En portada&quot;
                </span>
              </div>
              <input
                type="checkbox"
                checked={titleForm.en_portada}
                onChange={(e) =>
                  setTitleForm({ ...titleForm, en_portada: e.target.checked })
                }
                className="w-4 h-4 accent-rose-600"
              />
            </label>

            <button
              type="submit"
              disabled={savingTitle}
              className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-sm font-semibold text-white transition flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              {savingTitle
                ? 'Guardando...'
                : editingId
                  ? 'Guardar cambios'
                  : 'Agregar al catálogo'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            <div className="bg-[#161616] border border-white/10 rounded-2xl p-3 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={adminCatalogQuery}
                    onChange={(e) => setAdminCatalogQuery(e.target.value)}
                    placeholder="Filtrar catálogo por título o género..."
                    className="w-full bg-[#0A0A0A] border border-white/10 rounded-xl pl-8 pr-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500/60"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleExportCatalogBackup}
                  className="px-3 py-2 rounded-xl bg-[#0A0A0A] hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1.5 shrink-0 transition"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-400" />
                  Respaldo JSON
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {['Todos', 'Anime', 'Película', 'Portada'].map((flt) => (
                  <button
                    key={flt}
                    type="button"
                    onClick={() => setAdminCatalogFilter(flt)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition ${
                      adminCatalogFilter === flt
                        ? 'bg-rose-600 text-white border-rose-500'
                        : 'bg-[#0A0A0A] text-zinc-400 border-white/10 hover:text-white'
                    }`}
                  >
                    {flt}
                  </button>
                ))}
                <span className="ml-auto text-[11px] text-zinc-500">
                  {localCatalog.length} en catálogo
                </span>
              </div>
            </div>

            {(() => {
              const q = adminCatalogQuery.trim().toLowerCase();
              const filteredList = localCatalog.filter((item) => {
                if (adminCatalogFilter === 'Anime' && String(item.tipo || '').toLowerCase() !== 'anime') {
                  return false;
                }
                if (adminCatalogFilter === 'Película' && !String(item.tipo || '').toLowerCase().includes('pel')) {
                  return false;
                }
                if (adminCatalogFilter === 'Portada' && !item.en_portada) {
                  return false;
                }
                if (!q) return true;
                return (
                  String(item.titulo || '').toLowerCase().includes(q) ||
                  String(item.genero || '').toLowerCase().includes(q)
                );
              });

              if (filteredList.length === 0) {
                return (
                  <div className="bg-[#161616] border border-white/10 rounded-3xl p-8 text-center text-sm text-zinc-500">
                    {localCatalog.length === 0
                      ? 'No hay títulos en Supabase todavía.'
                      : 'No hay títulos que coincidan con ese filtro.'}
                  </div>
                );
              }

              return filteredList.map((item) => {
                const scoreNum = Number(item.calificacion);
                const confirmingDelete = String(confirmDeleteTitleId) === String(item.id);
                return (
                  <div
                    key={item.id}
                    className="bg-[#161616] border border-white/10 rounded-2xl p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-16 rounded-xl bg-[#0A0A0A] overflow-hidden shrink-0 border border-white/5">
                        {item.imagen_url && (
                          <img
                            src={item.imagen_url}
                            alt={item.titulo}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold text-white truncate">
                            {item.titulo}
                          </p>
                          {item.en_portada && (
                            <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-600/25 text-rose-300 border border-rose-500/30">
                              En portada
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-zinc-400">
                          {item.tipo} · ★ {Number.isFinite(scoreNum) && scoreNum > 0 ? scoreNum.toFixed(1) : '—'}
                          {item.anio ? ` · ${item.anio}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCatalogId(String(item.id));
                          setSection('capitulos');
                        }}
                        title="Añadir o ver capítulos"
                        className="px-2 py-1.5 rounded-xl bg-[#0A0A0A] hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-zinc-200 transition"
                      >
                        + Cap
                      </button>
                      {!item.en_portada && (
                        <button
                          type="button"
                          disabled={featuringId === item.id}
                          onClick={() => handleMarkFeatured(item)}
                          title="Marcar En portada"
                          className="p-2 rounded-xl bg-[#0A0A0A] hover:bg-rose-600/20 disabled:opacity-50 border border-white/10 text-zinc-400 hover:text-rose-300 transition"
                        >
                          <Sparkles className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => startEditTitle(item)}
                        title="Editar"
                        className="p-2 rounded-xl bg-[#0A0A0A] hover:bg-white/10 border border-white/10 text-zinc-300 transition"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      {confirmingDelete ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={deletingTitleId === item.id}
                            onClick={() => handleDeleteTitle(item.id)}
                            className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-[11px] font-semibold text-white transition"
                          >
                            {deletingTitleId === item.id ? '...' : 'Confirmar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteTitleId(null)}
                            className="px-2 py-1.5 rounded-xl bg-[#0A0A0A] border border-white/10 text-[11px] text-zinc-400 hover:text-white"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={deletingTitleId === item.id}
                          onClick={() => handleDeleteTitle(item.id)}
                          title="Eliminar"
                          className="p-2 rounded-xl bg-[#0A0A0A] hover:bg-rose-600/20 disabled:opacity-50 border border-white/10 text-zinc-400 hover:text-rose-400 transition"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        </div>
      )}

      {section === 'capitulos' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleAddChapter}
            className="lg:col-span-5 bg-[#161616] border border-white/10 rounded-3xl p-5 space-y-3.5 h-fit"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">
                {bulkMode
                  ? 'Carga masiva de episodios'
                  : editingChapterId
                    ? 'Editar capítulo'
                    : 'Añadir capítulo'}
              </h3>
              <div className="flex items-center gap-1.5">
                {editingChapterId && !bulkMode && (
                  <button
                    type="button"
                    onClick={cancelEditChapter}
                    className="px-2.5 py-1 rounded-xl bg-white/5 hover:bg-white/10 text-[11px] text-zinc-400 hover:text-white"
                  >
                    Cancelar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setEditingChapterId(null);
                    setBulkMode((prev) => !prev);
                  }}
                  className="px-2.5 py-1 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-medium text-zinc-300 flex items-center gap-1 transition"
                >
                  <Layers className="w-3 h-3 text-rose-400" />
                  {bulkMode ? 'Modo 1 a 1' : 'Carga masiva'}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1.5">Título</label>
              <select
                value={selectedCatalogId}
                onChange={(e) => {
                  setEditingChapterId(null);
                  setSelectedCatalogId(e.target.value);
                }}
                className="w-full bg-[#0A0A0A] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-rose-500/60"
              >
                {localCatalog.length === 0 && <option value="">Sin títulos disponibles</option>}
                {localCatalog.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.titulo}
                  </option>
                ))}
              </select>
            </div>

            {bulkMode ? (
              <>
                <div className="space-y-1.5">
                  <label className="text-xs text-zinc-400 block">Temporada / Saga</label>
                  <input
                    type="text"
                    value={bulkSeason}
                    onChange={(e) => setBulkSeason(e.target.value)}
                    placeholder="Ej. Temporada 1, Temporada 2, OVAs"
                    className="w-full bg-[#0A0A0A] border border-white/10 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-rose-500/60"
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs text-zinc-400">Empezar desde el Ep.</label>
                  <input
                    type="number"
                    min="1"
                    value={bulkStartNum}
                    onChange={(e) => setBulkStartNum(e.target.value)}
                    className="w-24 bg-[#0A0A0A] border border-white/10 rounded-xl px-3 py-1.5 text-sm text-white text-center"
                  />
                </div>

                <textarea
                  rows={6}
                  placeholder={
                    'Pega aquí tus enlaces (uno por línea, opcional "Título | URL"):\nhttps://f005.backblazeb2.com/file/.../ep1.mp4\nEl inicio | https://f005.backblazeb2.com/file/.../ep2.mp4'
                  }
                  value={bulkUrls}
                  onChange={(e) => setBulkUrls(e.target.value)}
                  className="w-full bg-[#0A0A0A] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-rose-500/60"
                />
              </>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="number"
                    min="1"
                    placeholder="Número"
                    value={chapterForm.numero}
                    onChange={(e) =>
                      setChapterForm({ ...chapterForm, numero: e.target.value })
                    }
                    className="bg-[#0A0A0A] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-rose-500/60"
                  />
                  <input
                    type="text"
                    placeholder="Duración (ej. 24 min)"
                    value={chapterForm.duracion}
                    onChange={(e) =>
                      setChapterForm({ ...chapterForm, duracion: e.target.value })
                    }
                    className="bg-[#0A0A0A] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-rose-500/60"
                  />
                </div>

                <input
                  type="text"
                  placeholder="Temporada (ej. Temporada 1, OVAs)"
                  value={chapterForm.temporada}
                  onChange={(e) =>
                    setChapterForm({ ...chapterForm, temporada: e.target.value })
                  }
                  className="w-full bg-[#0A0A0A] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-rose-500/60"
                />

                <input
                  type="text"
                  placeholder="Nombre del capítulo"
                  value={chapterForm.titulo}
                  onChange={(e) =>
                    setChapterForm({ ...chapterForm, titulo: e.target.value })
                  }
                  className="w-full bg-[#0A0A0A] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-rose-500/60"
                />

                <div>
                  <input
                    type="text"
                    placeholder="video_url (Backblaze, Archive o directo) *"
                    value={chapterForm.video_url}
                    onChange={(e) =>
                      setChapterForm({ ...chapterForm, video_url: e.target.value })
                    }
                    className="w-full bg-[#0A0A0A] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-rose-500/60"
                    required
                  />
                  {drivePreviewCheck.isDrive && (
                    <p className="mt-1.5 text-[11px] text-emerald-400 flex items-center gap-1 break-all">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      Drive detectado: {drivePreviewCheck.embedUrl}
                    </p>
                  )}
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={savingChapter || !selectedCatalogId}
              className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-sm font-semibold text-white transition flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              {savingChapter
                ? 'Guardando...'
                : bulkMode
                  ? 'Subir todos los enlaces'
                  : editingChapterId
                    ? 'Guardar cambios del capítulo'
                    : 'Agregar capítulo'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-2.5">
            {loadingChapters ? (
              <div className="bg-[#161616] border border-white/10 rounded-3xl p-8 text-center text-xs text-zinc-400">
                Cargando capítulos...
              </div>
            ) : chapters.length === 0 ? (
              <div className="bg-[#161616] border border-white/10 rounded-3xl p-8 text-center text-sm text-zinc-500">
                Este título no tiene capítulos registrados.
              </div>
            ) : (
              chapters.map((cap) => (
                <div
                  key={cap.id}
                  className="bg-[#161616] border border-white/10 rounded-2xl p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">
                      {cap.temporada ? `[${cap.temporada}] ` : ''}Ep. {cap.numero} · {cap.titulo}
                    </p>
                    <p className="text-[11px] text-zinc-500 truncate">{cap.video_url}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEditChapter(cap)}
                      title="Editar capítulo"
                      className="p-2 rounded-xl bg-[#0A0A0A] hover:bg-white/10 border border-white/10 text-zinc-300 transition"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={deletingChapterId === cap.id}
                      onClick={() => handleDeleteChapter(cap.id)}
                      title="Eliminar capítulo"
                      className="p-2 rounded-xl bg-[#0A0A0A] hover:bg-rose-600/20 disabled:opacity-50 border border-white/10 text-zinc-400 hover:text-rose-400 transition"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {section === 'usuarios' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-[#161616] border border-white/10 rounded-2xl p-4">
              <p className="text-[11px] text-zinc-400">Cuentas registradas</p>
              <p className="text-2xl font-bold text-white mt-0.5">{profiles.length}</p>
            </div>
            <div className="bg-[#161616] border border-white/10 rounded-2xl p-4 flex items-center justify-between">
              <div>
                <p className="text-[11px] text-zinc-400">Administradores</p>
                <p className="text-2xl font-bold text-rose-400 mt-0.5">{adminCount}</p>
              </div>
              <button
                type="button"
                onClick={loadProfiles}
                title="Actualizar usuarios"
                className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300"
              >
                <RefreshCw className={`w-4 h-4 ${loadingProfiles ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Buscar usuario por correo..."
              className="w-full bg-[#161616] border border-white/10 rounded-2xl pl-10 pr-4 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500/50"
            />
          </div>

          <div className="space-y-2.5">
            {loadingProfiles ? (
              <div className="bg-[#161616] border border-white/10 rounded-3xl p-8 text-center text-xs text-zinc-400">
                Cargando usuarios...
              </div>
            ) : filteredProfiles.length === 0 ? (
              <div className="bg-[#161616] border border-white/10 rounded-3xl p-8 text-center text-sm text-zinc-500">
                No se encontraron usuarios.
              </div>
            ) : (
              filteredProfiles.map((p) => (
                <div
                  key={p.id}
                  className="bg-[#161616] border border-white/10 rounded-2xl p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-white truncate">
                        {p.email || 'Usuario sin correo'}
                      </p>
                      {p.rol === 'admin' && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-300">
                          ADMIN
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      {p.rol === 'admin' ? 'Administrador de KronoAnime' : 'Miembro de la comunidad'}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {section === 'reportes' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-zinc-400">
              {reports.length}{' '}
              {reports.length === 1 ? 'reporte pendiente' : 'reportes pendientes'}
            </p>
            <button
              type="button"
              onClick={loadReports}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-300 flex items-center gap-1.5 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingReports ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
          </div>

          {loadingReports ? (
            <div className="bg-[#161616] border border-white/10 rounded-3xl p-8 text-center text-xs text-zinc-400">
              Cargando reportes...
            </div>
          ) : reports.length === 0 ? (
            <div className="bg-[#161616] border border-white/10 rounded-3xl p-8 text-center text-sm text-zinc-500">
              No hay reportes pendientes.
            </div>
          ) : (
            reports.map((r) => (
              <div
                key={r.id}
                className="bg-[#161616] border border-white/10 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-white truncate">
                    {r.anime_titulo || 'Anime'} · Ep. {r.capitulo_numero || '?'}
                  </p>
                  <p className="text-xs text-zinc-400 mt-0.5">{r.motivo || 'Enlace caído'}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {r.catalogo_id && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCatalogId(String(r.catalogo_id));
                        setSection('capitulos');
                      }}
                      className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-zinc-200 transition"
                    >
                      Ir a capítulos
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={resolvingReportId === r.id}
                    onClick={() => handleResolveReport(r.id)}
                    className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white shrink-0 transition"
                  >
                    {resolvingReportId === r.id ? 'Cerrando...' : 'Resolver'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {section === 'buzon' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {['Todos', ...TICKET_CATEGORIES].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setBuzonFilter(cat)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition shrink-0 ${
                    buzonFilter === cat
                      ? 'bg-rose-600 border-rose-500 text-white'
                      : 'bg-[#161616] border-white/10 text-zinc-400 hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={loadBuzon}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-300 flex items-center gap-1.5 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingBuzon ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
          </div>

          {loadingBuzon ? (
            <div className="bg-[#161616] border border-white/10 rounded-3xl p-8 text-center text-xs text-zinc-400">
              Cargando buzón de usuarios...
            </div>
          ) : filteredBuzonTickets.length === 0 ? (
            <div className="bg-[#161616] border border-white/10 rounded-3xl p-8 text-center text-sm text-zinc-500">
              No hay solicitudes en esta categoría.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredBuzonTickets.map((t) => (
                <div
                  key={t.id}
                  className="bg-[#161616] border border-white/10 rounded-2xl p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 mb-1">
                        <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] font-semibold text-zinc-300">
                          {t.categoria}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            t.estado === 'Completado'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : t.estado === 'En proceso'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {t.estado || 'Pendiente'}
                        </span>
                      </div>
                      <p className="text-sm font-bold text-white">
                        {t.titulo}
                        {t.episodio ? ` · ${t.episodio}` : ''}
                      </p>
                      {t.nota && <p className="text-xs text-zinc-300 mt-0.5">{t.nota}</p>}
                      <p className="text-[11px] text-zinc-500 mt-1">
                        {t.usuario_email || 'Invitado'} ·{' '}
                        {t.created_at
                          ? new Date(t.created_at).toLocaleDateString('es-PE')
                          : 'Hoy'}
                      </p>
                    </div>
                    {t.imagen_url && (
                      <button
                        type="button"
                        onClick={() => setLightboxImage(t.imagen_url)}
                        title="Ampliar imagen adjunta"
                        className="shrink-0 rounded-xl overflow-hidden border border-white/15 bg-[#0A0A0A] hover:border-rose-400/60 transition"
                      >
                        <img
                          src={t.imagen_url}
                          alt="Adjunto de usuario"
                          loading="lazy"
                          className="w-20 h-20 object-cover"
                        />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={async () => {
                        await updateSupportTicketStatus(t.id, 'En proceso');
                        setBuzonTickets((prev) =>
                          prev.map((x) => (x.id === t.id ? { ...x, estado: 'En proceso' } : x))
                        );
                      }}
                      className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-xs font-semibold transition"
                    >
                      En proceso
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await updateSupportTicketStatus(t.id, 'Completado');
                        setBuzonTickets((prev) =>
                          prev.map((x) => (x.id === t.id ? { ...x, estado: 'Completado' } : x))
                        );
                      }}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/40 text-emerald-300 text-xs font-semibold transition"
                    >
                      Completado
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteSupportTicket(t.id);
                        setBuzonTickets((prev) => prev.filter((x) => x.id !== t.id));
                      }}
                      className="px-3 py-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/40 text-rose-300 text-xs font-semibold transition"
                    >
                      Eliminar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {section === 'config' && (
        <form
          onSubmit={handleSaveAppConfig}
          className="bg-[#161616] border border-white/10 rounded-3xl p-5 space-y-4 max-w-xl"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">
              Configuración Global de KronoAnime
            </h3>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowConfigSql((prev) => !prev)}
                className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-medium flex items-center gap-1.5 transition ${
                  showConfigSql
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                    : 'bg-white/5 hover:bg-white/10 border-white/10 text-zinc-300'
                }`}
              >
                <Database className="w-3.5 h-3.5" />
                SQL / RLS
              </button>
              <button
                type="button"
                onClick={loadAppConfig}
                disabled={loadingConfig}
                title="Recargar configuración"
                className="p-2 rounded-xl bg-white/5 hover:bg-white/10 disabled:opacity-50 text-zinc-300 transition"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingConfig ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {loadingConfig ? (
            <p className="text-xs text-zinc-400">Cargando configuración...</p>
          ) : (
            <>
              {configStatus && (
                <div
                  className={`rounded-2xl p-3.5 border space-y-2 ${
                    configStatus.kind === 'empty'
                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                      : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          configStatus.kind === 'empty' ? 'text-amber-400' : 'text-rose-400'
                        }`}
                      />
                      <div className="space-y-1">
                        <p className="text-xs font-semibold">{configStatus.title}</p>
                        <p className="text-[11px] leading-relaxed opacity-90">
                          {configStatus.message}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={loadAppConfig}
                      className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-medium shrink-0 transition"
                    >
                      Reintentar
                    </button>
                  </div>
                </div>
              )}

              {(showConfigSql || configStatus?.needsSql) && (
                <div className="rounded-2xl bg-[#0A0A0A] border border-amber-500/30 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-amber-300">
                      SQL para crear configuracion_app y políticas RLS
                    </p>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(CONFIGURACION_APP_SQL);
                          setCopiedConfigSql(true);
                          setTimeout(() => setCopiedConfigSql(false), 2000);
                        } catch {
                          showNotice('error', 'No se pudo copiar automáticamente; selecciona el SQL manualmente.');
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-[11px] font-medium text-amber-200 flex items-center gap-1 transition"
                    >
                      {copiedConfigSql ? (
                        <>
                          <Check className="w-3 h-3" />
                          Copiado
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          Copiar SQL
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    Pega y ejecuta este script en el SQL Editor de Supabase para habilitar lectura pública y escritura exclusiva para administradores:
                  </p>
                  <pre className="max-h-56 overflow-auto rounded-xl bg-[#111111] border border-white/10 p-3 text-[10px] leading-relaxed text-zinc-300 font-mono whitespace-pre">
                    {CONFIGURACION_APP_SQL}
                  </pre>
                </div>
              )}
              <label className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[#0A0A0A] border border-white/10 cursor-pointer">
                <span className="text-xs font-medium text-zinc-200">
                  Mostrar banner superior de anuncios
                </span>
                <input
                  type="checkbox"
                  checked={appConfig.banner_activo}
                  onChange={(e) =>
                    setAppConfig({ ...appConfig, banner_activo: e.target.checked })
                  }
                  className="w-4 h-4 accent-rose-600"
                />
              </label>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">Texto del banner</label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {[
                    '¡Nuevos capítulos en HD disponibles!',
                    'Estrenos semanales añadidos hoy',
                    'Mantenimiento programado en breve',
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        setAppConfig({ ...appConfig, banner_activo: true, banner_texto: preset })
                      }
                      className="px-2.5 py-1 rounded-lg bg-[#0A0A0A] hover:bg-white/10 border border-white/10 text-[10px] text-zinc-300 transition"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={appConfig.banner_texto}
                  onChange={(e) =>
                    setAppConfig({ ...appConfig, banner_texto: e.target.value })
                  }
                  className="w-full bg-[#0A0A0A] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white"
                />
              </div>

              <div className="rounded-2xl bg-[#0A0A0A] border border-white/10 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-medium text-zinc-200">
                      Datos privados de Apoya a Jox-max
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      Ocultos por seguridad para no exponer WhatsApp ni Yape en pantalla.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSensitiveConfig((prev) => !prev)}
                    className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-medium text-zinc-200 flex items-center gap-1.5 shrink-0 transition"
                  >
                    {showSensitiveConfig ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5 text-zinc-400" />
                        Ocultar
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5 text-zinc-400" />
                        Mostrar
                      </>
                    )}
                  </button>
                </div>

                {showSensitiveConfig ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">WhatsApp Admin</label>
                      <input
                        type="text"
                        value={appConfig.whatsapp_numero}
                        onChange={(e) =>
                          setAppConfig({ ...appConfig, whatsapp_numero: e.target.value })
                        }
                        className="w-full bg-[#161616] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">Número Yape / Plin</label>
                      <input
                        type="text"
                        value={appConfig.yape_numero}
                        onChange={(e) =>
                          setAppConfig({ ...appConfig, yape_numero: e.target.value })
                        }
                        placeholder="9XXXXXXXX"
                        className="w-full bg-[#161616] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs text-zinc-400 mb-1">URL imagen QR Yape/Plin</label>
                      <input
                        type="text"
                        value={appConfig.yape_qr_url}
                        onChange={(e) =>
                          setAppConfig({ ...appConfig, yape_qr_url: e.target.value })
                        }
                        placeholder="./yape-qr.png o https://..."
                        className="w-full bg-[#161616] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div className="bg-[#161616] border border-white/5 rounded-xl px-3.5 py-2.5">
                      <span className="block text-[10px] text-zinc-500">Yape / Plin Jox-max</span>
                      <span className="text-sm text-zinc-400 tracking-widest">••••••</span>
                    </div>
                    <div className="bg-[#161616] border border-white/5 rounded-xl px-3.5 py-2.5">
                      <span className="block text-[10px] text-zinc-500">WhatsApp Admin</span>
                      <span className="text-sm text-zinc-400 tracking-widest">•••••••••••</span>
                    </div>
                  </div>
                )}
              </div>

              <div className="rounded-2xl bg-[#0A0A0A] border border-white/10 p-3.5 space-y-3">
                <p className="text-xs font-medium text-zinc-200">
                  Publicidad (Adsterra / Monetag) y CPM
                </p>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">
                    CPM estimado (S/ por 1,000 impresiones)
                  </label>
                  <input
                    type="text"
                    value={appConfig.cpm_anuncios}
                    onChange={(e) =>
                      setAppConfig({ ...appConfig, cpm_anuncios: e.target.value })
                    }
                    className="w-full bg-[#161616] border border-white/10 rounded-xl px-3.5 py-2 text-sm text-white"
                  />
                </div>
                <div className="pt-2 border-t border-white/10 space-y-2.5">
                  <p className="text-xs font-semibold text-amber-300">
                    Anuncio Pre-roll (Al abrir el reproductor · sin cortes intermedios ni en Inicio)
                  </p>
                  <input
                    type="text"
                    value={appConfig.ad_preroll_url}
                    onChange={(e) =>
                      setAppConfig({ ...appConfig, ad_preroll_url: e.target.value })
                    }
                    placeholder="URL MP4 o script personalizado de Pre-roll (opcional; por defecto usa Adsterra 320x50)"
                    className="w-full bg-[#161616] border border-white/10 rounded-xl px-3 py-2 text-xs text-white"
                  />
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">
                      Script HTML/JS alternativo de Pre-roll (opcional)
                    </label>
                    <textarea
                      rows={2}
                      value={appConfig.ad_interstitial_script}
                      onChange={(e) =>
                        setAppConfig({ ...appConfig, ad_interstitial_script: e.target.value })
                      }
                      placeholder="<script>...</script> (opcional)"
                      className="w-full bg-[#161616] border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono"
                    />
                  </div>
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[#0A0A0A] border border-rose-500/25 cursor-pointer">
                <span className="text-xs font-medium text-rose-300">
                  Activar Modo Mantenimiento
                </span>
                <input
                  type="checkbox"
                  checked={appConfig.modo_mantenimiento}
                  onChange={(e) =>
                    setAppConfig({
                      ...appConfig,
                      modo_mantenimiento: e.target.checked,
                    })
                  }
                  className="w-4 h-4 accent-rose-600"
                />
              </label>

              <button
                type="submit"
                disabled={savingConfig}
                className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-sm font-semibold text-white transition flex items-center justify-center gap-2"
              >
                <Save className="w-4 h-4" />
                {savingConfig ? 'Guardando...' : 'Guardar configuración'}
              </button>
            </>
          )}
        </form>
      )}
      {lightboxImage && (
        <div
          onClick={() => setLightboxImage('')}
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxImage('')}
            aria-label="Cerrar imagen"
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxImage}
            alt="Vista ampliada"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[85vh] rounded-2xl object-contain border border-white/15 shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
