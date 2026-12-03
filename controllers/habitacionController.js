const { Habitacion, Ala, Cama, Admision, sequelize } = require('../models');
const { Op } = require('sequelize');
const { paginateArray } = require('../utils/pagination');
const { getSafeReturnTo, withReturnTo } = require('../utils/navigation');

const TIPOS = ['Individual', 'Compartida', 'Suite'];
const SEXOS = ['Mixto', 'Masculino', 'Femenino'];
const ESTADOS_ACTIVOS = ['Activo', 'En Proceso'];
const clean = (value) => String(value ?? '').trim();

exports.listarHabitaciones = async (req, res) => {
    try {
        const habitacionesCompletas = await Habitacion.findAll({
            include: [{ model: Ala, as: 'ala' }, { model: Cama, as: 'camas' }],
            order: [['numero', 'ASC']]
        });
        const pagina = paginateArray(habitacionesCompletas, req, '/habitaciones', { itemLabel: 'habitaciones' });
        res.render('habitaciones/index', {
            title: 'Habitaciones', habitaciones: pagina.items, pagination: pagina.pagination, currentUrl: req.originalUrl || '/habitaciones',
            success: req.flash('success'), error: req.flash('error')
        });
    } catch (error) {
        console.error('Error al listar habitaciones:', error.message);
        req.flash('error', 'No se pudieron cargar las habitaciones.');
        res.redirect('/');
    }
};

exports.formularioNueva = async (req, res) => {
    try {
        const alas = await Ala.findAll({ order: [['nombre', 'ASC']] });
        res.render('habitaciones/nuevo', {
            title: 'Nueva habitación', alas, returnTo: getSafeReturnTo(req, '/habitaciones'),
            success: req.flash('success'), error: req.flash('error')
        });
    } catch (error) {
        console.error('Error al preparar habitación:', error.message);
        req.flash('error', 'No se pudo preparar el formulario de habitación.');
        res.redirect('/habitaciones');
    }
};

exports.guardarHabitacion = async (req, res) => {
    try {
        const numero = clean(req.body.numero);
        const tipo = clean(req.body.tipo);
        const sexo_asignado = clean(req.body.sexo_asignado || 'Mixto');
        const id_ala = Number.parseInt(req.body.id_ala, 10);
        if (!numero || numero.length > 50 || !TIPOS.includes(tipo) || !SEXOS.includes(sexo_asignado) || !Number.isInteger(id_ala) || id_ala <= 0) {
            throw new Error('Revisá el número, tipo, asignación por sexo y ala de la habitación.');
        }
        if (!(await Ala.findByPk(id_ala))) throw new Error('El ala seleccionada no existe.');
        const duplicada = await Habitacion.findOne({ where: { id_ala, numero: { [Op.iLike]: numero } } });
        if (duplicada) throw new Error('Ya existe una habitación con ese número en el ala seleccionada.');
        await Habitacion.create({ numero, tipo, sexo_asignado, id_ala });
        req.flash('success', 'Habitación creada correctamente.');
        res.redirect(getSafeReturnTo(req, '/habitaciones'));
    } catch (error) {
        console.error('Error al crear habitación:', error.message);
        const mensaje = error.name === 'SequelizeUniqueConstraintError' ? 'Ya existe una habitación con ese número en el ala seleccionada.' : error.message;
        req.flash('error', mensaje || 'No se pudo crear la habitación.');
        res.redirect(withReturnTo('/habitaciones/nuevo', getSafeReturnTo(req, '/habitaciones')));
    }
};

exports.formularioEditar = async (req, res) => {
    try {
        const habitacion = await Habitacion.findByPk(req.params.id, { include: [{ model: Ala, as: 'ala' }] });
        if (!habitacion) {
            req.flash('error', 'Habitación no encontrada.');
            return res.redirect('/habitaciones');
        }
        const alas = await Ala.findAll({ order: [['nombre', 'ASC']] });
        res.render('habitaciones/editar', {
            title: `Editar habitación ${habitacion.numero}`, habitacion, alas, returnTo: getSafeReturnTo(req, '/habitaciones'),
            success: req.flash('success'), error: req.flash('error')
        });
    } catch (error) {
        console.error('Error al cargar edición de habitación:', error.message);
        req.flash('error', 'No se pudo preparar la edición de habitación.');
        res.redirect('/habitaciones');
    }
};

exports.actualizarHabitacion = async (req, res) => {
    let transaction;
    try {
        const numero = clean(req.body.numero);
        const tipo = clean(req.body.tipo);
        const sexo_asignado = clean(req.body.sexo_asignado || 'Mixto');
        const id_ala = Number.parseInt(req.body.id_ala, 10);
        if (!numero || numero.length > 50 || !TIPOS.includes(tipo) || !SEXOS.includes(sexo_asignado) || !Number.isInteger(id_ala) || id_ala <= 0) {
            throw new Error('Revisá los datos ingresados para la habitación.');
        }

        transaction = await sequelize.transaction();
        // Se bloquea la habitación antes de contar/modificar camas, igual que en las
        // operaciones de admisión y alta de cama.
        const habitacion = await Habitacion.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
        if (!habitacion) throw new Error('Habitación no encontrada.');
        if (!(await Ala.findByPk(id_ala, { transaction }))) throw new Error('El ala seleccionada no existe.');
        const duplicada = await Habitacion.findOne({
            where: { id_ala, numero: { [Op.iLike]: numero }, id_habitacion: { [Op.ne]: req.params.id } },
            transaction
        });
        if (duplicada) throw new Error('Ya existe otra habitación con ese número en el ala seleccionada.');
        const camas = await Cama.findAll({
            where: { id_habitacion: habitacion.id_habitacion },
            transaction,
            lock: transaction.LOCK.UPDATE
        });
        const maxCamas = tipo === 'Compartida' ? 2 : 1;
        if (camas.length > maxCamas) throw new Error(`No se puede cambiar a ${tipo}: la habitación tiene ${camas.length} camas registradas.`);

        if (sexo_asignado !== (habitacion.sexo_asignado || 'Mixto')) {
            const camasIds = camas.map((cama) => cama.id_cama);
            const admisionesActivas = camasIds.length ? await Admision.count({
                where: { id_cama_asignada: camasIds, estado_admision: ESTADOS_ACTIVOS },
                transaction
            }) : 0;
            if (admisionesActivas > 0) throw new Error('No se puede cambiar la asignación por sexo mientras haya pacientes internados en esa habitación.');
        }

        await habitacion.update({ numero, tipo, sexo_asignado, id_ala }, { transaction });
        await transaction.commit();
        req.flash('success', 'Habitación actualizada correctamente.');
        res.redirect(getSafeReturnTo(req, '/habitaciones'));
    } catch (error) {
        if (transaction && !transaction.finished) await transaction.rollback();
        console.error('Error al actualizar habitación:', error.message);
        const mensaje = error.name === 'SequelizeUniqueConstraintError' ? 'Ya existe una habitación con ese número en el ala seleccionada.' : error.message;
        req.flash('error', mensaje || 'No se pudo actualizar la habitación.');
        res.redirect(withReturnTo(`/habitaciones/editar/${req.params.id}`, getSafeReturnTo(req, '/habitaciones')));
    }
};

exports.eliminarHabitacion = async (req, res) => {
    let transaction;
    try {
        transaction = await sequelize.transaction();
        const habitacion = await Habitacion.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
        if (!habitacion) throw new Error('Habitación no encontrada.');
        const cantidadCamas = await Cama.count({ where: { id_habitacion: habitacion.id_habitacion }, transaction });
        if (cantidadCamas > 0) throw new Error('No se puede eliminar una habitación que tiene camas registradas.');
        await habitacion.destroy({ transaction });
        await transaction.commit();
        req.flash('success', 'Habitación eliminada correctamente.');
    } catch (error) {
        if (transaction && !transaction.finished) await transaction.rollback();
        console.error('Error al eliminar habitación:', error.message);
        req.flash('error', error.message || 'No se pudo eliminar la habitación.');
    }
    res.redirect(getSafeReturnTo(req, '/habitaciones'));
};
