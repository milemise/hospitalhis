const express = require('express');
const bcrypt = require('bcryptjs');
const { Op } = require('sequelize');
const { Usuario } = require('../models');
const { isAuthenticated, isAdmin } = require('../middlewares/authMiddleware');
const { paginateArray } = require('../utils/pagination');
const { getSafeReturnTo, withReturnTo } = require('../utils/navigation');
const router = express.Router();

const ROLES_VALIDOS = ['admin', 'medico', 'enfermero', 'recepcion'];
const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validarDatos({ nombre_usuario, email, password, requierePassword = false }) {
    if (!String(nombre_usuario || '').trim()) return 'El nombre es obligatorio.';
    const correo = String(email || '').trim();
    if (!EMAIL_VALIDO.test(correo)) return 'Ingresá un correo electrónico válido.';
    if (requierePassword && String(password || '').length < 8) return 'La contraseña debe tener al menos 8 caracteres.';
    if (password && String(password).length < 8) return 'La contraseña debe tener al menos 8 caracteres.';
    return null;
}

router.use(isAuthenticated);

router.get('/', isAdmin, async (req, res) => {
    try {
        const buscar = String(req.query.buscar || '').trim().toLowerCase();
        const usuarios = await Usuario.findAll({
            attributes: ['id_usuario', 'nombre_usuario', 'email', 'rol', 'created_at'],
            order: [['nombre_usuario', 'ASC']]
        });
        const filtrados = buscar ? usuarios.filter((u) =>
            `${u.nombre_usuario || ''} ${u.email || ''} ${u.rol || ''}`.toLowerCase().includes(buscar)
        ) : usuarios;
        const pagina = paginateArray(filtrados, req, '/usuarios', { itemLabel: 'usuarios' });
        res.render('usuarios/index', {
            title: 'Gestión de usuarios',
            usuarios: pagina.items,
            pagination: pagina.pagination,
            buscar,
            currentUrl: req.originalUrl || '/usuarios',
            success: req.flash('success'),
            error: req.flash('error')
        });
    } catch (error) {
        console.error('Error al listar usuarios:', error.message);
        req.flash('error', 'No se pudieron cargar los usuarios.');
        res.redirect('/');
    }
});

router.get('/nuevo', isAdmin, (req, res) => {
    res.render('usuarios/nuevo', {
        title: 'Crear usuario',
        returnTo: getSafeReturnTo(req, '/usuarios'),
        success: req.flash('success'), error: req.flash('error')
    });
});

router.post('/', isAdmin, async (req, res) => {
    const { nombre_usuario, email, password, rol } = req.body;
    const returnTo = getSafeReturnTo(req, '/usuarios');
    const errorDatos = validarDatos({ nombre_usuario, email, password, requierePassword: true });
    if (errorDatos || !ROLES_VALIDOS.includes(rol)) {
        req.flash('error', errorDatos || 'Seleccioná un rol válido.');
        return res.redirect(withReturnTo('/usuarios/nuevo', returnTo));
    }
    try {
        const normalizedEmail = String(email).trim().toLowerCase();
        const existingUser = await Usuario.findOne({ where: { email: normalizedEmail } });
        if (existingUser) {
            req.flash('error', 'Ya existe una cuenta con ese correo.');
            return res.redirect(withReturnTo('/usuarios/nuevo', returnTo));
        }
        await Usuario.create({
            nombre_usuario: String(nombre_usuario).trim(),
            email: normalizedEmail,
            password_hash: await bcrypt.hash(password, 12),
            rol
        });
        req.flash('success', 'Usuario creado correctamente.');
        res.redirect(returnTo);
    } catch (error) {
        console.error('Error al crear usuario:', error.message);
        req.flash('error', error.name === 'SequelizeUniqueConstraintError' ? 'El correo ya está registrado.' : 'No se pudo crear el usuario. Verificá los datos.');
        res.redirect(withReturnTo('/usuarios/nuevo', returnTo));
    }
});

router.get('/editar/:id', async (req, res) => {
    const id = Number.parseInt(req.params.id, 10);
    const esPropioPerfil = Number(req.user.id_usuario) === id;
    const esAdministrador = ['admin', 'administrador'].includes(String(req.user.rol || '').toLowerCase());
    if (!Number.isInteger(id) || (!esAdministrador && !esPropioPerfil)) {
        req.flash('error', 'No tenés permiso para editar este perfil.');
        return res.redirect('/');
    }
    try {
        const usuario = await Usuario.findByPk(id, {
            attributes: ['id_usuario', 'nombre_usuario', 'email', 'rol']
        });
        if (!usuario) {
            req.flash('error', 'Usuario no encontrado.');
            return res.redirect(esAdministrador ? '/usuarios' : '/');
        }
        res.render('usuarios/editar', {
            title: 'Editar perfil',
            usuario,
            returnTo: getSafeReturnTo(req, esAdministrador ? '/usuarios' : '/'),
            puedeCambiarRol: esAdministrador,
            success: req.flash('success'),
            error: req.flash('error')
        });
    } catch (error) {
        console.error('Error al cargar perfil:', error.message);
        req.flash('error', 'No se pudo cargar el perfil.');
        res.redirect('/');
    }
});

router.post('/actualizar/:id', async (req, res) => {
    const id = Number.parseInt(req.params.id, 10);
    const esPropioPerfil = Number(req.user.id_usuario) === id;
    const esAdministrador = ['admin', 'administrador'].includes(String(req.user.rol || '').toLowerCase());
    const { nombre_usuario, email, password, rol } = req.body;
    const returnTo = getSafeReturnTo(req, esAdministrador ? '/usuarios' : '/');
    const errorDatos = validarDatos({ nombre_usuario, email, password });
    if (!Number.isInteger(id) || (!esAdministrador && !esPropioPerfil) || errorDatos) {
        req.flash('error', errorDatos || 'No tenés permiso para modificar este usuario.');
        return res.redirect(withReturnTo(`/usuarios/editar/${req.params.id}`, returnTo));
    }
    try {
        const usuario = await Usuario.findByPk(id);
        if (!usuario) {
            req.flash('error', 'Usuario no encontrado.');
            return res.redirect('/');
        }
        const normalizedEmail = String(email).trim().toLowerCase();
        const emailDuplicado = await Usuario.findOne({ where: { email: normalizedEmail, id_usuario: { [Op.ne]: id } } });
        if (emailDuplicado) {
            req.flash('error', 'Ese correo ya pertenece a otro usuario.');
            return res.redirect(withReturnTo(`/usuarios/editar/${id}`, returnTo));
        }
        if (esAdministrador && rol && !ROLES_VALIDOS.includes(rol)) {
            req.flash('error', 'El rol seleccionado no es válido.');
            return res.redirect(withReturnTo(`/usuarios/editar/${id}`, returnTo));
        }

        if (esAdministrador && rol && rol !== usuario.rol && ['admin', 'administrador'].includes(String(usuario.rol).toLowerCase())) {
            const cantidadAdmins = await Usuario.count({ where: { rol: { [Op.in]: ['admin', 'administrador'] } } });
            if (cantidadAdmins <= 1 && !['admin', 'administrador'].includes(rol)) {
                req.flash('error', 'No se puede quitar el rol al último administrador del sistema.');
                return res.redirect(withReturnTo(`/usuarios/editar/${id}`, returnTo));
            }
        }

        const datos = { nombre_usuario: String(nombre_usuario).trim(), email: normalizedEmail };
        if (esAdministrador && rol) datos.rol = rol;
        if (password) datos.password_hash = await bcrypt.hash(password, 12);
        await usuario.update(datos);
        req.flash('success', 'Datos actualizados correctamente.');
        res.redirect(esAdministrador ? returnTo : '/');
    } catch (error) {
        console.error('Error al actualizar usuario:', error.message);
        req.flash('error', error.name === 'SequelizeUniqueConstraintError' ? 'Ese correo ya está registrado.' : 'No se pudieron actualizar los datos.');
        res.redirect(withReturnTo(`/usuarios/editar/${id}`, returnTo));
    }
});

router.post('/eliminar/:id', isAdmin, async (req, res) => {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(id)) {
        req.flash('error', 'Identificador de usuario inválido.');
        return res.redirect(getSafeReturnTo(req, '/usuarios'));
    }
    if (Number(req.user.id_usuario) === id) {
        req.flash('error', 'No podés eliminar tu propia cuenta mientras estás conectado.');
        return res.redirect(getSafeReturnTo(req, '/usuarios'));
    }
    try {
        const usuario = await Usuario.findByPk(id);
        if (!usuario) {
            req.flash('error', 'Usuario no encontrado.');
            return res.redirect(getSafeReturnTo(req, '/usuarios'));
        }
        if (['admin', 'administrador'].includes(String(usuario.rol || '').toLowerCase())) {
            const cantidadAdmins = await Usuario.count({ where: { rol: { [Op.in]: ['admin', 'administrador'] } } });
            if (cantidadAdmins <= 1) {
                req.flash('error', 'No se puede eliminar al último administrador del sistema.');
                return res.redirect(getSafeReturnTo(req, '/usuarios'));
            }
        }
        await usuario.destroy();
        req.flash('success', 'Usuario eliminado correctamente.');
    } catch (error) {
        console.error('Error al eliminar usuario:', error.message);
        req.flash('error', 'No se pudo eliminar el usuario.');
    }
    res.redirect(getSafeReturnTo(req, '/usuarios'));
});

module.exports = router;
