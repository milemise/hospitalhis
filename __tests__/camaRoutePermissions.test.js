jest.mock('../controllers/camaController', () => ({
    listarCamas: jest.fn(),
    formularioEstadoCama: jest.fn(),
    formularioNueva: jest.fn(),
    guardarCama: jest.fn(),
    guardarHabitacion: jest.fn(),
    guardarAla: jest.fn(),
    actualizarAla: jest.fn(),
    formularioEditar: jest.fn(),
    actualizarCama: jest.fn(),
    eliminarCama: jest.fn(),
    actualizarEstadoCama: jest.fn()
}));

const router = require('../routes/cama');

function ejecutarMiddleware(middleware, rol) {
    const req = { user: { rol }, isAuthenticated: () => true, flash: jest.fn() };
    const res = { redirect: jest.fn() };
    let avanzo = false;
    middleware(req, res, () => { avanzo = true; });
    return { avanzo, req, res };
}

describe('permisos de consulta y gestión de camas', () => {
    test('el médico puede consultar el inventario de camas', () => {
        const route = router.stack.find((layer) => layer.route && layer.route.path === '/' && layer.route.methods.get);
        const middleware = route.route.stack[0].handle;
        expect(ejecutarMiddleware(middleware, 'medico').avanzo).toBe(true);
    });

    test('solo administración y enfermería pueden abrir el formulario de cambio de estado', () => {
        const route = router.stack.find((layer) => layer.route && layer.route.path === '/estado/:id' && layer.route.methods.get);
        const middleware = route.route.stack[0].handle;
        expect(ejecutarMiddleware(middleware, 'admin').avanzo).toBe(true);
        expect(ejecutarMiddleware(middleware, 'enfermero').avanzo).toBe(true);
        expect(ejecutarMiddleware(middleware, 'recepcion').avanzo).toBe(false);
        expect(ejecutarMiddleware(middleware, 'medico').avanzo).toBe(false);
    });

    test('el médico no puede cambiar estados de higiene', () => {
        const route = router.stack.find((layer) => layer.route && layer.route.path === '/actualizar-estado/:id' && layer.route.methods.post);
        const middleware = route.route.stack[0].handle;
        const resultado = ejecutarMiddleware(middleware, 'medico');
        expect(resultado.avanzo).toBe(false);
        expect(resultado.res.redirect).toHaveBeenCalled();
    });

    test('enfermería puede cambiar estados de higiene', () => {
        const route = router.stack.find((layer) => layer.route && layer.route.path === '/actualizar-estado/:id' && layer.route.methods.post);
        const middleware = route.route.stack[0].handle;
        expect(ejecutarMiddleware(middleware, 'enfermero').avanzo).toBe(true);
    });

    test('administración puede cambiar estados de higiene', () => {
        const route = router.stack.find((layer) => layer.route && layer.route.path === '/actualizar-estado/:id' && layer.route.methods.post);
        const middleware = route.route.stack[0].handle;
        expect(ejecutarMiddleware(middleware, 'admin').avanzo).toBe(true);
        expect(ejecutarMiddleware(middleware, 'administrador').avanzo).toBe(true);
    });

    test('recepción y médico conservan acceso de consulta, no de higiene', () => {
        const route = router.stack.find((layer) => layer.route && layer.route.path === '/actualizar-estado/:id' && layer.route.methods.post);
        const middleware = route.route.stack[0].handle;
        expect(ejecutarMiddleware(middleware, 'recepcion').avanzo).toBe(false);
        expect(ejecutarMiddleware(middleware, 'medico').avanzo).toBe(false);
    });
});
