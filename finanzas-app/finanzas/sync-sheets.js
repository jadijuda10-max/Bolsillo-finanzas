/* =========================================================================
   SYNC CON GOOGLE SHEETS
   -------------------------------------------------------------------------
   Guarda y carga el STATE completo desde el Apps Script backend.
   El flujo es:
     - Al cargar la app: intenta cargar desde Sheets; si falla, usa localStorage.
     - Después de cada acción (guardarEstado): guarda en localStorage Y en Sheets.
     - Sync manual: botón en Configuración para forzar carga desde Sheets.
   ========================================================================= */

const SYNC_KEY_URL  = 'cofre_sheets_url';
const SYNC_TIMEOUT  = 8000; // ms

let _syncInProgress = false;
let _syncTimer      = null;

// ---------- URL del backend ----------

function getSheetsUrl() {
  return localStorage.getItem(SYNC_KEY_URL) || '';
}

function setSheetsUrl(url) {
  localStorage.setItem(SYNC_KEY_URL, url);
}

function syncHabilitado() {
  return !!getSheetsUrl();
}

// ---------- PING (verificar conexión) ----------

async function syncPing(url) {
  // Apps Script puede redirigir; usamos redirect:'follow' (default en fetch)
  const res = await fetchConTimeout(url + '?action=ping', {
    method: 'GET',
    redirect: 'follow',
  }, SYNC_TIMEOUT);

  if (!res.ok && res.status !== 302) {
    throw new Error(`Error HTTP ${res.status}`);
  }

  let json;
  try {
    json = await res.json();
  } catch (e) {
    throw new Error('La URL no devolvió JSON válido. Verifica que la implementación de Apps Script sea correcta.');
  }

  if (!json.ok) throw new Error(json.error || 'El backend respondió con error.');
  return json;
}

// ---------- CARGAR desde Sheets ----------

async function syncCargar() {
  const url = getSheetsUrl();
  if (!url) return null;
  try {
    const res = await fetchConTimeout(url + '?action=load', {
      method: 'GET',
      redirect: 'follow',
    }, SYNC_TIMEOUT);
    const json = await res.json();
    if (!json.ok) throw new Error(json.error);
    return json.data; // null si no hay datos aún
  } catch (e) {
    console.warn('[Cofre Sync] No se pudo cargar desde Sheets:', e.message);
    return null;
  }
}

// ---------- GUARDAR en Sheets (debounce 3s para no saturar) ----------

function syncGuardar(state) {
  if (!syncHabilitado()) return;
  if (_syncTimer) clearTimeout(_syncTimer);
  _syncTimer = setTimeout(() => _syncGuardarAhora(state), 3000);
}

async function _syncGuardarAhora(state) {
  if (_syncInProgress) return;
  const url = getSheetsUrl();
  if (!url) return;
  _syncInProgress = true;
  actualizarIndicadorSync('saving');
  try {
    const res = await fetchConTimeout(url + '?action=save', {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: state }),
    }, SYNC_TIMEOUT);
    const json = await res.json();
    if (!json.ok) throw new Error(json.error);
    actualizarIndicadorSync('ok', json.savedAt);
  } catch (e) {
    console.warn('[Cofre Sync] No se pudo guardar en Sheets:', e.message);
    actualizarIndicadorSync('error', e.message);
  } finally {
    _syncInProgress = false;
  }
}

// ---------- CARGA INICIAL con prioridad Sheets > localStorage ----------

async function syncCargaInicial() {
  if (!syncHabilitado()) return false;
  actualizarIndicadorSync('loading');
  try {
    const datosSheets = await syncCargar();
    if (datosSheets) {
      // Comparar timestamps si ambos tienen datos
      const datosLocales = cargarEstadoLocalStorage();
      if (datosLocales && datosLocales._ts && datosSheets._ts) {
        if (new Date(datosSheets._ts) > new Date(datosLocales._ts)) {
          aplicarEstadoCargado(datosSheets);
          actualizarIndicadorSync('ok', datosSheets._ts);
          return true; // usamos los datos de Sheets
        }
      } else if (datosSheets) {
        aplicarEstadoCargado(datosSheets);
        actualizarIndicadorSync('ok', datosSheets._ts || '');
        return true;
      }
    }
    actualizarIndicadorSync('ok');
    return false;
  } catch (e) {
    actualizarIndicadorSync('error', e.message);
    return false;
  }
}

// ---------- INDICADOR VISUAL ----------

function actualizarIndicadorSync(estado, info) {
  const el = document.getElementById('syncIndicator');
  if (!el) return;
  const estados = {
    loading: { texto: 'Cargando desde Sheets...', color: 'var(--azul)',   icono: '⟳' },
    saving:  { texto: 'Guardando...',              color: 'var(--azul)',   icono: '⟳' },
    ok:      { texto: 'Sincronizado',              color: 'var(--verde)',  icono: '✓' },
    error:   { texto: 'Sin conexión (local)',      color: 'var(--naranja)',icono: '⚠' },
  };
  const cfg = estados[estado] || estados.ok;
  el.innerHTML = `<span style="color:${cfg.color}; font-size:11px;">${cfg.icono} ${cfg.texto}</span>`;
  el.title = info || '';
}

// ---------- FETCH CON TIMEOUT ----------

function fetchConTimeout(url, opciones, ms) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), ms);
  return fetch(url, { ...opciones, signal: controller.signal })
    .then(res => { clearTimeout(id); return res; })
    .catch(e => { clearTimeout(id); throw e; });
}

// ---------- HOOK: guardarEstado ahora también sincroniza ----------
// Esta función reemplaza la guardarEstado original de app-core.js
// solo cuando el sync está activo. Se llama desde configuracion al conectar.

function activarSyncHook() {
  const _guardarOriginal = window._guardarEstadoOriginal || guardarEstado;
  window._guardarEstadoOriginal = _guardarOriginal;

  window.guardarEstado = function() {
    // Añadir timestamp al estado antes de guardar
    STATE._ts = new Date().toISOString();
    localStorage.setItem('cofre_state', JSON.stringify(STATE));
    syncGuardar(STATE);
  };
}

function desactivarSyncHook() {
  if (window._guardarEstadoOriginal) {
    window.guardarEstado = window._guardarEstadoOriginal;
    delete window._guardarEstadoOriginal;
  }
}
