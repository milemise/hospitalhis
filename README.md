# HIS — Sistema de Información Hospitalaria

Aplicación web desarrollada como **Proyecto Integrador de Programación Web II**. El sistema permite administrar pacientes, admisiones e internaciones, infraestructura de camas, controles clínicos, evoluciones médicas, altas hospitalarias y turnos.

La aplicación está construida con **Node.js, Express, Pug y PostgreSQL**. Las vistas se generan en el servidor y se entregan al navegador como HTML.

## Tabla de contenidos

- [Alcance funcional](#alcance-funcional)
- [Tecnologías](#tecnologías)
- [Arquitectura](#arquitectura)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Modelo de datos](#modelo-de-datos)
- [Roles y permisos](#roles-y-permisos)
- [Requisitos](#requisitos)
- [Instalación y ejecución](#instalación-y-ejecución)
- [Variables de entorno](#variables-de-entorno)
- [Cuentas de evaluación](#cuentas-de-evaluación)
- [Rutas y endpoints principales](#rutas-y-endpoints-principales)
- [Seguridad](#seguridad)
- [Pruebas](#pruebas)
- [Despliegue](#despliegue)
- [Alcance y consideraciones](#alcance-y-consideraciones)

## Alcance funcional

### Pacientes e historia clínica

- Alta, consulta, actualización y baja lógica de pacientes.
- Registro de datos personales, documento, contacto, obra social, grupo sanguíneo, alergias y medicación habitual.
- Consulta de historia clínica longitudinal, internaciones, consultas, evaluaciones y altas.
- Identificación provisoria de personas ingresadas por emergencia cuando todavía no se dispone de sus datos confirmados.

### Admisiones e internaciones

- Registro de internaciones programadas y de emergencia.
- Selección de pacientes existentes o registro de una ficha provisoria.
- Asignación y reasignación de camas.
- Validación de disponibilidad, estado de higiene, capacidad de la habitación y compatibilidad de sexo en habitaciones compartidas.
- Modificación y cancelación de admisiones.
- Registro histórico de asignaciones y liberaciones de camas.

### Infraestructura y camas

- Administración de alas, habitaciones y camas.
- Configuración del tipo de habitación y de la restricción de sexo correspondiente.
- Estados operativos de las camas: libre, ocupada, en limpieza y fuera de servicio.
- Consulta de ocupación y disponibilidad.
- Cambio de estados mediante operaciones validadas en el servidor.
- Historial de asignaciones asociado a las internaciones.

### Atención clínica

- Registro de evaluaciones médicas vinculadas con una internación.
- Anamnesis, motivo de evolución, antecedentes, examen físico, signos vitales, diagnóstico, estudios y procedimientos, pronóstico, seguimiento y plan terapéutico.
- Registro de controles de enfermería, signos vitales, valoración del dolor, observaciones e intervenciones.
- Consulta de las evaluaciones médicas y de enfermería en la historia clínica.
- Registro de altas con diagnóstico final, epicrisis, tratamiento e indicaciones posteriores.

### Turnos

- Alta, consulta, modificación y cancelación de turnos.
- Asociación de pacientes y profesionales médicos.
- Validación de pacientes y médicos activos.
- Prevención de reservas duplicadas para un mismo profesional en el mismo horario.
- Visualización de agenda mediante FullCalendar.

### Búsqueda y navegación

- Búsqueda de pacientes, médicos, usuarios, admisiones, turnos, evaluaciones, camas y altas.
- Sugerencias de búsqueda mientras se escribe, mediante solicitudes asíncronas al servidor.
- Filtros combinables en los listados que los contemplan.
- Paginación del lado del servidor o mediante el mecanismo de paginación del controlador, con 10 elementos por página.
- Conservación de filtros y búsqueda al navegar entre páginas.

## Tecnologías

| Tecnología / biblioteca | Uso en el sistema |
|---|---|
| Node.js | Entorno de ejecución del servidor. |
| Express 5 | Servidor HTTP, rutas y middleware. |
| Pug | Plantillas HTML renderizadas en el servidor. |
| Bootstrap | Componentes, grillas y diseño adaptable. |
| CSS | Estilos propios y tema visual del HIS. |
| JavaScript nativo | Interacciones del navegador, formularios y búsquedas asíncronas. |
| PostgreSQL | Motor de base de datos relacional. |
| `pg` | Driver de PostgreSQL utilizado por Sequelize. |
| Sequelize 6 | ORM para mapear modelos, asociaciones y consultas. |
| Passport / Passport Local | Autenticación mediante correo electrónico y contraseña. |
| `express-session` | Administración de sesiones de usuario. |
| `connect-session-sequelize` | Persistencia de sesiones en PostgreSQL. |
| `bcryptjs` | Hash de contraseñas y comparación durante el inicio de sesión. |
| Helmet | Configuración de encabezados HTTP de seguridad. |
| `express-rate-limit` | Limitación de intentos de inicio de sesión. |
| `connect-flash` | Mensajes temporales de éxito y error. |
| `dotenv` | Carga de configuración desde variables de entorno. |
| Font Awesome | Iconografía de la interfaz, cargada desde CDN. |
| FullCalendar 6.1.8 | Visualización de la agenda de turnos, cargada desde CDN. |
| Jest | Pruebas automatizadas. |

La aplicación utiliza renderizado del lado del servidor (SSR). No utiliza React, Vue ni Angular.

## Arquitectura

El proyecto sigue una organización basada en el patrón **Modelo–Vista–Controlador (MVC)**:

- **Modelo:** representa las entidades del dominio y permite consultar o modificar los datos mediante Sequelize.
- **Vista:** plantillas Pug que generan el HTML presentado al usuario.
- **Controlador:** recibe las solicitudes, valida los datos, coordina las operaciones y selecciona la vista o respuesta correspondiente.
- **Rutas:** definen las URL, los métodos HTTP y los middleware de autenticación/autorización que se ejecutan antes del controlador.
- **Servicios:** encapsulan reglas de negocio reutilizadas, como disponibilidad, asignación y cambios de estado de camas.

### Flujo de una solicitud

```text
Navegador
   │  Solicitud HTTP
   ▼
Express Router
   │  Middleware de autenticación y permisos
   ▼
Controlador
   │  Reglas de negocio / servicios
   ▼
Modelos Sequelize
   │  Consultas SQL mediante el driver pg
   ▼
PostgreSQL
   │  Datos recuperados o confirmación de escritura
   ▼
Controlador
   │  res.render() / res.redirect() / res.json()
   ▼
Vista Pug o respuesta JSON
   │
   ▼
Navegador
```

Las operaciones que modifican datos sensibles —por ejemplo, admisiones, traslados y altas— utilizan transacciones para confirmar la operación completa o revertirla ante un error.

### Renderizado del lado del servidor

Cuando el navegador solicita una página, Express ejecuta la ruta correspondiente. El controlador consulta los modelos y entrega los datos a una plantilla Pug mediante `res.render()`. Pug genera el HTML en el servidor y Express lo envía al navegador.

Las interacciones que necesitan datos parciales, como las sugerencias de búsqueda o la consulta de camas compatibles, utilizan endpoints internos que responden en JSON.

## Estructura del proyecto

```text
.
├── app.js                         # Configuración e inicio de Express
├── package.json                  # Dependencias y scripts npm
├── package-lock.json             # Versiones bloqueadas de dependencias
├── .env.sample                   # Ejemplo de variables de entorno
├── .gitignore                    # Archivos excluidos de Git
├── hospital.sql                  # Backup de PostgreSQL con datos de evaluación
│
├── config/
│   ├── db.js                     # Conexión usada por el almacén de sesiones
│   └── passport.js               # Estrategia Local y serialización de usuarios
│
├── controllers/                  # Lógica de los módulos
│   ├── admisionesController.js
│   ├── alaController.js
│   ├── altaController.js
│   ├── busquedaController.js
│   ├── camaController.js
│   ├── evaluacionController.js
│   ├── habitacionController.js
│   ├── medicoController.js
│   ├── pacienteController.js
│   └── turnoController.js
│
├── middlewares/
│   └── authMiddleware.js         # Autenticación y autorización por rol
│
├── models/                       # Modelos Sequelize y asociaciones
│   ├── index.js                  # Inicialización y relaciones
│   ├── sequelize.js              # Conexión de los modelos de negocio
│   ├── admision.js
│   ├── ala.js
│   ├── alta.js
│   ├── asignacionCama.js
│   ├── cama.js
│   ├── Consulta.js
│   ├── especialidad.js
│   ├── evaluacion.js
│   ├── habitacion.js
│   ├── medico.js
│   ├── obraSocial.js
│   ├── paciente.js
│   ├── turno.js
│   └── usuario.js
│
├── routes/                       # Definición de rutas HTTP
├── services/                     # Reglas de negocio reutilizables
│   ├── asignacionCamaService.js
│   ├── camasFilterService.js
│   ├── estadoCamaService.js
│   └── identidadProvisoriaService.js
│
├── utils/
│   ├── navigation.js             # Retornos internos seguros
│   └── pagination.js             # Paginación de listados
│
├── views/                        # Plantillas Pug
│   ├── admisiones/
│   ├── ala/
│   ├── altas/
│   ├── auth/
│   ├── camas/
│   ├── evaluaciones/
│   ├── habitaciones/
│   ├── medicos/
│   ├── pacientes/
│   ├── partials/
│   ├── turnos/
│   ├── usuarios/
│   ├── layout.pug
│   └── ...
│
├── public/                       # Recursos estáticos
│   ├── css/
│   ├── images/
│   └── js/
│       ├── admisionesNueva.js
│       └── live-search.js
│
├── __tests__/                    # Pruebas automatizadas Jest
├── docs/
│   ├── DER_HIS_PostgreSQL.png    # Diagrama entidad-relación
│   └── DER_HIS_PostgreSQL.svg
│
└── vercel.json                   # Configuración de despliegue Vercel
```

## Modelo de datos

El sistema utiliza una base de datos relacional PostgreSQL. El backup `hospital.sql` contiene 15 tablas principales, sus claves, relaciones, secuencias y datos de evaluación.

### Diagrama entidad-relación

<img width="1405" height="907" alt="Screenshot 2026-12-03 151143" src="https://github.com/user-attachments/assets/1e138fef-d8be-470c-8c2e-6c371a958c05" />


### Entidades principales

| Tabla | Responsabilidad |
|---|---|
| `pacientes` | Datos personales, identificación, contacto, obra social y antecedentes básicos. |
| `obras_sociales` | Catálogo de coberturas médicas. |
| `admisiones` | Internaciones, fechas, motivo, estado y cama asignada. |
| `evaluaciones` | Evaluaciones médicas y controles de enfermería asociados a una internación. |
| `consultas` | Consultas registradas para un paciente. |
| `altas` | Diagnóstico final, epicrisis, tratamiento e indicaciones al alta. |
| `medicos` | Datos de profesionales médicos. |
| `especialidad` | Catálogo de especialidades médicas. |
| `turnos` | Agenda de pacientes y profesionales. |
| `ala` | Sectores o alas del hospital. |
| `habitaciones` | Habitaciones, tipo y restricción de sexo. |
| `cama` | Camas, estado operativo y reserva individual. |
| `asignacion_cama` | Historial de asignación y liberación de camas. |
| `usuarios` | Cuentas de acceso, hash de contraseña y rol. |
| `sessions` | Sesiones persistidas del sistema de autenticación. |

### Relaciones principales

- `ala` 1:N `habitaciones`.
- `habitaciones` 1:N `cama`.
- `obras_sociales` 1:N `pacientes`.
- `pacientes` 1:N `admisiones`, `consultas`, `evaluaciones` y `turnos`.
- `admisiones` 1:N `evaluaciones`.
- `admisiones` 1:N `asignacion_cama`.
- `cama` 1:N `asignacion_cama`.
- `especialidad` 1:N `medicos`.
- `medicos` 1:N `evaluaciones`, `altas` y `turnos`.
- `admisiones` 1:1 `altas`, respaldada por la restricción única sobre `altas.id_admision`.

**Claves:** PK identifica cada registro; FK relaciona registros entre tablas; UQ representa una restricción de unicidad.

La tabla `sessions` no tiene una clave foránea declarada hacia `usuarios`. En `consultas`, el campo `profesional` se almacena como texto y no como FK a `medicos`.

### Acceso a PostgreSQL mediante Sequelize

Los modelos de negocio utilizan `models/sequelize.js`; las asociaciones se declaran en `models/index.js`. El driver `pg` realiza la comunicación con PostgreSQL a través de Sequelize.

El almacén de sesiones utiliza una instancia Sequelize independiente, configurada en `config/db.js`. Esta separación permite conservar los nombres `createdAt` y `updatedAt` de la tabla `sessions`, que están definidos en camelCase en el backup.

El esquema y los datos iniciales se distribuyen mediante `hospital.sql`. La aplicación sincroniza el almacén de sesiones al iniciar; el esquema funcional se obtiene restaurando el backup en una base nueva.

## Roles y permisos

Los permisos se verifican en las rutas y middleware del servidor. La visibilidad de botones en la interfaz no constituye por sí sola una restricción de acceso.

| Funcionalidad | Administrador | Recepción | Médico | Enfermería |
|---|:---:|:---:|:---:|:---:|
| Consultar padrón de pacientes | Sí | Sí | Sí | Sí |
| Registrar y actualizar datos demográficos | Sí | Sí | No | No |
| Consultar historia clínica | Sí | No | Sí | Sí |
| Registrar consulta clínica | No | No | Sí | No |
| Registrar evolución médica | No | No | Sí | No |
| Registrar controles de enfermería | No | No | No | Sí |
| Consultar evaluaciones y controles | Sí | No | Sí | Sí |
| Crear, modificar y cancelar admisiones | Sí | Sí | No | No |
| Consultar internaciones | Sí | Sí | Sí | Sí |
| Registrar alta médica | No | No | Sí | No |
| Consultar camas y disponibilidad | Sí | Sí | Sí | Sí |
| Gestionar estados de higiene de camas | Sí | No | No | Sí |
| Crear y modificar alas, habitaciones y camas | Sí | No | No | No |
| Gestionar turnos | Sí | Sí | Sí | No |
| Gestionar plantel médico | Sí | Sí | No | No |
| Crear usuarios y asignar roles | Sí | No | No | No |

**Administrador:** gestiona usuarios, roles, configuración e infraestructura hospitalaria. Puede consultar la información clínica, pero no registrar ni modificar evoluciones médicas, controles de enfermería, consultas o altas.

**Recepción:** administra datos demográficos, admisiones, turnos y datos del plantel médico. Puede consultar la disponibilidad de camas, pero no modificar estados de higiene ni acceder al contenido clínico restringido.

**Médico:** consulta historias clínicas, registra consultas y evoluciones médicas, gestiona turnos y registra altas. Puede consultar la ocupación y disponibilidad de camas sin modificar sus estados de higiene.

**Enfermería:** consulta internaciones e historias clínicas, registra controles sucesivos y gestiona los estados de limpieza de camas. No administra usuarios ni infraestructura.

## Requisitos

- Node.js 18 o superior.
- npm.
- PostgreSQL.
- Acceso a una base de datos PostgreSQL para restaurar `hospital.sql`.

## Instalación y ejecución

### 1. Obtener el proyecto

Clonar el repositorio o descargar el código fuente.

```bash
git clone <URL_DEL_REPOSITORIO>
cd <CARPETA_DEL_PROYECTO>
```

### 2. Instalar dependencias

```bash
npm install
```

### 3. Configurar las variables de entorno

Copiar `.env.sample` como `.env` y completar los valores correspondientes al entorno local.

En PowerShell:

```powershell
Copy-Item .env.sample .env
```

### 4. Crear la base de datos

Crear una base vacía en PostgreSQL, por ejemplo `his_internacion_pg`.

Con `createdb` y `psql`:

```bash
createdb -U postgres his_internacion_pg
psql -U postgres -d his_internacion_pg -f hospital.sql
```

También puede restaurarse desde pgAdmin 4 ejecutando el script `hospital.sql` sobre una base vacía.

El archivo `hospital.sql` es un dump de **PostgreSQL**. No es compatible con MySQL/MariaDB sin una conversión del esquema y de los tipos de datos.

### 5. Iniciar la aplicación

Modo normal:

```bash
npm start
```

Modo desarrollo con reinicio automático:

```bash
npm run dev
```

### 6. Acceder al sistema

Abrir en el navegador:

```text
http://localhost:3000/auth/login
```

## Variables de entorno

| Variable | Descripción | Valor local de referencia |
|---|---|---|
| `NODE_ENV` | Entorno de ejecución. | `development` |
| `PORT` | Puerto HTTP de Express. | `3000` |
| `TZ` | Zona horaria del proceso. | `America/Argentina/San_Luis` |
| `SESSION_SECRET` | Clave privada para firmar las sesiones. | Clave aleatoria larga |
| `DB_NAME` | Nombre de la base PostgreSQL. | `his_internacion_pg` |
| `DB_USER` | Usuario de PostgreSQL. | `postgres` |
| `DB_PASSWORD` | Contraseña del usuario de PostgreSQL. | Según instalación local |
| `DB_HOST` | Host de PostgreSQL. | `localhost` |
| `DB_PORT` | Puerto de PostgreSQL. | `5432` |
| `DB_SSL` | Habilita SSL para la conexión. | `false` en local |
| `DATABASE_URL` | URL de conexión, utilizada en producción. | Vacía en local |
| `DB_SSL_REJECT_UNAUTHORIZED` | Verificación del certificado SSL. | `true` |

El archivo `.env` contiene configuración privada y está excluido del repositorio mediante `.gitignore`. `SESSION_SECRET` debe reemplazarse por un valor aleatorio y privado en cualquier entorno compartido.

## Cuentas de evaluación

El backup incluye cuentas destinadas a probar los distintos perfiles del sistema:

| Rol | Usuario | Contraseña inicial |
|---|---|---|
| Administrador | `admin@his.com` | `adminpass` |
| Recepción | `milivic@gmail.com` | `123` |
| Enfermería | `enf@gmail.com` | `123` |
| Médico | `docmile@gmail.com` | `1234` |

Estas credenciales corresponden exclusivamente al conjunto de datos de evaluación. No deben utilizarse en un entorno productivo ni en una instalación accesible públicamente. Las cuentas institucionales se crean desde la administración de usuarios; el autorregistro público está deshabilitado.

## Rutas y endpoints principales

| Prefijo | Responsabilidad |
|---|---|
| `/auth` | Inicio y cierre de sesión. |
| `/pacientes` | Padrón, datos personales e historia clínica. |
| `/medicos` | Gestión del plantel médico. |
| `/admisiones` | Internaciones, asignaciones y consulta de disponibilidad. |
| `/camas` | Inventario, filtros y estados de camas. |
| `/alas` | Administración de alas y sectores. |
| `/habitaciones` | Administración de habitaciones. |
| `/evaluaciones` | Registro y consulta de evaluaciones clínicas. |
| `/altas` | Registro y consulta de altas médicas. |
| `/turnos` | Agenda de turnos. |
| `/usuarios` | Administración de cuentas y roles. |

### Endpoints internos con respuesta JSON

- `GET /buscar/sugerencias`: devuelve sugerencias para los buscadores en vivo según el módulo y el rol autorizado.
- `GET /admisiones/camas-disponibles`: consulta las camas compatibles para una admisión.
- `GET /pacientes/buscar-personal`: busca datos de pacientes para formularios administrativos.

Estos endpoints forman parte de la aplicación Express. No representan una API pública documentada para integraciones de terceros.

## Seguridad

- Passport Local valida el correo y la contraseña contra las cuentas almacenadas.
- `bcryptjs` genera hashes de contraseñas y verifica credenciales mediante comparación segura; las contraseñas no se almacenan en texto plano.
- `express-session` mantiene la sesión del usuario y `connect-session-sequelize` la persiste en PostgreSQL.
- El middleware de autorización comprueba el rol requerido antes de ejecutar las rutas protegidas.
- El endpoint de inicio de sesión aplica limitación de intentos mediante `express-rate-limit`.
- Helmet configura encabezados HTTP de seguridad. La política Content Security Policy (CSP) está desactivada en la configuración actual por compatibilidad con scripts inline.
- Las rutas de retorno utilizan validación para aceptar destinos internos y evitar redirecciones abiertas.

La configuración de producción requiere HTTPS, una clave `SESSION_SECRET` robusta, credenciales de base de datos privadas y revisión de las políticas de seguridad antes de un uso asistencial real.

## Pruebas

El proyecto utiliza Jest. Para ejecutar la suite:

```bash
npm test
```

Las pruebas incluidas cubren, entre otros aspectos:

- Autenticación y autorización por roles.
- Permisos de las rutas de gestión de camas.
- Transiciones permitidas de estados de camas.
- Filtros y criterios de disponibilidad.
- Reglas de capacidad y compatibilidad de admisiones.
- Búsqueda de registros clínicos y altas.
- Paginación de listados.

## Despliegue

El repositorio incluye `vercel.json` como configuración de despliegue para una función Node.js. El entorno de despliegue requiere una instancia PostgreSQL accesible desde el proveedor y las variables de entorno correspondientes.

Variables principales en producción:

- `NODE_ENV=production`
- `DATABASE_URL`: cadena de conexión PostgreSQL.
- `SESSION_SECRET`: secreto aleatorio y privado.
- `DB_SSL=true` cuando el proveedor requiere TLS.
- `DB_SSL_REJECT_UNAUTHORIZED=true` para verificar el certificado SSL.
- `PORT`: puerto asignado por el proveedor, cuando corresponda.

El backup `hospital.sql` debe restaurarse previamente en la base PostgreSQL del entorno.

## Alcance y consideraciones

- El esquema suministrado corresponde a PostgreSQL. Las consignas académicas que mencionan MySQL/MariaDB no cambian el motor utilizado por esta implementación.
- El backup de evaluación contiene registros de ejemplo con algunas inconsistencias históricas entre cantidad de camas, tipo de habitación y ocupación. La aplicación conserva esos registros y valida la capacidad y compatibilidad para nuevas admisiones y traslados.
- La tabla `evaluaciones` requiere `id_medico` y no contiene una FK independiente al usuario que registra el control. En los controles de enfermería, la identidad del usuario registrante se deja consignada en las observaciones; la trazabilidad estructurada por usuario requeriría ampliar el esquema.
- La información de estudios, procedimientos y tratamiento se documenta en los campos clínicos existentes. El esquema no contiene entidades independientes para órdenes de laboratorio, prescripciones estructuradas ni administración de dosis por enfermería.
- La identificación provisoria de personas ingresadas por emergencia se utiliza hasta confirmar la identidad y actualizar la ficha correspondiente.
- La tabla `sessions` no tiene una FK declarada a `usuarios`; la sesión se administra mediante el identificador de sesión almacenado por el middleware.
- El sistema es un desarrollo académico. Su utilización en un entorno asistencial real requeriría validación institucional, auditoría clínica estructurada, controles de acceso adicionales, protección CSRF, política CSP, copias de seguridad, anonimización de datos de prueba y revisión legal y técnica.

---

**Proyecto Integrador — Programación Web II**  
**Sistema de Información Hospitalaria (HIS)**
