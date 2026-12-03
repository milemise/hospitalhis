const { Medico, Especialidad, Turno } = require('../models');
const { Op } = require('sequelize');
const { paginateArray } = require('../utils/pagination');
const { getSafeReturnTo, withReturnTo } = require('../utils/navigation');

const GENEROS_VALIDOS = ['Masculino', 'Femenino', 'Otro'];
const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function limpiar(valor) {
    return String(valor ?? '').trim();
}

function validarFechaNacimiento(valor) {
    if (!valor) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) throw new Error('La fecha de nacimiento no es válida.');
    const fecha = new Date(`${valor}T00:00:00`);
    if (Number.isNaN(fecha.getTime()) || fecha.toISOString().slice(0, 10) !== valor || fecha > new Date()) {
        throw new Error('La fecha de nacimiento no puede ser inválida ni futura.');
    }
    return valor;
}

async function prepararDatosMedico(body) {
    const datos = {
        dni: limpiar(body.dni) || null,
        nombre: limpiar(body.nombre),
        apellido: limpiar(body.apellido),
        fecha_nacimiento: validarFechaNacimiento(limpiar(body.fecha_nacimiento)),
        genero: limpiar(body.genero) || null,
        telefono: limpiar(body.telefono) || null,
        email: limpiar(body.email).toLowerCase(),
        direccion: limpiar(body.direccion) || null,
        matricula: limpiar(body.matricula),
        id_especialidad: Number.parseInt(body.id_especialidad, 10),
        activo: body.activo === undefined ? true : body.activo === 'on'
    };

    if (!datos.nombre || !datos.apellido || !datos.matricula || !datos.email) {
        throw new Error('Nombre, apellido, matrícula y correo electrónico son obligatorios.');
    }
    if (datos.nombre.length > 100 || datos.apellido.length > 100 || datos.matricula.length > 50 || datos.dni?.length > 50) {
        throw new Error('Revisá la longitud de nombre, apellido, DNI o matrícula.');
    }
    if (!EMAIL_VALIDO.test(datos.email) || datos.email.length > 100) throw new Error('Ingresá un correo electrónico válido de hasta 100 caracteres.');
    if (datos.telefono && datos.telefono.length > 20) throw new Error('El teléfono no puede superar los 20 caracteres.');
    if (datos.direccion && datos.direccion.length > 255) throw new Error('La dirección no puede superar los 255 caracteres.');
    if (datos.genero && !GENEROS_VALIDOS.includes(datos.genero)) throw new Error('Seleccioná un género válido.');
    if (!Number.isInteger(datos.id_especialidad) || datos.id_especialidad <= 0 || !(await Especialidad.findByPk(datos.id_especialidad))) {
        throw new Error('Seleccioná una especialidad existente.');
    }
    return datos;
}

exports.listarMedicos = async (req, res) => {
    try {
        const buscar = limpiar(req.query.buscar).toLowerCase();
        let medicos = await Medico.findAll({
            include: [{ model: Especialidad, as: 'especialidad' }],
            order: [['apellido', 'ASC']]
        });
        if (buscar) {
            medicos = medicos.filter((m) => {
                const nombreCompleto = `${m.nombre || ''} ${m.apellido || ''}`.toLowerCase();
                const matricula = (m.matricula || '').toLowerCase();
                const dni = (m.dni || '').toLowerCase();
                const especialidad = m.especialidad ? m.especialidad.nombre.toLowerCase() : '';
                return nombreCompleto.includes(buscar) || matricula.includes(buscar) || dni.includes(buscar) || especialidad.includes(buscar);
            });
        }
        const pagina = paginateArray(medicos, req, '/medicos', { itemLabel: 'profesionales' });
        res.render('medicos/index', { title: 'Plantel médico', medicos: pagina.items, pagination: pagina.pagination, buscar, currentUrl: req.originalUrl || '/medicos', success: req.flash('success'), error: req.flash('error') });
    } catch (error) {
        console.error('Error al listar profesionales:', error.message);
        req.flash('error', 'Error al listar el plantel médico.');
        res.redirect('/');
    }
};

exports.formularioNuevo = async (req, res) => {
    try {
        const especialidades = await Especialidad.findAll({ order: [['nombre', 'ASC']] });
        res.render('medicos/nuevo', { title: 'Nuevo médico', especialidades, returnTo: getSafeReturnTo(req, '/medicos'), success: req.flash('success'), error: req.flash('error') });
    } catch (error) {
        console.error('Error al preparar formulario médico:', error.message);
        req.flash('error', 'Error al preparar el formulario.');
        res.redirect('/medicos');
    }
};

exports.guardarMedico = async (req, res) => {
    try {
        const datos = await prepararDatosMedico(req.body);
        await Medico.create(datos);
        req.flash('success', 'Médico registrado correctamente.');
        res.redirect(getSafeReturnTo(req, '/medicos'));
    } catch (error) {
        console.error('Error al guardar médico:', error.message);
        const mensaje = error.name === 'SequelizeUniqueConstraintError'
            ? 'El DNI, correo o matrícula ya están registrados.'
            : error.message || 'No se pudo registrar el profesional.';
        req.flash('error', mensaje);
        res.redirect(withReturnTo('/medicos/nuevo', getSafeReturnTo(req, '/medicos')));
    }
};

exports.formularioEditar = async (req, res) => {
    try {
        const medico = await Medico.findByPk(req.params.id);
        if (!medico) {
            req.flash('error', 'Médico no encontrado.');
            return res.redirect('/medicos');
        }
        const especialidades = await Especialidad.findAll({ order: [['nombre', 'ASC']] });
        res.render('medicos/editar', { title: 'Editar médico', medico, especialidades, returnTo: getSafeReturnTo(req, '/medicos'), success: req.flash('success'), error: req.flash('error') });
    } catch (error) {
        console.error('Error al cargar médico:', error.message);
        req.flash('error', 'Error al cargar el médico para editar.');
        res.redirect('/medicos');
    }
};

exports.actualizarMedico = async (req, res) => {
    try {
        const medico = await Medico.findByPk(req.params.id);
        if (!medico) throw new Error('Médico no encontrado.');
        const datos = await prepararDatosMedico(req.body);
        if (medico.activo && !datos.activo) {
            const turnosPendientes = await Turno.count({
                where: {
                    id_medico: medico.id_medico,
                    estado: { [Op.in]: ['pendiente', 'confirmado'] },
                    fecha_hora: { [Op.gte]: new Date() }
                }
            });
            if (turnosPendientes > 0) throw new Error('No se puede desactivar al profesional mientras tenga turnos futuros pendientes o confirmados. Reasignalos o cancelalos primero.');
        }
        await medico.update(datos);
        req.flash('success', 'Datos del médico actualizados correctamente.');
        res.redirect(getSafeReturnTo(req, '/medicos'));
    } catch (error) {
        console.error('Error al actualizar médico:', error.message);
        const mensaje = error.name === 'SequelizeUniqueConstraintError' ? 'El DNI, correo o matrícula ya están registrados.' : error.message;
        req.flash('error', mensaje || 'No se pudieron actualizar los datos del profesional.');
        res.redirect(withReturnTo(`/medicos/editar/${req.params.id}`, getSafeReturnTo(req, '/medicos')));
    }
};

exports.eliminarMedico = async (req, res) => {
    try {
        const medico = await Medico.findByPk(req.params.id);
        if (!medico) throw new Error('Médico no encontrado.');
        const nuevoEstado = !medico.activo;
        if (!nuevoEstado) {
            const turnosPendientes = await Turno.count({
                where: {
                    id_medico: medico.id_medico,
                    estado: { [Op.in]: ['pendiente', 'confirmado'] },
                    fecha_hora: { [Op.gte]: new Date() }
                }
            });
            if (turnosPendientes > 0) throw new Error('No se puede desactivar al profesional mientras tenga turnos futuros pendientes o confirmados.');
        }
        await medico.update({ activo: nuevoEstado });
        req.flash('success', nuevoEstado ? 'Profesional reactivado.' : 'Profesional desactivado.');
    } catch (error) {
        console.error('Error al cambiar estado del médico:', error.message);
        req.flash('error', error.message || 'No se pudo cambiar el estado del profesional.');
    }
    res.redirect(getSafeReturnTo(req, '/medicos'));
};
