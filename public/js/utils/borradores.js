// Borradores de lo que se lleva registrado en una visita. La copia principal va en la nube, dentro de la
// visita (visitas/{id}.borrador), para retomarla desde cualquier dispositivo; aquí se guarda además una
// copia en el dispositivo (IndexedDB) que protege lo último escrito si se cierra la página de golpe.
const BD = "cv-borradores", ALMACEN = "b";
const memoria = new Map();
let abierta = null;

function abrir() {
  if (abierta) return abierta;
  abierta = new Promise((resolve) => {
    try {
      const pet = indexedDB.open(BD, 1);
      pet.onupgradeneeded = () => pet.result.createObjectStore(ALMACEN);
      pet.onsuccess = () => resolve(pet.result);
      pet.onerror = () => resolve(null);
      pet.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
  return abierta;
}

async function operar(modo, fn) {
  const db = await abrir();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ALMACEN, modo);
      const pet = fn(tx.objectStore(ALMACEN));
      tx.oncomplete = () => resolve(pet?.result ?? null);
      tx.onerror = tx.onabort = () => resolve(null);
    } catch { resolve(null); }
  });
}

export async function leerBorrador(clave) {
  const r = await operar("readonly", (s) => s.get(clave));
  return r ?? memoria.get(clave) ?? null;
}

export async function guardarBorrador(clave, datos) {
  const valor = { ...datos, guardado: new Date().toISOString() };
  memoria.set(clave, valor);
  await operar("readwrite", (s) => s.put(valor, clave));
}

export async function borrarBorrador(clave) {
  memoria.delete(clave);
  await operar("readwrite", (s) => s.delete(clave));
}

// Borrador doble: copia rápida en el dispositivo (cada 0,4 s) y copia en la nube, dentro de la visita
// (cada pocos segundos y siempre al cambiar de paso o salir), para retomarlo desde cualquier dispositivo.
// remoto(datos) guarda en la nube. Al salir o esconder la página se envía de inmediato.
export function crearBorrador({ clave, leer, remoto, esperaRemota = 3000 }) {
  let tLocal = null, tRemoto = null, activo = true, ultimoRemoto = "";
  const datos = () => ({ ...leer(), guardado: new Date().toISOString() });
  const local = () => { if (activo) guardarBorrador(clave, datos()); };
  const nube = () => {
    if (!activo || !remoto) return;
    const d = datos();
    const firma = JSON.stringify({ ...d, guardado: "" });
    if (firma === ultimoRemoto) return; // nada nuevo: no se gasta una escritura
    ultimoRemoto = firma;
    Promise.resolve(remoto(d)).catch((err) => { ultimoRemoto = ""; console.warn("No se pudo guardar el borrador en la nube:", err); });
  };
  const ahora = () => { clearTimeout(tLocal); clearTimeout(tRemoto); local(); nube(); };
  const alOcultar = () => { if (document.visibilityState === "hidden") ahora(); };
  window.addEventListener("pagehide", ahora);
  document.addEventListener("visibilitychange", alOcultar);
  return {
    programar: () => {
      if (!activo) return;
      clearTimeout(tLocal); tLocal = setTimeout(local, 400);
      clearTimeout(tRemoto); tRemoto = setTimeout(nube, esperaRemota);
    },
    ahora,
    detener: () => {
      activo = false; clearTimeout(tLocal); clearTimeout(tRemoto);
      window.removeEventListener("pagehide", ahora);
      document.removeEventListener("visibilitychange", alOcultar);
    },
  };
}

// El más reciente entre la copia del dispositivo y la de la nube (la de otro dispositivo puede ser más nueva).
export async function cargarBorrador(clave, remoto) {
  const local = await leerBorrador(clave);
  if (!local) return remoto || null;
  if (!remoto) return local;
  return (remoto.guardado || "") > (local.guardado || "") ? remoto : local;
}
