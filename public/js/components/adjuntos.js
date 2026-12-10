// Evidencias adjuntas (PQRS y gestión de pendientes): tomar fotografía o adjuntar archivo (imagen o PDF),
// varias, con vista previa y opción de quitar antes de guardar. Las fotos se comprimen como la evidencia
// de la visita; los PDF se guardan tal cual si caben (mismo límite que las fotos en Firestore).
import { esc, icono } from "../ui.js";
import { comprimirFoto, TAMANO_MAXIMO, obtenerArchivoVisita, subirAdjunto, retirarAdjunto } from "../services/fotos-service.js";

export const MAX_ADJUNTOS = 6;
const esPdf = (a) => a.tipo === "application/pdf";
const peso = (bytes) => (bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`);

function leerComoDataURL(archivo) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error("No se pudo leer el archivo."));
    r.readAsDataURL(archivo);
  });
}

async function prepararArchivo(archivo) {
  const nombre = archivo.name || `foto-${new Date().toISOString().slice(11, 19).replace(/:/g, "")}.jpg`;
  if (archivo.type?.startsWith("image/")) {
    const f = await comprimirFoto(archivo);
    return { nombre: nombre.replace(/\.[^.]+$/, "") + ".jpg", tipo: "image/jpeg", datos: f.datos, bytes: f.bytes, ancho: f.ancho, alto: f.alto };
  }
  if (archivo.type === "application/pdf" || /\.pdf$/i.test(nombre)) {
    const datos = await leerComoDataURL(archivo);
    if (datos.length > TAMANO_MAXIMO) throw new Error(`«${nombre}» pesa ${peso(archivo.size)}. El máximo para un PDF es ${peso(Math.round(TAMANO_MAXIMO * 0.74))}; adjunta una foto del documento.`);
    return { nombre, tipo: "application/pdf", datos, bytes: archivo.size };
  }
  throw new Error(`«${nombre}» no es una imagen ni un PDF.`);
}

// Abre la evidencia: imagen en un visor sobre la pantalla; PDF en una pestaña nueva.
export function verAdjunto(a) {
  if (esPdf(a)) {
    try {
      const bin = atob(a.datos.split(",")[1]);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      window.open(url, "_blank", "noopener");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch { /* PDF dañado */ }
    return;
  }
  const capa = document.createElement("div");
  capa.className = "modal-capa visor-capa";
  capa.innerHTML = `
    <figure class="visor" role="dialog" aria-modal="true" aria-label="${esc(a.nombre || "Evidencia")}">
      <img src="${a.datos}" alt="${esc(a.nombre || "Evidencia")}">
      <figcaption>${esc(a.nombre || "")}</figcaption>
      <button type="button" class="btn-icono visor-cerrar" aria-label="Cerrar">${icono("close", 20)}</button>
    </figure>`;
  const cerrar = () => { capa.remove(); document.removeEventListener("keydown", tecla); };
  const tecla = (e) => { if (e.key === "Escape") cerrar(); };
  capa.addEventListener("click", (e) => { if (e.target === capa || e.target.closest(".visor-cerrar")) cerrar(); });
  document.addEventListener("keydown", tecla);
  document.body.appendChild(capa);
  capa.querySelector(".visor-cerrar").focus();
}

const miniatura = (a, i, { quitar = false } = {}) => `
  <li class="adjunto ${esPdf(a) ? "es-pdf" : "es-img"}">
    <button type="button" class="adjunto-ver" data-ver="${i}" aria-label="Ver ${esc(a.nombre || "evidencia")}">
      ${esPdf(a) ? `<span class="adjunto-pdf">${icono("file", 28)}<b>PDF</b></span>` : a.datos ? `<img src="${a.datos}" alt="" loading="lazy">` : `<i class="giro"></i>`}
    </button>
    <span class="adjunto-nombre" title="${esc(a.nombre || "")}">${esc(a.nombre || "Evidencia")}</span>
    ${a.bytes ? `<small>${peso(a.bytes)}</small>` : ""}
    ${quitar ? `<button type="button" class="adjunto-quitar" data-quitar="${i}" aria-label="Quitar ${esc(a.nombre || "evidencia")}">${icono("close", 15)}</button>` : ""}
  </li>`;

// Selector editable. contenedor: elemento vacío donde se dibuja. alCambiar(lista) avisa cada cambio.
// Con visitaId/grupo/ctx, cada archivo se sube a visitas/{id}/fotos apenas se agrega (borrador en la nube),
// y lista() devuelve solo referencias livianas { id, nombre, tipo, bytes, subido } para guardar en el borrador.
export function crearAdjuntos(contenedor, { titulo = "Evidencias", ayuda = "", alCambiar = () => {}, visitaId = null, grupo = "adjunto", ctx = null } = {}) {
  let lista = [];
  let ocupado = 0;
  contenedor.classList.add("adjuntos");
  contenedor.innerHTML = `
    <div class="adjuntos-cabeza">
      <span class="adj-ico" aria-hidden="true">${icono("image", 18)}</span>
      <div class="adj-titulo"><strong>${esc(titulo)}</strong>${ayuda ? `<small>${esc(ayuda)}</small>` : ""}</div>
      <span class="adjuntos-contador" aria-live="polite"></span>
    </div>
    <div class="adjuntos-botones">
      <button type="button" class="adj-accion" data-adj="camara">
        <span class="adj-accion-ico" aria-hidden="true">${icono("camera", 20)}</span>
        <span class="adj-accion-texto"><strong>Tomar fotografía</strong><small>Con la cámara</small></span>
      </button>
      <button type="button" class="adj-accion" data-adj="archivo">
        <span class="adj-accion-ico" aria-hidden="true">${icono("file", 20)}</span>
        <span class="adj-accion-texto"><strong>Adjuntar archivo</strong><small>Imagen o PDF</small></span>
      </button>
      <input type="file" accept="image/*" capture="environment" data-entrada="camara" hidden>
      <input type="file" accept="image/*,application/pdf,.pdf" multiple data-entrada="archivo" hidden>
    </div>
    <p class="adjuntos-error" role="alert" hidden></p>
    <ul class="adjuntos-lista"></ul>`;
  const ul = contenedor.querySelector(".adjuntos-lista");
  const error = contenedor.querySelector(".adjuntos-error");
  const mostrarError = (msj) => { error.textContent = msj; error.hidden = !msj; };

  const pintar = () => {
    ul.innerHTML = lista.map((a, i) => miniatura(a, i, { quitar: true })).join("")
      + (ocupado ? Array.from({ length: ocupado }, () => `<li class="adjunto cargando"><span class="adjunto-ver"><i class="giro"></i></span><span class="adjunto-nombre">Procesando…</span></li>`).join("") : "");
    const lleno = lista.length + ocupado >= MAX_ADJUNTOS;
    contenedor.querySelectorAll("[data-adj]").forEach((b) => { b.disabled = lleno; });
    contenedor.dataset.cantidad = lista.length;
    contenedor.querySelector(".adjuntos-contador").textContent = lista.length ? `${lista.length} de ${MAX_ADJUNTOS}` : `Opcional · hasta ${MAX_ADJUNTOS}`;
    contenedor.classList.toggle("con-adjuntos", lista.length > 0);
  };

  const agregar = async (archivos) => {
    mostrarError("");
    const cupo = MAX_ADJUNTOS - lista.length - ocupado;
    const tomar = [...archivos].slice(0, Math.max(0, cupo));
    if (archivos.length > tomar.length) mostrarError(`Puedes adjuntar hasta ${MAX_ADJUNTOS} evidencias.`);
    ocupado += tomar.length;
    pintar();
    const errores = [];
    for (const archivo of tomar) {
      try {
        const item = { id: `${grupo}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, ...(await prepararArchivo(archivo)) };
        if (visitaId && ctx) {
          item.subido = true;
          subirAdjunto(visitaId, item, grupo, ctx).catch((err) => { console.error(err); item.subido = false; });
        }
        lista.push(item);
      } catch (err) { errores.push(err.message); }
      ocupado--;
      pintar();
    }
    if (errores.length) mostrarError(errores.join(" "));
    alCambiar(lista);
  };

  contenedor.querySelectorAll("[data-adj]").forEach((b) => b.addEventListener("click", () => contenedor.querySelector(`[data-entrada="${b.dataset.adj}"]`).click()));
  contenedor.querySelectorAll("[data-entrada]").forEach((inp) => inp.addEventListener("change", () => {
    const archivos = [...inp.files];
    inp.value = "";
    if (archivos.length) agregar(archivos);
  }));
  ul.addEventListener("click", (e) => {
    const q = e.target.closest("[data-quitar]");
    if (q) {
      const [fuera] = lista.splice(Number(q.dataset.quitar), 1);
      if (fuera?.subido && visitaId && ctx) retirarAdjunto(visitaId, fuera.id, ctx).catch(console.error);
      mostrarError(""); pintar(); alCambiar(lista); return;
    }
    const v = e.target.closest("[data-ver]");
    if (v) {
      const a = lista[Number(v.dataset.ver)];
      if (a?.datos) verAdjunto(a);
      else if (a && visitaId) obtenerArchivoVisita(visitaId, a.id).then((f) => { if (f?.datos) { a.datos = f.datos; verAdjunto(a); } });
    }
  });
  pintar();

  // Miniaturas de lo que viene del borrador en la nube (sin los datos): se descargan una por una.
  const completarDatos = () => lista.filter((a) => !a.datos && visitaId).forEach((a) => {
    obtenerArchivoVisita(visitaId, a.id).then((f) => {
      if (!f?.datos) return;
      a.datos = f.datos;
      if (!esPdf(a)) pintar();
    }).catch(() => {});
  });

  return {
    lista: () => lista.slice(),
    referencias: () => lista.map(({ id, nombre, tipo, bytes, subido }) => ({ id, nombre, tipo, bytes, subido: !!subido })),
    cargar: (items = []) => { lista = items.slice(0, MAX_ADJUNTOS).map((a) => ({ ...a })); pintar(); completarDatos(); },
    ocupado: () => ocupado > 0,
  };
}

// Galería de solo lectura (informe de visita): carga cada evidencia desde visitas/{id}/fotos/{archivoId}.
export function htmlGaleria(items = [], clave = "") {
  if (!items.length) return "";
  return `<ul class="adjuntos-lista adjuntos-galeria" data-galeria="${esc(clave)}">${items.map((a) => `
    <li class="adjunto ${esPdf(a) ? "es-pdf" : "es-img"}" data-archivo="${esc(a.id)}">
      <button type="button" class="adjunto-ver" aria-label="Ver ${esc(a.nombre || "evidencia")}" disabled>
        ${esPdf(a) ? `<span class="adjunto-pdf">${icono("file", 26)}<b>PDF</b></span>` : `<i class="giro"></i>`}
      </button>
      <span class="adjunto-nombre" title="${esc(a.nombre || "")}">${esc(a.nombre || "Evidencia")}</span>
    </li>`).join("")}</ul>`;
}

export function activarGalerias(raiz, visitaId) {
  raiz.querySelectorAll("[data-galeria] [data-archivo]").forEach(async (li) => {
    const boton = li.querySelector(".adjunto-ver");
    try {
      const f = await obtenerArchivoVisita(visitaId, li.dataset.archivo);
      if (!li.isConnected) return;
      if (!f) { boton.innerHTML = `<span class="adjunto-sin">${icono("clock", 18)}</span>`; li.title = "Aún no se ha sincronizado"; return; }
      const a = { nombre: f.nombre, tipo: f.tipoArchivo || "image/jpeg", datos: f.datos };
      if (!esPdf(a)) boton.innerHTML = `<img src="${f.datos}" alt="" loading="lazy">`;
      boton.disabled = false;
      boton.onclick = () => verAdjunto(a);
    } catch {
      if (li.isConnected) boton.innerHTML = `<span class="adjunto-sin">${icono("alert", 18)}</span>`;
    }
  });
}
