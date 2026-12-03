const { Ala, Habitacion } = require('../models');
const { paginateArray } = require('../utils/pagination');
const { getSafeReturnTo, withReturnTo } = require('../utils/navigation');

exports.listarAlas = async (req, res) => {
    try {
        const alasCompletas = await Ala.findAll({
            include: [{ model: Habitacion, as: 'habitaciones' }],
            order: [['nombre', 'ASC']]
        });
        const pagina = paginateArray(alasCompletas, req, '/alas', { itemLabel: 'alas' });
        res.render('ala/index', {
            title: 'Gestión de alas',
            alas: pagina.items,
            pagination: pagina.pagination,
            currentUrl: req.originalUrl || '/alas',
            success: req.flash('success'),
            error: req.flash('error')
        });
    } catch (error) {
        console.error('Error al listar alas:', error);
        req.flash('error', 'Error al cargar las alas.');
        res.redirect('/');
    }
};

exports.formularioNueva = (req, res) => {
    res.render('ala/nuevo', {
        title: 'Nueva ala',
        returnTo: getSafeReturnTo(req, '/alas'),
        success: req.flash('success'),
        error: req.flash('error')
    });
};

exports.guardarAla = async (req, res) => {
    try {
        const nombre = String(req.body.nombre || '').trim();
        if (!nombre || nombre.length > 100) {
            throw new Error('Ingresá un nombre de ala de hasta 100 caracteres.');
        }
        const existente = await Ala.findOne({ where: { nombre } });
        if (existente) throw new Error('Ya existe un ala con ese nombre.');
        await Ala.create({ nombre });
        req.flash('success', 'Ala creada con éxito.');
        res.redirect(getSafeReturnTo(req, '/alas'));
    } catch (error) {
        console.error('Error al guardar ala:', error);
        req.flash('error', `Error al crear el ala: ${error.message}`);
        res.redirect(withReturnTo('/alas/nuevo', getSafeReturnTo(req, '/alas')));
    }
};

exports.formularioEditar = async (req, res) => {
    try {
        const ala = await Ala.findByPk(req.params.id);
        if (!ala) {
            req.flash('error', 'Ala no encontrada.');
            return res.redirect('/alas');
        }
        res.render('ala/editar', {
            title: 'Editar ala',
            ala: ala,
            returnTo: getSafeReturnTo(req, '/alas'),
            success: req.flash('success'),
            error: req.flash('error')
        });
    } catch (error) {
        console.error('Error al cargar formulario de edición de ala:', error);
        req.flash('error', 'Error al preparar el formulario de edición del ala.');
        res.redirect('/alas');
    }
};

exports.actualizarAla = async (req, res) => {
    try {
        const { id } = req.params;
        const nombre = String(req.body.nombre || '').trim();
        if (!nombre || nombre.length > 100) {
            throw new Error('Ingresá un nombre de ala de hasta 100 caracteres.');
        }
        const ala = await Ala.findByPk(id);
        if (!ala) {
            throw new Error('Ala no encontrada.');
        }
        const existente = await Ala.findOne({ where: { nombre } });
        if (existente && Number(existente.id_ala) !== Number(id)) throw new Error('Ya existe otra ala con ese nombre.');
        await ala.update({ nombre });
        req.flash('success', 'Ala actualizada con éxito.');
        res.redirect(getSafeReturnTo(req, '/alas'));
    } catch (error) {
        console.error('Error al actualizar ala:', error);
        req.flash('error', `Error al actualizar el ala: ${error.message}`);
        res.redirect(withReturnTo(`/alas/editar/${req.params.id}`, getSafeReturnTo(req, '/alas')));
    }
};

exports.eliminarAla = async (req, res) => {
    try {
        const { id } = req.params;
        const ala = await Ala.findByPk(id);
        if (!ala) {
            throw new Error('Ala no encontrada.');
        }
        const habitaciones = await Habitacion.count({ where: { id_ala: id } });
        if (habitaciones > 0) {
            throw new Error('No se puede eliminar el ala porque tiene habitaciones asociadas.');
        }
        await ala.destroy();
        req.flash('success', 'Ala eliminada con éxito.');
        res.redirect('/alas');
    } catch (error) {
        console.error('Error al eliminar ala:', error);
        req.flash('error', `Error al eliminar el ala: ${error.message}`);
        res.redirect('/alas');
    }
};