# Control de Visitas — Etapa 1

Login, roles, estructura general y reglas de seguridad.

## Estructura

```
control-visitas/
├── firebase.json            Configuración de Hosting y Firestore
├── firestore.rules          Reglas de seguridad (la protección real de los datos)
├── firestore.indexes.json
└── public/
    ├── index.html
    ├── css/styles.css
    └── js/
        ├── firebase-config.js   ← pegar aquí la configuración de tu proyecto
        ├── firebase.js          Inicialización (Auth + Firestore con caché sin conexión)
        ├── constants.js         Roles, estados, novedades, menú
        ├── ui.js                Utilidades de interfaz
        ├── app.js               Sesión, menú por rol y enrutador
        ├── services/            Acceso a datos (auth, usuarios)
        └── views/               Pantallas
```

## Puesta en marcha (una sola vez)

1. **Crear el proyecto** en https://console.firebase.google.com (plan gratuito Spark es suficiente).
2. **Authentication → Método de acceso →** habilitar *Correo electrónico/contraseña*.
3. **Firestore Database →** crear base de datos (modo producción, región `southamerica-east1` o `us-east1`).
4. **Configuración del proyecto → Tus apps → Web (`</>`)** → registrar la app y copiar el objeto `firebaseConfig`
   en `public/js/firebase-config.js`. Opcional: definir `dominioCorporativo` (ej. `"empresa.com"`).
5. **Publicar las reglas:** copiar el contenido de `firestore.rules` en *Firestore → Reglas → Publicar*
   (o con la CLI: `firebase deploy --only firestore:rules`).
6. **Crear tu usuario administrador:** *Authentication → Usuarios → Agregar usuario* con el correo definido en
   `adminPrincipal` (firebase-config.js y firestore.rules) y la contraseña que quieras.
7. Abrir la app e **Iniciar sesión**. Entras directo como administrador.

Los coordinadores entran a la app → **"¿No tienes cuenta? Créala aquí"** con su correo @centralganadera.com, verifican el correo y quedan como coordinadores.
El administrador puede cambiar roles o desactivar cuentas en **Administración → Usuarios**.

## Ejecutar

La app usa módulos de JavaScript, así que **no funciona abriendo `index.html` con doble clic**; necesita un servidor:

- Local: `npx serve public` o la extensión *Live Server* de VS Code.
- Producción: `npm i -g firebase-tools`, `firebase login`, `firebase use --add` y `firebase deploy`.

Si usas un dominio propio, agrégalo en *Authentication → Configuración → Dominios autorizados*.

## Flujo de acceso

- **Coordinadores:** se registran solos con correo @centralganadera.com y deben verificarlo. Siempre entran como coordinador; las reglas impiden que alguien se asigne el rol de administrador.
- **Administrador:** el correo definido en `adminPrincipal` entra directo como administrador. Puede promover a otros desde *Usuarios*.
- **Retirar acceso:** el administrador desactiva al usuario (nunca se borra).

## Modelo de datos (definido en las reglas)

| Colección | Uso | Escribe |
|---|---|---|
| `usuarios/{uid}` | Perfil, rol y estado | El propio usuario al registrarse (solo como coordinador) / Admin |
| `clientes/{codigo}` | Un cliente por CODIGO, con sus marcas (`marcas[]`) y el beneficio mensual sumado | Admin; coordinador solo coordenadas |
| `importaciones/{id}` | Bitácora de cargas de Excel | Admin |
| `visitas/{id}` | Visitas; vinculadas por `coordinadorUid` | Admin o el coordinador dueño |
| `visitas/{id}/fotos/{id}` | Foto comprimida, separada de la visita | Admin o el coordinador dueño |

Nada se borra desde la aplicación: clientes, visitas y usuarios se desactivan o conservan.

## Etapa 8 — Reportes y optimización

- **Reportes** (administrador): filtros de periodo (semana, mes, rango), responsable, zona y estado. Totales,
  % de cumplimiento, visitas por responsable, por semana, por zona, estados, motivos, novedades y clientes visitados.
  Todo sale de `services/indicadores.js`, igual que el Dashboard.
- **Exportar a Excel**: un archivo con las hojas Resumen, Visitas (detalle), Por responsable, Por semana, Por zona,
  Motivos, Novedades y Clientes visitados.
- **Base de clientes con versión** (`config/clientes`): cada importación cambia la versión. Si el dispositivo ya
  tiene esa versión, la lista se toma de la caché local en lugar de volver a leer todos los clientes.
- **Visitas del coordinador por rango de fechas**: requiere el índice compuesto de `firestore.indexes.json`
  (visitas: `coordinadorUid` ascendente + `fechaProgramada` ascendente). Si no existe, la app sigue funcionando
  con la consulta anterior y deja en la consola el enlace para crearlo.
- Se retiró el módulo de mapa.

## Información del cliente en "Registrar resultado"

- Al registrar el resultado de una visita se diligencia también: cliente de beneficio (bovino/porcino/ambos),
  compra de ganado (feria/finca), días que beneficia en Central Ganadera (total automático), horario habitual,
  facturación, preferencia de canal, otras sedes y observaciones del cliente.
- Es información del cliente: un único documento `clientes/{codigo}/perfil/resultadoFinal`. En la siguiente visita
  aparece cargada y, si se cambia algo, se actualiza ese mismo documento (nunca se duplica).
- Se guardan claves (`BOVINO`, `LUN`, `GUIAS_SERVICIOS`…) para filtros y reportes futuros.
- Reglas: `match /perfil/{perfilId}` con validación de estructura. Publicar `firestore.rules`.

## Registro de visita guiado (piloto del sistema de diseño v2)

- "Registrar resultado" es ahora un flujo de 7 pasos: Visita, Novedades, Cliente, Operación, Comercial,
  Evidencias y Cierre (revisión). Al reprogramar se salta a Cierre después de Novedades.
- Código: `public/js/components/registro-visita.js` (flujo) y `campos-cliente.js` (preguntas del cliente).
- Sistema de diseño: `design-system/MASTER.md`. Estilos en la sección 18 de `styles.css`.
- Sin cambios en Firebase ni en las reglas.

## Sistema de diseño v2 en todas las vistas

- Inicio del coordinador centrado en "Hoy": próxima visita con "Registrar resultado", recorrido del día, vencidas y "Tu gestión".
- Inicio del administrador: equipo como lista alineada (sin tarjetas).
- Detalle de visita: la cita como franja con la acción principal al lado (fija abajo en celular).
- Visitas: cifras en las pestañas, filas agrupadas por día y "Más filtros" plegable en celular.
- Programar visita: ruta de 2 pasos. Reportes: cifras en una sola franja.
- Detalle de decisiones por vista en `design-system/MASTER.md`, sección 12. Sin cambios en Firebase.

## Reestructuración: brief comercial, visita en curso y actualizaciones del cliente

Separación de responsabilidades:

| Qué | Dónde se guarda | Quién lo cambia |
|---|---|---|
| Ficha (datos del Excel) | `clientes/{codigo}` | Solo la importación del Excel (admin) |
| Perfil permanente (especie, compra, sedes, días CG, facturación, canal) | `clientes/{codigo}/perfil/resultadoFinal` | Se llena en el **Primer acercamiento** y queda fijo |
| Actualizaciones reportadas | `actualizacionesCliente/{id}` (nueva) | Coordinador reporta; admin marca revisada / aplicada |
| Lo ocurrido en la visita | `visitas/{id}` | Coordinador de la visita |

- **Programar:** el motivo se reemplazó por el tipo de visita: `tipoVisita` = `primer_acercamiento` | `seguimiento_comercial` (y `motivo` guarda el texto, para que reportes y visitas antiguas sigan funcionando). Las visitas anteriores se clasifican por su motivo: "Presentación de servicios" → primer acercamiento; el resto → seguimiento.
- **Brief:** la visita muestra beneficio promedio, meses con beneficio, marcas, días en CG, perfil operativo, sedes plegables, contacto, estado de actualizaciones e historial (visitas + actualizaciones).
- **Iniciar visita:** guarda `inicioVisita` (una sola vez; la regla lo impide sobrescribir salvo al reprogramar). La visita queda "en curso" y se puede salir y volver.
- **Finalizar visita:** guarda `finVisita` y `duracionMin`. Estados al final: Finalizada, Pendiente (con "qué quedó pendiente") o Reprogramar.
- **Primer acercamiento:** Novedades + PQRS → Cliente → Operación → Evidencia y cierre. Sin horario habitual.
- **Seguimiento comercial:** Conversación (temas tratados, observaciones) → Novedades y PQRS → Evidencia y cierre.
- **Evidencia:** una foto con su tipo (`resultado.tipoEvidencia`).
- **Actualizaciones:** botón flotante en el brief, durante la visita y en la ficha. Cada cambio guarda tipo, valor anterior, valor nuevo, observación, coordinador, fecha y visita. **Nunca modifican la ficha ni el perfil.**

### Pasos para publicar
1. Publicar `firestore.rules` (nuevas reglas de `actualizacionesCliente` y protección de `inicioVisita`).
2. Desplegar `public` como siempre y recargar con Ctrl+Shift+R.
3. No requiere índices nuevos (la consulta por `clienteId` usa el índice automático).

### Ajustes
- **Beneficio por mes:** el brief muestra la cantidad de cada mes (no solo el nombre del mes).
- **Eliminar visita agendada por error:** se borra por completo de Firebase. Solo si la visita no se ha iniciado ni tiene resultado. Puede borrarla el admin o el coordinador responsable de la visita. Está en el brief (escritorio) y en "Editar programación" (todas las pantallas), con confirmación. **Requiere publicar `firestore.rules`.**

### Vista Visitas simplificada y ubicación
- **Visitas:** tres pestañas: *Por hacer* (en curso → vencidas → con pendientes → por día), *Realizadas* (finalizadas, de la más reciente a la más antigua) y *Todas* (hoy, próximas y anteriores). Periodo con botones Hoy / Semana / Mes / Todo. Búsqueda y un botón *Filtros* (fecha, responsable, zona) con chips que se quitan con un toque. Cada fila tiene una sola acción: Iniciar, Continuar (abre la visita en curso directo), Completar o Ver. Las vencidas de los últimos 60 días siempre aparecen en *Por hacer*.
- **Ubicación:** se capta al cerrar la visita. En el resultado se ve "Ubicación registrada" con la hora y el botón "Ver ubicación" (abre Google Maps, gratis, sin API). En la lista de realizadas aparecen duración, ubicación y evidencia.

### Nombre del cliente y marca de agua
- **Nombre mostrado:** una sola regla en `public/js/utils/nombre-cliente.js` → `obtenerNombreCliente(codigo, razonSocial)`: primero el nombre agrupado de la tabla `NOMBRES_AGRUPADOS`; si el código no está, la columna del Excel «REPRESENTANTE LEGAL / RAZÓN SOCIAL». El nombre del expendio queda como dato secundario. Se usa en búsqueda, programación, agenda, visitas, brief, registro, dashboard, ficha, base de clientes, actualizaciones, reportes y Excel exportado (nueva columna "Expendio").
- **Agregar equivalencias:** añadir una línea `"COD-XXXX": "NOMBRE"` en `NOMBRES_AGRUPADOS` y volver a publicar. No cambia datos en Firebase ni del Excel.
- **Marca de agua:** `img/logo-marca-agua.png` es el logo oficial con el fondo blanco transparente (mismas proporciones). Va fija detrás del contenido (abajo a la derecha), en el login y en los estados vacíos.

### Cliente prospecto y firma de recibido
- **Programar visita** empieza con *¿A quién vas a visitar?*: **Cliente actual** (buscador → tipo de visita → fecha, igual que antes) o **Cliente prospecto** (sin buscador ni código).
- **Prospecto:** al PROGRAMAR solo se pide el nombre (para identificarlo) y la fecha/hora. Al presionar **Iniciar visita** se piden nombre, teléfono, tipo de cliente (Bovino/Porcino/Ambos), cantidad semanal, temas tratados e interés (Sí/No); teléfono, temas e interés son obligatorios para finalizar (no al reprogramar). Se guarda en la misma colección `visitas` con `tipoDestinatario: "PROSPECTO"`, `tipoVisita: "VISITA_CLIENTE_PROSPECTO"`, `clienteId: null` y el objeto `prospecto`. No se agrega a la base de clientes ni se convierte automáticamente.
- **Firma de recibido (opcional):** al cerrar cualquier visita (primer acercamiento, seguimiento o prospecto; finalizada, pendiente o reprogramada). Nombre + firma en canvas (dedo, lápiz o mouse). La imagen va en `visitas/{id}/fotos/firma-<fecha>`; la visita guarda `resultado.firma` (o `firmaNombre`/`firmaId` en el historial si se reprograma). Nunca bloquea el guardado.
- **Ubicación:** se toma automáticamente al cerrar, igual que en las demás visitas.
- **Requiere publicar `firestore.rules`** (las visitas de prospecto no tienen cliente en la base).

### Tratamiento de datos, cantidad por especie y firma separada
- **Autorización de tratamiento de datos (Habeas Data):** primer paso al presionar *Iniciar visita* en primer acercamiento, seguimiento comercial y prospecto. Nada viene marcado; hay que responder Sí o No. La respuesta se guarda de inmediato en la visita (`autorizacionDatos: true|false`, `autorizacionDatosFecha`, `autorizacionDatosRegistradaEn`, `autorizacionDatosPor`), en el historial (`AUTORIZACION_DATOS`) y en `resultado.autorizacionDatos`. Si responde **No**: se registra la negativa, la visita continúa, y no se recopilan datos personales nuevos (firma y teléfono del prospecto quedan deshabilitados). La firma sigue siendo independiente y opcional.
- **Prospecto — cantidad semanal por especie:** Bovino → `cantidadSemanalBovinos`; Porcino → `cantidadSemanalPorcinos`; Ambos → los dos. Los campos cambian al instante. Se conserva `cantidadSemanal` como total.
- **Cierre:** "¿Cómo terminó la visita?" y "Firma de recibido" son dos tarjetas separadas.
- El Excel exportado incluye "Autoriza tratamiento de datos" y la cantidad de bovinos y porcinos del prospecto por separado.

### Perfil operativo editable desde la ficha
- En **Ficha de cliente → Perfil operativo**, el administrador tiene el botón **Editar perfil** (hoja lateral; inferior en celular): tipo de beneficio, compra de ganado, días en CG, facturación, canal y observaciones, con los valores actuales precargados. No requiere visitas ni primer acercamiento.
- Se guarda en el mismo documento `clientes/{codigo}/perfil/resultadoFinal` con `ultimaEdicionOrigen: "FICHA"`. Las otras sedes registradas en visitas se conservan.
- **Reglas:** una edición con origen `FICHA` solo la acepta Firestore si viene de un administrador.
- **Visitas posteriores:** el primer acercamiento ya no sobrescribe con campos vacíos lo que esté guardado.
- **Importación de Excel:** solo escribe `clientes/{codigo}`; el perfil está en una subcolección y no se toca.

### Despachos Bovinos
- **Administración → Despachos Bovinos (solo administrador):** botón **Subir / Actualizar Excel**, la base actual (archivo, fecha, quién la subió) y la lista de marcas sin relacionar. No hay tabla general ni conteos: la información se consulta en la Ficha de cliente.
- **Al subir:** valida las 16 columnas exactas (Marca, FechaModificación, Canales, Pieles, Entresijos, Mondongos, Librillos, Cuajo, Cabezas, Despacho, Viscerasrojas, ENTRESIJOSDESTINOS, MONDONGOSDESTINOS, LIBRILLOSDESTINOS, CUAJOSDESTINOS, CABEZASDESTINOS), relaciona y guarda automáticamente. Si faltan columnas o hay fórmulas con error/sin resultado guardado, no se guarda nada y se listan las celdas.
- **Datos tal cual:** cada celda se guarda y se muestra como la muestra Excel (p. ej. Canales: "Sergio Londoño"). No se suma, no se cuenta, no se reformatea. Vacío → "Sin información".
- **Cruce:** la marca del Excel se compara con `clientes/{codigo}.marcas` ignorando mayúsculas y espacios. Una coincidencia → ese código. Ninguna o varios códigos → *Sin relacionar* (no se asigna). No se crean clientes ni se modifican códigos.
- **Marcas repetidas en el Excel:** se conserva la de FechaModificación más reciente.
- **Firestore:** `despachosBovinos/M_<MARCA>` (ID estable: re-subir actualiza, no duplica) y `config/despachos`. Las marcas que ya no vienen quedan `vigente: false`. No toca clientes, perfiles, visitas ni beneficios.
- **Ficha de cliente → Despachos Bovinos:** admin y coordinadores; una fila por marca del código, las 16 columnas, columna Marca fija al desplazarse.
- **Permisos (reglas):** leer: usuarios activos (para la ficha); crear/actualizar: solo administrador; borrar: nadie. **Requiere publicar `firestore.rules`.** Sin sincronización con JUPITER.

### Ficha de cliente: sedes plegables y buscador de marcas
- **Sedes (N):** la sección aparece contraída; el botón *Ver sedes / Ocultar* la despliega con transición suave. Las tarjetas y sus datos no cambian. Mientras está contraída, su contenido no recibe foco de teclado.
- **Despachos Bovinos → Buscar marca...:** filtra al instante (parcial, sin distinguir mayúsculas) solo las filas ya cargadas del código consultado; botón para limpiar y mensaje "No se encontraron marcas con ese criterio." No consulta otros clientes ni escribe en Firebase. En computador la tabla tiene alto máximo con encabezado fijo.
- **Ajustes visuales:** en celular el gráfico de beneficio ya no desborda la pantalla (antes generaba desplazamiento horizontal de toda la página), celdas de la tabla centradas verticalmente, "Ver historial" alineado.

### Programación múltiple, Inicio, ficha durante la visita y agenda
- **Menú:** "Dashboard" ahora se llama **Inicio** (solo el nombre; la sección y la ruta `#/dashboard` no cambian).
- **Programar visita → Una visita / Varias visitas.** *Una visita* es el flujo de siempre (cliente actual o prospecto). *Varias visitas* (`views/programacion-multiple.js`): buscador por código o marca; cada cliente tocado se agrega a la lista (no se repite); se puede quitar. Datos comunes: responsable (admin), tipo de visita, fecha, hora y observación. Cada cliente puede **Ajustar** su fecha, hora y tipo, y elegir sede si tiene varias. Al guardar se crea **una visita independiente por cliente** con `crearVisita` (mismos campos, mismas reglas de Firestore); quedan PROGRAMADAS, nada se inicia. Si un cliente ya tiene visita ese día con el mismo responsable, se avisa antes (como en la individual). Si alguna falla, solo esas quedan en la lista para reintentar.
- **Ver ficha del cliente durante la visita** (`components/ficha-rapida.js`): botón flotante encima de "Reportar actualización". Abre la Ficha existente en modo consulta (`abrirFicha(..., { consulta: true })`: sin programar, foto, editar perfil, reportar ni abrir otras visitas). Computador ≥ 1280 px: panel lateral y la visita se corre a la izquierda (se puede seguir escribiendo). Tableta/celular: panel a pantalla completa con "Volver a la visita". El formulario no se vuelve a dibujar: respuestas, evidencias, paso y scroll quedan iguales; no cambia la hora de inicio ni guarda nada. Prospecto: solo los datos guardados en la visita.
- **Agenda:** panel del día más angosto (más ancho para el calendario); día sin visitas = estado vacío de una línea + "Próximas visitas" (hasta 4, clic para ir al día). Mes, Semana y Lista sin cambios.
- No requiere cambios en `firestore.rules`.

### Ajustes (v15)
- **Agenda:** se quitó el botón «Programar» del panel del día; queda solo «Programar visita» arriba, que empieza en el día seleccionado si es hoy o futuro.
- **Cierre de la visita:** solo *Finalizada* o *Pendiente*. Para cambiar la fecha se usa **Reprogramar** en el brief de la visita (sin cambios). El código de reprogramación al cierre se conserva pero ya no se muestra.
- **Programar varias visitas:** cada cliente muestra directamente su Fecha, Hora y Tipo (prellenados con los comunes). Corrección: antes, al cambiar la hora de un cliente la lista se volvía a dibujar y el campo perdía el foco, por eso no se podía poner otra hora. Ahora solo se actualiza esa fila. «Usar los datos comunes» devuelve la fila a lo común.

### Inicio del coordinador: centro de gestión (v16)
Solo el Inicio del rol coordinador (`renderCoordinador` en `views/dashboard-view.js`); el del administrador no cambia. Solo lectura sobre las visitas del coordinador (`listarVisitas` ya limita a las suyas).
- **Indicadores** (Programadas, Finalizadas, Pendientes, Reprogramadas) del periodo Hoy / Semana / Mes: estado guardado de cada visita, excluyentes (suman las agendadas del periodo). En Programadas se indica cuántas están vencidas. Cada tarjeta filtra: muestra esas visitas del periodo debajo (otro clic la cierra).
- **Próxima visita:** la que está en curso; si no, la primera de hoy sin resultado por hora; si no, la siguiente futura sin resultado. Acciones: Preparar / Continuar visita, Llamar (si hay teléfono), Ver ficha (Ficha existente).
- **Agenda de hoy:** todas las visitas de hoy por hora, con estado; la siguiente se resalta.
- **Por gestionar:** vencidas sin resultado, pendientes con su compromiso y reprogramadas que vienen (con nueva fecha y motivo). Hasta 6; el resto en Visitas.
- **Tu gestión:** Hoy = registradas ÷ programadas de hoy. Semana/Mes = realizadas (finalizadas + pendientes) ÷ visitas con fecha ya pasada o con resultado (las de hoy sin registrar y las futuras no cuentan). Explicado en «¿Cómo se calcula?». Nota: Reportes y el Inicio del administrador usan su propia definición (cuentan también las de hoy).
- **Actividad reciente:** últimas 5 registradas.
- Sin marca de agua en esta pantalla. Celular: próxima visita y agenda primero, luego indicadores.

### Ficha de cliente en tres bloques (v17)
Encabezado sin cambios (fachada, código, nombre, marcas, dirección, zona, coordinador, Programar visita y Llamar). Debajo:
1. **Información del cliente:** Contacto y Perfil operativo lado a lado; Sedes (plegable) en fila completa.
2. **Información de beneficio y despachos:** Beneficio promedio (gráfica y datos) y **Marcas** (antes «Beneficio por marca» dentro del beneficio; mismo cálculo, ahora tabla propia con todas las marcas del código); Despachos Bovinos a todo el ancho, con buscador y desplazamiento horizontal.
3. **Seguimiento comercial:** Historial de visitas y Actualizaciones (estado, últimas 3 reportadas y «Ver historial»). El botón flotante «Reportar actualización» se mantiene.
Solo cambió la ubicación y el diseño; no hay cambios en datos, cálculos ni Firebase. En celular todo va en una columna en el mismo orden; en la vista rápida durante la visita, la ficha se adapta al ancho del panel.

### Inicio del coordinador en bloques (v18)
Mismo orden visual que la Ficha de cliente (títulos numerados, mismas clases `ficha-bloque`):
1. **Mi día:** próxima visita y agenda de hoy lado a lado (una debajo de otra en tableta y celular).
2. **Por gestionar:** visitas vencidas, con compromisos y reprogramadas, en tarjetas a dos columnas.
3. **Mi gestión:** selector Hoy / Semana / Mes, las cuatro tarjetas de estado (siguen filtrando), cumplimiento y actividad reciente.
Solo cambió la organización visual; los cálculos y datos son los mismos de v16.

### Sedes por municipio y menú contraíble (v20)
- **`components/sedes-municipio.js`** (compartido por la Ficha de cliente, el brief/informe de la visita y la vista rápida de la ficha): toda la sección empieza contraída en una barra «Sedes del cliente · N · Ver sedes»; al abrirla agrupa las sedes por municipio en grupos plegables (también contraídos; se pueden abrir varios), con «Expandir todos» / «Contraer todos», total de sedes y de municipios, y la sede principal marcada. Municipios en orden alfabético; sin municipio → «Municipio sin identificar» al final. La normalización (mayúsculas, tildes, diéresis, espacios) es solo para agrupar y mostrar el nombre bien escrito (Medellín, Itagüí…); no cambia nada en Firebase ni elimina o duplica sedes. En el brief se incluyen también las sedes registradas en el primer acercamiento.
- **Menú lateral contraíble** (computador): botón redondo en el borde del menú; contraído muestra solo íconos con el nombre al pasar el cursor y el contenido gana ancho. La preferencia se guarda en el navegador (`localStorage`, clave `cv.menuPlegado`). En celular el menú sigue oculto y se abre con ☰.

### Nuevo flujo de la visita de seguimiento comercial (v22)
Pasos: **Datos personales → Gestión comercial → PQRS → Evidencia y cierre** (primer acercamiento y prospecto no cambian).
- **Gestión comercial:** Temas tratados; Novedades de la visita (varias; «Sin novedad» desmarca las demás; «Otro» pide especificar → `resultado.novedadOtro`); **Compromisos de la visita**: tarjetas que se crean con «+ Añadir compromiso», numeradas, editables y eliminables (la numeración se ajusta). No se guardan vacíos; quedan a nombre de quien hace la visita → `resultado.compromisos = [{ numero, texto, coordinadorUid, coordinadorNombre }]`. Se puede finalizar sin compromisos. Reemplazan el campo «Observaciones» en este tipo de visita.
- **PQRS:** «¿Durante la visita se presentó alguna PQRS?» Sí (describe) / No.
- **Evidencia y cierre:** igual que antes, con un resumen previo (temas, novedades, compromisos, PQRS) y botón Editar.
- **Guía de visita:** muestra novedades (con el detalle de «Otro»), cantidad de compromisos y la PQRS; compromisos y PQRS no son obligatorios para el 100 %.
- **Informe y Excel:** compromisos numerados como registros independientes, separados de temas, novedades, PQRS y evidencias. Las observaciones de visitas anteriores se siguen mostrando. Nueva columna «Compromisos» en el Excel de reportes.
- Sin cambios en `firestore.rules`.

### PQRS y paso 4 (v23)
- **Regla PQRS:** si en la visita se registró una PQRS, «Finalizada» queda bloqueada («No disponible») y «Pendiente» se selecciona automáticamente («La visita se realizó, pero requiere seguimiento»), con el aviso «PQRS pendiente de gestión». «¿Qué quedó pendiente?» se propone con «Gestionar y dar respuesta a la PQRS: …» (editable). Si se cambia a «No» PQRS, se libera de nuevo. También se valida al guardar. Aplica a todo flujo con pregunta de PQRS.
- **Paso 4 en tarjetas:** Resumen → Evidencias → Firma de recibido → ¿Cómo terminó la visita? (la decisión queda justo antes de «Finalizar visita»), cada una con su ícono.

### Reportes en tiempo real con compromisos y PQRS (v24)
- **Tiempo real:** Reportes escucha las visitas del periodo con `onSnapshot` (`escucharVisitas` en `visitas-service.js`). Cualquier visita que se registre o cambie (otro coordinador, otro dispositivo) actualiza cifras, tablas, gráficos y la nueva sección sin recargar. La escucha se cierra al salir de Reportes o al cambiar el periodo.
- **Compromisos y PQRS por coordinador:** pestañas Compromisos / PQRS, agrupadas por coordinador (plegables, Expandir/Contraer todos), con fecha, cliente, texto y estado de la visita. PQRS «En gestión» mientras la visita siga Pendiente y «Cerrada» cuando se finaliza; filtro «Solo en gestión». Respetan los filtros del reporte (periodo, responsable, zona, estado). Tocar un registro abre la visita y «Volver a reportes» regresa con los mismos filtros.
- **Excel:** hojas nuevas «Compromisos» (uno por fila) y «PQRS».
- **Corrección:** la tarjeta «Cumplimiento» de Reportes volvía a verse blanca y desteñida porque los estilos de las tarjetas del Inicio del coordinador se aplicaban también aquí; ahora están limitados al Inicio.
- No requiere cambios en `firestore.rules` ni índices nuevos (la consulta es la misma de antes).

### Toda la app en tiempo real y «Total visitas» (v25)
- **`services/tiempo-real.js`**: al iniciar sesión se abren escuchas `onSnapshot` sobre las visitas (administrador: desde 120 días atrás en adelante; coordinador: las suyas), `config/clientes`, `config/despachos` y, para el administrador, `usuarios` y `actualizacionesCliente`. Cuando algo cambia en otro dispositivo, la pantalla que se está viendo se vuelve a pintar sola: Inicio (ambos roles), Agenda, Visitas, detalle/informe de una visita (solo si cambia esa visita), Ficha de cliente (solo si cambia algo de ese cliente, la base o los despachos), Base de clientes, Despachos y Usuarios. Reportes mantiene su propia escucha. Las escuchas se cierran al cerrar sesión.
- **Nunca interrumpe:** si la persona está escribiendo, tiene un formulario abierto (programar, registrar visita, reprogramar, editar), una hoja o un aviso, o está cargando un Excel, el refresco espera a que termine. Conserva la posición de la pantalla y los filtros. Los cambios propios ya se muestran al guardar, por eso no provocan un segundo repintado.
- **Reportes:** se quitó el indicador «En vivo» (los datos se siguen actualizando solos). En «Visitas por responsable» la columna «Agendadas» pasa a **«Total visitas»**, resaltada y después de Finalizadas, Pendientes, Reprogramadas y Programadas (que suman ese total); «Vencidas» es parte de ese total. La tarjeta superior y el Excel también dicen «Total visitas».
- Sin cambios en `firestore.rules` ni índices nuevos (las consultas usan un solo campo y lo que cada rol ya puede leer).

### Cancelar visita en vez de eliminar (v26) — **publicar `firestore.rules`**
- «Eliminar visita» se reemplaza por **«Cancelar visita»** (en la cita y en «Editar programación»; ahora también visible en celular). La visita no se borra: queda en estado **`CANCELADA`** con `cancelacion = { motivo, estadoAnterior, uid, nombre, fechaHora }` y una entrada en `historial`. El motivo es obligatorio (sugerencias rápidas o texto libre). Solo se puede cancelar una visita programada o reprogramada, sin iniciar y sin resultado, por su responsable o el administrador. Es definitivo.
- La visita cancelada muestra el aviso «Visita cancelada · Motivo …», insignia gris «Cancelada», sin acciones. En Agenda aparece tachada; en Visitas sale de «Por hacer» y se ve en «Todas»; no cuenta en el Inicio del coordinador.
- **Indicadores** (`indicadores.js`): Agendadas incluye canceladas; **Total visitas = Agendadas − Canceladas** (10 agendadas y 5 canceladas → 5). Finalizadas + Pendientes + Reprogramadas + Programadas = Total. El cumplimiento no cuenta las canceladas.
- **Reportes:** tabla «Visitas por responsable» con Agendadas, Canceladas, Finalizadas, Pendientes, Reprogramadas, Programadas, **Total visitas**, Vencidas y Cumplimiento; tarjeta «Canceladas»; filtro de estado «Cancelada». **Inicio del administrador:** «Total visitas» con el detalle «N agendadas − M canceladas». **Excel:** columnas Agendadas, Canceladas, Total visitas y «Motivo de cancelación».
- **`firestore.rules`:** se admite el estado `CANCELADA` solo desde PROGRAMADA/REPROGRAMADA sin iniciar ni resultado y con motivo; una visita cancelada no vuelve a otro estado y el coordinador no la puede modificar. La regla de borrado se conserva pero la app ya no la usa.

### Inicio del coordinador sin botón superior (v27)
- Se quitó el botón «Programar visita» de la cabecera del Inicio del coordinador. Se sigue programando desde «Agenda de hoy» / «Próxima visita» (cuando están vacías), desde Programación y, en celular, con el botón central de la barra inferior. El Inicio del administrador no cambia.

### Completar pendiente sin volver a diligenciar + evidencias de PQRS (v28)
- **Completar pendiente** (`components/completar-pendiente.js`): ya no abre el registro completo. Muestra lo que quedó pendiente, la PQRS con sus evidencias y lo registrado en la visita (solo lectura), y pide solo **cómo se resolvió** (y la **respuesta a la PQRS**, obligatoria si hubo PQRS), con evidencias opcionales. `completarPendiente()` actualiza la **misma visita** (sin duplicados): `estado` y `resultado.estado` = FINALIZADA, `resultado.gestionPendiente = { solucion, respuestaPqrs, evidencias, pendienteOriginal, fechaHora, uid, nombre, usuario }`, `resultado.pqrsGestionada = true` y entrada `PENDIENTE_RESUELTO` en el historial. Todo lo demás del resultado se conserva.
- **Evidencias de la PQRS** (`components/adjuntos.js`): en el paso 3, al marcar «Sí», aparecen «Tomar fotografía» (cámara en celular) y «Adjuntar archivo» (imágenes o PDF, varios). Hasta 6, con vista previa (visor para fotos, PDF en pestaña nueva) y botón para quitar antes de guardar. Las fotos se comprimen; un PDF puede pesar hasta ~440 KB. Cada archivo se guarda en `visitas/{id}/fotos/pqrs-…` y la visita guarda la lista liviana en `resultado.pqrsEvidencias = [{ id, nombre, tipo, bytes }]`. Se ven en el informe (bloque PQRS), en «Completar pendiente» y en Reportes (conteo). Las evidencias de la gestión van en `fotos/gestion-…`.
- **Borradores en el dispositivo** (`utils/borradores.js`, IndexedDB): el registro de la visita y «Completar pendiente» se guardan solos mientras se escribe (respuestas, compromisos, PQRS, evidencias, foto, paso en que iba). Se recuperan al salir, recargar la página o retomar la visita, y se borran al guardar. La firma no se guarda en borrador (se vuelve a firmar).
- Excel: columnas «Cómo se resolvió el pendiente» y «Evidencias PQRS»; hoja PQRS con Evidencias y Respuesta. Reportes: la PQRS muestra su respuesta y evidencias.
- Sin cambios en `firestore.rules`: las reglas actuales ya permiten pasar de PENDIENTE a FINALIZADA y crear archivos en `fotos` (< 700.000 caracteres).

### Borrador de la visita en Firestore, para seguir desde cualquier dispositivo (v29)
- Lo que se va registrando en una visita en curso y lo que se escribe al completar un pendiente se guarda **dentro de la misma visita**: `visitas/{id}.borrador.registro` y `visitas/{id}.borrador.pendiente` (texto, respuestas, compromisos, paso en que iba y referencias a las evidencias). Se envía cada ~3 s mientras se escribe (solo si cambió algo), al cambiar de paso y al salir o esconder la página. Además queda una copia en el dispositivo (IndexedDB) por si la página se cierra de golpe; al abrir se usa la más reciente de las dos.
- Las fotos y archivos (evidencias de la PQRS y de la gestión, y la foto de evidencia) se suben a `visitas/{id}/fotos` **apenas se adjuntan**, así el otro dispositivo los ve. Si se quitan antes de guardar, el archivo se vacía y se marca `eliminado` (las reglas no permiten borrar archivos de visitas). Al guardar no se vuelven a subir.
- El borrador se elimina (`deleteField`) al finalizar, dejar pendiente, completar el pendiente o reprogramar. Un borrador de un intento anterior (visita reprogramada) no se recupera.
- Tiempo real: los cambios que solo tocan `borrador` no repintan las pantallas de otros usuarios ni los reportes.
- La firma no va en el borrador: se toma al cerrar.
- Sin cambios en `firestore.rules`: el coordinador ya puede actualizar sus visitas no finalizadas y crear archivos en `fotos`.

### Firma en el borrador y diseño de evidencias / Completar pendiente (v30)
- **Firma en el borrador:** los trazos de la firma se guardan en `visitas/{id}.borrador.registro.firma` (coordenadas relativas al ancho del lienzo, 4 decimales: unos pocos KB) junto con el nombre de quien firma. Al retomar en otro dispositivo la firma se redibuja igual, al tamaño de esa pantalla. Al finalizar se guarda como siempre (PNG en `visitas/{id}/fotos/firma-…`).
- **Evidencias (PQRS y gestión):** encabezado con ícono y contador («3 de 6»), dos acciones lado a lado también en celular («Tomar fotografía · Con la cámara» y «Adjuntar archivo · Imagen o PDF»), miniaturas con sombra suave, etiqueta PDF y botón para quitar.
- **Completar pendiente:** mismo lenguaje visual del registro: tarjeta destacada con lo pendiente, tarjeta de la PQRS (estado «En gestión» y evidencias), lo registrado en un desplegable, sección «Cierre del pendiente» con tarjetas numeradas, y en computador la guía lateral «Cierre del pendiente» con sello, datos y avance.
