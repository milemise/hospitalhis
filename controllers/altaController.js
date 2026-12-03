const { Alta, Admision, Paciente, Medico, Cama, sequelize } = require('../models');
const { cerrarAsignacionActual } = require('../services/asignacionCamaService');
const { paginateArray } = require('../utils/pagination');
const { getSafeReturnTo, withReturnTo } = require('../utils/navigation');

const ESTADOS_ACTIVOS = ['Activo', 'En Proceso'];
const TIPOS_ALTA = ['Alta Médica', 'Traslado', 'Alta Voluntaria', 'Óbito'];

exports.listarAltas = async (req, res) => {
    try {
        const altasCompletas = await Alta.findAll({
            include: [
                { model: Admision, as: 'admision', include: [{ model: Paciente, as: 'paciente' }] },
                { model: Medico, as: 'medico' }
            ],
            order: [['fecha_alta_real', 'DESC']]
        });
        const buscar = String(req.query.buscar || '').trim().slice(0, 120);
        const normalizar = (valor) => String(valor || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLocaleLowerCase('es')
            .trim();
        let altasFiltradas = altasCompletas;
        if (buscar) {
            const termino = normalizar(buscar);
            altasFiltradas = altasCompletas.filter((alta) => {
                const paciente = alta.admision?.paciente || {};
                const medico = alta.medico || {};
                const fecha = alta.fecha_alta_real ? new Date(alta.fecha_alta_real).toLocaleDateString('es-AR') : '';
                const campos = [
                    alta.id_alta,
                    alta.id_admision,
                    alta.tipo_alta,
                    alta.diagnostico_final,
                    alta.resumen_epicrisis,
                    alta.tratamiento_indicado,
                    alta.medicamentos_recetados,
                    alta.observaciones_alta,
                    paciente.nombre,
                    paciente.apellido,
                    paciente.dni,
                    `${paciente.nombre || ''} ${paciente.apellido || ''}`,
                    medico.nombre,
                    medico.apellido,
                    `${medico.nombre || ''} ${medico.apellido || ''}`,
                    fecha
                ];
                return campos.some((campo) => normalizar(campo).includes(termino));
            });
        }
        const pagina = paginateArray(altasFiltradas, req, '/altas', { itemLabel: 'altas médicas' });
        res.render('altas/index', {
            title: 'Historial de altas',
            altas: pagina.items,
            pagination: pagina.pagination,
            buscar,
            currentUrl: req.originalUrl || '/altas',
            success: req.flash('success'),
            error: req.flash('error')
        });
    } catch (error) {
        console.error('Error al listar altas:', error.message);
        req.flash('error', 'No se pudo cargar el historial de altas.');
        res.redirect('/admisiones');
    }
};

exports.formularioNueva = async (req, res) => {
    try {
        const admision = await Admision.findByPk(req.params.id_admision, {
            include: [{ model: Paciente, as: 'paciente' }, { model: Alta, as: 'alta' }]
        });
        if (!admision || !ESTADOS_ACTIVOS.includes(admision.estado_admision) || admision.alta) {
            req.flash('error', 'La admisión no está activa o ya tiene un alta registrada.');
            return res.redirect('/admisiones');
        }
        const medicos = await Medico.findAll({ where: { activo: true }, order: [['apellido', 'ASC']] });
        res.render('altas/nueva', {
            title: 'Generar alta médica',
            admision,
            medicos,
            returnTo: getSafeReturnTo(req, `/admisiones/detalles/${admision.id_admision}`),
            success: req.flash('success'),
            error: req.flash('error')
        });
    } catch (error) {
        console.error('Error al preparar el alta:', error.message);
        req.flash('error', 'No se pudo preparar el formulario de alta.');
        res.redirect('/admisiones');
    }
};

exports.guardarAlta = async (req, res) => {
    let t;
    try {
        t = await sequelize.transaction();
        const { id_admision } = req.params;
        const {
            id_medico,
            tipo_alta,
            resumen_epicrisis,
            diagnostico_final,
            tratamiento_indicado,
            medicamentos_recetados,
            fecha_control_sugerido,
            observaciones_alta
        } = req.body;

        if (!TIPOS_ALTA.includes(tipo_alta)) throw new Error('Seleccioná un tipo de alta válido.');
        const epicrisis = String(resumen_epicrisis || '').trim();
        const diagnosticoFinal = String(diagnostico_final || '').trim();
        const tratamientoIndicado = String(tratamiento_indicado || '').trim();
        const medicamentosRecetados = String(medicamentos_recetados || '').trim();
        const observacionesLimpias = String(observaciones_alta || '').trim();
        if (!epicrisis) throw new Error('La epicrisis es obligatoria.');
        if (epicrisis.length > 10000) throw new Error('La epicrisis no puede superar los 10.000 caracteres.');
        if (!diagnosticoFinal) throw new Error('El diagnóstico final es obligatorio para cerrar la internación.');
        if (diagnosticoFinal.length > 10000) throw new Error('El diagnóstico final no puede superar los 10.000 caracteres.');
        if (tipo_alta !== 'Óbito' && !tratamientoIndicado) {
            throw new Error('Las indicaciones posteriores, el tratamiento o el plan de continuidad son obligatorios para este tipo de alta.');
        }
        if (tratamientoIndicado.length > 10000 || medicamentosRecetados.length > 10000 || observacionesLimpias.length > 10000) {
            throw new Error('Los campos de indicaciones, medicación u observaciones no pueden superar los 10.000 caracteres.');
        }
        const medicoId = Number.parseInt(id_medico, 10);
        if (!Number.isInteger(medicoId) || medicoId <= 0) throw new Error('Seleccioná el médico que autoriza el alta.');

        const admision = await Admision.findByPk(id_admision, { transaction: t, lock: t.LOCK.UPDATE });
        if (!admision) throw new Error('Admisión no encontrada.');
        if (!ESTADOS_ACTIVOS.includes(admision.estado_admision)) throw new Error('La admisión ya no está activa.');

        const altaExistente = await Alta.findOne({ where: { id_admision }, transaction: t, lock: t.LOCK.UPDATE });
        if (altaExistente) throw new Error('Esta admisión ya tiene un alta registrada.');

        const medico = await Medico.findByPk(medicoId, { transaction: t });
        if (!medico || medico.activo === false) throw new Error('El médico seleccionado no está disponible.');

        let fechaControl = null;
        if (fecha_control_sugerido) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha_control_sugerido)) {
                throw new Error('La fecha de control sugerida no es válida.');
            }
            const fechaControlDate = new Date(`${fecha_control_sugerido}T00:00:00`);
            if (Number.isNaN(fechaControlDate.getTime()) || fechaControlDate.toISOString().slice(0, 10) !== fecha_control_sugerido) {
                throw new Error('La fecha de control sugerida no es válida.');
            }
            if (fechaControlDate < new Date(new Date().toDateString())) {
                throw new Error('La fecha de control sugerida no puede ser anterior a hoy.');
            }
            fechaControl = fecha_control_sugerido;
        }

        const fechaActual = new Date();
        await Alta.create({
            id_admision: admision.id_admision,
            id_medico: medicoId,
            tipo_alta,
            resumen_epicrisis: epicrisis,
            diagnostico_final: diagnosticoFinal,
            tratamiento_indicado: tratamientoIndicado || null,
            medicamentos_recetados: medicamentosRecetados || null,
            fecha_control_sugerido: fechaControl,
            observaciones_alta: observacionesLimpias || null,
            fecha_alta_real: fechaActual,
            fecha_alta: fechaActual
        }, { transaction: t });

        await cerrarAsignacionActual(admision, t, fechaActual);
        await admision.update({ estado_admision: 'Dada de Alta', fecha_alta: fechaActual }, { transaction: t });
        if (admision.id_cama_asignada) {
            const cama = await Cama.findByPk(admision.id_cama_asignada, { transaction: t, lock: t.LOCK.UPDATE });
            if (cama && cama.estado === 'Ocupada') await cama.update({ estado: 'En Limpieza' }, { transaction: t });
        }

        await t.commit();
        req.flash('success', 'Alta registrada. Se guardó la epicrisis y la cama pasó a limpieza.');
        res.redirect(getSafeReturnTo(req, `/admisiones/detalles/${id_admision}`));
    } catch (error) {
        if (t && !t.finished) await t.rollback();
        console.error('Error al procesar alta:', error.message);
        req.flash('error', error.message || 'No se pudo procesar el alta.');
        res.redirect(withReturnTo(`/altas/nueva/${req.params.id_admision}`, getSafeReturnTo(req, `/admisiones/detalles/${req.params.id_admision}`)));
    }
};
