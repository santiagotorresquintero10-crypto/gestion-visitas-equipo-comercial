// Sedes del cliente agrupadas por municipio (componente compartido: Ficha de cliente, brief de la visita y
// vista rápida de la ficha). Solo visualización: el municipio se normaliza para agrupar y mostrarse bien
// escrito, pero los datos guardados en Firebase no se tocan. Las sedes no se eliminan ni se duplican.
import { esc, icono, enlaceTel } from "../ui.js";
import { normalizarTexto } from "../services/excel-clientes.js";

const SIN_MUNICIPIO = "Municipio sin identificar";

// Nombres bien escritos de los municipios más frecuentes (clave = sin tildes, mayúsculas, espacios simples).
const MUNICIPIOS = [
  "Medellín", "Itagüí", "Bello", "Envigado", "Sabaneta", "La Estrella", "Caldas", "Copacabana", "Girardota", "Barbosa",
  "Rionegro", "Marinilla", "El Carmen de Viboral", "La Ceja", "Guarne", "El Santuario", "San Vicente", "El Retiro",
  "La Unión", "Sonsón", "Abejorral", "Guatapé", "El Peñol", "Granada", "Cocorná", "San Luis", "San Rafael", "Concepción",
  "Santa Fe de Antioquia", "Sopetrán", "San Jerónimo", "Ebéjico", "Heliconia", "Angelópolis", "Amagá", "Titiribí",
  "Fredonia", "Venecia", "Santa Bárbara", "Montebello", "Jericó", "Támesis", "Andes", "Jardín", "Betania", "Hispania",
  "Ciudad Bolívar", "Salgar", "Concordia", "Betulia", "Urrao", "Anzá", "Caicedo", "Armenia", "Liborina", "Olaya",
  "San Pedro de los Milagros", "Entrerríos", "Belmira", "Donmatías", "Santa Rosa de Osos", "Yarumal", "Angostura",
  "Campamento", "Valdivia", "Ituango", "Briceño", "Toledo", "San Andrés de Cuerquia", "Tarazá", "Cáceres", "Caucasia",
  "Nechí", "El Bagre", "Zaragoza", "Segovia", "Remedios", "Yolombó", "Cisneros", "Santo Domingo", "Vegachí", "Yalí",
  "Amalfi", "Anorí", "Puerto Berrío", "Puerto Nare", "Puerto Triunfo", "Maceo", "Caracolí", "San Roque",
  "Apartadó", "Turbo", "Carepa", "Chigorodó", "Necoclí", "Arboletes", "San Juan de Urabá", "San Pedro de Urabá",
  "Mutatá", "Dabeiba", "Frontino", "Cañasgordas", "Uramita", "Peque", "Buriticá", "Giraldo",
  "Bogotá", "Cali", "Barranquilla", "Cartagena", "Bucaramanga", "Cúcuta", "Pereira", "Manizales", "Armenia",
  "Ibagué", "Montería", "Sincelejo", "Quibdó", "Santa Marta", "Valledupar", "Villavicencio", "Neiva", "Pasto", "Popayán", "Tunja",
];
const POR_CLAVE = new Map(MUNICIPIOS.map((m) => [normalizarTexto(m), m]));
// Variantes comunes que no salen solo de quitar tildes.
const ALIAS = new Map([
  ["MEDELLIN ANTIOQUIA", "Medellín"], ["MED", "Medellín"], ["MDE", "Medellín"],
  ["DON MATIAS", "Donmatías"], ["CARMEN DE VIBORAL", "El Carmen de Viboral"], ["SANTUARIO", "El Santuario"],
  ["RETIRO", "El Retiro"], ["PENOL", "El Peñol"], ["SANTAFE DE ANTIOQUIA", "Santa Fe de Antioquia"],
  ["SANTA FE DE ANT", "Santa Fe de Antioquia"], ["BOGOTA D.C.", "Bogotá"], ["BOGOTA DC", "Bogotá"],
]);
const MINUSCULAS = new Set(["de", "del", "la", "las", "los", "el", "y"]);

// Clave para agrupar: sin mayúsculas, tildes, diéresis ni espacios sobrantes.
export const claveMunicipio = (nombre) => normalizarTexto(nombre);

// Nombre para mostrar, bien escrito: el conocido si existe; si no, el original en formato título.
export function nombreMunicipio(nombre) {
  const clave = claveMunicipio(nombre);
  if (!clave) return SIN_MUNICIPIO;
  if (POR_CLAVE.has(clave)) return POR_CLAVE.get(clave);
  if (ALIAS.has(clave)) return ALIAS.get(clave);
  return String(nombre).trim().replace(/\s+/g, " ").toLowerCase()
    .split(" ").map((p, i) => (i && MINUSCULAS.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1))).join(" ");
}

// Agrupa conservando todas las sedes y su orden original; la primera del cliente es la principal.
// Municipios en orden alfabético y «Municipio sin identificar» al final.
export function agruparPorMunicipio(sedes) {
  const grupos = new Map();
  sedes.forEach((s, i) => {
    const nombre = nombreMunicipio(s.ciudad);
    const clave = nombre === SIN_MUNICIPIO ? "" : claveMunicipio(nombre);
    if (!grupos.has(clave)) grupos.set(clave, { clave, nombre, sedes: [] });
    grupos.get(clave).sedes.push({ ...s, indice: i, principal: i === 0 && !s.extra });
  });
  return [...grupos.values()].sort((a, b) => {
    if (!a.clave) return 1;
    if (!b.clave) return -1;
    return a.nombre.localeCompare(b.nombre, "es");
  });
}

const titulo = (t) => String(t || "").toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
const plural = (n, s, p) => `${n} ${n === 1 ? s : p}`;

// sedes: las de sedesDeCliente(cliente). extras: sedes registradas en el perfil (primer acercamiento),
// solo con nombre y ciudad. opciones.nombreDefecto: nombre del expendio cuando la sede no trae uno.
export function htmlSedesMunicipio(sedes, { extras = [], nombreDefecto = "", titulo: tituloSeccion = "Sedes del cliente", clase = "" } = {}) {
  const todas = [
    ...sedes,
    ...extras.map((x) => ({ extra: true, expendio: x.nombre || "Otra sede", ciudad: x.ciudad || "", marcas: [] })),
  ];
  if (!todas.length) return "";
  const grupos = agruparPorMunicipio(todas);
  // Toda la sección empieza contraída (una sola barra «Sedes del cliente · N · Ver sedes»); al abrirla se ven
  // los municipios, también contraídos, para no alargar la pantalla.
  return `
    <details class="sedes-acordeon sedes-muni ${clase}" data-sedes-muni>
      <summary>
        <span class="sedes-titulo">${icono("store", 18)}${esc(tituloSeccion)} <b>${todas.length}</b></span>
        <span class="sedes-ver"><span class="ver">Ver sedes</span><span class="ocultar">Ocultar sedes</span>${icono("down", 16)}</span>
      </summary>
      <div class="sedes-muni-cuerpo">
      <div class="sedes-muni-barra">
        <span class="sedes-muni-total">${plural(todas.length, "sede", "sedes")} en ${plural(grupos.length, "municipio", "municipios")}</span>
        ${grupos.length > 1 ? `
        <span class="sedes-muni-acciones">
          <button type="button" class="btn btn-texto btn-sm" data-sedes-todos="abrir">Expandir todos</button>
          <button type="button" class="btn btn-texto btn-sm" data-sedes-todos="cerrar">Contraer todos</button>
        </span>` : ""}
      </div>
      <div class="muni-grupos">
        ${grupos.map((g) => `
        <details class="muni-grupo ${g.clave ? "" : "muni-sin"}">
          <summary>
            <span class="muni-ico">${icono("pin", 17)}</span>
            <span class="muni-nombre"><strong>${esc(g.nombre)}</strong>
              <small>${plural(g.sedes.length, "sede", "sedes")}${g.sedes.some((s) => s.principal) ? " · incluye la principal" : ""}</small></span>
            <span class="muni-flecha">${icono("chevron", 18)}</span>
          </summary>
          <ul class="muni-sedes">${g.sedes.map((s) => `
            <li class="muni-sede ${s.principal ? "es-principal" : ""}">
              <div class="muni-sede-cabeza">
                <strong>${esc(s.expendio || nombreDefecto || `Sede ${s.indice + 1}`)}</strong>
                ${s.principal ? `<span class="chip chip-principal">Principal</span>` : ""}
                ${s.extra ? `<span class="chip chip-neutro">Registrada en primer acercamiento</span>` : ""}
              </div>
              ${s.marcas?.length ? `<div class="muni-marcas">${s.marcas.map((m) => `<span class="marca-chip">${esc(m)}</span>`).join("")}</div>` : ""}
              ${s.extra ? "" : `<span class="sede-linea">${icono("pin", 15)}${esc([s.direccion, s.barrio].filter(Boolean).join(" · ")) || "Sin dirección"}</span>`}
              ${s.responsable || s.celular ? `<span class="sede-linea">${icono("user", 15)}${esc(titulo(s.responsable) || "Sin responsable")}${s.celular ? `, ${enlaceTel(s.celular)}` : ""}</span>` : ""}
            </li>`).join("")}
          </ul>
        </details>`).join("")}
      </div>
      </div>
    </details>`;
}

// Expandir todos / Contraer todos. Cada municipio se abre y cierra solo (pueden quedar varios abiertos).
export function activarSedesMunicipio(raiz) {
  raiz.querySelectorAll("[data-sedes-muni]").forEach((sec) => {
    sec.querySelectorAll("[data-sedes-todos]").forEach((b) => b.addEventListener("click", () => {
      const abrir = b.dataset.sedesTodos === "abrir";
      sec.querySelectorAll(".muni-grupo").forEach((d) => { d.open = abrir; });
    }));
  });
}
