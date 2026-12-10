// Tiempo real en toda la app: escucha los cambios de Firestore (onSnapshot) y vuelve a pintar la pantalla
// que se está viendo cuando cambian sus datos, sin recargar.
//
// Cada pantalla que puede actualizarse se registra con registrarVista(raiz, refrescar, { tipos, filtro }):
//   · tipos: qué datos la afectan ("visitas", "actualizaciones", "usuarios", "clientes", "despachos").
//   · filtro(cambios, tipos): opcional, para refrescar solo si el cambio le toca (p. ej. la visita abierta).
// Nunca se interrumpe a la persona: si está escribiendo, tiene un formulario, una hoja o un aviso abierto,
// o está registrando una visita, el refresco espera a que termine. Los cambios propios ya se pintan solos,
// por eso se ignoran las escrituras locales pendientes.
import { db, collection, doc, query, where, onSnapshot } from "../firebase.js";
import { COLECCIONES } from "../constants.js";
import { hoyISO, sumarDias } from "../utils/fechas.js";
import { obtenerClientes } from "./clientes-service.js";
import { huellaVisita } from "./visitas-service.js";

const DIAS_ADMIN = 120; // el administrador escucha las visitas de los últimos 4 meses en adelante
const ESPERA = 450;     // agrupa ráfagas de cambios en un solo refresco
const FORMULARIOS_EN_USO = "#form-resultado, #form-pendiente, #form-visita, #form-multi, #form-reprogramar, #form-editar, #registro";

let vista = null;        // { raiz, refrescar, tipos:Set, filtro }
let pendiente = null;    // { tipos:Set, cambios:[] } acumulado mientras no se puede refrescar
let temporizador = null;
let paradas = [];

export function registrarVista(raiz, refrescar, { tipos = ["visitas"], filtro = null } = {}) {
  vista = { raiz, refrescar, tipos: new Set(tipos), filtro };
}

function libre() {
  if (document.body.classList.contains("con-hoja") || document.querySelector(".modal-capa")) return false;
  const cont = document.querySelector("#contenido");
  if (!cont || cont.querySelector(FORMULARIOS_EN_USO)) return false;
  const a = document.activeElement;
  if (a && cont.contains(a) && a.matches("input, textarea, select, [contenteditable]")) return false;
  return true;
}

function avisar(tipo, cambios = []) {
  pendiente = pendiente || { tipos: new Set(), cambios: [] };
  pendiente.tipos.add(tipo);
  pendiente.cambios.push(...cambios);
  clearTimeout(temporizador);
  temporizador = setTimeout(intentar, ESPERA);
}

async function intentar() {
  if (!pendiente) return;
  const v = vista;
  if (!v || !v.raiz?.isConnected) { pendiente = null; return; }       // la pantalla ya no está: al volver se carga fresca
  const toca = [...pendiente.tipos].some((t) => v.tipos.has(t)) && (!v.filtro || v.filtro(pendiente.cambios, pendiente.tipos));
  if (!toca) { pendiente = null; return; }
  if (!libre()) { temporizador = setTimeout(intentar, 2500); return; } // espera a que termine lo que está haciendo
  pendiente = null;
  const cont = document.querySelector("#contenido");
  const y = window.scrollY;
  cont.style.minHeight = `${cont.offsetHeight}px`;                     // sin saltos mientras se vuelve a pintar
  try {
    if (v.tipos.has("clientes")) await obtenerClientes({ forzar: true }).catch(() => {});
    await v.refrescar();
  } catch (err) {
    console.error("No se pudo actualizar la pantalla:", err);
  } finally {
    requestAnimationFrame(() => { window.scrollTo(0, y); cont.style.minHeight = ""; });
  }
}

// Una escucha por tipo de dato. Las primeras respuestas (copia local y luego servidor) son la carga
// inicial, no cambios: la pantalla ya las muestra.
function escuchar(ref, tipo, mapear = () => []) {
  let base = false;
  const parar = onSnapshot(ref, (snap) => {
    const cambios = mapear(snap); // siempre se calcula, para llevar la huella de cada visita al día
    if (!base) { if (!snap.metadata.fromCache) base = true; return; }
    if (snap.metadata.hasPendingWrites) return; // escritura propia aún sin confirmar: la pantalla ya la muestra
    if (tipo === "visitas" && !cambios.length) return; // solo cambió un borrador
    avisar(tipo, cambios);
  }, (err) => console.warn(`Tiempo real (${tipo}) no disponible:`, err?.code || err));
  paradas.push(parar);
}

// Solo cuentan los cambios reales: el borrador que se guarda mientras alguien registra una visita no repinta pantallas.
const huellas = new Map();
const cambiosVisitas = (snap) => (snap.docChanges ? snap.docChanges() : []).filter((c) => {
  const h = c.type === "removed" ? null : huellaVisita(c.doc.data());
  const distinto = huellas.get(c.doc.id) !== h;
  if (h === null) huellas.delete(c.doc.id); else huellas.set(c.doc.id, h);
  return distinto;
}).map((c) => ({ id: c.doc.id, clienteId: c.doc.data()?.clienteId || null }));

export function iniciarTiempoReal(ctx) {
  detenerTiempoReal();
  huellas.clear();
  const visitas = collection(db, COLECCIONES.VISITAS);
  escuchar(ctx.esAdmin
    ? query(visitas, where("fechaProgramada", ">=", sumarDias(hoyISO(), -DIAS_ADMIN)))
    : query(visitas, where("coordinadorUid", "==", ctx.perfil.uid)), "visitas", cambiosVisitas);
  escuchar(doc(db, COLECCIONES.CONFIG, "clientes"), "clientes");
  escuchar(doc(db, COLECCIONES.CONFIG, "despachos"), "despachos");
  if (ctx.esAdmin) {
    escuchar(collection(db, COLECCIONES.USUARIOS), "usuarios");
    escuchar(collection(db, COLECCIONES.ACTUALIZACIONES), "actualizaciones",
      (snap) => (snap.docChanges ? snap.docChanges() : []).map((c) => ({ clienteId: c.doc.data()?.clienteId || null })));
  }
  window.addEventListener("focusout", alSoltar);
}

// Al terminar de escribir, si había un cambio esperando, se aplica.
function alSoltar() { if (pendiente) { clearTimeout(temporizador); temporizador = setTimeout(intentar, 600); } }

export function detenerTiempoReal() {
  paradas.forEach((p) => p());
  paradas = [];
  pendiente = null;
  vista = null;
  window.removeEventListener("focusout", alSoltar);
}
