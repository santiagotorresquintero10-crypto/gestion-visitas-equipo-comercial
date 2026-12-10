// Reportes (administrador): consolidado del periodo con filtros y exportación a Excel.
// Todos los números salen de services/indicadores.js, igual que el Dashboard.
import { esc, icono, chapeta, estadoVacio, esqueleto, toast, setCargando, iniciales } from "../ui.js";
import { ESTADO_LABEL } from "../constants.js";
import { escucharVisitas, estadoVisible, compromisosDe, pqrsDe } from "../services/visitas-service.js";
import { abrirVisita } from "../components/visita-detalle.js";
import {
  SERIES_ESTADO, resumen, filtrarVisitas, porResponsable, porCategoria, conteoNovedades, clientesVisitados,
  semanasDelRango, lunesDe, formatearPorcentaje,
} from "../services/indicadores.js";
import { exportarReporte } from "../services/exportar-reporte.js";
import { mensajeError } from "../services/auth-service.js";
import { columnasApiladas, barrasApiladas, barrasSimples, activarTooltips } from "../components/graficos.js";
import { irAFicha } from "../utils/navegacion.js";
import { hoyISO, rangoPeriodo, aISO, formatearFecha } from "../utils/fechas.js";

const COLOR_MOTIVO = "#4F6E12";
const COLOR_NOVEDAD = "#86A214";
const MAX_CLIENTES_PANTALLA = 25;
const mesActual = () => hoyISO().slice(0, 7);
const n = (x) => Number(x || 0).toLocaleString("es-CO");

const filtro = { periodo: "mes", mes: mesActual(), desde: "", hasta: "", coordinador: "", zona: "", estado: "" };
let cargadas = { clave: "", visitas: [], actualizado: null }; // visitas del rango (se actualizan solas)
// Suscripción en tiempo real a las visitas del rango; se cierra al salir de Reportes o al cambiar el rango.
let escucha = { clave: "", parar: null };
const pararEscucha = () => { escucha.parar?.(); escucha = { clave: "", parar: null }; };
window.addEventListener("hashchange", () => { if (!location.hash.startsWith("#/reportes")) pararEscucha(); });
// Estado de la sección Compromisos / PQRS (se conserva cuando llegan datos nuevos).
const vistaSeg = { pestana: "compromisos", abiertos: new Set(), soloAbiertas: false };

function rangoFiltro() {
  if (filtro.periodo === "mes") {
    const [a, m] = filtro.mes.split("-").map(Number);
    return { desde: aISO(new Date(a, m - 1, 1)), hasta: aISO(new Date(a, m, 0)) };
  }
  if (filtro.periodo === "rango") {
    const desde = filtro.desde || `${hoyISO().slice(0, 8)}01`, hasta = filtro.hasta || hoyISO();
    return desde <= hasta ? { desde, hasta } : { desde: hasta, hasta: desde };
  }
  return rangoPeriodo("semana");
}

function nombrePeriodo({ desde, hasta }) {
  if (filtro.periodo === "mes") {
    const t = new Date(`${desde}T12:00:00`).toLocaleDateString("es-CO", { month: "long", year: "numeric" });
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  const f = (iso) => formatearFecha(iso, { day: "numeric", month: "short", year: "numeric" });
  return filtro.periodo === "semana" ? `Esta semana, ${f(desde)} al ${f(hasta)}` : `${f(desde)} al ${f(hasta)}`;
}

export async function render(cont, ctx) {
  const rango = rangoFiltro();
  cont.innerHTML = `
    <header class="vista-cabecera">
      <div>
        <h1>Reportes</h1>
        <p class="texto-suave" id="reporte-periodo">${esc(nombrePeriodo(rango))}</p>
      </div>
      <div class="reporte-acciones">
        <button class="btn btn-primario btn-grande" id="btn-exportar" disabled>${icono("file", 20)}Exportar a Excel</button>
      </div>
    </header>
    <div class="barra-filtros barra-reporte">
      <div class="segmentos" role="tablist" aria-label="Periodo">
        ${[["semana", "Semana"], ["mes", "Mes"], ["rango", "Rango"]].map(([id, t]) =>
          `<button role="tab" aria-selected="${filtro.periodo === id}" class="segmento ${filtro.periodo === id ? "activo" : ""}" data-periodo="${id}">${t}</button>`).join("")}
      </div>
      ${filtro.periodo === "mes" ? `<label class="filtro"><span>Mes</span><input type="month" id="f-mes" value="${filtro.mes}"></label>` : ""}
      ${filtro.periodo === "rango" ? `
        <label class="filtro"><span>Desde</span><input type="date" id="f-desde" value="${rango.desde}"></label>
        <label class="filtro"><span>Hasta</span><input type="date" id="f-hasta" value="${rango.hasta}"></label>` : ""}
      <label class="filtro"><span>Responsable</span><select id="f-coord"><option value="">Todos</option></select></label>
      <label class="filtro"><span>Zona</span><select id="f-zona"><option value="">Todas</option></select></label>
      <label class="filtro"><span>Estado</span><select id="f-estado"><option value="">Todos</option>
        ${Object.entries(ESTADO_LABEL).map(([k, t]) => `<option value="${k}" ${filtro.estado === k ? "selected" : ""}>${t}</option>`).join("")}
      </select></label>
    </div>
    <div id="reporte">${esqueleto(1, 120)}${esqueleto(2, 260)}</div>`;

  cont.querySelectorAll("[data-periodo]").forEach((b) => b.onclick = () => {
    const anterior = rangoFiltro();
    filtro.periodo = b.dataset.periodo;
    if (filtro.periodo === "rango" && !filtro.desde) Object.assign(filtro, anterior);
    render(cont, ctx);
  });
  const al = (sel, campo) => { const el = cont.querySelector(sel); if (el) el.onchange = (e) => { filtro[campo] = e.target.value; render(cont, ctx); }; };
  al("#f-mes", "mes"); al("#f-desde", "desde"); al("#f-hasta", "hasta");

  const clave = `${rango.desde}|${rango.hasta}`;
  // Datos en tiempo real: la primera respuesta pinta el reporte; las siguientes lo actualizan sin recargar.
  const aplicar = () => {
    if (!cont.querySelector("#reporte")) return pararEscucha(); // la persona ya salió de Reportes
    const todas = cargadas.visitas;
    const responsables = [...new Map(todas.map((v) => [v.coordinadorUid, v.coordinadorNombre])).entries()].sort((a, b) => a[1].localeCompare(b[1], "es"));
    const zonas = [...new Set(todas.map((v) => v.zona).filter(Boolean))].sort();
    if (filtro.coordinador && !responsables.some(([uid]) => uid === filtro.coordinador)) filtro.coordinador = "";
    if (filtro.zona && !zonas.includes(filtro.zona)) filtro.zona = "";
    const selC = cont.querySelector("#f-coord"), selZ = cont.querySelector("#f-zona"), selE = cont.querySelector("#f-estado");
    selC.innerHTML = `<option value="">Todos</option>` + responsables.map(([uid, nom]) => `<option value="${esc(uid)}" ${filtro.coordinador === uid ? "selected" : ""}>${esc(nom)}</option>`).join("");
    selZ.innerHTML = `<option value="">Todas</option>` + zonas.map((z) => `<option ${filtro.zona === z ? "selected" : ""}>${esc(z)}</option>`).join("");
    const repintar = () => pintar(cont, ctx, rango, responsables);
    selC.onchange = (e) => { filtro.coordinador = e.target.value; repintar(); };
    selZ.onchange = (e) => { filtro.zona = e.target.value; repintar(); };
    selE.onchange = (e) => { filtro.estado = e.target.value; repintar(); };
    repintar();
  };

  if (escucha.clave === clave && escucha.parar) { aplicar(); return; }
  pararEscucha();
  escucha.clave = clave;
  escucha.parar = escucharVisitas(ctx, rango, (visitas) => {
    cargadas = { clave, visitas, actualizado: new Date() };
    aplicar();
  }, (err) => {
    console.error(err);
    const caja = cont.querySelector("#reporte");
    if (caja) caja.innerHTML = `<p class="form-error">${esc(mensajeError(err))}</p>`;
    pararEscucha();
  });
}

// Calcula todo el reporte una sola vez: lo usan la pantalla y el Excel.
function calcular(rango) {
  const hoy = hoyISO();
  const visitas = filtrarVisitas(cargadas.visitas, { ...rango, coordinador: filtro.coordinador, zona: filtro.zona })
    .filter((v) => !filtro.estado || estadoVisible(v, hoy) === filtro.estado)
    .sort((a, b) => a.fechaProgramada.localeCompare(b.fechaProgramada) || (a.horaProgramada || "").localeCompare(b.horaProgramada || ""));
  return {
    hoy, visitas,
    r: resumen(visitas, hoy),
    coordinadores: porResponsable(visitas, hoy).sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    semanas: semanasDelRango(visitas, rango.desde, rango.hasta, hoy),
    zonas: porCategoria(visitas, (v) => v.zona, hoy),
    motivos: porCategoria(visitas, (v) => v.motivo, hoy),
    novedades: conteoNovedades(visitas),
    clientes: clientesVisitados(visitas),
  };
}

const valores = (x) => Object.fromEntries(SERIES_ESTADO.map((s) => [s.clave, x[s.clave]]));

function pintar(cont, ctx, rango, responsables) {
  const destino = cont.querySelector("#reporte");
  const d = calcular(rango);
  const { r } = d;
  const btn = cont.querySelector("#btn-exportar");
  btn.disabled = !d.visitas.length;
  btn.onclick = async () => {
    setCargando(btn, true, "Generando Excel…");
    try {
      await exportarReporte({
        ...d,
        filtros: {
          ...rango,
          coordinador: responsables.find(([uid]) => uid === filtro.coordinador)?.[1] || "",
          zona: filtro.zona,
          estado: ESTADO_LABEL[filtro.estado] || "",
        },
      });
      toast("Reporte descargado", "ok");
    } catch (err) {
      console.error(err);
      toast(navigator.onLine ? "No fue posible generar el Excel." : "Sin conexión no se puede generar el Excel.", "error");
    } finally {
      setCargando(btn, false);
    }
  };

  if (!d.visitas.length) {
    destino.innerHTML = `<div class="panel">${estadoVacio({ icono: "chart", titulo: "No hay visitas con estos filtros",
      texto: "Cambia el periodo, el responsable, la zona o el estado." })}</div>`;
    return;
  }

  const kpi = (nombre, valor, color, sub = "") => `
    <div class="kpi">
      <span class="kpi-nombre">${color ? `<i style="background:${color}"></i>` : ""}${nombre}</span>
      <span class="kpi-valor">${valor}</span>
      ${sub ? `<span class="kpi-sub">${sub}</span>` : ""}
    </div>`;
  const color = (k) => SERIES_ESTADO.find((s) => s.clave === k).color;
  const porc = (x) => (r.total ? `${Math.round((x / r.total) * 100)} %` : "");

  destino.innerHTML = `
    ${filtro.estado ? `<p class="aviso-suave aviso-filtro">${icono("info", 16)} Las cifras incluyen solo visitas en estado <strong>${esc(ESTADO_LABEL[filtro.estado])}</strong>.</p>` : ""}
    <section class="kpis">
      ${kpi("Total visitas", n(r.total), "", r.CANCELADA ? `${n(r.agendadas)} agendadas − ${n(r.CANCELADA)} cancelada${r.CANCELADA === 1 ? "" : "s"}` : `${n(r.agendadas)} agendadas`)}
      ${kpi("Finalizadas", n(r.FINALIZADA), color("FINALIZADA"), porc(r.FINALIZADA))}
      ${kpi("Programadas", n(r.PROGRAMADA), color("PROGRAMADA"), r.vencidas ? `<span class="texto-alerta">${n(r.vencidas)} vencida${r.vencidas === 1 ? "" : "s"}</span>` : porc(r.PROGRAMADA))}
      ${kpi("Pendientes", n(r.PENDIENTE), color("PENDIENTE"), porc(r.PENDIENTE))}
      ${kpi("Reprogramadas", n(r.REPROGRAMADA), color("REPROGRAMADA"), porc(r.REPROGRAMADA))}
      ${kpi("Canceladas", n(r.CANCELADA), "var(--cancelada)", r.agendadas ? `${Math.round((r.CANCELADA / r.agendadas) * 100)} % de las agendadas` : "")}
      <div class="kpi kpi-destacado">
        <span class="kpi-nombre">Cumplimiento</span>
        <span class="kpi-valor">${formatearPorcentaje(r.cumplimiento)}</span>
        <span class="kpi-sub">${n(r.realizadas)} de ${n(r.exigibles)} con fecha cumplida</span>
      </div>
      ${kpi("Clientes visitados", n(d.clientes.length), "", "con al menos una visita realizada")}
    </section>

    <section class="panel">
      <div class="panel-titulo-fila"><h2 class="panel-titulo">Visitas por responsable</h2><span class="texto-suave">Orden alfabético</span></div>
      <div class="tabla-scroll">
        <table class="tabla tabla-reporte">
          <thead><tr><th>Responsable</th><th class="num">Agendadas</th><th class="num col-cancel">Canceladas</th><th class="num">Finalizadas</th><th class="num">Pendientes</th><th class="num">Reprogramadas</th><th class="num">Programadas</th><th class="num col-total" title="Agendadas menos canceladas">Total visitas</th><th class="num" title="Programadas o reprogramadas con fecha ya pasada (incluidas en el total)">Vencidas</th><th>Cumplimiento</th></tr></thead>
          <tbody>${d.coordinadores.map((g) => `
            <tr>
              <td><div class="persona"><span class="avatar">${esc(iniciales(g.nombre))}</span><strong>${esc(g.nombre)}</strong></div></td>
              <td class="num">${n(g.agendadas)}</td><td class="num col-cancel">${n(g.CANCELADA)}</td>
              <td class="num">${n(g.FINALIZADA)}</td><td class="num">${n(g.PENDIENTE)}</td><td class="num">${n(g.REPROGRAMADA)}</td><td class="num">${n(g.PROGRAMADA)}</td>
              <td class="num col-total"><strong>${n(g.total)}</strong></td>
              <td class="num">${g.vencidas ? `<span class="texto-alerta">${n(g.vencidas)}</span>` : "0"}</td>
              <td class="celda-cumplimiento"><div class="cumpl"><span>${formatearPorcentaje(g.cumplimiento)}</span><span class="progreso"><span style="width:${Math.round((g.cumplimiento || 0) * 100)}%"></span></span></div></td>
            </tr>`).join("")}
          </tbody>
          ${d.coordinadores.length > 1 ? `<tfoot><tr><td>Total</td><td class="num">${n(r.agendadas)}</td><td class="num col-cancel">${n(r.CANCELADA)}</td><td class="num">${n(r.FINALIZADA)}</td><td class="num">${n(r.PENDIENTE)}</td><td class="num">${n(r.REPROGRAMADA)}</td><td class="num">${n(r.PROGRAMADA)}</td><td class="num col-total">${n(r.total)}</td><td class="num">${n(r.vencidas)}</td><td class="celda-cumplimiento"><div class="cumpl"><span>${formatearPorcentaje(r.cumplimiento)}</span></div></td></tr></tfoot>` : ""}
        </table>
      </div>
    </section>

    ${seccionSeguimiento(d.visitas)}

    <section class="graficos">
      <article class="panel grafico">
        <header class="grafico-cabecera"><h3>Visitas por semana</h3><p>Estado actual de las visitas de cada semana del periodo</p></header>
        ${columnasApiladas(d.semanas.map((s) => ({
          clave: s.desde, total: s.total, valores: valores(s),
          etiqueta: formatearFecha(s.desde, { day: "numeric", month: "short" }).replace(" de ", " "),
          titulo: `Semana del ${formatearFecha(s.desde, { day: "numeric", month: "short" })} al ${formatearFecha(s.hasta, { day: "numeric", month: "short" })}`,
        })), SERIES_ESTADO, { resaltar: lunesDe(d.hoy) })}
      </article>
      <article class="panel grafico">
        <header class="grafico-cabecera"><h3>Estados</h3><p>Distribución de las ${n(r.total)} visitas (sin canceladas)</p></header>
        ${barrasSimples(SERIES_ESTADO.map((s) => ({ etiqueta: s.nombre, valor: r[s.clave], color: s.color })), r.total)}
        ${r.vencidas ? `<p class="nota-grafico texto-alerta">${icono("alert", 15)} ${n(r.vencidas)} de las programadas ya tienen la fecha vencida.</p>` : ""}
      </article>
      <article class="panel grafico">
        <header class="grafico-cabecera"><h3>Visitas por zona</h3><p>Visitas por zona (sin canceladas) y su estado actual</p></header>
        ${barrasApiladas(d.zonas.map((z) => ({ etiqueta: z.etiqueta, total: z.total, valores: valores(z) })), SERIES_ESTADO)}
      </article>
      <article class="panel grafico grafico-etiquetas-largas">
        <header class="grafico-cabecera"><h3>Tipo de visita</h3><p>Primer acercamiento, seguimiento y motivos anteriores</p></header>
        ${barrasSimples(d.motivos.map((m) => ({ etiqueta: m.etiqueta, valor: m.total, color: COLOR_MOTIVO })), r.total)}
      </article>
      <article class="panel grafico">
        <header class="grafico-cabecera"><h3>Novedades</h3><p>En ${n(d.novedades.conResultado)} visita${d.novedades.conResultado === 1 ? "" : "s"} realizada${d.novedades.conResultado === 1 ? "" : "s"}. Una visita puede tener varias</p></header>
        ${d.novedades.filas.length ? barrasSimples(d.novedades.filas.map((x) => ({ ...x, color: COLOR_NOVEDAD })), d.novedades.conResultado)
          : `<p class="vacio">Aún no hay novedades registradas en este periodo.</p>`}
      </article>
    </section>

    <section class="panel">
      <div class="panel-titulo-fila">
        <h2 class="panel-titulo">Clientes visitados</h2>
        <span class="texto-suave">${n(d.clientes.length)} cliente${d.clientes.length === 1 ? "" : "s"}${d.clientes.length > MAX_CLIENTES_PANTALLA ? `. Se muestran los primeros ${MAX_CLIENTES_PANTALLA}; el Excel trae todos` : ""}</span>
      </div>
      ${d.clientes.length ? `
      <div class="tabla-scroll">
        <table class="tabla tabla-reporte tabla-clic">
          <thead><tr><th>Código</th><th>Cliente</th><th>Zona</th><th class="num">Realizadas</th><th class="num">Visitas</th><th>Última visita</th><th>Responsable</th></tr></thead>
          <tbody>${d.clientes.slice(0, MAX_CLIENTES_PANTALLA).map((c) => `
            <tr data-cliente="${esc(c.clienteId)}" tabindex="0" title="Abrir ficha del cliente">
              <td>${chapeta(c.codigo)}</td><td><strong>${esc(c.cliente)}</strong></td><td>${esc(c.zona)}</td>
              <td class="num"><strong>${n(c.realizadas)}</strong></td><td class="num">${n(c.agendadas)}</td>
              <td>${esc(formatearFecha(c.ultima, { day: "numeric", month: "short" }))}</td><td>${esc(c.responsables)}</td>
            </tr>`).join("")}
          </tbody>
        </table>
      </div>` : `<p class="vacio">Ninguna visita realizada en este periodo.</p>`}
    </section>`;

  const abrir = (e) => { const fila = e.target.closest("[data-cliente]"); if (fila) irAFicha(fila.dataset.cliente); };
  destino.querySelectorAll(".tabla-clic").forEach((t) => {
    t.addEventListener("click", abrir);
    t.addEventListener("keydown", (e) => e.key === "Enter" && abrir(e));
  });
  activarTooltips(destino);
  activarSeguimiento(cont, ctx, destino, rango, responsables);
}

// ---------- Compromisos y PQRS por coordinador (con los mismos filtros del reporte) ----------
function seccionSeguimiento(visitas) {
  const comps = compromisosDe(visitas);
  let pqrs = pqrsDe(visitas);
  const abiertas = pqrs.filter((p) => p.abierta).length;
  if (vistaSeg.soloAbiertas) pqrs = pqrs.filter((p) => p.abierta);
  const lista = vistaSeg.pestana === "pqrs" ? pqrs : comps;
  const grupos = [...lista.reduce((m, x) => {
    if (!m.has(x.coordinadorUid)) m.set(x.coordinadorUid, { uid: x.coordinadorUid, nombre: x.coordinadorNombre || "Sin responsable", items: [] });
    m.get(x.coordinadorUid).items.push(x);
    return m;
  }, new Map()).values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  grupos.forEach((g) => g.items.sort((a, b) => (b.visita.resultado?.fechaHora || "").localeCompare(a.visita.resultado?.fechaHora || "") || (a.numero || 0) - (b.numero || 0)));
  const fechaV = (v) => formatearFecha((v.resultado?.fechaHora || v.fechaProgramada).slice(0, 10), { day: "numeric", month: "short" });
  const fila = (x) => vistaSeg.pestana === "pqrs" ? `
      <li class="seg-item" data-visita="${esc(x.visita.id)}" tabindex="0">
        <span class="seg-fecha">${esc(fechaV(x.visita))}</span>
        <div class="seg-cuerpo"><div class="seg-cliente">${chapeta(x.visita.codigo)}<strong>${esc(x.visita.razonSocial || x.visita.expendio || x.visita.prospecto?.nombre || "")}</strong></div>
          <p>${esc(x.texto)}</p>${x.respuesta ? `<p class="seg-respuesta"><b>Respuesta:</b> ${esc(x.respuesta)}</p>` : ""}${x.evidencias ? `<small class="seg-evid">${icono("camera", 13)}${n(x.evidencias)} evidencia${x.evidencias === 1 ? "" : "s"}</small>` : ""}</div>
        <span class="chip ${x.abierta ? "seg-abierta" : "seg-cerrada"}">${x.abierta ? "En gestión" : "Cerrada"}</span>
      </li>` : `
      <li class="seg-item" data-visita="${esc(x.visita.id)}" tabindex="0">
        <span class="seg-fecha">${esc(fechaV(x.visita))}</span>
        <div class="seg-cuerpo"><div class="seg-cliente">${chapeta(x.visita.codigo)}<strong>${esc(x.visita.razonSocial || x.visita.expendio || "")}</strong></div>
          <p><b class="seg-num">${x.numero || ""}</b>${esc(x.texto)}</p></div>
        <span class="chip chip-neutro">${esc(ESTADO_LABEL[x.visita.estado] || x.visita.estado)}</span>
      </li>`;
  return `
    <section class="panel seguimiento" id="seguimiento" aria-labelledby="t-seg">
      <div class="panel-titulo-fila">
        <h2 class="panel-titulo" id="t-seg">Compromisos y PQRS por coordinador</h2>
        <span class="texto-suave">Se actualiza en tiempo real</span>
      </div>
      <div class="seg-barra">
        <div class="segmentos" role="tablist" aria-label="Ver">
          <button role="tab" class="segmento ${vistaSeg.pestana === "compromisos" ? "activo" : ""}" aria-selected="${vistaSeg.pestana === "compromisos"}" data-seg="compromisos">Compromisos <b>${n(comps.length)}</b></button>
          <button role="tab" class="segmento ${vistaSeg.pestana === "pqrs" ? "activo" : ""}" aria-selected="${vistaSeg.pestana === "pqrs"}" data-seg="pqrs">PQRS <b>${n(pqrsDe(visitas).length)}</b>${abiertas ? ` <em class="seg-alerta">${n(abiertas)} en gestión</em>` : ""}</button>
        </div>
        ${vistaSeg.pestana === "pqrs" ? `<label class="seg-filtro"><input type="checkbox" id="seg-abiertas" ${vistaSeg.soloAbiertas ? "checked" : ""}> Solo en gestión</label>` : ""}
        ${grupos.length > 1 ? `<span class="seg-acciones"><button type="button" class="btn btn-texto btn-sm" data-seg-todos="1">Expandir todos</button><button type="button" class="btn btn-texto btn-sm" data-seg-todos="0">Contraer todos</button></span>` : ""}
      </div>
      ${grupos.length ? `<div class="seg-grupos">${grupos.map((g) => `
        <details class="seg-grupo" data-uid="${esc(g.uid)}" ${vistaSeg.abiertos.has(g.uid) ? "open" : ""}>
          <summary>
            <span class="avatar">${esc(iniciales(g.nombre))}</span>
            <span class="seg-nombre"><strong>${esc(g.nombre)}</strong>
              <small>${vistaSeg.pestana === "pqrs"
                ? `${n(g.items.length)} PQRS${g.items.some((x) => x.abierta) ? ` · ${n(g.items.filter((x) => x.abierta).length)} en gestión` : ""}`
                : `${n(g.items.length)} compromiso${g.items.length === 1 ? "" : "s"} en ${n(new Set(g.items.map((x) => x.visita.id)).size)} visita${new Set(g.items.map((x) => x.visita.id)).size === 1 ? "" : "s"}`}</small></span>
            <span class="seg-cuenta">${n(g.items.length)}</span>
            <span class="muni-flecha">${icono("chevron", 18)}</span>
          </summary>
          <ul class="seg-lista">${g.items.map(fila).join("")}</ul>
        </details>`).join("")}</div>`
      : `<p class="vacio">${vistaSeg.pestana === "pqrs" ? (vistaSeg.soloAbiertas ? "No hay PQRS en gestión con estos filtros." : "No se registraron PQRS en este periodo.") : "No se registraron compromisos en este periodo."}</p>`}
    </section>`;
}

function activarSeguimiento(cont, ctx, destino, rango, responsables) {
  const sec = destino.querySelector("#seguimiento");
  if (!sec) return;
  const repintar = () => pintar(cont, ctx, rango, responsables);
  sec.querySelectorAll("[data-seg]").forEach((b) => b.onclick = () => { vistaSeg.pestana = b.dataset.seg; repintar(); });
  sec.querySelector("#seg-abiertas")?.addEventListener("change", (e) => { vistaSeg.soloAbiertas = e.target.checked; repintar(); });
  sec.querySelectorAll(".seg-grupo").forEach((d) => d.addEventListener("toggle", () => {
    if (d.open) vistaSeg.abiertos.add(d.dataset.uid); else vistaSeg.abiertos.delete(d.dataset.uid);
  }));
  sec.querySelectorAll("[data-seg-todos]").forEach((b) => b.onclick = () => sec.querySelectorAll(".seg-grupo").forEach((d) => { d.open = b.dataset.segTodos === "1"; }));
  // Abrir la visita (informe) y volver a Reportes con los mismos filtros.
  const abrir = (e) => {
    const it = e.target.closest("[data-visita]");
    if (!it) return;
    pararEscucha();
    abrirVisita(cont, ctx, it.dataset.visita, { onVolver: () => render(cont, ctx), textoVolver: "Volver a reportes" });
  };
  sec.addEventListener("click", abrir);
  sec.addEventListener("keydown", (e) => { if (e.key === "Enter") abrir(e); });
}
