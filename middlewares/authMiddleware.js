const ROLE_ALIASES = {
    admin: ['admin', 'administrador'],
    medico: ['medico', 'médico'],
    enfermero: ['enfermero', 'enfermera', 'enfermeria', 'enfermería'],
    recepcion: ['recepcion', 'recepción', 'admision', 'admisión']
};

function normalizeRole(role) {
    return String(role || '').trim().toLowerCase();
}

function hasRole(user, allowedRoles) {
    const role = normalizeRole(user && user.rol);
    return allowedRoles.some((allowed) => (ROLE_ALIASES[allowed] || [allowed]).includes(role));
}

exports.normalizeRole = normalizeRole;
exports.hasRole = hasRole;

exports.isAuthenticated = (req, res, next) => {
    if (req.isAuthenticated && req.isAuthenticated()) return next();
    req.flash('error', 'Necesitas iniciar sesión para acceder a esta página.');
    return res.redirect('/auth/login');
};

exports.allowRoles = (...roles) => (req, res, next) => {
    if (req.isAuthenticated && req.isAuthenticated() && hasRole(req.user, roles)) return next();
    req.flash('error', 'No tienes permisos para realizar esta acción.');
    return res.redirect(req.isAuthenticated && req.isAuthenticated() ? '/' : '/auth/login');
};

exports.isAdmin = exports.allowRoles('admin');
exports.isMedico = exports.allowRoles('medico');
exports.isEnfermero = exports.allowRoles('enfermero');
exports.isRecepcion = exports.allowRoles('recepcion');
