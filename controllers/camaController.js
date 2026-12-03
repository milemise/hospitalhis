const { Cama, Habitacion, Ala, Admision, Paciente, AsignacionCama, sequelize } = require('../models');
const { Op } = require('sequelize');
const { paginateArray } = require('../utils/pagination');
const { hasRole } = require('../middlewares/authMiddleware');
const { esTransicionValida, obtenerEstadosSiguientes } = require('../services/estadoCamaService');
const { normalizarFiltros, seleccionarFiltroUnico, coincideEstadoCama, coincideSexoHabitacion: coincideSexoHabitacionFn, coincideGeneroCama, coincideSexoOcupante, obtenerCapacidadMaxima, obtenerCamasDentroCapacidad } = require('../services/camasFilterService');
const { esIdentidadProvisoria } = require('../services/identidadProvisoriaService');
const { getSafeReturnTo, withReturnTo } = require('../utils/navigation');

const ESTADOS_CAMA = ['Libre', 'Ocupada', 'En Limpieza', 'Fuera de Servicio'];
const ESTADOS_ADMISION_ACTIVA = ['Activo', 'En Proceso'];
const SEXOS_HABITACION = ['Mixto', 'Masculino', 'Femenino'];

function texto(valor) {
    return String(valor ?? '').trim();
}

function rutaCamasSegura(valor) {
    const candidata = String(valor || '');
    return /^\/camas(?:\?|$)/.test(candidata) && !candidata.startsWith('//') ? candidata : '/camas';
}

function errorPublico(error, mensaje) {
    if (error.name === 'SequelizeUniqueConstraintError') return 'Ya existe una cama o habitación con ese número en la ubicación seleccionada.';
    if (error.name === 'SequelizeForeignKeyConstraintError') return 'No se puede completar la operación porque existen registros relacionados.';
    return mensaje;
}

exports.listarCamas = async (req, res) => {
    try {
        // El inventario es operativo y cambia después de cada limpieza/admisión;
        // evitar que el navegador reutilice una vista anterior tras el redirect.
        if (typeof res.set === 'function') res.set('Cache-Control', 'no-store, max-age=0');
        const normalizar = (valor) => String(valor ?? '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .trim()
            .toLocaleLowerCase('es');

        const buscar = texto(req.query.buscar);
        const buscarNormalizado = normalizar(buscar);
        const puedeGestionarEstadoCama = hasRole(req.user, ['admin', 'enfermero']);
        const puedePonerFueraServicio = hasRole(req.user, ['admin']);
        const puedeAdministrarInfraestructura = hasRole(req.user, ['admin']);
        const seleccionFiltro = seleccionarFiltroUnico(req.query);
        const filtros = seleccionFiltro.filtros;
        const {
            estado: filtroEstado,
            sexoHabitacion: filtroSexoHabitacion,
            generoCama: filtroGeneroCama,
            sexoOcupante: filtroSexoOcupante
        } = filtros;
        const hayFiltros = filtroEstado !== 'all' || filtroSexoHabitacion !== 'all' || filtroGeneroCama !== 'all' || filtroSexoOcupante !== 'all';
        const hayFiltroDeCama = filtroEstado !== 'all' || filtroGeneroCama !== 'all' || filtroSexoOcupante !== 'all';

        const alasDb = await Ala.findAll({
            include: [{
                model: Habitacion,
                as: 'habitaciones',
                include: [{ model: Cama, as: 'camas' }]
            }],
            order: [['nombre', 'ASC']]
        });

        // La reserva de una cama (M/F) y el sexo de la habitación son datos distintos.
        // Para no confundirlos, también obtenemos el sexo de la persona vinculada a
        // una internación activa en esa cama.
        const alasPlanos = alasDb.map((alaModel) => alaModel.get({ plain: true }));
        const camasRegistradas = alasPlanos.flatMap((ala) => (ala.habitaciones || []).flatMap((habitacion) => habitacion.camas || []));
        const idsCamas = camasRegistradas.map((cama) => Number(cama.id_cama));
        const admisionesActivas = idsCamas.length ? await Admision.findAll({
            where: {
                id_cama_asignada: { [Op.in]: idsCamas },
                estado_admision: { [Op.in]: ESTADOS_ADMISION_ACTIVA }
            },
            attributes: ['id_admision', 'id_cama_asignada', 'id_paciente', 'estado_admision'],
            include: [{ model: Paciente, as: 'paciente', attributes: ['id_paciente', 'nombre', 'apellido', 'dni', 'genero'] }]
        }) : [];

        const ocupantesPorCama = new Map();
        for (const admision of admisionesActivas) {
            const idCama = Number(admision.id_cama_asignada);
            if (!ocupantesPorCama.has(idCama)) ocupantesPorCama.set(idCama, []);
            ocupantesPorCama.get(idCama).push(admision);
        }

        const resumen = {
            total: 0,
            libres: 0,
            ocupadas: 0,
            limpieza: 0,
            fueraServicio: 0,
            excedentes: 0,
            habitaciones: 0,
            alas: alasDb.length
        };
        const resumenFiltros = {
            sexoHabitacion: { Masculino: 0, Femenino: 0, Mixto: 0 },
            generoCama: { M: 0, F: 0, none: 0 },
            sexoOcupante: { Masculino: 0, Femenino: 0, other: 0, none: 0, conflict: 0 }
        };

        const alasCompletas = alasPlanos.map((ala) => {
            const alaMatch = buscarNormalizado && normalizar(ala.nombre).includes(buscarNormalizado);
            const habitaciones = (ala.habitaciones || []).map((habitacion) => {
                resumen.habitaciones += 1;
                const camasOriginales = habitacion.camas || [];
                const capacidadMaxima = obtenerCapacidadMaxima(habitacion.tipo);
                const idsCamasHabitacion = new Set(camasOriginales.map((cama) => Number(cama.id_cama)));
                const admisionesDeHabitacion = admisionesActivas.filter((admision) => idsCamasHabitacion.has(Number(admision.id_cama_asignada)));
                const camasHabilitadasIds = new Set(
                    obtenerCamasDentroCapacidad(camasOriginales, habitacion.tipo, admisionesDeHabitacion).map((cama) => Number(cama.id_cama))
                );
                const sexoNormalizado = normalizarFiltros({ sexo_habitacion: habitacion.sexo_asignado || 'Mixto' }).sexoHabitacion;
                const sexoHabitacion = sexoNormalizado === 'all' ? 'Mixto' : sexoNormalizado;
                resumenFiltros.sexoHabitacion[sexoHabitacion] += 1;

                const camasConOcupante = camasOriginales.map((camaModel) => {
                    const cama = { ...camaModel };
                    const ocupantes = ocupantesPorCama.get(Number(cama.id_cama)) || [];
                    const generos = [...new Set(ocupantes.map((admision) => admision.paciente?.genero).filter(Boolean))];
                    cama.cantidad_internaciones_activas = ocupantes.length;
                    cama.tiene_ocupacion_huerfana = cama.estado === 'Ocupada' && ocupantes.length === 0;
                    cama.excede_capacidad = !camasHabilitadasIds.has(Number(cama.id_cama));
                    cama.pacientes_actuales = ocupantes.map((admision) => {
                        const paciente = admision.paciente || {};
                        return {
                            id_admision: admision.id_admision,
                            id_paciente: paciente.id_paciente,
                            nombre: paciente.nombre,
                            apellido: paciente.apellido,
                            dni: paciente.dni,
                            genero: paciente.genero,
                            identidad_provisoria: esIdentidadProvisoria(paciente.dni)
                        };
                    });
                    cama.paciente_actual = cama.pacientes_actuales.length === 1 ? cama.pacientes_actuales[0] : null;
                    // La fuente de verdad para saber si hay un paciente es la admisión
                    // activa. Una cama marcada Ocupada sin admisión se presenta como
                    // pendiente de limpieza, no como un segundo paciente.
                    cama.estado_operativo = ocupantes.length > 0
                        ? 'Ocupada'
                        : cama.tiene_ocupacion_huerfana ? 'En Limpieza' : cama.estado;
                    cama.estado_visual = cama.tiene_ocupacion_huerfana ? 'Pendiente de limpieza' : cama.estado_operativo;
                    cama.tiene_conflicto_ocupantes = generos.length > 1 || ocupantes.length > 1;
                    cama.sexo_paciente_actual = cama.tiene_conflicto_ocupantes
                        ? 'Conflicto'
                        : generos.length === 1 ? generos[0] : null;
                    return cama;
                });

                for (const cama of camasConOcupante) {
                    resumen.total += 1;
                    if (cama.excede_capacidad) resumen.excedentes += 1;
                    if (cama.estado_operativo === 'Libre' && !cama.excede_capacidad) resumen.libres += 1;
                    else if (cama.estado_operativo === 'Ocupada') resumen.ocupadas += 1;
                    else if (cama.estado_operativo === 'En Limpieza') resumen.limpieza += 1;
                    else if (cama.estado_operativo === 'Fuera de Servicio') resumen.fueraServicio += 1;

                    const generoReserva = cama.genero_asignado === 'M' || cama.genero_asignado === 'F'
                        ? cama.genero_asignado
                        : 'none';
                    resumenFiltros.generoCama[generoReserva] += 1;

                    if (cama.sexo_paciente_actual === 'Masculino' || cama.sexo_paciente_actual === 'Femenino') {
                        resumenFiltros.sexoOcupante[cama.sexo_paciente_actual] += 1;
                    } else if (cama.sexo_paciente_actual === 'Conflicto') {
                        resumenFiltros.sexoOcupante.conflict += 1;
                    } else if (cama.sexo_paciente_actual) {
                        resumenFiltros.sexoOcupante.other += 1;
                    } else {
                        resumenFiltros.sexoOcupante.none += 1;
                    }
                }

                const habitacionMatch = buscarNormalizado && normalizar(habitacion.numero).includes(buscarNormalizado);
                const coincideSexoHabitacion = coincideSexoHabitacionFn(habitacion, filtroSexoHabitacion);
                const camasFiltradas = camasConOcupante.filter((cama) => {
                    const numeroCamaMatch = buscarNormalizado && normalizar(cama.numero).includes(buscarNormalizado);
                    const coincideBusqueda = !buscarNormalizado || alaMatch || habitacionMatch || numeroCamaMatch;
                    const coincideEstado = filtroEstado === 'all'
                        ? true
                        : filtroEstado === 'Libre'
                            ? cama.estado_operativo === 'Libre' && !cama.excede_capacidad
                            : coincideEstadoCama({ ...cama, estado: cama.estado_operativo }, filtroEstado);
                    return coincideBusqueda && coincideEstado &&
                        coincideGeneroCama(cama, filtroGeneroCama) &&
                        coincideSexoOcupante(cama, filtroSexoOcupante);
                });

                // Solo las admisiones activas representan pacientes ocupando la
                // habitación. Los registros de cama antiguos o excedentes no inflan
                // el contador de ocupación.
                const pacientesActualesUnicos = new Map();
                for (const cama of camasConOcupante) {
                    for (const paciente of (cama.pacientes_actuales || [])) {
                        const clave = paciente.id_paciente != null
                            ? `id:${paciente.id_paciente}`
                            : paciente.dni
                                ? `dni:${paciente.dni}`
                                : `admision:${paciente.id_admision}`;
                        if (!pacientesActualesUnicos.has(clave)) pacientesActualesUnicos.set(clave, paciente);
                    }
                }
                const pacientesInternados = pacientesActualesUnicos.size;
                const camasConInternacionActiva = camasConOcupante.filter((cama) => Number(cama.cantidad_internaciones_activas || 0) > 0).length;
                // La ocupación del cuarto se cuenta por personas únicas. Una misma
                // persona no debe ocupar dos plazas por duplicidad histórica de admisiones.
                // Las camas asociadas a esas filas duplicadas permanecen bloqueadas.
                const ocupacionEfectiva = pacientesInternados;
                const conflictoAsignacionesDuplicadas = camasConInternacionActiva > pacientesInternados;
                const generosOcupantes = [...new Set(camasConOcupante
                    .map((cama) => cama.sexo_paciente_actual)
                    .filter((genero) => genero === 'Masculino' || genero === 'Femenino'))];
                const conflictoSexoCompartida = habitacion.tipo === 'Compartida' && generosOcupantes.length > 1;
                const conflictoSexoConfiguracion = sexoHabitacion !== 'Mixto' && generosOcupantes.some((genero) => genero !== sexoHabitacion);
                const camasHabilitadas = camasConOcupante.filter((cama) => !cama.excede_capacidad);
                const camasExcedentes = camasConOcupante.filter((cama) => cama.excede_capacidad).length;
                const camasDisponiblesHabilitadas = camasHabilitadas.filter((cama) => cama.estado_operativo === 'Libre').length;
                const camasPendientesLimpieza = camasHabilitadas.filter((cama) => cama.tiene_ocupacion_huerfana).length;
                const capacidadRestante = Math.max(0, capacidadMaxima - ocupacionEfectiva);
                // Una plaza solo se considera disponible si hay capacidad lógica y
                // una cama habilitada, higienizada y libre para asignar.
                const plazasDisponibles = Math.min(capacidadRestante, camasDisponiblesHabilitadas);
                const estadoOcupacion = ocupacionEfectiva > capacidadMaxima
                    ? 'Sobre capacidad'
                    : ocupacionEfectiva === capacidadMaxima
                        ? 'Completa'
                        : ocupacionEfectiva > 0 ? 'Parcial'
                            : camasDisponiblesHabilitadas > 0 ? 'Disponible' : 'Sin camas listas';
                return {
                    ...habitacion,
                    sexo_asignado: sexoHabitacion,
                    camas: camasFiltradas,
                    totalCamasRegistradas: camasOriginales.length,
                    capacidadMaxima,
                    camasExcedentes,
                    camasHabilitadasRegistradas: camasHabilitadas.length,
                    camasDisponiblesHabilitadas,
                    camasPendientesLimpieza,
                    estadoOcupacion,
                    pacientesInternados,
                    camasConInternacionActiva,
                    conflictoAsignacionesDuplicadas,
                    ocupacionEfectiva,
                    plazasDisponibles,
                    ocupacionSuperaCapacidad: ocupacionEfectiva > capacidadMaxima,
                    conflictoSexoCompartida,
                    conflictoSexoConfiguracion,
                    coincideSexoHabitacion,
                    coincideBusqueda: !buscarNormalizado || Boolean(alaMatch || habitacionMatch || camasFiltradas.length)
                };
            });

            const habitacionesVisibles = habitaciones.filter((habitacion) => {
                if (!habitacion.coincideSexoHabitacion || !habitacion.coincideBusqueda) return false;
                if (habitacion.camas.length > 0) return true;
                // Las habitaciones vacías se conservan solo si no hay filtros de cama activos.
                return !hayFiltroDeCama && (buscarNormalizado
                    ? Boolean(alaMatch || normalizar(habitacion.numero).includes(buscarNormalizado))
                    : true);
            });
            return { ...ala, habitaciones: habitacionesVisibles };
        }).filter((ala) => ala.habitaciones.length > 0);

        const camasVisibles = alasCompletas.reduce((total, ala) => total + (ala.habitaciones || []).reduce((suma, habitacion) => suma + (habitacion.camas || []).length, 0), 0);
        const habitacionesVisibles = alasCompletas.reduce((total, ala) => total + (ala.habitaciones || []).length, 0);

        // Paginar elementos del inventario, no solamente alas. Así una misma
        // habitación puede continuar en la página siguiente cuando tiene muchas camas.
        // Las habitaciones vacías cuentan como un elemento para que sigan siendo visibles.
        const elementosInventario = [];
        for (const ala of alasCompletas) {
            for (const habitacion of (ala.habitaciones || [])) {
                if (habitacion.camas && habitacion.camas.length) {
                    for (const cama of habitacion.camas) {
                        elementosInventario.push({ ala, habitacion, cama });
                    }
                } else {
                    elementosInventario.push({ ala, habitacion, cama: null });
                }
            }
        }
        const paginaInventario = paginateArray(elementosInventario, req, '/camas', {
            itemLabel: 'camas y habitaciones sin camas'
        });
        const alasPaginadasMap = new Map();
        for (const elemento of paginaInventario.items) {
            const alaId = Number(elemento.ala.id_ala);
            if (!alasPaginadasMap.has(alaId)) {
                alasPaginadasMap.set(alaId, { ...elemento.ala, habitaciones: [] });
            }
            const alaPagina = alasPaginadasMap.get(alaId);
            const habitacionId = Number(elemento.habitacion.id_habitacion);
            let habitacionPagina = alaPagina.habitaciones.find((item) => Number(item.id_habitacion) === habitacionId);
            if (!habitacionPagina) {
                habitacionPagina = { ...elemento.habitacion, camas: [] };
                alaPagina.habitaciones.push(habitacionPagina);
            }
            if (elemento.cama) habitacionPagina.camas.push(elemento.cama);
        }
        const alasPaginadas = [...alasPaginadasMap.values()];
        const crearParametrosCanonicos = (incluirBusqueda = true) => {
            const params = new URLSearchParams();
            if (incluirBusqueda && buscar) params.set('buscar', buscar);
            if (seleccionFiltro.criterio) {
                params.set('criterio', seleccionFiltro.criterio);
                params.set('valor', seleccionFiltro.valor);
            }
            return params;
        };
        const crearUrlFiltro = (criterio, valor) => {
            const params = new URLSearchParams();
            if (buscar) params.set('buscar', buscar);
            params.set('criterio', criterio);
            params.set('valor', valor);
            return `/camas?${params.toString()}`;
        };
        const urlsFiltros = {
            estado: Object.fromEntries(['all', 'Libre', 'Ocupada', 'En Limpieza', 'Fuera de Servicio'].map((valor) => [valor, crearUrlFiltro('estado', valor)])),
            habitacion: Object.fromEntries(['all', 'Masculino', 'Femenino', 'Mixto'].map((valor) => [valor, crearUrlFiltro('habitacion', valor)])),
            reserva: Object.fromEntries(['all', 'M', 'F', 'none'].map((valor) => [valor, crearUrlFiltro('reserva', valor)])),
            paciente: Object.fromEntries(['all', 'Masculino', 'Femenino', 'other', 'none', 'conflict'].map((valor) => [valor, crearUrlFiltro('paciente', valor)]))
        };
        const parametrosActuales = crearParametrosCanonicos(true);
        // Al volver desde el formulario de estado, conservar la página del inventario.
        if (paginaInventario.pagination.currentPage > 1) {
            parametrosActuales.set('page', String(paginaInventario.pagination.currentPage));
        }
        const currentUrl = `/camas${parametrosActuales.toString() ? `?${parametrosActuales.toString()}` : ''}`;
        const parametrosSinBusqueda = crearParametrosCanonicos(false);
        const urlLimpiarBusqueda = `/camas${parametrosSinBusqueda.toString() ? `?${parametrosSinBusqueda.toString()}` : ''}`;
        const urlLimpiarFiltros = buscar ? `/camas?buscar=${encodeURIComponent(buscar)}` : '/camas';

        let motivoSinResultados = '';
        if (alasCompletas.length === 0) {
            if (filtroEstado !== 'all' && resumen[{ Libre: 'libres', Ocupada: 'ocupadas', 'En Limpieza': 'limpieza', 'Fuera de Servicio': 'fueraServicio' }[filtroEstado]] === 0) {
                motivoSinResultados = `No hay camas con estado ${filtroEstado.toLowerCase()} en el inventario actual.`;
            } else if (filtroSexoHabitacion !== 'all' && resumenFiltros.sexoHabitacion[filtroSexoHabitacion] === 0) {
                motivoSinResultados = `No hay habitaciones configuradas como ${filtroSexoHabitacion.toLowerCase()}. Las habitaciones existentes figuran como mixtas.`;
            } else if (filtroGeneroCama !== 'all' && resumenFiltros.generoCama[filtroGeneroCama] === 0) {
                motivoSinResultados = 'No hay camas con esa reserva individual por sexo en los datos actuales.';
            } else if (filtroSexoOcupante !== 'all' && resumenFiltros.sexoOcupante[filtroSexoOcupante] === 0) {
                motivoSinResultados = filtroSexoOcupante === 'none'
                    ? 'No hay camas sin paciente activo en el inventario actual.'
                    : `No hay pacientes ${filtroSexoOcupante.toLowerCase()} actualmente internados en las camas registradas.`;
            } else if (buscar) {
                motivoSinResultados = `No se encontraron alas, habitaciones o camas que coincidan con “${buscar}” y el filtro seleccionado.`;
            } else {
                motivoSinResultados = 'No hay camas que coincidan con el filtro seleccionado.';
            }
        }

        const alasDisponibles = await Ala.findAll({ order: [['nombre', 'ASC']] });
        res.render('camas/index', {
            title: 'Gestión de camas',
            alas: alasPaginadas,
            pagination: paginaInventario.pagination,
            alasDisponibles,
            resumen,
            resumenFiltros,
            buscar,
            filtroEstado,
            filtroSexoHabitacion,
            filtroGeneroCama,
            filtroSexoOcupante,
            filtroActivo: seleccionFiltro,
            urlsFiltros,
            filtrosLegacyMultiples: seleccionFiltro.filtrosLegacyMultiples,
            hayFiltros,
            currentUrl,
            camasVisibles,
            habitacionesVisibles,
            motivoSinResultados,
            puedeGestionarEstadoCama,
            puedePonerFueraServicio,
            puedeAdministrarInfraestructura,
            urlLimpiarBusqueda,
            urlLimpiarFiltros,
            success: res.locals.success_msg || req.flash('success'),
            error: res.locals.error_msg || req.flash('error')
        });
    } catch (error) {
        console.error('Error al listar camas:', error.message);
        req.flash('error', 'No se pudieron cargar las camas y habitaciones.');
        res.redirect('/');
    }
};

exports.formularioNueva = async (req, res) => {
    try {
        const habitaciones = await Habitacion.findAll({
            include: [{ model: Ala, as: 'ala' }, { model: Cama, as: 'camas' }],
            order: [['numero', 'ASC']]
        });
        const idHabitacionQuery = Number.parseInt(req.query.id_habitacion, 10);
        const habitacionPreseleccionada = Number.isInteger(idHabitacionQuery) && idHabitacionQuery > 0 ? idHabitacionQuery : null;
        res.render('camas/nueva', {
            title: 'Nueva cama',
            habitaciones,
            habitacionPreseleccionada,
            returnTo: getSafeReturnTo(req, '/camas'),
            success: req.flash('success'),
            error: req.flash('error')
        });
    } catch (error) {
        console.error('Error al preparar alta de cama:', error.message);
        req.flash('error', 'No se pudo preparar el formulario de camas.');
        res.redirect('/camas');
    }
};

exports.guardarCama = async (req, res) => {
    let transaction;
    try {
        const idHabitacion = Number.parseInt(req.body.id_habitacion, 10);
        const numero = texto(req.body.numero);
        const generoAsignado = texto(req.body.genero_asignado) || null;
        if (!Number.isInteger(idHabitacion) || idHabitacion <= 0 || !numero) throw new Error('Completá la habitación y el número de cama.');
        if (numero.length > 10) throw new Error('El número de cama no puede superar los 10 caracteres.');
        if (generoAsignado && !['M', 'F'].includes(generoAsignado)) throw new Error('La reserva por sexo debe ser Masculino, Femenino o Sin restricción.');

        transaction = await sequelize.transaction();
        // Bloquear la habitación evita que dos altas simultáneas superen su capacidad.
        const habitacion = await Habitacion.findByPk(idHabitacion, { transaction, lock: transaction.LOCK.UPDATE });
        if (!habitacion) throw new Error('La habitación seleccionada no existe.');
        const camasExistentes = await Cama.findAll({
            where: { id_habitacion: idHabitacion },
            transaction,
            lock: transaction.LOCK.UPDATE
        });
        const maxCamas = obtenerCapacidadMaxima(habitacion.tipo);
        if (camasExistentes.length >= maxCamas) throw new Error(`Una habitación ${habitacion.tipo.toLowerCase()} admite como máximo ${maxCamas} cama(s).`);
        const numeroDuplicado = camasExistentes.some((cama) => texto(cama.numero).toLocaleLowerCase('es') === numero.toLocaleLowerCase('es'));
        if (numeroDuplicado) throw new Error('Ya existe una cama con ese número en la habitación seleccionada.');

        await Cama.create({ id_habitacion: idHabitacion, numero, estado: 'En Limpieza', genero_asignado: generoAsignado }, { transaction });
        await transaction.commit();
        req.flash('success', 'Cama creada en estado En Limpieza. Debe habilitarse una vez higienizada.');
        res.redirect(getSafeReturnTo(req, '/camas'));
    } catch (error) {
        if (transaction && !transaction.finished) await transaction.rollback();
        console.error('Error al crear cama:', error.message);
        req.flash('error', errorPublico(error, error.message || 'No se pudo crear la cama.'));
        res.redirect(withReturnTo('/camas/nueva', getSafeReturnTo(req, '/camas')));
    }
};

exports.guardarHabitacion = async (req, res) => {
    try {
        const numero = texto(req.body.numero);
        const tipo = texto(req.body.tipo);
        const idAla = Number.parseInt(req.body.id_ala, 10);
        const sexoAsignado = texto(req.body.sexo_asignado || 'Mixto');
        if (!numero || !tipo || !Number.isInteger(idAla) || idAla <= 0) throw new Error('Completá el número, tipo y ala de la habitación.');
        if (!['Individual', 'Compartida', 'Suite'].includes(tipo)) throw new Error('El tipo de habitación no es válido.');
        if (!SEXOS_HABITACION.includes(sexoAsignado)) throw new Error('La asignación por sexo no es válida.');
        if (!(await Ala.findByPk(idAla))) throw new Error('El ala seleccionada no existe.');
        const existente = await Habitacion.findOne({ where: { id_ala: idAla, numero: { [Op.iLike]: numero } } });
        if (existente) throw new Error('Ya existe una habitación con ese número en el ala seleccionada.');

        await Habitacion.create({ numero, tipo, id_ala: idAla, sexo_asignado: sexoAsignado });
        req.flash('success', 'Habitación creada correctamente.');
        res.redirect('/camas');
    } catch (error) {
        console.error('Error al crear habitación:', error.message);
        req.flash('error', errorPublico(error, error.message || 'No se pudo crear la habitación.'));
        res.redirect('/camas');
    }
};

exports.guardarAla = async (req, res) => {
    try {
        const nombre = texto(req.body.nombre);
        if (!nombre) throw new Error('El nombre del ala es obligatorio.');
        if (nombre.length > 100) throw new Error('El nombre del ala no puede superar los 100 caracteres.');
        await Ala.create({ nombre });
        req.flash('success', 'Ala creada correctamente.');
    } catch (error) {
        console.error('Error al crear ala:', error.message);
        req.flash('error', errorPublico(error, error.message || 'No se pudo crear el ala.'));
    }
    res.redirect('/camas');
};

exports.actualizarAla = async (req, res) => {
    try {
        const ala = await Ala.findByPk(req.params.id_ala);
        const nombre = texto(req.body.nombre);
        if (!ala) throw new Error('El ala no existe.');
        if (!nombre || nombre.length > 100) throw new Error('Ingresá un nombre válido de hasta 100 caracteres.');
        await ala.update({ nombre });
        req.flash('success', 'Nombre del ala actualizado correctamente.');
    } catch (error) {
        console.error('Error al actualizar ala:', error.message);
        req.flash('error', errorPublico(error, error.message || 'No se pudo actualizar el ala.'));
    }
    res.redirect('/camas');
};

exports.formularioEditar = async (req, res) => {
    try {
        const cama = await Cama.findByPk(req.params.id_cama, {
            include: [{ model: Habitacion, as: 'habitacion', include: [{ model: Ala, as: 'ala' }] }]
        });
        if (!cama) {
            req.flash('error', 'Cama no encontrada.');
            return res.redirect('/camas');
        }
        const habitaciones = await Habitacion.findAll({ include: [{ model: Ala, as: 'ala' }], order: [['numero', 'ASC']] });
        res.render('camas/editar', {
            cama,
            habitaciones,
            title: `Editar cama ${cama.numero}`,
            returnTo: getSafeReturnTo(req, '/camas'),
            success: req.flash('success'),
            error: req.flash('error')
        });
    } catch (error) {
        console.error('Error al preparar edición de cama:', error.message);
        req.flash('error', 'No se pudo preparar la edición de la cama.');
        res.redirect('/camas');
    }
};

exports.actualizarCama = async (req, res) => {
    let transaction;
    try {
        const idHabitacion = Number.parseInt(req.body.id_habitacion, 10);
        const numero = texto(req.body.numero);
        const generoAsignado = texto(req.body.genero_asignado) || null;
        if (!Number.isInteger(idHabitacion) || idHabitacion <= 0 || !numero || numero.length > 10) throw new Error('Ingresá una habitación y número de cama válidos.');
        if (generoAsignado && !['M', 'F'].includes(generoAsignado)) throw new Error('La reserva por sexo no es válida.');
        transaction = await sequelize.transaction();
        const camaReferencia = await Cama.findByPk(req.params.id_cama, { transaction });
        if (!camaReferencia) throw new Error('Cama no encontrada.');
        const idsHabitaciones = [...new Set([Number(camaReferencia.id_habitacion), idHabitacion])].sort((a, b) => a - b);
        let habitacionDestino;
        for (const id of idsHabitaciones) {
            const habitacionBloqueada = await Habitacion.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
            if (!habitacionBloqueada) throw new Error('La habitación seleccionada no existe.');
            if (Number(id) === idHabitacion) habitacionDestino = habitacionBloqueada;
        }
        const cama = await Cama.findByPk(req.params.id_cama, { transaction, lock: transaction.LOCK.UPDATE });
        if (!cama) throw new Error('Cama no encontrada.');
        if (cama.estado === 'Ocupada') throw new Error('No se puede editar una cama ocupada. Primero debe resolverse la internación.');

        const maxCamas = obtenerCapacidadMaxima(habitacionDestino.tipo);
        const camasEnDestino = await Cama.findAll({ where: { id_habitacion: idHabitacion }, transaction, lock: transaction.LOCK.UPDATE });
        if (camasEnDestino.filter((item) => Number(item.id_cama) !== Number(cama.id_cama)).length >= maxCamas) {
            throw new Error(`La habitación seleccionada admite como máximo ${maxCamas} cama(s).`);
        }

        await cama.update({ id_habitacion: idHabitacion, numero, genero_asignado: generoAsignado }, { transaction });
        await transaction.commit();
        req.flash('success', 'Cama actualizada correctamente.');
        res.redirect(getSafeReturnTo(req, '/camas'));
    } catch (error) {
        if (transaction && !transaction.finished) await transaction.rollback();
        console.error('Error al actualizar cama:', error.message);
        req.flash('error', errorPublico(error, error.message || 'No se pudo actualizar la cama.'));
        res.redirect(withReturnTo(`/camas/editar/${req.params.id_cama}`, getSafeReturnTo(req, '/camas')));
    }
};

exports.eliminarCama = async (req, res) => {
    let transaction;
    try {
        transaction = await sequelize.transaction();
        const cama = await Cama.findByPk(req.params.id_cama, { transaction, lock: transaction.LOCK.UPDATE });
        if (!cama) throw new Error('Cama no encontrada.');
        const [historial, asignaciones] = await Promise.all([
            Admision.count({ where: { id_cama_asignada: cama.id_cama }, transaction }),
            AsignacionCama.count({ where: { id_cama: cama.id_cama }, transaction })
        ]);
        if (historial > 0 || asignaciones > 0) throw new Error('No se puede eliminar una cama que tiene internaciones o movimientos históricos asociados; conservá su historial.');
        await cama.destroy({ transaction });
        await transaction.commit();
        req.flash('success', 'Cama eliminada correctamente.');
    } catch (error) {
        if (transaction && !transaction.finished) await transaction.rollback();
        console.error('Error al eliminar cama:', error.message);
        req.flash('error', errorPublico(error, error.message || 'No se pudo eliminar la cama.'));
    }
    res.redirect('/camas');
};

exports.formularioEstadoCama = async (req, res) => {
    try {
        const idCama = Number.parseInt(req.params.id, 10);
        if (!Number.isInteger(idCama) || idCama <= 0) throw new Error('El identificador de cama no es válido.');

        const cama = await Cama.findByPk(idCama, {
            include: [{ model: Habitacion, as: 'habitacion', include: [{ model: Ala, as: 'ala' }] }]
        });
        if (!cama) throw new Error('No se encontró la cama seleccionada.');

        const admisionesActivas = await Admision.count({
            where: { id_cama_asignada: cama.id_cama, estado_admision: { [Op.in]: ESTADOS_ADMISION_ACTIVA } }
        });
        if (admisionesActivas > 0) {
            req.flash('error', 'La cama tiene una internación activa. Su ocupación se administra desde Admisiones.');
            return res.redirect(rutaCamasSegura(req.query.return_to));
        }

        const esAdmin = hasRole(req.user, ['admin']);
        const estadosPermitidos = obtenerEstadosSiguientes(cama.estado, esAdmin);
        if (!estadosPermitidos.length) throw new Error('No hay cambios de estado disponibles para esta cama.');

        return res.render('camas/estado', {
            title: `Actualizar estado de cama ${cama.numero}`,
            cama,
            estadosPermitidos,
            esAdmin,
            returnTo: rutaCamasSegura(req.query.return_to),
            success: req.flash('success'),
            error: req.flash('error')
        });
    } catch (error) {
        console.error('Error al preparar cambio de estado de cama:', error.message);
        req.flash('error', error.message || 'No se pudo preparar el cambio de estado.');
        return res.redirect('/camas');
    }
};

exports.actualizarEstadoCama = async (req, res) => {
    let transaction;
    try {
        const idCama = Number.parseInt(req.params.id, 10);
        const estadoSolicitado = texto(req.body.estado);
        if (!Number.isInteger(idCama) || idCama <= 0) throw new Error('El identificador de cama no es válido.');
        if (!ESTADOS_CAMA.includes(estadoSolicitado) || estadoSolicitado === 'Ocupada') {
            throw new Error('El estado seleccionado no es válido. La ocupación se gestiona desde Admisiones.');
        }

        const esAdmin = hasRole(req.user, ['admin']);
        const esEnfermeria = hasRole(req.user, ['enfermero']);
        if (!esAdmin && !esEnfermeria) {
            throw new Error('Tu perfil puede consultar la disponibilidad, pero solo enfermería o administración puede modificar estados de higiene.');
        }
        if (estadoSolicitado === 'Fuera de Servicio' && !esAdmin) {
            throw new Error('Solo administración puede dejar una cama fuera de servicio.');
        }

        transaction = await sequelize.transaction();
        const cama = await Cama.findByPk(idCama, { transaction, lock: transaction.LOCK.UPDATE });
        if (!cama) throw new Error('No se encontró la cama seleccionada. Actualizá la página e intentá nuevamente.');

        const admisionesActivas = await Admision.count({
            where: { id_cama_asignada: cama.id_cama, estado_admision: { [Op.in]: ESTADOS_ADMISION_ACTIVA } },
            transaction
        });
        if (admisionesActivas > 0) {
            throw new Error('La cama tiene una internación activa. Gestioná el traslado o el alta desde Admisiones.');
        }
        if (cama.estado === 'Ocupada' && estadoSolicitado !== 'En Limpieza') {
            throw new Error('La cama figura ocupada pero no tiene una admisión activa vinculada. Primero debe enviarse a limpieza para regularizar el estado.');
        }
        if (cama.estado === 'Ocupada' && !esAdmin && !esEnfermeria) {
            throw new Error('Solo enfermería o administración puede regularizar una cama ocupada sin admisión activa.');
        }

        if (!esTransicionValida(cama.estado, estadoSolicitado, esAdmin)) {
            throw new Error(cama.estado === 'Fuera de Servicio'
                ? 'Una cama fuera de servicio debe pasar por limpieza antes de volver a estar disponible.'
                : 'No se permite esa transición de estado para la cama seleccionada.');
        }

        const numeroCama = cama.numero;
        const estadoAnterior = cama.estado;
        const eraOcupacionHuerfana = estadoAnterior === 'Ocupada';
        if (estadoAnterior !== estadoSolicitado) {
            // PostgreSQL devuelve la fila afectada con RETURNING. Luego releemos
            // dentro de la misma transacción para confirmar el valor persistido.
            const [filasActualizadas, filasDevueltas] = await Cama.update(
                { estado: estadoSolicitado },
                {
                    where: { id_cama: idCama, estado: estadoAnterior },
                    transaction,
                    returning: true
                }
            );
            if (Number(filasActualizadas) !== 1) {
                throw new Error('La cama no se actualizó porque otro usuario modificó su estado o el registro ya no existe. Actualizá el inventario e intentá nuevamente.');
            }

            const estadoDevuelto = Array.isArray(filasDevueltas) && filasDevueltas[0]
                ? filasDevueltas[0].estado
                : null;
            await cama.reload({ transaction });
            if (cama.estado !== estadoSolicitado || (estadoDevuelto && estadoDevuelto !== estadoSolicitado)) {
                throw new Error('PostgreSQL no confirmó el nuevo estado de la cama. No se guardaron los cambios.');
            }
        }
        await transaction.commit();
        req.flash('success', eraOcupacionHuerfana
            ? `La cama ${numeroCama} no tenía una admisión activa asociada. Se envió a limpieza para regularizarla.`
            : `Estado actualizado correctamente: cama ${numeroCama}, ${estadoAnterior} → ${estadoSolicitado}.`);
        console.info(`[HIS] Estado de cama ${idCama} confirmado en PostgreSQL: ${estadoSolicitado}`);
        // Volvemos al inventario sin el filtro anterior; si se conserva el filtro
        // por el estado viejo, la cama desaparece del listado y parece no haberse actualizado.
        return res.redirect('/camas');
    } catch (error) {
        if (transaction && !transaction.finished) await transaction.rollback();
        console.error('Error al actualizar estado de cama:', error.message);
        req.flash('error', error.message || 'No se pudo actualizar el estado de la cama.');
        return res.redirect(rutaCamasSegura(req.body.return_to));
    }
};
