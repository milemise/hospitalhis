const express = require('express');
const passport = require('passport');
const rateLimit = require('express-rate-limit');
const router = express.Router();

const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: 'Demasiados intentos de inicio de sesión. Intenta nuevamente en 15 minutos.'
});

router.get('/login', (req, res) => res.render('auth/login', { title: 'Iniciar sesión', success: req.flash('success'), error: req.flash('error') }));

router.post('/login', loginLimiter, (req, res, next) => {
    passport.authenticate('local', {
        successRedirect: '/',
        failureRedirect: '/auth/login',
        failureFlash: true
    })(req, res, next);
});

router.post('/logout', (req, res, next) => {
    if (!req.isAuthenticated || !req.isAuthenticated()) return res.redirect('/auth/login');
    req.logout((err) => {
        if (err) return next(err);
        req.session.destroy((sessionError) => {
            if (sessionError) return next(sessionError);
            res.clearCookie('his.sid');
            res.redirect('/auth/login');
        });
    });
});

// No se permite el autorregistro: los usuarios y sus roles se administran desde el panel.
router.get('/register', (req, res) => {
    req.flash('error', 'Las cuentas son creadas por el administrador del hospital.');
    res.redirect('/auth/login');
});
router.post('/register', (req, res) => {
    req.flash('error', 'Las cuentas son creadas por el administrador del hospital.');
    res.redirect('/auth/login');
});

module.exports = router;
