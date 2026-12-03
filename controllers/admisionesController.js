const { sequelize, Admision, Paciente, Cama, Habitacion, Ala, ObraSocial, Medico, Evaluacion, Alta, AsignacionCama } = require('../models');
const { registrarAsignacionInicial, cambiarAsignacion, cerrarAsignacionActual } = require('../services/asignacionCamaService');
const { evaluarDisponibilidadCama, obtenerCamasDentroCapacidad } = require('../services/camasFilterService');
const { generarIdentificadorProvisorio, esIdentidadProvisoria } = require('../services/identidadProvisoriaService');
const { Op } = require('sequelize');
const { paginateArray } = require('../utils/pagination');
const { getSafeReturnTo, withReturnTo } = require('../utils/navigation');

const ESTADOS_ACTIVOS = ['Activo', 'En Proceso'];
const GENEROS_VALIDOS = ['Masculino', 'Femenino', 'Otro', 'No especificado'];

async function generarIdentificadorProvisorioUnico(transaction) {
    for (let intento = 0; intento < 5; intento += 1) {
        const identificador = generarIdentificadorProvisorio();
        const existente = await Paciente.findOne({
            where: { dni: identificador },
            transaction,
            paranoid: false
        });
        if (!existente) return identificador;
    }
    throw new Error('No se pudo generar un identificador provisorio único. Intentá nuevamente.');
}

async function validarCompatibilidadHabitacion({
    cama,
    habitacion,
    paciente,
    transaction,
    admisionActualId = null,
    camaActualId = null
}) {
    // Bloqueamos las camas de la habitación en orden estable para evitar
    // asignaciones simultáneas sobre una misma capacidad física.
    const camasHabitacion = await Cama.findAll({
        where: { id_habitacion: habitacion.id_habitacion },
        order: [['id_cama', 'ASC']],
        transaction,
        lock: transaction.LOCK.UPDATE
    });

    const idsCamas = camasHabitacion.map((item) => item.id_cama);
    const whereAdmisiones = {
        id_cama_asignada: { [Op.in]: idsCamas },
        estado_admision: { [Op.in]: ESTADOS_ACTIVOS }
    };
    if (admisionActualId) whereAdmisiones.id_admision = { [Op.ne]: admisionActualId };

    const admisionesActivas = idsCamas.length ? await Admision.findAll({
        where: whereAdmisiones,
        include: [{ model: Paciente, as: 'paciente' }],
        transaction,
        // Bloqueamos solo admisiones. PostgreSQL no admite FOR UPDATE en el lado
        // nullable del LEFT JOIN con paciente.
        lock: { level: transaction.LOCK.UPDATE, of: Admision }
    }) : [];

    const evaluacion = evaluarDisponibilidadCama({
        cama: cama.get ? cama.get({ plain: true }) : cama,
        habitacion: habitacion.get ? habitacion.get({ plain: true }) : habitacion,
        camas: camasHabitacion.map((item) => item.get ? item.get({ plain: true }) : item),
        admisiones: admisionesActivas.map((item) => item.get ? item.get({ plain: true }) : item),
        generoPaciente: paciente.genero
    });

    if (!evaluacion.disponible) {
        throw new Error(evaluacion.motivo || 'La habitación o la cama no están disponibles para esta admisión.');
    }

    // camaActualId se conserva para mantener compatibilidad con el flujo de
    // reasignación; la cama anterior no se considera una plaza nueva.
    if (camaActualId && Number(cama.id_cama) === Number(camaActualId)) return;
}

exports.listarAdmisiones = async (req, res) => {
    try {
        const buscar = (req.query.buscar || '').toLowerCase().trim();
        const filtro = req.query.filtro || 'activos';

        let admisiones = await Admision.findAll({
            include: [
                {
                    model: Paciente,
                    as: 'paciente',
                    attributes: ['id_paciente', 'nombre', 'apellido', 'dni']
                },
                {
                    model: Cama,
                    as: 'cama',
                    include: [{
                        model: Habitacion,
                        as: 'habitacion',
                        include: [{ model: Ala, as: 'ala' }]
                    }]
                }
            ],
            order: [['fecha_ingreso', 'DESC']]
        });

        if (filtro === 'activos') {
            admisiones = admisiones.filter(a => a.estado_admision !== 'Cancelada' && a.estado_admision !== 'Dada de Alta');
        } else if (filtro === 'cancelados') {
            admisiones = admisiones.filter(a => a.estado_admision === 'Cancelada');
        } else if (filtro === 'alta') {
            admisiones = admisiones.filter(a => a.estado_admision === 'Dada de Alta');
        }

        if (buscar) {
            admisiones = admisiones.filter(a => {
                const normalizar = (valor) => String(valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
                const paciente = a.paciente || {};
                const camaNum = a.cama?.numero || '';
                const habNum = a.cama?.habitacion?.numero || '';
                const campos = [
                    paciente.nombre, paciente.apellido, `${paciente.nombre || ''} ${paciente.apellido || ''}`,
                    paciente.dni, camaNum, habNum, a.id_admision, a.estado_admision
                ];
                const termino = normalizar(buscar);
                return campos.some((campo) => normalizar(campo).includes(termino));
            });
        }

        admisiones.forEach((admision) => {
            if (admision.paciente) admision.paciente.identidadProvisoria = esIdentidadProvisoria(admision.paciente.dni);
        });
        const pagina = paginateArray(admisiones, req, '/admisiones', { itemLabel: 'internaciones' });
        res.render('admisiones/index', {
            admisiones: pagina.items,
            pagination: pagina.pagination,
            title: 'Admisiones',
            buscar: buscar,
            filtro: filtro,
            currentUrl: req.originalUrl || '/admisiones',
            success: req.flash('success'),
            error: req.flash('error')
        });
    } catch (error) {
        console.error(error);
        req.flash('error', 'Error al cargar las admisiones.');
        res.redirect('/');
    }
};

exports.formularioNueva = async (req, res) => {
    try {
        const [pacientes, obrasSociales] = await Promise.all([
            Paciente.findAll({ where: { activo: true }, order: [['apellido', 'ASC']] }),
            ObraSocial.findAll({ order: [['nombre', 'ASC']] })
        ]);
        res.render('admisiones/nueva', {
            pacientes,
            // La disponibilidad se consulta bajo demanda desde el endpoint
            // /admisiones/camas-disponibles, que utiliza la misma regla del POST.
            camasDisponibles: [],
            obrasSociales,
            returnTo: getSafeReturnTo(req, '/admisiones'),
            title: 'Nueva Admisión',
            error: req.flash('error')
        });
    } catch (error) {
        console.error('Error al preparar formulario de admisión:', error);
        req.flash('error', 'Error al preparar el formulario de admisión.');
        res.redirect('/admisiones');
    }
};

/**
 * Endpoint interno usado por el formulario de admisión para consultar camas.
 * La disponibilidad se calcula en el servidor con evaluarDisponibilidadCama,
 * la misma función que vuelve a validar la asignación al guardar.
 */
exports.obtenerCamasDisponibles = async (req, res) => {
    try {
        if (typeof res.set === 'function') res.set('Cache-Control', 'no-store, max-age=0');

        const generoPaciente = String(req.query.genero || '').trim();
        if (!GENEROS_VALIDOS.includes(generoPaciente)) {
            return res.status(400).json({
                ok: false,
                camas: [],
                mensaje: 'Seleccioná el género registrado del paciente para consultar la disponibilidad.'
            });
        }

        // Consultamos las entidades por separado en lugar de un JOIN anidado.
        // Así la disponibilidad no depende de cómo Sequelize reconstruya las
        // asociaciones opcionales cama -> admisión -> paciente.
        const habitacionesModel = await Habitacion.findAll({
            attributes: ['id_habitacion', 'id_ala', 'numero', 'tipo', 'sexo_asignado'],
            include: [{ model: Ala, as: 'ala', attributes: ['id_ala', 'nombre'], required: false }],
            order: [['numero', 'ASC']]
        });
        const habitaciones = habitacionesModel.map((item) => item.get({ plain: true }));
        const idsHabitaciones = habitaciones.map((habitacion) => Number(habitacion.id_habitacion));

        const camasModel = idsHabitaciones.length ? await Cama.findAll({
            where: { id_habitacion: { [Op.in]: idsHabitaciones } },
            attributes: ['id_cama', 'id_habitacion', 'numero', 'estado', 'genero_asignado'],
            order: [['id_habitacion', 'ASC'], ['id_cama', 'ASC']]
        }) : [];
        const camas = camasModel.map((item) => item.get({ plain: true }));
        const idsCamas = camas.map((cama) => Number(cama.id_cama));

        const admisionesModel = idsCamas.length ? await Admision.findAll({
            where: {
                id_cama_asignada: { [Op.in]: idsCamas },
                estado_admision: { [Op.in]: ESTADOS_ACTIVOS }
            },
            attributes: ['id_admision', 'id_paciente', 'id_cama_asignada', 'estado_admision'],
            include: [{
                model: Paciente,
                as: 'paciente',
                attributes: ['id_paciente', 'genero'],
                required: false
            }],
            order: [['id_admision', 'ASC']]
        }) : [];
        const admisiones = admisionesModel.map((item) => item.get({ plain: true }));

        const camasPorHabitacion = new Map();
        for (const cama of camas) {
            const idHabitacion = Number(cama.id_habitacion);
            if (!camasPorHabitacion.has(idHabitacion)) camasPorHabitacion.set(idHabitacion, []);
            camasPorHabitacion.get(idHabitacion).push(cama);
        }

        const admisionesPorCama = new Map();
        for (const admision of admisiones) {
            const idCama = Number(admision.id_cama_asignada);
            if (!admisionesPorCama.has(idCama)) admisionesPorCama.set(idCama, []);
            admisionesPorCama.get(idCama).push(admision);
        }

        const camasDisponibles = [];
        const motivos = new Map();
        let totalCamasRegistradas = camas.length;
        let camasLibresRegistradas = 0;
        let camasConInternacionActiva = 0;
        let camasEnLimpieza = 0;
        let camasFueraServicio = 0;
        let camasOcupadasSinAdmision = 0;
        let camasExcedentes = 0;

        for (const habitacion of habitaciones) {
            const camasHabitacion = camasPorHabitacion.get(Number(habitacion.id_habitacion)) || [];
            const idsDeEstaHabitacion = new Set(camasHabitacion.map((cama) => Number(cama.id_cama)));
            const admisionesHabitacion = admisiones.filter((admision) => idsDeEstaHabitacion.has(Number(admision.id_cama_asignada)));

            for (const cama of camasHabitacion) {
                if (cama.estado === 'En Limpieza') camasEnLimpieza += 1;
                if (cama.estado === 'Fuera de Servicio') camasFueraServicio += 1;
                if (cama.estado === 'Ocupada' && !(admisionesPorCama.get(Number(cama.id_cama)) || []).length) {
                    camasOcupadasSinAdmision += 1;
                }
                if ((admisionesPorCama.get(Number(cama.id_cama)) || []).length > 0) camasConInternacionActiva += 1;
            }

            for (const cama of camasHabitacion) {
                if (cama.estado !== 'Libre') continue;
                camasLibresRegistradas += 1;
                const evaluacion = evaluarDisponibilidadCama({
                    cama,
                    habitacion,
                    camas: camasHabitacion,
                    admisiones: admisionesHabitacion,
                    generoPaciente
                });

                if (evaluacion.disponible) {
                    camasDisponibles.push({
                        id_cama: cama.id_cama,
                        numero_cama: cama.numero,
                        id_habitacion: habitacion.id_habitacion,
                        numero_habitacion: habitacion.numero,
                        tipo_habitacion: habitacion.tipo,
                        id_ala: habitacion.ala?.id_ala || habitacion.id_ala,
                        nombre_ala: habitacion.ala?.nombre || 'Ala sin nombre',
                        sexo_asignado: habitacion.sexo_asignado || 'Mixto',
                        genero_asignado: cama.genero_asignado || null,
                        ocupacion_actual: evaluacion.ocupacion?.ocupacionEfectiva || 0,
                        capacidad: evaluacion.ocupacion?.capacidad || 1
                    });
                } else if (evaluacion.motivo) {
                    motivos.set(evaluacion.motivo, (motivos.get(evaluacion.motivo) || 0) + 1);
                }
            }
        }

        // El inventario excedente se conserva, pero solo cuenta como excedente
        // respecto de la capacidad configurada; no se ofrece una cama adicional.
        for (const habitacion of habitaciones) {
            const camasHabitacion = camasPorHabitacion.get(Number(habitacion.id_habitacion)) || [];
            const admisionesHabitacion = admisiones.filter((admision) =>
                camasHabitacion.some((cama) => Number(cama.id_cama) === Number(admision.id_cama_asignada))
            );
            const habilitadas = new Set(obtenerCamasDentroCapacidad(
                camasHabitacion, habitacion.tipo, admisionesHabitacion
            ).map((cama) => Number(cama.id_cama)));
            camasExcedentes += camasHabitacion.filter((cama) => !habilitadas.has(Number(cama.id_cama))).length;
        }

        let mensaje = '';
        if (camasDisponibles.length === 0) {
            if (totalCamasRegistradas === 0) {
                mensaje = 'No hay camas registradas. Administración debe crear un ala, una habitación y sus camas.';
            } else if (camasLibresRegistradas === 0) {
                mensaje = `No hay camas marcadas como disponibles e higienizadas. Estado actual: ${camasConInternacionActiva} cama(s) con internación activa, ${camasEnLimpieza} en limpieza, ${camasFueraServicio} fuera de servicio y ${camasOcupadasSinAdmision} pendiente(s) de regularización.`;
            } else {
                const motivosPrincipales = [...motivos.entries()]
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 3)
                    .map(([motivo]) => motivo);
                mensaje = motivosPrincipales.length
                    ? `${camasLibresRegistradas} cama(s) figuran libres, pero ninguna es asignable: ${motivosPrincipales.join(' ')}`
                    : 'Hay camas libres registradas, pero no representan plazas utilizables dentro de la capacidad de las habitaciones.';
            }
        }

        return res.json({
            ok: true,
            camas: camasDisponibles,
            cantidad: camasDisponibles.length,
            mensaje,
            diagnostico: {
                habitaciones: habitaciones.length,
                camasRegistradas: totalCamasRegistradas,
                camasLibresRegistradas,
                camasConInternacionActiva,
                camasEnLimpieza,
                camasFueraServicio,
                camasOcupadasSinAdmision,
                camasExcedentes
            }
        });
    } catch (error) {
        console.error('Error al consultar camas disponibles para admisión:', error);
        return res.status(500).json({
            ok: false,
            camas: [],
            mensaje: 'No se pudo consultar la disponibilidad de camas. Revisá la conexión con la base de datos e intentá nuevamente.'
        });
    }
};

exports.guardarAdmision = async (req, res) => {
    let t;
    let identificadorProvisorio = null;
    try {
        t = await sequelize.transaction();
        const {
            id_paciente, tipo_registro, genero_paciente_nuevo,
            nombre_paciente_nuevo, apellido_paciente_nuevo, dni_paciente_nuevo,
            fecha_nacimiento_nuevo, telefono_paciente_nuevo, email_paciente_nuevo,
            direccion_paciente_nuevo, id_obra_social_nueva, numero_afiliado_nuevo,
            motivo_internacion, id_cama_asignada, es_emergencia
        } = req.body;
        const emergencia = es_emergencia === 'on';
        const motivo = String(motivo_internacion || '').trim();
        if (!motivo) throw new Error('El motivo de internación es obligatorio.');

        let pacienteId = Number.parseInt(id_paciente, 10);
        if (tipo_registro === 'nuevo') {
            if (!GENEROS_VALIDOS.includes(genero_paciente_nuevo)) {
                throw new Error('Seleccioná un género válido para el paciente.');
            }

            const nombre = String(nombre_paciente_nuevo || '').trim();
            const apellido = String(apellido_paciente_nuevo || '').trim();
            const dniIngresado = String(dni_paciente_nuevo || '').trim();
            const nacimientoIngresado = String(fecha_nacimiento_nuevo || '').trim();
            const email = String(email_paciente_nuevo || '').trim().toLowerCase() || null;
            const telefono = String(telefono_paciente_nuevo || '').trim() || null;
            const direccion = String(direccion_paciente_nuevo || '').trim() || null;
            const idObraSocial = id_obra_social_nueva ? Number.parseInt(id_obra_social_nueva, 10) : null;
            const numeroAfiliado = String(numero_afiliado_nuevo || '').trim() || null;
            const identidadProvisoria = emergencia && (!nombre || !apellido || !dniIngresado || !nacimientoIngresado);
            if (identidadProvisoria) identificadorProvisorio = await generarIdentificadorProvisorioUnico(t);

            if (!emergencia && (!nombre || !apellido || !dniIngresado || !nacimientoIngresado)) {
                throw new Error('Para registrar un paciente nuevo completá nombre, apellido, DNI y fecha de nacimiento.');
            }
            if (nombre.length > 100 || apellido.length > 100 || dniIngresado.length > 20) {
                throw new Error('Revisá la longitud del nombre, apellido o DNI.');
            }
            if (telefono && telefono.length > 20) throw new Error('El teléfono no puede superar los 20 caracteres.');
            if (email && (email.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) throw new Error('Ingresá un correo electrónico válido.');
            if (direccion && direccion.length > 255) throw new Error('La dirección no puede superar los 255 caracteres.');
            if (numeroAfiliado && numeroAfiliado.length > 50) throw new Error('El número de afiliado no puede superar los 50 caracteres.');
            if (idObraSocial !== null && (!Number.isInteger(idObraSocial) || !(await ObraSocial.findByPk(idObraSocial, { transaction: t })))) {
                throw new Error('La obra social seleccionada no existe.');
            }

            // La fecha 1900-01-01 es solo un valor técnico para cumplir el NOT NULL
            // del esquema existente. La interfaz la mostrará como desconocida cuando
            // el DNI/identificador empiece por NN-.
            const nacimiento = nacimientoIngresado || (identidadProvisoria ? '1900-01-01' : '');
            if (!/^\d{4}-\d{2}-\d{2}$/.test(nacimiento)) throw new Error('La fecha de nacimiento no es válida.');
            const fechaNacimiento = new Date(`${nacimiento}T00:00:00`);
            if (Number.isNaN(fechaNacimiento.getTime()) || fechaNacimiento.toISOString().slice(0, 10) !== nacimiento || fechaNacimiento > new Date()) {
                throw new Error('La fecha de nacimiento no es válida o es futura.');
            }

            const dni = dniIngresado || identificadorProvisorio;
            const pacienteNuevo = await Paciente.create({
                nombre: nombre || 'NN',
                apellido: apellido || (identificadorProvisorio ? `EMERGENCIA ${identificadorProvisorio}` : 'Emergencia'),
                dni,
                fecha_nacimiento: nacimiento,
                genero: genero_paciente_nuevo,
                telefono,
                email,
                direccion,
                id_obra_social: idObraSocial,
                numero_afiliado: numeroAfiliado,
                activo: true
            }, { transaction: t });
            pacienteId = pacienteNuevo.id_paciente;
        } else if (tipo_registro !== 'existente') {
            throw new Error('Seleccioná un paciente existente o elegí registrar uno nuevo.');
        }

        if (!Number.isInteger(pacienteId) || pacienteId <= 0) {
            throw new Error('Seleccioná un paciente válido.');
        }
        const camaId = Number.parseInt(id_cama_asignada, 10);
        if (!Number.isInteger(camaId) || camaId <= 0) throw new Error('Seleccioná una cama disponible.');

        const paciente = await Paciente.findByPk(pacienteId, { transaction: t, lock: t.LOCK.UPDATE });
        if (!paciente || paciente.activo === false) throw new Error('El paciente no existe o está inactivo.');

        const admisionPrevia = await Admision.findOne({
            where: { id_paciente: pacienteId, estado_admision: { [Op.in]: ESTADOS_ACTIVOS } },
            transaction: t,
            lock: t.LOCK.UPDATE
        });
        if (admisionPrevia) throw new Error('El paciente ya tiene una internación activa. Consultá su admisión actual antes de crear otra.');

        // Se bloquea primero la habitación y luego la cama para serializar asignaciones
        // concurrentes dentro de una habitación compartida.
        const camaReferencia = await Cama.findByPk(camaId, { transaction: t });
        if (!camaReferencia) throw new Error('La cama seleccionada no existe.');
        const habitacion = await Habitacion.findByPk(camaReferencia.id_habitacion, {
            transaction: t, lock: t.LOCK.UPDATE
        });
        if (!habitacion) throw new Error('La habitación de la cama seleccionada no existe.');
        const cama = await Cama.findByPk(camaId, { transaction: t, lock: t.LOCK.UPDATE });
        if (!cama || cama.estado !== 'Libre') throw new Error('La cama seleccionada ya no se encuentra disponible.');

        await validarCompatibilidadHabitacion({ cama, habitacion, paciente, transaction: t });

        const fechaIngreso = new Date();
        const nuevaAdmision = await Admision.create({
            id_paciente: pacienteId,
            id_cama_asignada: cama.id_cama,
            motivo_internacion: identificadorProvisorio ? `[IDENTIDAD PROVISORIA: ${identificadorProvisorio}] ${motivo}` : motivo,
            es_emergencia: emergencia,
            fecha_ingreso: fechaIngreso,
            estado_admision: 'Activo'
        }, { transaction: t });
        await registrarAsignacionInicial(nuevaAdmision, cama.id_cama, t);
        await cama.update({ estado: 'Ocupada' }, { transaction: t });

        await t.commit();
        req.flash('success', identificadorProvisorio
            ? `Admisión de emergencia registrada. Identificador provisorio único: ${identificadorProvisorio}. Cuando se confirme la identidad, actualizá esta misma ficha de paciente; no crees otra.`
            : 'Admisión registrada correctamente. La cama quedó ocupada.');
        res.redirect(getSafeReturnTo(req, '/admisiones'));
    } catch (error) {
        if (t && !t.finished) await t.rollback();
        console.error('Error al registrar admisión:', error.message);
        const mensaje = error.name === 'SequelizeUniqueConstraintError'
            ? 'El DNI o identificador ya está registrado. Buscá al paciente existente antes de continuar.'
            : error.message;
        req.flash('error', mensaje || 'No se pudo registrar la admisión.');
        const destino = withReturnTo('/admisiones/nueva', getSafeReturnTo(req, '/admisiones'));
        res.redirect(destino);
    }
};

exports.verDetalles = async (req, res) => {
    try {
        const rol = String(req.user?.rol || '').trim().toLowerCase();
        const puedeVerHistoriaClinica = ['admin', 'administrador', 'medico', 'médico', 'enfermero', 'enfermera', 'enfermeria', 'enfermería'].includes(rol);
        const includes = [
            { model: Paciente, as: 'paciente', include: [{ model: ObraSocial, as: 'obraSocial' }] },
            {
                model: Cama,
                as: 'cama',
                required: false,
                include: [{ model: Habitacion, as: 'habitacion', include: [{ model: Ala, as: 'ala' }] }]
            },
            { model: AsignacionCama, as: 'asignacionesCama', include: [{ model: Cama, as: 'cama', include: [{ model: Habitacion, as: 'habitacion' }] }] }
        ];
        // Recepción necesita datos administrativos para coordinar la internación,
        // pero no debe consultar diagnósticos, evoluciones, tratamientos ni epicrisis.
        if (puedeVerHistoriaClinica) {
            includes.push(
                { model: Evaluacion, as: 'evaluaciones', include: [{ model: Medico, as: 'medico' }], order: [['fecha_evaluacion', 'DESC']] },
                { model: Alta, as: 'alta', include: [{ model: Medico, as: 'medico' }] }
            );
        }
        const admision = await Admision.findByPk(req.params.id_admision, { include: includes });
        if (!admision) {
            req.flash('error', 'Admisión no encontrada.');
            return res.redirect('/admisiones');
        }
        if (admision.evaluaciones) {
            admision.evaluaciones.sort((a, b) => new Date(b.fecha_evaluacion) - new Date(a.fecha_evaluacion));
        }
        if (admision.asignacionesCama) {
            admision.asignacionesCama.sort((a, b) => new Date(b.fecha_asignacion) - new Date(a.fecha_asignacion));
        }
        const rutaDetalles = `/admisiones/detalles/${admision.id_admision}`;
        const paginaAsignaciones = paginateArray(admision.asignacionesCama || [], req, rutaDetalles, {
            pageParam: 'pageAsignaciones', itemLabel: 'movimientos de cama'
        });
        admision.asignacionesCama = paginaAsignaciones.items;
        let paginaEvaluaciones = null;
        if (admision.evaluaciones) {
            paginaEvaluaciones = paginateArray(admision.evaluaciones, req, rutaDetalles, {
                pageParam: 'pageEvaluaciones', itemLabel: 'evoluciones y controles'
            });
            admision.evaluaciones = paginaEvaluaciones.items;
        }
        const returnTo = getSafeReturnTo(req, '/admisiones');
        const detailUrlForActions = withReturnTo(`/admisiones/detalles/${admision.id_admision}`, returnTo);
        res.render('admisiones/detalles', {
            admision,
            identidadProvisoria: esIdentidadProvisoria(admision.paciente?.dni),
            returnTo,
            detailUrlForActions,
            paginationAsignaciones: paginaAsignaciones.pagination,
            paginationEvaluaciones: paginaEvaluaciones ? paginaEvaluaciones.pagination : null,
            title: `Detalles de Admisión #${admision.id_admision}`,
            success: req.flash('success'),
            error: req.flash('error')
        });
    } catch (error) {
        console.error(error);
        req.flash('error', 'Error al cargar los detalles de la admisión.');
        res.redirect('/admisiones');
    }
};

exports.formularioEditar = async (req, res) => {
    try {
        const admision = await Admision.findByPk(req.params.id_admision, {
            include: [{ model: Paciente, as: 'paciente' }, { model: Cama, as: 'cama' }]
        });
        if (!admision) {
            req.flash('error', 'Admisión no encontrada.');
            return res.redirect('/admisiones');
        }
        if (!ESTADOS_ACTIVOS.includes(admision.estado_admision)) {
            req.flash('error', 'Solo se pueden modificar admisiones activas.');
            return res.redirect(`/admisiones/detalles/${admision.id_admision}`);
        }
        const camasDisponibles = await Cama.findAll({
            where: {
                [Op.or]: [
                    { estado: 'Libre' },
                    { id_cama: admision.id_cama_asignada || null }
                ]
            },
            include: [{ model: Habitacion, as: 'habitacion', include: [{ model: Ala, as: 'ala' }] }],
            order: [['id_cama', 'ASC']]
        });
        res.render('admisiones/editar', {
            title: `Editar Admisión #${admision.id_admision}`,
            admision,
            returnTo: getSafeReturnTo(req, `/admisiones/detalles/${admision.id_admision}`),
            camasDisponibles,
            error: req.flash('error')
        });
    } catch (error) {
        console.error('Error al preparar edición de admisión:', error.message);
        req.flash('error', 'Error al preparar el formulario de edición.');
        res.redirect('/admisiones');
    }
};

exports.actualizarAdmision = async (req, res) => {
    let t;
    try {
        t = await sequelize.transaction();
        const { id_admision } = req.params;
        const motivo = String(req.body.motivo_internacion || '').trim();
        const admision = await Admision.findByPk(id_admision, {
            include: [{ model: Paciente, as: 'paciente' }],
            transaction: t,
            // La consulta incluye al paciente mediante LEFT JOIN; limitar el bloqueo
            // a Admision evita bloquear el lado nullable del JOIN en PostgreSQL.
            lock: { level: t.LOCK.UPDATE, of: Admision }
        });
        if (!admision) throw new Error('Admisión no encontrada.');
        if (!ESTADOS_ACTIVOS.includes(admision.estado_admision)) throw new Error('Solo se pueden modificar admisiones activas.');
        if (!motivo) throw new Error('El motivo de internación es obligatorio.');

        const oldCamaId = admision.id_cama_asignada;
        const rawNewCamaId = req.body.id_cama_asignada;
        const newCamaId = rawNewCamaId ? Number.parseInt(rawNewCamaId, 10) : oldCamaId;
        if (rawNewCamaId && (!Number.isInteger(newCamaId) || newCamaId <= 0)) throw new Error('La cama seleccionada no es válida.');

        if (newCamaId && Number(newCamaId) !== Number(oldCamaId)) {
            const camaReferenciaNueva = await Cama.findByPk(newCamaId, { transaction: t });
            if (!camaReferenciaNueva) throw new Error('La nueva cama seleccionada no existe.');
            const camaReferenciaAnterior = oldCamaId ? await Cama.findByPk(oldCamaId, { transaction: t }) : null;

            // Todas las operaciones de camas bloquean primero habitaciones y luego camas,
            // siempre por ID ascendente, para reducir el riesgo de interbloqueos.
            const idsHabitaciones = [...new Set([
                camaReferenciaNueva.id_habitacion,
                ...(camaReferenciaAnterior ? [camaReferenciaAnterior.id_habitacion] : [])
            ])].sort((a, b) => a - b);
            const habitacionesBloqueadas = new Map();
            for (const idHabitacion of idsHabitaciones) {
                const habitacionBloqueada = await Habitacion.findByPk(idHabitacion, { transaction: t, lock: t.LOCK.UPDATE });
                if (!habitacionBloqueada) throw new Error('No se encontró una de las habitaciones de la asignación.');
                habitacionesBloqueadas.set(Number(idHabitacion), habitacionBloqueada);
            }

            const idsCamas = [...new Set([newCamaId, ...(oldCamaId ? [oldCamaId] : [])])].sort((a, b) => a - b);
            const camasBloqueadas = new Map();
            for (const idCama of idsCamas) {
                const camaBloqueada = await Cama.findByPk(idCama, { transaction: t, lock: t.LOCK.UPDATE });
                if (!camaBloqueada) throw new Error('No se encontró una de las camas de la asignación.');
                camasBloqueadas.set(Number(idCama), camaBloqueada);
            }

            const nuevaCama = camasBloqueadas.get(Number(newCamaId));
            const nuevaHabitacion = habitacionesBloqueadas.get(Number(nuevaCama.id_habitacion));
            const camaAnterior = oldCamaId ? camasBloqueadas.get(Number(oldCamaId)) : null;
            if (nuevaCama.estado !== 'Libre') throw new Error('La nueva cama seleccionada no está disponible.');

            await validarCompatibilidadHabitacion({
                cama: nuevaCama,
                habitacion: nuevaHabitacion,
                paciente: admision.paciente,
                transaction: t,
                admisionActualId: admision.id_admision,
                camaActualId: oldCamaId
            });

            await cambiarAsignacion(admision, nuevaCama.id_cama, t);
            await nuevaCama.update({ estado: 'Ocupada' }, { transaction: t });
            if (camaAnterior && camaAnterior.estado === 'Ocupada') {
                await camaAnterior.update({ estado: 'En Limpieza' }, { transaction: t });
            }
        }

        // La edición no cambia el estado clínico ni la fecha de alta de la admisión.
        await admision.update({
            motivo_internacion: motivo,
            id_cama_asignada: newCamaId || null
        }, { transaction: t });

        await t.commit();
        req.flash('success', Number(newCamaId) !== Number(oldCamaId)
            ? 'Admisión actualizada. La cama anterior pasó a limpieza.'
            : 'Admisión actualizada correctamente.');
        res.redirect(getSafeReturnTo(req, `/admisiones/detalles/${id_admision}`));
    } catch (error) {
        if (t && !t.finished) await t.rollback();
        console.error('Error al actualizar admisión:', error.message);
        req.flash('error', error.message || 'No se pudo actualizar la admisión.');
        const destino = withReturnTo(`/admisiones/editar/${req.params.id_admision}`, getSafeReturnTo(req, `/admisiones/detalles/${req.params.id_admision}`));
        res.redirect(destino);
    }
};

exports.cancelarAdmision = async (req, res) => {
    let t;
    try {
        t = await sequelize.transaction();
        const { id_admision } = req.params;
        const admision = await Admision.findByPk(id_admision, { transaction: t, lock: t.LOCK.UPDATE });
        if (!admision) throw new Error('Admisión no encontrada.');
        if (!ESTADOS_ACTIVOS.includes(admision.estado_admision)) {
            throw new Error('No se puede cancelar una admisión que ya fue dada de alta o cancelada.');
        }

        await cerrarAsignacionActual(admision, t);
        await admision.update({ estado_admision: 'Cancelada', fecha_alta: null }, { transaction: t });
        if (admision.id_cama_asignada) {
            const cama = await Cama.findByPk(admision.id_cama_asignada, { transaction: t, lock: t.LOCK.UPDATE });
            if (cama && cama.estado === 'Ocupada') {
                await cama.update({ estado: 'En Limpieza' }, { transaction: t });
            }
        }

        await t.commit();
        req.flash('success', 'Admisión cancelada. La cama pasó a limpieza y no podrá reasignarse hasta ser habilitada.');
        res.redirect(getSafeReturnTo(req, '/admisiones'));
    } catch (error) {
        if (t && !t.finished) await t.rollback();
        console.error('Error al cancelar admisión:', error.message);
        req.flash('error', error.message || 'No se pudo cancelar la admisión.');
        res.redirect(getSafeReturnTo(req, '/admisiones'));
    }
};

exports.darAlta = async (req, res) => {
    try {
        const { id_admision } = req.params;
        const admision = await Admision.findByPk(id_admision);
        if (!admision || !ESTADOS_ACTIVOS.includes(admision.estado_admision)) {
            req.flash('error', 'No se puede dar de alta una admisión que no esté activa.');
            return res.redirect('/admisiones');
        }
        res.redirect(withReturnTo(`/altas/nueva/${id_admision}`, getSafeReturnTo(req, `/admisiones/detalles/${id_admision}`)));
    } catch (error) {
        console.error(error);
        req.flash('error', 'Error al preparar el alta del paciente.');
        res.redirect('/admisiones');
    }
};