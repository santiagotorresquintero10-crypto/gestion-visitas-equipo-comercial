// Firma de recibido con HTML Canvas: funciona con dedo, lápiz y mouse (Pointer Events). Siempre opcional.
import { icono } from "../ui.js";

export function htmlFirma() {
  return `
    <fieldset class="pregunta firma cierre-card" data-pregunta="firma">
      <legend class="pregunta-titulo"><span class="cierre-ico">${icono("edit", 18)}</span>Firma de recibido <span class="etiqueta-opcional">Opcional</span></legend>
      <p class="pregunta-ayuda">No es obligatoria: la visita se guarda con o sin firma.</p>
      <p class="firma-aviso" hidden>${icono("alert", 16)}<span>No disponible: la persona no autorizó el tratamiento de sus datos personales.</span></p>
      <label class="campo firma-nombre"><span>Nombre de quien firma</span>
        <input name="firmaNombre" maxlength="120" placeholder="Nombre completo" autocomplete="off"></label>
      <span class="firma-etiqueta">Firma</span>
      <div class="firma-lienzo" data-vacia="true">
        <canvas id="firma-canvas" aria-label="Espacio para firmar con el dedo o el mouse" role="img"></canvas>
        <span class="firma-guia" aria-hidden="true">Firme aquí</span>
        <span class="firma-linea" aria-hidden="true"></span>
      </div>
      <button type="button" class="btn btn-secundario btn-sm" id="btn-limpiar-firma" disabled>${icono("repeat", 16)}Limpiar firma</button>
    </fieldset>`;
}

// raiz: contenedor donde está htmlFirma(). Devuelve { vacia, leer, limpiar, alCambiar }.
export function activarFirma(raiz) {
  const lienzo = raiz.querySelector(".firma-lienzo");
  const canvas = raiz.querySelector("#firma-canvas");
  const btn = raiz.querySelector("#btn-limpiar-firma");
  const ctx2d = canvas.getContext("2d");
  // [[{x,y}]] relativos al ancho del lienzo (0–1): se redibujan igual en cualquier pantalla y se guardan
  // en el borrador de la visita para retomar la firma desde otro dispositivo.
  let trazos = [];
  let actual = null;
  const oyentes = [];

  const dibujar = () => {
    const r = canvas.getBoundingClientRect();
    if (!r.width) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx2d.lineCap = "round"; ctx2d.lineJoin = "round"; ctx2d.lineWidth = 2.4; ctx2d.strokeStyle = "#1D2617";
    const w = r.width;
    trazos.forEach((t) => {
      ctx2d.beginPath();
      t.forEach((p, i) => (i ? ctx2d.lineTo(p.x * w, p.y * w) : ctx2d.moveTo(p.x * w, p.y * w)));
      if (t.length === 1) ctx2d.lineTo(t[0].x * w + .1, t[0].y * w + .1);
      ctx2d.stroke();
    });
  };
  const estado = () => {
    const vacia = !trazos.length;
    lienzo.dataset.vacia = vacia;
    btn.disabled = vacia;
    oyentes.forEach((f) => f());
  };
  const punto = (e) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.width }; };

  canvas.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    if (canvas.disabled || lienzo.closest(".firma-bloqueada")) return;
    canvas.setPointerCapture(e.pointerId);
    actual = [punto(e)];
    trazos.push(actual);
    dibujar();
    estado();
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!actual) return;
    e.preventDefault();
    const p = punto(e), u = actual[actual.length - 1];
    const w = canvas.getBoundingClientRect().width;
    actual.push(p);
    ctx2d.beginPath(); ctx2d.moveTo(u.x * w, u.y * w); ctx2d.lineTo(p.x * w, p.y * w); ctx2d.stroke();
  });
  const fin = () => { if (actual) { actual = null; estado(); } }; // al soltar se avisa (se guarda el borrador)
  canvas.addEventListener("pointerup", fin);
  canvas.addEventListener("pointercancel", fin);
  btn.onclick = () => { trazos = []; dibujar(); estado(); };
  new ResizeObserver(() => dibujar()).observe(canvas);
  requestAnimationFrame(dibujar);

  return {
    vacia: () => !trazos.length,
    // Firma como PNG con fondo blanco (se ve bien en cualquier visor) y nombre del firmante.
    leer: () => {
      if (!trazos.length) return null;
      const salida = document.createElement("canvas");
      salida.width = canvas.width; salida.height = canvas.height;
      const s = salida.getContext("2d");
      s.fillStyle = "#fff"; s.fillRect(0, 0, salida.width, salida.height);
      s.drawImage(canvas, 0, 0);
      return { id: `firma-${Date.now()}`, nombre: raiz.querySelector("[name=firmaNombre]").value.trim(), datos: salida.toDataURL("image/png") };
    },
    nombre: () => raiz.querySelector("[name=firmaNombre]").value.trim(),
    limpiar: () => { trazos = []; dibujar(); estado(); },
    // Trazos compactos para el borrador: [[x1, y1, x2, y2, …], …] con 4 decimales.
    exportar: () => trazos.map((t) => t.flatMap((p) => [Math.round(p.x * 1e4) / 1e4, Math.round(p.y * 1e4) / 1e4])),
    importar: (datos) => {
      trazos = (Array.isArray(datos) ? datos : []).filter((t) => Array.isArray(t) && t.length >= 2)
        .map((t) => { const pts = []; for (let i = 0; i + 1 < t.length; i += 2) pts.push({ x: t[i], y: t[i + 1] }); return pts; });
      dibujar(); estado();
    },
    alCambiar: (f) => oyentes.push(f),
  };
}
