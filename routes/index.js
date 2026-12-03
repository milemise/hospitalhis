const express = require('express');
const router = express.Router();
const busquedaController = require('../controllers/busquedaController');
const isAuthenticated = (req, res, next) => {
    if (req.isAuthenticated()) {
        return next();
    }
    req.flash('error', 'Por favor, inicia sesión para acceder.');
    res.redirect('/auth/login');
};

router.get('/buscar/sugerencias', isAuthenticated, busquedaController.sugerencias);

router.get('/', isAuthenticated, (req, res) => {
    res.render('inicio', { title: 'Sistema HIS - Inicio', success: req.flash('success'), error: req.flash('error') }); 
});

router.get('/perfil', isAuthenticated, (req, res) => {
    res.redirect(`/usuarios/editar/${req.user.id_usuario}`);
});

router.get('/error', (req, res) => {
    res.render('error', { title: 'Error', message: 'Ha ocurrido un error inesperado.' });
});

module.exports = router;