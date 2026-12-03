# HIS – Sistema de Gestión Hospitalaria

Aplicación web para gestionar pacientes, admisiones, camas, evaluaciones clínicas, altas, turnos y usuarios con distintos roles. Proyecto integrador de **Programación Web II**.

## Tecnologías y arquitectura

- **Servidor:** Node.js + Express.
- **Vistas:** Pug renderizado completamente del lado del servidor (SSR).
- **Interfaz:** Bootstrap, Font Awesome, CSS y JavaScript nativo; FullCalendar para la agenda.
- **Persistencia:** PostgreSQL mediante Sequelize.
- **Autenticación:** Passport Local, sesiones Express y contraseñas con bcryptjs.
- **Autorización:** control de acceso por roles (administrador, recepción, médico y enfermería).

No utiliza React, Vue, Angular ni otro framework SPA.

## Requisitos previos

- Node.js 18 o superior (se recomienda una versión LTS vigente).
- npm.
- PostgreSQL compatible con el backup `hospital.sql`.

## Instalación local

1. Clonar o descomprimir el repositorio.
2. Instalar dependencias:

   ```bash
   npm install
   ```

3. Copiar `.env.sample` como `.env` y completar las credenciales de PostgreSQL. No compartir ni subir `.env` al repositorio.
4. Crear una base de datos vacía y restaurar el backup original:

   ```bash
   createdb -U postgres his_internacion_pg
   psql -U postgres -d his_internacion_pg -f hospital.sql
   ```

   También se puede restaurar desde pgAdmin. El script es un dump SQL de **PostgreSQL**; no es un script MySQL/MariaDB.

5. Iniciar:

   ```bash
   npm start
   ```

   En desarrollo se puede usar `npm run dev`. La aplicación toma el puerto de `PORT`, luego `PUERTO`, y finalmente `3000`.
6. Abrir `http://localhost:3000/auth/login`.

**Importante:** al iniciar, la aplicación comprueba la conexión y ejecuta `sequelize.sync()` y la sincronización del almacén de sesiones sin las opciones `alter` ni `force`. Esto permite crear tablas ausentes, pero no agrega columnas ni modifica las tablas existentes. Para reproducir el esquema y los datos de prueba, restaurá `hospital.sql` en una base vacía antes de iniciar.

## Usuarios de prueba incluidos en el backup

| Rol | Usuario | Contraseña inicial |
|---|---|---|
| Administrador | `admin@his.com` | `adminpass` |
| Recepción | `milivic@gmail.com` | `123` |
| Enfermería | `enf@gmail.com` | `123` |
| Médico | `docmile@gmail.com` | `1234` |

Son credenciales de evaluación del backup, no credenciales seguras para producción. Cambiar las contraseñas y crear usuarios institucionales antes de publicar el sistema. El alta de usuarios se realiza desde la gestión de usuarios por un administrador; el registro público está deshabilitado.

## Funcionalidades principales

- Inicio de sesión, cierre de sesión, gestión de cuentas y permisos por rol.
- Padrón de pacientes, búsqueda, edición de datos demográficos y baja lógica.
- Historia clínica con antecedentes, alergias, medicación, consultas, evaluaciones y altas. El alta de pacientes nuevos también guarda grupo sanguíneo, alergias y medicación habitual.
- Admisión programada o derivada, modificación y cancelación lógica de la internación.
- Asignación de camas con validación de disponibilidad, limpieza, capacidad por tipo de habitación y compatibilidad de sexo en habitaciones compartidas; historial de asignaciones utilizando la tabla `asignacion_cama` que ya existe en el backup.
- Gestión de inventario de camas con enlaces GET independientes por estado, asignación de habitación, reserva individual de cama y sexo del paciente internado. Se aplica un solo criterio por vez y se mantiene la búsqueda por ubicación; URLs antiguas con filtros cruzados se limpian automáticamente. El estado operativo considera las internaciones activas aunque el estado físico guardado esté desactualizado. La actualización del estado se realiza en un formulario propio renderizado por Pug, no depende de un modal JavaScript. Los estados ocupados sin una admisión activa pueden ser regularizados por enfermería o administración enviándolos primero a limpieza.
- Registro de evaluaciones con búsqueda por paciente, DNI, profesional, diagnóstico, tipo de registro, identificador de internación y rango de fechas.
- Historia clínica médica ampliada con motivo de evolución, anamnesis, antecedentes, examen físico, signos vitales disponibles, diagnóstico, estudios/procedimientos, pronóstico, seguimiento y plan terapéutico. Los registros se guardan en las columnas existentes; enfermería mantiene su formulario de controles, signos vitales, valoración del dolor, observaciones y plan de cuidados.
- Alta médica con diagnóstico final, tratamiento, medicación, indicaciones y control sugerido.
- Agenda de turnos, validación de paciente y profesional activos, prevención de doble reserva en el mismo horario y cancelación conservando el historial.
- Paginación uniforme de 10 elementos por página en listados de pacientes, médicos, usuarios, turnos, admisiones, altas, evaluaciones, alas, habitaciones y camas. Los enlaces numéricos, anterior/siguiente conservan las búsquedas y filtros; la historia clínica y los detalles de internación también paginan consultas, internaciones, evoluciones y movimientos de cama por separado. El calendario de turnos conserva todos los eventos del período filtrado, mientras que la tabla se pagina.

## Roles y criterios de acceso

| Módulo / tarea | Administrador | Recepción | Médico | Enfermería |
|---|---:|---:|---:|---:|
| Consultar padrón de pacientes | Sí | Sí | Sí | Sí |
| Alta y actualización de datos demográficos | Sí | Sí | No | No |
| Consultar historia clínica longitudinal y evoluciones | Sí | No | Sí | Sí |
| Registrar consulta clínica | Sí | No | Sí | No |
| Actualizar alergias y medicación habitual referida | Sí | No | Sí | Sí |
| Crear / modificar / cancelar internaciones | Sí | Sí | No | No |
| Consultar internaciones y detalles administrativos | Sí | Sí | Sí | Sí |
| Consultar evoluciones, signos vitales, diagnósticos y epicrisis desde el detalle | Sí | No | Sí | Sí |
| Consultar ocupación y disponibilidad de camas | Sí | Sí | Sí | Sí |
| Gestionar estado de camas y limpieza | Sí | No | No | Sí |
| Crear alas, habitaciones y camas | Sí | No | No | No |
| Registrar evaluación médica, anamnesis, examen físico y diagnóstico | Sí | No | Sí | No |
| Registrar controles de enfermería | Sí | No | No | Sí |
| Registrar alta médica | Sí | No | Sí | No |
| Gestionar turnos | Sí | Sí | Sí | No |
| Gestionar plantel médico | Sí | Sí | No | No |
| Crear usuarios y asignar roles | Sí | No | No | No |

**Enfermería:** puede registrar controles sucesivos, al menos un signo vital por registro, presión arterial, frecuencia cardíaca y respiratoria, temperatura, saturación, valoración del dolor (0–10), antecedentes, alergias, medicación habitual referida, observaciones del turno, respuesta del paciente, intervenciones y plan de cuidados. También puede dejar constancia en la evolución de la medicación administrada u omitida (medicamento, dosis, vía, hora y motivo, si corresponde); esa nota queda asociada al control clínico existente y no constituye una hoja electrónica de administración. Puede consultar las internaciones e historias clínicas, marcar una cama libre como pendiente de limpieza, confirmar su higienización para volver a habilitarla y regularizar una cama que figure ocupada sin internación activa enviándola a limpieza. Recepción conserva acceso de consulta a disponibilidad, pero no cambia estados de higiene. La cuenta con permisos de administrador del backup es `admin@his.com` (contraseña inicial `adminpass`). En el backup, `admin@example.com` aparece con nombre visible “Administrador”, pero su rol almacenado es `recepcion`; esa cuenta no obtiene permisos de administración por su nombre. Los permisos se determinan por la columna de rol.

**Médico:** puede revisar la historia clínica longitudinal del paciente y la disponibilidad/ocupación de camas; el acceso a camas es de consulta, sin cambiar estados de higiene. Puede registrar evolución con motivo, anamnesis/enfermedad actual, antecedentes, examen físico, signos vitales disponibles, diagnóstico, estudios/procedimientos, pronóstico, seguimiento, plan terapéutico e indicaciones farmacológicas. También puede registrar altas con diagnóstico final, epicrisis e indicaciones posteriores y gestionar turnos. Los apartados nuevos se guardan estructurados dentro de las columnas de evaluación existentes, sin alterar el esquema.

**Recepción:** puede registrar y actualizar pacientes, gestionar admisiones/cancelaciones, consultar disponibilidad y estados de camas, programar turnos y mantener la ficha del plantel médico. En el detalle de una internación ve la información administrativa y de cama, pero no las evoluciones, diagnósticos, tratamientos ni epicrisis.

**Administrador:** tiene acceso a la configuración institucional, usuarios y permisos, infraestructura y supervisión general. Puede crear, modificar y administrar alas, habitaciones y camas desde los accesos “Alas y sectores”, “Habitaciones” y los botones de infraestructura de Gestión de camas. Puede modificar estados de higiene y dejar una cama fuera de servicio. Enfermería puede enviar camas a limpieza y confirmar su higienización; no puede retirar una cama del servicio. Los permisos se verifican en las rutas del servidor; ocultar un botón en la vista no sustituye la autorización del backend.

**Límite del esquema original:** no hay tablas independientes para órdenes de laboratorio, prescripciones estructuradas ni administración de dosis por enfermería. El médico puede documentar anamnesis, examen físico, estudios/procedimientos, pronóstico y seguimiento en las observaciones de la evaluación; enfermería puede dejar constancia narrativa de medicación administrada u omitida en el control. Esos datos se guardan en las observaciones existentes y no constituyen órdenes ni una hoja electrónica de administración con trazabilidad por dosis. Una trazabilidad estructurada requeriría ampliar la base, que se mantuvo intacta.

## Pruebas

Ejecutar:

```bash
npm test
```

Se incluyen pruebas automatizadas de control de roles, transiciones de estado de camas, normalización de filtros, reglas de capacidad, filtrado de camas y búsqueda del registro clínico por paciente, profesional, tipo y fecha. Antes de una defensa o despliegue, se recomienda completar además una prueba funcional con la base restaurada: iniciar sesión con cada rol y recorrer admisión, asignación/reasignación de cama, evaluación, alta, cancelación y agenda.

## Despliegue

Configurar en el proveedor:

- `NODE_ENV=production`
- `DATABASE_URL` con la conexión PostgreSQL.
- `SESSION_SECRET` con una clave aleatoria larga y privada.
- `DB_SSL=true` si el proveedor exige TLS. `DB_SSL_REJECT_UNAUTHORIZED` permanece en `true` por defecto; no desactivar la verificación del certificado salvo que el proveedor lo requiera y se comprenda el riesgo.
- `PORT` lo establece habitualmente el proveedor.

Restaurar previamente `hospital.sql` en la base de datos del entorno. No copiar el `.env` local ni utilizar las contraseñas de prueba en producción. La publicación requiere HTTPS para que la cookie de sesión segura funcione correctamente.

## Informe de revisión: problemas corregidos

- Separación explícita de la conexión de modelos y la conexión del almacén de sesiones para respetar los nombres de columnas existentes en PostgreSQL.
- Corrección de una importación de modelo sensible a mayúsculas/minúsculas, necesaria en servidores Linux.
- Se conserva la sincronización de tablas existentes sin opciones `alter` ni `force`; la restauración oficial del esquema y los datos se realiza desde `hospital.sql`.
- Deshabilitación del registro público y protección de la asignación de roles; el alta y la administración de usuarios quedan restringidas.
- Eliminación de trazas que podían exponer correos y hashes de contraseñas; endurecimiento del inicio de sesión y de las sesiones.
- Correcciones en formularios y controladores de camas, habitaciones, admisiones, evaluaciones y altas para que usen nombres de campos y estados reales del esquema.
- Validación transaccional de disponibilidad de camas, capacidad de habitaciones, compatibilidad de sexo y limpieza al cancelar, reasignar o dar de alta.
- Protección del historial clínico frente a eliminaciones físicas de pacientes, camas y turnos.
- Visualización de signos vitales almacenados en JSON y datos del alta en la historia clínica.
- Validaciones de datos, fechas reales (incluidos días inexistentes), estados, roles, datos obligatorios del plantel médico y turnos duplicados. El profesional no se puede desactivar mientras conserve turnos futuros pendientes o confirmados.
- Corrección del consumo doble de mensajes flash, permisos coherentes entre vistas y rutas, navegación administrativa y diseño adaptable.

## Observaciones y limitaciones del backup original (no modificadas)

1. **Motor de base de datos:** el enunciado menciona MySQL/MariaDB en las pautas de entrega y en la tabla de evaluación, mientras que el archivo `hospital.sql` recibido corresponde a PostgreSQL. Se conserva PostgreSQL y el backup exactamente como fueron entregados. Conviene confirmar este punto con la cátedra antes de la defensa.
2. **Capacidad de habitaciones:** los datos de ejemplo del backup contienen habitaciones de tipo `Individual` con más de una cama y habitaciones `Compartida` con más de dos. La aplicación conserva estas filas sin mostrarlas como advertencias repetitivas en el inventario y bloquea nuevas admisiones o traslados que superen la capacidad real o incumplan la compatibilidad de sexo.
3. **Contacto de emergencia:** se registra en las observaciones de la evaluación porque el esquema de pacientes no tiene un campo independiente para el contacto de emergencia.
4. **Historial de camas preexistente:** la tabla `asignacion_cama` del backup está vacía. Las nuevas admisiones registran movimientos desde el inicio. En una internación antigua sin historial, al primer traslado, cancelación o alta se reconstruye el tramo que puede inferirse usando `fecha_ingreso` como fecha inicial; esa fecha es una aproximación, no un dato histórico original.
5. **Evaluación de enfermería:** la tabla `evaluaciones` del esquema original exige `id_medico` y no cuenta con una columna de usuario/enfermero responsable. Por ello el sistema conserva la referencia médica requerida por la base y registra quién cargó la evaluación en la observación. Una trazabilidad estructurada del enfermero requiere un cambio de esquema, que deliberadamente no se realizó.
6. **Paciente de emergencia no identificado:** `pacientes.fecha_nacimiento` es obligatoria en el backup. Si se registra una emergencia sin fecha conocida, la aplicación utiliza `01/01/1900` como valor provisional y genera un DNI temporal; ambos datos deben corregirse en cuanto se identifique a la persona. Cuando el paciente ya existe por una atención de Guardia, se debe seleccionar su ficha y marcar la emergencia, sin crear un duplicado.
7. **Seguridad web:** el proyecto usa cookies de sesión `httpOnly`, `sameSite`, limitación de intentos de login y Helmet. La política CSP permanece desactivada para compatibilizar las vistas actuales con scripts inline; antes de un uso real debe migrarse a nonces CSP y agregarse protección CSRF a todos los formularios.
8. **Datos de muestra:** antes de publicar el proyecto en Internet, revisar y anonimizar los datos personales incluidos en el backup de evaluación.
9. **Alcance clínico:** es un proyecto académico y no debe utilizarse para tomar decisiones médicas reales. Un despliegue asistencial requeriría validación institucional, auditoría, copias de seguridad, control de acceso más granular, protección CSRF, trazabilidad clínica y revisión legal/técnica.

## Estructura general

- `app.js`: configuración e inicio de Express.
- `config/`: conexión de compatibilidad y estrategia Passport.
- `controllers/`: lógica de los módulos.
- `middlewares/`: autenticación y autorización.
- `models/`: modelos Sequelize y asociaciones.
- `routes/`: rutas HTTP.
- `views/`: plantillas Pug.
- `public/`: archivos estáticos.
- `hospital.sql`: backup original de PostgreSQL.

### Conexión de sesiones y base de datos

La aplicación conserva dos instancias Sequelize separadas: los modelos del HIS utilizan `models/sequelize.js`, mientras que `app.js` utiliza `config/db.js` para el almacén de sesiones. Esta separación es necesaria porque la tabla `sessions` del backup utiliza las columnas `createdAt` y `updatedAt` (camelCase), mientras que los modelos clínicos mantienen su convención de nombres. No renombres ni agregues columnas a `hospital.sql` para resolver este mapeo.
<img width="1405" height="907" alt="Screenshot 2026-12-03 151143" src="https://github.com/user-attachments/assets/44cbd234-2602-4e95-8bc2-2fbde2145a0e" />

## Actualización de interfaz y gestión de camas

La interfaz utiliza una identidad visual unificada para los módulos renderizados con Pug: navegación lateral azul oscuro, encabezado común, tarjetas, tablas y formularios con estilos consistentes y adaptación a pantallas pequeñas. Se mantiene Bootstrap y CSS del proyecto, sin incorporar frameworks adicionales.

En **Gestión de camas** se incorporó un resumen de disponibilidad y filtros independientes para:

- Estado de la cama: libre, ocupada, en limpieza o fuera de servicio.
- Uso asignado de habitación: mixta, solo masculina o solo femenina (`habitaciones.sexo_asignado`).
- Reserva individual de la cama: masculino, femenino o sin reserva (`cama.genero_asignado`).
- Sexo del paciente vinculado a una internación activa en esa cama (se obtiene mediante la relación entre `admisiones` y `pacientes`).

Los registros clínicos también cuentan con búsqueda por paciente, DNI, profesional, diagnóstico o identificador, además de filtros combinables por tipo y período. El filtro de evolución médica incluye registros históricos anteriores a la clasificación explícita, mientras que los controles de enfermería se identifican por su etiqueta de registro.

Los cuatro filtros se aplican en el servidor, conservan los demás criterios y muestran contadores. En el backup original, todas las habitaciones tienen `sexo_asignado = 'Mixto'`; por eso los filtros de uso exclusivo masculino/femenino dan cero resultados con esos datos. Para identificar ocupantes masculinos o femeninos se utiliza el filtro separado de pacientes internados.

El backup también registra más filas de camas que la capacidad física definida por el tipo de habitación y varias internaciones activas que exceden o contradicen las reglas. Esas filas no se eliminan ni se editan. El sistema impide crear camas nuevas en una habitación cuyo inventario ya excede el límite, permite seleccionar camas existentes libres cuando la ocupación simultánea todavía está dentro de la capacidad y bloquea nuevas admisiones que superen esa capacidad o incumplan la compatibilidad de género. La interfaz de inventario mantiene una presentación limpia y no muestra advertencias repetitivas sobre filas heredadas; las validaciones de capacidad y compatibilidad continúan aplicándose al intentar una nueva admisión o traslado.

Los médicos pueden consultar ocupación y disponibilidad desde Gestión de camas, pero no modificar estados de higiene. El cambio de estado se realiza mediante un formulario POST completo por enfermería o administración. La ocupación continúa gestionándose desde Admisiones y las transiciones permitidas son: libre a limpieza; limpieza a libre; y fuera de servicio a limpieza. Enfermería y administración pueden gestionar limpieza; solo administración puede retirar camas del servicio. Recepción consulta estados y disponibilidad, pero no modifica la higiene. No se modificó el esquema ni el backup `hospital.sql`.



## Búsqueda con sugerencias en vivo

Los campos de búsqueda de Pacientes, Médicos, Usuarios, Admisiones, Turnos, Evaluaciones, Gestión de camas e Historial de altas muestran sugerencias al escribir al menos dos caracteres. Las sugerencias se consultan al servidor con una demora breve para evitar una petición por tecla; al seleccionar una opción se aplica el filtro del listado y se conserva la paginación. El endpoint está autenticado y limita los datos sugeridos según el rol que puede acceder a cada módulo. Historial de altas permite filtrar por paciente, DNI, médico, diagnóstico, epicrisis, tratamiento, medicación y número de alta/admisión.


### Disponibilidad y cambios de estado de camas (corrección)

- El formulario de admisión consulta `GET /admisiones/camas-disponibles` y no calcula disponibilidad en el navegador.
- El endpoint obtiene habitaciones, camas y admisiones activas en consultas separadas para evitar resultados ambiguos por JOINs opcionales.
- La misma función `evaluarDisponibilidadCama()` se usa al mostrar opciones y al confirmar la admisión.
- Las camas ocupadas sin internación activa requieren regularización y limpieza antes de utilizar otra plaza de esa habitación.
- Los cambios de estado utilizan `UPDATE ... RETURNING` de PostgreSQL, verifican la fila persistida y vuelven al inventario sin conservar el filtro de estado anterior.
- Una cama con internación activa no se puede cambiar manualmente a libre: su ocupación se actualiza desde traslado o alta.


#### Diagnóstico del inventario inicial

El backup SQL original conserva los estados de cama de ejemplo. En ese respaldo no hay camas insertadas inicialmente con estado `Libre`: hay registros `Ocupada`, `En Limpieza` y `Fuera de Servicio`. Para que el selector de admisiones muestre plazas, primero se debe verificar la cama físicamente, pasarla a `En Limpieza` y, luego de higienizarla, confirmarla como `Libre` desde Gestión de camas. Una cama excedente, con internación activa o marcada `Ocupada` sin admisión activa no se ofrece para nuevas admisiones.
