const { Op } = require('sequelize');
const { Turno, Paciente, Medico } = require('../models');
const { paginateArray } = require('../utils/pagination');
const { getSafeReturnTo, withReturnTo } = require('../utils/navigation');

const ESTADOS_VALIDOS = new Set(['pendiente', 'confirmado', 'cancelado', 'finalizado']);

function parseFechaHora(value) {
    if (typeof value !== 'string' || !value.trim()) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

async function validarDisponibilidad({ id_paciente, id_medico, fecha_hora, excluirId }) {
    const paciente = await Paciente.findByPk(id_paciente);
    if (!paciente || paciente.activo === false) {
        throw new Error('El paciente no existe o se encuentra inactivo.');
    }

    const medico = await Medico.findByPk(id_medico);
    if (!medico || medico.activo === false) {
        throw new Error('El médico no existe o se encuentra inactivo.');
    }

    const where = {
        fecha_hora,
        estado: { [Op.ne]: 'cancelado' },
        [Op.or]: [{ id_medico }, { id_paciente }]
    };
    if (excluirId) where.id_turno = { [Op.ne]: excluirId };

    const conflicto = await Turno.findOne({ where });
    if (conflicto) {
        throw new Error('El paciente o el médico ya tiene un turno asignado en ese horario.');
    }
}

exports.listarTurnos = async (req, res) => {
    try {
        const buscar = (req.query.buscar || '').toLowerCase().trim();
        let turnos = await Turno.findAll({
            include: [
                { model: Paciente, as: 'paciente' },
                { model: Medico, as: 'medico' }
            ],
            order: [['fecha_hora', 'ASC']]
        });

        if (buscar) {
            turnos = turnos.filter(t => {
                const p = t.paciente || {};
                const m = t.medico || {};
                const normalizar = (valor) => String(valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
                const pacienteStr = `${p.nombre || ''} ${p.apellido || ''} ${p.dni || ''}`;
                const medicoStr = `${m.nombre || ''} ${m.apellido || ''}`;
                const termino = normalizar(buscar);
                return normalizar(pacienteStr).includes(termino) || normalizar(medicoStr).includes(termino);
            });
        }

        // El calendario conserva todos los turnos filtrados; la tabla se pagina de a 10.
        const turnosCalendario = JSON.stringify(turnos.map(t => t.toJSON()))
            .replace(/</g, '\\u003c')
            .replace(/>/g, '\\u003e')
            .replace(/&/g, '\\u0026')
            .replace(/\\u2028/g, '\\u2028')
            .replace(/\\u2029/g, '\\u2029');

        const pagina = paginateArray(turnos, req, '/turnos', { itemLabel: 'turnos' });

        res.render('turnos/index', {
            title: 'Turnos y agenda',
            turnos: pagina.items,
            pagination: pagina.pagination,
            turnosCalendario,
            buscar,
            currentUrl: req.originalUrl || '/turnos',
            success: req.flash('success'),
            error: req.flash('error')
        });
    } catch (error) {
        console.error('Error al listar turnos:', error);
        req.flash('error', 'Error al cargar el listado de turnos.');
        res.redirect('/');
    }
};

exports.formularioNueva = async (req, res) => {
    try {
        const [pacientes, medicos] = await Promise.all([
            Paciente.findAll({ where: { activo: true }, attributes: ['id_paciente', 'nombre', 'apellido', 'dni'], order: [['apellido', 'ASC']] }),
            Medico.findAll({ where: { activo: true }, attributes: ['id_medico', 'nombre', 'apellido'], order: [['apellido', 'ASC']] })
        ]);
        res.render('turnos/nuevo', { title: 'Nuevo turno', pacientes, medicos, returnTo: getSafeReturnTo(req, '/turnos'), success: req.flash('success'), error: req.flash('error') });
    } catch (error) {
        console.error('Error al cargar formulario de nuevo turno:', error);
        req.flash('error', 'Error al preparar el formulario de turno.');
        res.redirect(getSafeReturnTo(req, '/turnos'));
    }
};

exports.guardarTurno = async (req, res) => {
    try {
        const id_paciente = Number(req.body.id_paciente);
        const id_medico = Number(req.body.id_medico);
        const fecha_hora = parseFechaHora(req.body.fecha_hora);
        const estado = req.body.estado || 'pendiente';

        if (!Number.isInteger(id_paciente) || id_paciente <= 0 || !Number.isInteger(id_medico) || id_medico <= 0 || !fecha_hora) {
            throw new Error('Seleccione un paciente, un médico y una fecha válida.');
        }
        if (fecha_hora <= new Date()) throw new Error('La fecha del turno debe ser futura.');
        if (!['pendiente', 'confirmado'].includes(estado)) throw new Error('El estado inicial debe ser pendiente o confirmado.');

        await validarDisponibilidad({ id_paciente, id_medico, fecha_hora });
        await Turno.create({ id_paciente, id_medico, fecha_hora, estado });
        req.flash('success', 'Turno creado con éxito.');
        res.redirect(getSafeReturnTo(req, '/turnos'));
    } catch (error) {
        console.error('Error al guardar turno:', error);
        req.flash('error', `No se pudo crear el turno: ${error.message}`);
        res.redirect(withReturnTo('/turnos/nuevo', getSafeReturnTo(req, '/turnos')));
    }
};

exports.formularioEditar = async (req, res) => {
    try {
        const turno = await Turno.findByPk(req.params.id, {
            include: [{ model: Paciente, as: 'paciente' }, { model: Medico, as: 'medico' }]
        });
        if (!turno) {
            req.flash('error', 'Turno no encontrado.');
            return res.redirect('/turnos');
        }
        const [pacientes, medicos] = await Promise.all([
            Paciente.findAll({ where: { [Op.or]: [{ activo: true }, { id_paciente: turno.id_paciente }] }, attributes: ['id_paciente', 'nombre', 'apellido', 'dni'], order: [['apellido', 'ASC']] }),
            Medico.findAll({ where: { [Op.or]: [{ activo: true }, { id_medico: turno.id_medico }] }, attributes: ['id_medico', 'nombre', 'apellido'], order: [['apellido', 'ASC']] })
        ]);
        res.render('turnos/editar', { title: 'Editar turno', turno, pacientes, medicos, returnTo: getSafeReturnTo(req, '/turnos'), success: req.flash('success'), error: req.flash('error') });
    } catch (error) {
        console.error('Error al cargar formulario de edición de turno:', error);
        req.flash('error', 'Error al preparar el formulario de edición de turno.');
        res.redirect(getSafeReturnTo(req, '/turnos'));
    }
};

exports.actualizarTurno = async (req, res) => {
    try {
        const { id } = req.params;
        const turno = await Turno.findByPk(id);
        if (!turno) throw new Error('Turno no encontrado.');
        if (['cancelado', 'finalizado'].includes(turno.estado)) throw new Error('No se puede modificar un turno cancelado o finalizado.');

        const id_paciente = Number(req.body.id_paciente);
        const id_medico = Number(req.body.id_medico);
        const fecha_hora = parseFechaHora(req.body.fecha_hora);
        const estado = req.body.estado;
        if (!Number.isInteger(id_paciente) || id_paciente <= 0 || !Number.isInteger(id_medico) || id_medico <= 0 || !fecha_hora) {
            throw new Error('Seleccione un paciente, un médico y una fecha válida.');
        }
        if (!ESTADOS_VALIDOS.has(estado) || estado === 'cancelado') throw new Error('Estado de turno no válido. Para cancelar, utilice la acción Cancelar turno.');
        const ahora = new Date();
        if (estado === 'finalizado' && fecha_hora > ahora) {
            throw new Error('Solo se puede marcar como finalizado un turno cuya fecha y hora ya hayan transcurrido.');
        }
        if (estado !== 'finalizado' && fecha_hora <= ahora) {
            throw new Error('La fecha del turno debe ser futura mientras esté pendiente o confirmado.');
        }

        await validarDisponibilidad({ id_paciente, id_medico, fecha_hora, excluirId: turno.id_turno });
        await turno.update({ id_paciente, id_medico, fecha_hora, estado });
        req.flash('success', 'Turno actualizado con éxito.');
        res.redirect(getSafeReturnTo(req, '/turnos'));
    } catch (error) {
        console.error('Error al actualizar turno:', error);
        req.flash('error', `No se pudo actualizar el turno: ${error.message}`);
        res.redirect(withReturnTo(`/turnos/editar/${req.params.id}`, getSafeReturnTo(req, '/turnos')));
    }
};

exports.eliminarTurno = async (req, res) => {
    try {
        const turno = await Turno.findByPk(req.params.id);
        if (!turno) throw new Error('Turno no encontrado.');
        if (turno.estado === 'finalizado') throw new Error('No se puede cancelar un turno finalizado.');
        if (turno.estado === 'cancelado') throw new Error('El turno ya se encuentra cancelado.');
        await turno.update({ estado: 'cancelado' });
        req.flash('success', 'Turno cancelado. Se conservó el registro en el historial.');
        res.redirect(getSafeReturnTo(req, '/turnos'));
    } catch (error) {
        console.error('Error al cancelar turno:', error);
        req.flash('error', `No se pudo cancelar el turno: ${error.message}`);
        res.redirect(getSafeReturnTo(req, '/turnos'));
    }
};
