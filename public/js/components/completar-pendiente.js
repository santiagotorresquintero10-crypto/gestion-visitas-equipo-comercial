// Completar el pendiente de una visita. No se vuelve a diligenciar la visita: se muestra lo que ya quedó
// registrado (solo lectura) y se pide únicamente cómo se resolvió lo pendiente (y la respuesta a la PQRS,
// si la hubo), con evidencias opcionales. Al guardar, la misma visita queda FINALIZADA (sin duplicados).
// Lo escrito se guarda como borrador dentro de la visita (Firestore), para seguir desde cualquier dispositivo.
import { esc, icono, chapeta, setCargando, toast } from "../ui.js";
import { TIPO_VISITA, tipoDeVisita } from "../constants.js";
import { completarPendiente, guardarBorradorVisita } from "../services/visitas-service.js";
import { mensajeError } from "../services/auth-service.js";
import { formatearFecha } from "../utils/fechas.js";
import { nombreCliente } from "../utils/nombre-cliente.js";
import { crearAdjuntos, htmlGaleria, activarGalerias } from "./adjuntos.js";
import { borrarBorrador, crearBorrador, cargarBorrador } from "../utils/borradores.js";

const horaDe = (iso) => (iso ? new Date(iso).toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit" }) : "");
const cuando = (iso) => (iso ? `${formatearFecha(iso.slice(0, 10), { day: "numeric", month: "long" })}, ${horaDe(iso)}` : "");

// nav: { cont, ctx, recargar } · v: visita PENDIENTE · onVolver: salir sin guardar (lo escrito queda en borrador)
export function renderCompletarPendiente(nav, v, onVolver) {
  const { cont, ctx } = nav;
  const r = v.resultado || {};
  const tipo = TIPO_VISITA[tipoDeVisita(v)];
  const conPqrs = !!r.pqrs;
  const novedades = (r.novedades || []).filter((n) => n !== "PQRS")
    .map((n) => (n === "Otro" && r.novedadOtro ? `Otro: ${r.novedadOtro}` : n));
  const compromisos = r.compromisos || [];
  const CLAVE = `pendiente:${v.id}`;
  let listo = false;

  document.body.classList.add("modo-registro");
  window.scrollTo(0, 0);
  cont.innerHTML = `
    <div class="reg completar" id="registro-pendiente">
      <header class="reg-cabeza">
        <button class="btn-volver" data-volver>${icono("back", 18)}Volver al informe</button>
        <div class="reg-cliente">
          <div class="reg-cliente-id">${chapeta(v.codigo)}${v.marcas?.length ? `<span class="marca-texto">${esc(v.marcas.join(", "))}</span>` : ""}</div>
          <h1>${esc(nombreCliente(v))}</h1>
          <p class="reg-en-curso"><span class="chip completar-chip">${icono("clock", 14)}Completar pendiente</span>
            <span>${esc(tipo.texto)} · Visita realizada el ${esc(cuando(r.inicioVisita || r.fechaHora))}</span></p>
        </div>
      </header>

      <div class="reg-cuerpo completar-cuerpo">
        <form class="reg-form completar-form" id="form-pendiente" novalidate>
          <section class="completar-pendiente-caja" aria-labelledby="t-pend">
            <span class="cp-ico">${icono("clock", 22)}</span>
            <div>
              <span class="cp-etiqueta">Lo que quedó pendiente</span>
              <h2 id="t-pend">${esc(r.pendiente || "Sin descripción del pendiente.")}</h2>
              <small>${icono("user", 14)}Registrado por ${esc(r.nombre || "—")} · ${esc(cuando(r.fechaHora))}</small>
            </div>
          </section>

          <div class="cp-contexto">
            ${conPqrs ? `
            <section class="cp-tarjeta completar-pqrs" aria-labelledby="t-cpqrs">
              <header><span class="cp-mini-ico">${icono("alert", 16)}</span><h3 id="t-cpqrs">PQRS registrada en la visita</h3><span class="chip seg-abierta">En gestión</span></header>
              <p>${esc(r.pqrs)}</p>
              ${htmlGaleria(r.pqrsEvidencias || [], "pqrs")}
            </section>` : ""}

            <details class="cp-tarjeta completar-registro">
              <summary><span class="cp-mini-ico">${icono("file", 16)}</span><span class="cr-titulo">Ver lo registrado en la visita<small>Se conserva tal cual, no hay que volver a llenarlo</small></span>${icono("down", 18)}</summary>
              <dl>
                ${r.temasTratados ? `<div><dt>Temas tratados</dt><dd>${esc(r.temasTratados)}</dd></div>` : ""}
                ${novedades.length ? `<div><dt>Novedades</dt><dd>${novedades.map((n) => `<span class="chip chip-neutro">${esc(n)}</span>`).join(" ")}</dd></div>` : ""}
                ${compromisos.length ? `<div><dt>Compromisos</dt><dd><ol>${compromisos.map((c) => `<li>${esc(c.texto)}</li>`).join("")}</ol></dd></div>` : ""}
                ${r.observaciones ? `<div><dt>Observaciones</dt><dd>${esc(r.observaciones)}</dd></div>` : ""}
                <div><dt>Evidencias</dt><dd>${[r.tieneFoto ? esc(r.tipoEvidencia || "Fotografía") : "", r.ubicacion ? "Ubicación" : "", r.firma ? `Firma de ${esc(r.firma.nombre || "recibido")}` : ""].filter(Boolean).join(" · ") || "—"}</dd></div>
              </dl>
            </details>
          </div>

          <p class="cp-seccion">${icono("edit", 16)}Cierre del pendiente</p>

          <fieldset class="pregunta cp-card" data-pregunta="solucion">
            <legend class="pregunta-titulo"><span class="cp-num">1</span>¿Cómo se resolvió lo pendiente?</legend>
            <p class="pregunta-ayuda">Qué se hizo, con quién y qué resultado tuvo.</p>
            <p class="pregunta-error" role="alert" hidden></p>
            <label class="campo"><span class="sr-only">Solución del pendiente</span>
              <textarea name="solucion" rows="4" maxlength="1500" placeholder="Ej.: se envió la cotización el jueves y el cliente la aprobó."></textarea></label>
          </fieldset>

          ${conPqrs ? `
          <fieldset class="pregunta cp-card" data-pregunta="respuestaPqrs">
            <legend class="pregunta-titulo"><span class="cp-num">2</span>Respuesta dada a la PQRS</legend>
            <p class="pregunta-ayuda">Queda como cierre de la PQRS en el informe y en Reportes.</p>
            <p class="pregunta-error" role="alert" hidden></p>
            <label class="campo"><span class="sr-only">Respuesta a la PQRS</span>
              <textarea name="respuestaPqrs" rows="3" maxlength="1500" placeholder="Ej.: se revisó el lote con planta y se reconoció la nota crédito."></textarea></label>
          </fieldset>` : ""}

          <div class="cp-card cp-card-adj">
            <div id="adjuntos-gestion"></div>
          </div>

          <p class="form-error" id="form-error" role="alert"></p>
          <div class="reg-nav">
            <button type="button" class="btn btn-fantasma" id="btn-atras">${icono("back", 18)}Volver</button>
            <button type="submit" class="btn btn-accion btn-final" id="btn-guardar">${icono("ok", 20)}Finalizar visita</button>
          </div>
        </form>

        <aside class="guia" aria-label="Resumen del cierre">
          <div class="guia-papel" id="guia-pendiente"></div>
        </aside>
      </div>
    </div>`;

  const form = cont.querySelector("#form-pendiente");
  const btn = cont.querySelector("#btn-guardar");

  let adj = null;
  // Guía lateral (computador): resumen de la visita y avance del cierre.
  const pintarGuia = () => {
    const caja = cont.querySelector("#guia-pendiente");
    if (!caja) return;
    const sol = form.solucion.value.trim();
    const resp = form.respuestaPqrs?.value.trim() || "";
    const nEv = adj ? adj.lista().length : 0;
    const requeridos = [sol, ...(conPqrs ? [resp] : [])];
    const pct = Math.round((requeridos.filter(Boolean).length / requeridos.length) * 100);
    const fila = (etq, val) => `<div class="guia-fila ${val ? "" : "vacia"}"><dt>${esc(etq)}</dt><dd>${val ? esc(val) : "—"}</dd></div>`;
    caja.innerHTML = `
      <header class="guia-cabeza"><h3>Cierre del pendiente</h3>${chapeta(v.codigo)}</header>
      <div class="guia-sello ${pct === 100 ? "sello-finalizada" : "sello-pendiente"}">${icono(pct === 100 ? "ok" : "clock", 16)}${pct === 100 ? "Lista para finalizar" : "Pendiente"}</div>
      <dl class="guia-datos">
        ${fila("Tipo", tipo.texto)}
        ${fila("Realizada", cuando(r.inicioVisita || r.fechaHora))}
        ${fila("Compromisos", compromisos.length ? `${compromisos.length} registrado${compromisos.length === 1 ? "" : "s"}` : "")}
        ${conPqrs ? fila("PQRS", `${r.pqrs.slice(0, 60)}${(r.pqrsEvidencias || []).length ? ` · ${(r.pqrsEvidencias || []).length} evidencia${(r.pqrsEvidencias || []).length === 1 ? "" : "s"}` : ""}`) : ""}
        ${fila("Solución", sol.slice(0, 80))}
        ${conPqrs ? fila("Respuesta PQRS", resp.slice(0, 80)) : ""}
        ${fila("Evidencias", nEv ? `${nEv} adjunta${nEv === 1 ? "" : "s"}` : "")}
      </dl>
      <footer class="guia-pie">
        <div class="guia-progreso" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Avance del cierre"><span style="width:${pct}%"></span></div>
        <span><strong>${pct} %</strong> completado</span>
      </footer>`;
  };
  activarGalerias(cont, v.id);
  adj = crearAdjuntos(cont.querySelector("#adjuntos-gestion"), {
    visitaId: v.id, grupo: "gestion", ctx,
    titulo: "Evidencias de la gestión",
    ayuda: conPqrs ? "Soportes de la respuesta a la PQRS o de lo que se resolvió." : "Soportes de lo que se resolvió (documentos, fotos).",
    alCambiar: () => { pintarGuia(); if (listo) guardado.programar(); },
  });
  pintarGuia();

  const leer = () => ({ solucion: form.solucion.value, respuestaPqrs: form.respuestaPqrs?.value || "", evidencias: adj.lista() });
  const guardado = crearBorrador({
    clave: CLAVE,
    // `de`: el resultado al que pertenece este borrador (si la visita cambió, no se recupera).
    leer: () => ({ ...leer(), evidencias: adj.referencias(), de: r.fechaHora || "" }),
    remoto: (d) => guardarBorradorVisita(ctx, v.id, "pendiente", d),
  });
  const salir = () => { if (listo) guardado.ahora(); guardado.detener(); document.body.classList.remove("modo-registro"); window.removeEventListener("hashchange", alNavegar); onVolver(); };
  const alNavegar = () => { if (listo) guardado.ahora(); guardado.detener(); document.body.classList.remove("modo-registro"); window.removeEventListener("hashchange", alNavegar); };
  window.addEventListener("hashchange", alNavegar);
  cont.querySelector("[data-volver]").onclick = salir;
  cont.querySelector("#btn-atras").onclick = salir;

  cargarBorrador(CLAVE, v.borrador?.pendiente).then((b) => {
    if (!form.isConnected) return;
    if (b && b.de !== (r.fechaHora || "")) b = null;
    if (b) {
      form.solucion.value = b.solucion || "";
      if (form.respuestaPqrs) form.respuestaPqrs.value = b.respuestaPqrs || "";
      if (b.evidencias?.length) adj.cargar(b.evidencias);
      pintarGuia();
      if (b.solucion || b.respuestaPqrs || b.evidencias?.length) toast("Recuperamos lo que llevabas escrito.", "info");
    }
    listo = true;
  });

  const error = (pregunta, msj) => {
    const p = form.querySelector(`[data-pregunta="${pregunta}"]`);
    p.classList.add("con-error");
    const m = p.querySelector(".pregunta-error");
    m.textContent = msj; m.hidden = false;
    p.scrollIntoView({ block: "center", behavior: "smooth" });
    p.querySelector("textarea")?.focus({ preventScroll: true });
  };
  form.addEventListener("input", (e) => {
    pintarGuia();
    if (listo) guardado.programar();
    const p = e.target.closest(".con-error");
    if (p && e.target.value.trim()) { p.classList.remove("con-error"); p.querySelector(".pregunta-error").hidden = true; }
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    cont.querySelector("#form-error").textContent = "";
    if (!form.solucion.value.trim()) return error("solucion", "Cuenta cómo se resolvió lo pendiente.");
    if (conPqrs && !form.respuestaPqrs.value.trim()) return error("respuestaPqrs", "Registra la respuesta que se dio a la PQRS.");
    if (adj.ocupado()) { cont.querySelector("#form-error").textContent = "Espera a que terminen de cargarse las evidencias."; return; }
    setCargando(btn, true, "Guardando…");
    try {
      const estado = await completarPendiente(ctx, v, leer());
      guardado.detener();
      listo = false;
      await borrarBorrador(CLAVE);
      document.body.classList.remove("modo-registro");
      window.removeEventListener("hashchange", alNavegar);
      if (estado === "pendiente") toast("Guardado en este dispositivo. Se enviará automáticamente cuando haya señal.", "info");
      else toast("Pendiente resuelto. La visita quedó finalizada.", "ok");
      nav.recargar();
    } catch (err) {
      console.error(err);
      cont.querySelector("#form-error").textContent = mensajeError(err);
      setCargando(btn, false);
    }
  });
}
