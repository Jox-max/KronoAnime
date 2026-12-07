const MAX_PROMPT_CHARS = 6000;
const MAX_PAYLOAD_BYTES = 48000;

/**
 * Strips markdown code fences (```json ... ```) and trims whitespace.
 */
export function stripMarkdownCodeFences(rawText) {
  if (typeof rawText !== 'string') return '';
  let text = rawText.replace(/^\uFEFF/, '').trim();

  const fencedMatch = text.match(/```(?:json|JSON|javascript|js)?\s*\n?([\s\S]*?)```/);
  if (fencedMatch && fencedMatch[1]) {
    return fencedMatch[1].trim();
  }

  // Handle unclosed opening fence (common in truncated AI responses)
  const openFenceMatch = text.match(/^```(?:json|JSON|javascript|js)?\s*\n?([\s\S]*)$/);
  if (openFenceMatch && openFenceMatch[1]) {
    return openFenceMatch[1].trim();
  }

  return text;
}

/**
 * Extracts the outermost JSON candidate ({...} or [...]) from mixed prose.
 */
function extractJsonSubstring(text) {
  const firstObj = text.indexOf('{');
  const firstArr = text.indexOf('[');
  let start = -1;

  if (firstObj !== -1 && firstArr !== -1) {
    start = Math.min(firstObj, firstArr);
  } else {
    start = firstObj !== -1 ? firstObj : firstArr;
  }

  if (start === -1) return null;

  const openChar = text[start];
  const closeChar = openChar === '{' ? '}' : ']';
  const lastClose = text.lastIndexOf(closeChar);

  if (lastClose > start) {
    return text.slice(start, lastClose + 1);
  }
  return text.slice(start);
}

/**
 * Repairs truncated or slightly malformed JSON strings produced by LLMs
 * (e.g., trailing commas, missing closing brackets/braces, cut-off strings/elements).
 */
export function repairTruncatedJson(candidate) {
  if (!candidate || typeof candidate !== 'string') return null;

  let clean = candidate
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/,\s*([}\]])/g, '$1')
    .trim();

  // First try direct parse
  try {
    return { value: JSON.parse(clean), repaired: false };
  } catch {
    // Continue to state-machine repair
  }

  // Track string/brace/bracket state to cut cleanly at last valid boundary if truncated
  let inString = false;
  let escaped = false;
  const stack = [];
  let lastSafeArrayCommaIndex = -1;
  let lastSafeObjCommaIndex = -1;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{' || ch === '[') {
      stack.push(ch);
    } else if (ch === '}' || ch === ']') {
      const top = stack[stack.length - 1];
      if ((ch === '}' && top === '{') || (ch === ']' && top === '[')) {
        stack.pop();
      }
    } else if (ch === ',') {
      const top = stack[stack.length - 1];
      if (top === '[') lastSafeArrayCommaIndex = i;
      if (top === '{') lastSafeObjCommaIndex = i;
    }
  }

  // Attempt 1: close open string/property and close remaining brackets
  const buildClosedAttempt = (slice) => {
    let s = slice.trim().replace(/,\s*$/, '');
    // Check if inside string
    let strOpen = false;
    let esc = false;
    const st = [];
    for (let i = 0; i < s.length; i += 1) {
      const ch = s[i];
      if (strOpen) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') strOpen = false;
        continue;
      }
      if (ch === '"') strOpen = true;
      else if (ch === '{' || ch === '[') st.push(ch);
      else if (ch === '}' || ch === ']') st.pop();
    }

    if (strOpen) {
      if (s.endsWith('\\')) s = s.slice(0, -1);
      s += '"';
    }

    // Remove dangling key without value like `"sinopsis":` or `"sinopsis"` at end of object
    s = s.replace(/,\s*"[^"]*"\s*:\s*$/, '');
    s = s.replace(/,\s*"[^"]*"\s*$/, '');
    s = s.replace(/,\s*([}\]])/g, '$1').replace(/,\s*$/, '');

    // Recompute stack after cleanup
    const finalStack = [];
    let isStr = false;
    let isEsc = false;
    for (let i = 0; i < s.length; i += 1) {
      const ch = s[i];
      if (isStr) {
        if (isEsc) isEsc = false;
        else if (ch === '\\') isEsc = true;
        else if (ch === '"') isStr = false;
        continue;
      }
      if (ch === '"') isStr = true;
      else if (ch === '{' || ch === '[') finalStack.push(ch);
      else if (ch === '}' || ch === ']') finalStack.pop();
    }

    let suffix = '';
    for (let i = finalStack.length - 1; i >= 0; i -= 1) {
      suffix += finalStack[i] === '{' ? '}' : ']';
    }

    try {
      return JSON.parse(s + suffix);
    } catch {
      return null;
    }
  };

  const attempt1 = buildClosedAttempt(clean);
  if (attempt1 !== null) {
    return { value: attempt1, repaired: true };
  }

  // Attempt 2: truncate at last comma inside array or object
  const cutCandidates = [lastSafeArrayCommaIndex, lastSafeObjCommaIndex]
    .filter((idx) => idx > 0)
    .sort((a, b) => b - a);

  for (const cutIdx of cutCandidates) {
    const attempt2 = buildClosedAttempt(clean.slice(0, cutIdx));
    if (attempt2 !== null) {
      return { value: attempt2, repaired: true };
    }
  }

  return null;
}

/**
 * Parses and recovers AI responses even if wrapped in markdown fences,
 * surrounded by prose, or truncated mid-JSON.
 */
export function parseAiResponsePayload(rawInput) {
  if (rawInput == null) return { parsed: null, repaired: false, rawText: '' };

  if (typeof rawInput === 'object' && !Array.isArray(rawInput)) {
    const hasStructuredActions =
      Array.isArray(rawInput.actions) ||
      Array.isArray(rawInput.catalogo) ||
      Array.isArray(rawInput.items);

    if (hasStructuredActions && !rawInput.raw && !rawInput.rawText) {
      return { parsed: rawInput, repaired: false, rawText: '' };
    }

    const nestedText =
      rawInput.rawText ||
      rawInput.raw ||
      rawInput.text ||
      rawInput.content ||
      rawInput.reply ||
      '';

    if (typeof nestedText === 'string' && (nestedText.includes('{') || nestedText.includes('['))) {
      const stripped = stripMarkdownCodeFences(nestedText);
      const sub = extractJsonSubstring(stripped);
      if (sub) {
        const res = repairTruncatedJson(sub);
        if (res && res.value && typeof res.value === 'object') {
          const merged = Array.isArray(res.value)
            ? { ...rawInput, actions: res.value }
            : { ...rawInput, ...res.value };
          return {
            parsed: merged,
            repaired: res.repaired,
            extractedFromText: !hasStructuredActions,
            rawText: nestedText,
          };
        }
      }
    }

    return { parsed: rawInput, repaired: false, rawText: String(rawInput.reply || '') };
  }

  if (typeof rawInput === 'string') {
    const stripped = stripMarkdownCodeFences(rawInput);
    const sub = extractJsonSubstring(stripped);
    if (sub) {
      const res = repairTruncatedJson(sub);
      if (res) {
        return {
          parsed: res.value,
          repaired: res.repaired,
          extractedFromText: true,
          rawText: rawInput,
        };
      }
    }
    return { parsed: { reply: rawInput }, repaired: false, rawText: rawInput };
  }

  return { parsed: null, repaired: false, rawText: String(rawInput) };
}

export function isPlaceholderImageUrl(value) {
  if (typeof value !== 'string') return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (/^data:image\/svg\+xml/i.test(trimmed)) return true;
  if (!isValidHttpUrl(trimmed)) return true;

  const lower = trimmed.toLowerCase();
  const blockedPatterns = [
    'placeholder',
    'placehold.co',
    'placehold.it',
    'via.placeholder',
    'dummyimage',
    'fakeimg',
    'picsum.photos',
    'loremflickr',
    'clapper',
    'claqueta',
    'no-image',
    'noimage',
    'no_image',
    'default-poster',
    'default_poster',
    'default-cover',
    'imagen-no-disponible',
    'example.com',
    'istockphoto',
    'shutterstock',
    'vecteezy',
    'depositphotos',
    '123rf.com',
  ];

  return blockedPatterns.some((pattern) => lower.includes(pattern));
}

export function verifyImageUrlLoads(url, timeoutMs = 4500) {
  if (isPlaceholderImageUrl(url)) return Promise.resolve(false);
  if (typeof Image === 'undefined') return Promise.resolve(true);

  return new Promise((resolve) => {
    let settled = false;
    const img = new Image();
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        img.src = '';
        resolve(false);
      }
    }, timeoutMs);

    img.onload = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(img.naturalWidth > 0 && img.naturalHeight > 0);
      }
    };
    img.onerror = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(false);
      }
    };
    img.src = url.trim();
  });
}

function isValidHttpUrl(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function parseStrictBoolean(val, fallback = false) {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val === 1;
  if (typeof val === 'string') {
    const low = val.trim().toLowerCase();
    if (low === 'true' || low === '1' || low === 'si' || low === 'sí') return true;
    if (low === 'false' || low === '0' || low === 'no') return false;
  }
  return fallback;
}

/**
 * Validates and normalizes all catalog fields, handling aliases such as
 * imagen_url / portada_url, descripcion / sinopsis, calificacion / puntuacion,
 * banner_url, en_portada, and anio.
 */
export function validateAndNormalizeCatalogPayload(
  rawItem,
  { requireTitle = true, requireValidCover = false, requireCompleteMeta = false } = {}
) {
  const warnings = [];
  const item = rawItem && typeof rawItem === 'object' ? rawItem : {};

  const titulo = String(item.titulo ?? item.title ?? '').trim();
  if (requireTitle && !titulo) {
    return { valid: false, error: 'El campo "titulo" es obligatorio.', data: null, warnings };
  }

  const rawPoster = String(
    item.imagen_url ?? item.portada_url ?? item.poster_url ?? item.image_url ?? ''
  ).trim();
  let imagen_url = '';
  if (rawPoster) {
    if (isValidHttpUrl(rawPoster) && !isPlaceholderImageUrl(rawPoster)) {
      imagen_url = rawPoster;
    } else {
      warnings.push(`URL de portada/imagen placeholder o inválida rechazada (${rawPoster.slice(0, 40)}).`);
    }
  }

  if (requireValidCover && !imagen_url) {
    return {
      valid: false,
      error: 'No encontré la portada oficial, sube una imagen válida',
      data: null,
      warnings,
    };
  }

  const rawBanner = String(item.banner_url ?? item.banner ?? '').trim();
  let banner_url = '';
  if (rawBanner) {
    if (isValidHttpUrl(rawBanner) && !isPlaceholderImageUrl(rawBanner)) {
      banner_url = rawBanner;
    } else {
      warnings.push('URL de banner inválida o placeholder ignorada; se usará la portada.');
    }
  }
  if (!banner_url && imagen_url) {
    banner_url = imagen_url;
  }

  const sinopsis = String(item.descripcion ?? item.sinopsis ?? item.synopsis ?? '').trim();

  const rawAnio = item.anio ?? item.year;
  let anio = null;
  if (rawAnio !== undefined && rawAnio !== null && String(rawAnio).trim() !== '') {
    const parsedYear = Number.parseInt(String(rawAnio).trim(), 10);
    if (Number.isFinite(parsedYear) && parsedYear >= 1950 && parsedYear <= 2100) {
      anio = parsedYear;
    } else {
      warnings.push(`Año inválido ("${rawAnio}") omitido.`);
    }
  }

  if (requireCompleteMeta && (!anio || sinopsis.length < 10)) {
    return {
      valid: false,
      error: `Faltan datos oficiales completos (año y sinopsis real) para "${titulo || 'este anime'}".`,
      data: null,
      warnings,
    };
  }

  const rawScore = item.calificacion ?? item.puntuacion ?? item.rating ?? item.score;
  let calificacion = 8.0;
  if (rawScore !== undefined && rawScore !== null && String(rawScore).trim() !== '') {
    const numScore = Number(String(rawScore).replace(',', '.'));
    if (Number.isFinite(numScore)) {
      calificacion = Math.round(Math.min(10, Math.max(0, numScore)) * 10) / 10;
    } else {
      warnings.push(`Puntuación inválida ("${rawScore}"), ajustada a 8.0.`);
    }
  }

  const rawTipo = String(item.tipo ?? 'Anime').trim().toLowerCase();
  const tipo = rawTipo.includes('pel') || rawTipo === 'movie' ? 'Película' : 'Anime';

  let genero = '';
  if (Array.isArray(item.genero ?? item.generos)) {
    genero = (item.genero ?? item.generos)
      .map((g) => String(g || '').trim())
      .filter(Boolean)
      .join(', ');
  } else {
    genero = String(item.genero ?? item.generos ?? '').trim();
  }

  const en_portada = parseStrictBoolean(item.en_portada, false);

  const payload = {
    ...(titulo ? { titulo } : {}),
    descripcion: sinopsis,
    imagen_url,
    banner_url,
    tipo,
    genero,
    anio,
    calificacion,
    en_portada,
  };

  return {
    valid: true,
    error: null,
    warnings,
    data: payload,
    // Keep alias view in case caller inspects canonical/alias names
    aliases: {
      portada_url: imagen_url,
      sinopsis,
      puntuacion: calificacion,
    },
  };
}

/**
 * Compacts catalog array before sending to admin-ai to prevent oversized requests
 * and token exhaustion.
 */
export function buildCompactCatalogContext(catalog = []) {
  return (catalog || []).slice(0, 120).map((item) => ({
    id: item.id,
    titulo: item.titulo,
    tipo: item.tipo || 'Anime',
    anio: item.anio ?? null,
    calificacion: Number(item.calificacion ?? item.puntuacion ?? 0),
    en_portada: Boolean(item.en_portada),
    genero: item.genero || '',
  }));
}

/**
 * Checks whether an AI request is too large before sending it to the Edge Function.
 */
export function validateAiRequestSize(promptText, compactCatalog) {
  const text = (promptText || '').trim();
  if (text.length > MAX_PROMPT_CHARS) {
    return {
      ok: false,
      message: `La petición es demasiado grande (${text.length} caracteres; máximo recomendado ${MAX_PROMPT_CHARS}). Divide tu solicitud en mensajes más cortos o usa la pestaña Capítulos → Carga masiva.`,
    };
  }

  const urlCount = (text.match(/https?:\/\//gi) || []).length;
  if (urlCount > 35) {
    return {
      ok: false,
      message: `Tu mensaje contiene ${urlCount} enlaces. Es demasiado grande para procesarlo en una sola respuesta de la IA; pega grupos de máximo 25 enlaces o usa Capítulos → Carga masiva.`,
    };
  }

  try {
    const serialized = JSON.stringify({ prompt: text, catalog: compactCatalog });
    if (serialized.length > MAX_PAYLOAD_BYTES) {
      return {
        ok: false,
        message: 'La petición supera el tamaño máximo permitido. Resume tu mensaje o divide la tarea en lotes más pequeños.',
      };
    }
  } catch {
    return {
      ok: false,
      message: 'No se pudo preparar la petición para la IA.',
    };
  }

  return { ok: true, message: '' };
}

/**
 * Extracts readable error text or recoverable JSON from Supabase FunctionsHttpError.
 */
export async function extractEdgeFunctionErrorDetails(error) {
  let status = null;
  let rawBody = '';

  try {
    const ctx = error?.context;
    if (ctx && typeof ctx === 'object') {
      status = ctx.status || null;
      if (typeof ctx.clone === 'function') {
        rawBody = await ctx.clone().text();
      } else if (typeof ctx.text === 'function' && !ctx.bodyUsed) {
        rawBody = await ctx.text();
      }
    }
  } catch {
    // Ignore body read errors
  }

  let parsedBody = null;
  if (rawBody) {
    const attempt = parseAiResponsePayload(rawBody);
    parsedBody = attempt.parsed;
  }

  const rawMessage =
    parsedBody?.error ||
    parsedBody?.message ||
    rawBody ||
    error?.message ||
    'Error desconocido al conectar con admin-ai.';

  return {
    status,
    rawBody,
    parsedBody,
    friendlyMessage: formatFriendlyAiError(rawMessage, status),
  };
}

/**
 * Translates technical JSON/LLM/network errors into clear Spanish messages.
 */
export function formatFriendlyAiError(message, status = null) {
  const msg = String(message || '');
  const lower = msg.toLowerCase();

  if (
    status === 413 ||
    lower.includes('too large') ||
    lower.includes('payload') ||
    lower.includes('context_length') ||
    lower.includes('maximum context') ||
    lower.includes('request entity')
  ) {
    return 'La petición es demasiado grande para el modelo de IA. Reduce el texto o divide los capítulos en lotes más pequeños (máx. 20-25 por mensaje).';
  }

  if (
    lower.includes("expected ',' or ']'") ||
    lower.includes('unexpected end of json') ||
    lower.includes('unterminated string') ||
    lower.includes('unexpected token') ||
    lower.includes('json') ||
    lower.includes('max_tokens')
  ) {
    return 'La respuesta de la IA fue demasiado larga y llegó incompleta antes de cerrarse el JSON. Divide tu petición en partes más pequeñas (por ejemplo, agrega 1 anime o 15-20 capítulos por vez).';
  }

  if (status === 429 || lower.includes('rate limit') || lower.includes('rate_limit')) {
    return 'Se alcanzó el límite temporal de peticiones de la IA. Espera unos segundos e intenta de nuevo.';
  }

  if (status === 502 || status === 504 || lower.includes('timeout') || lower.includes('timed out')) {
    return 'La IA tardó demasiado en responder (petición muy grande). Intenta con una instrucción más corta.';
  }

  if (lower.includes('non-2xx status code')) {
    return 'El asistente IA devolvió un error en el servidor. Verifica que la petición no sea demasiado grande e inténtalo de nuevo.';
  }

  return msg || 'No se pudo conectar con la IA.';
}
