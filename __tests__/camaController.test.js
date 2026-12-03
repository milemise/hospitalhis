jest.mock('../models', () => ({
    Cama: { findByPk: jest.fn(), update: jest.fn() },
    Habitacion: {},
    Ala: { findAll: jest.fn() },
    Admision: { findAll: jest.fn(), count: jest.fn() },
    Paciente: {},
    AsignacionCama: {},
    sequelize: { transaction: jest.fn() }
}));

const { Ala, Admision, Cama, sequelize } = require('../models');
const camaController = require('../controllers/camaController');

function crearRespuesta() {
    return {
        locals: { success_msg: [], error_msg: [] },
        render: jest.fn(),
        redirect: jest.fn()
    };
}

function datosCamas() {
    const ala = {
        id_ala: 1,
        nombre: 'Ala de Internación',
        habitaciones: [{
            id_habitacion: 10,
            numero: '202',
            tipo: 'Compartida',
            sexo_asignado: 'Mixto',
            camas: [
                { id_cama: 1, numero: 'Cama 2A', estado: 'Ocupada', genero_asignado: 'M' },
                { id_cama: 2, numero: 'Cama 2B', estado: 'Ocupada', genero_asignado: 'F' },
                { id_cama: 3, numero: 'Cama 2C', estado: 'Libre', genero_asignado: null },
                { id_cama: 4, numero: 'Cama 2D', estado: 'En Limpieza', genero_asignado: null }
            ]
        }]
    };
    Ala.findAll
        .mockResolvedValueOnce([{ get: () => ala }])
        .mockResolvedValueOnce([]);
    Admision.findAll.mockResolvedValue([
        { id_admision: 101, id_cama_asignada: 1, paciente: { genero: 'Masculino' } },
        { id_admision: 102, id_cama_asignada: 2, paciente: { genero: 'Femenino' } }
    ]);
}

describe('controlador de gestión de camas', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        datosCamas();
    });

    test('el filtro por sexo del paciente devuelve camas vinculadas a internaciones activas', async () => {
        const req = { query: { sexo_ocupante: 'Femenino' }, flash: jest.fn(() => []) };
        const res = crearRespuesta();
        await camaController.listarCamas(req, res);

        expect(res.render).toHaveBeenCalledWith('camas/index', expect.objectContaining({
            filtroSexoOcupante: 'Femenino',
            camasVisibles: 1,
            habitacionesVisibles: 1
        }));
        const locals = res.render.mock.calls[0][1];
        expect(locals.alas[0].habitaciones[0].camas.map((cama) => cama.id_cama)).toEqual([2]);
    });

    test('el filtro de configuración masculina no inventa coincidencias cuando todas las habitaciones son mixtas', async () => {
        const req = { query: { sexo_habitacion: 'Masculino' }, flash: jest.fn(() => []) };
        const res = crearRespuesta();
        await camaController.listarCamas(req, res);

        const locals = res.render.mock.calls[0][1];
        expect(locals.alas).toHaveLength(0);
        expect(locals.resumenFiltros.sexoHabitacion.Masculino).toBe(0);
        expect(locals.motivoSinResultados).toMatch(/figuran como mixtas/i);
    });

    test('el filtro de reserva individual masculina se aplica a genero_asignado', async () => {
        const req = { query: { genero_cama: 'M' }, flash: jest.fn(() => []) };
        const res = crearRespuesta();
        await camaController.listarCamas(req, res);

        const locals = res.render.mock.calls[0][1];
        expect(locals.camasVisibles).toBe(1);
        expect(locals.alas[0].habitaciones[0].camas.map((cama) => cama.id_cama)).toEqual([1]);
    });

    test('el filtro por estado conserva únicamente las camas con el estado elegido', async () => {
        const req = { query: { estado: 'En Limpieza' }, flash: jest.fn(() => []) };
        const res = crearRespuesta();
        await camaController.listarCamas(req, res);

        const locals = res.render.mock.calls[0][1];
        expect(locals.alas[0].habitaciones[0].camas.map((cama) => cama.estado)).toEqual(['En Limpieza']);
    });

    test('acepta el botón Femenina como alias de Femenino en el filtro de habitación', async () => {
        const req = { query: { sexo_habitacion: 'Femenina' }, flash: jest.fn(() => []) };
        const res = crearRespuesta();
        await camaController.listarCamas(req, res);

        const locals = res.render.mock.calls[0][1];
        expect(locals.filtroSexoHabitacion).toBe('Femenino');
        expect(locals.alas).toHaveLength(0);
        expect(locals.motivoSinResultados).toMatch(/mixtas/i);
    });

    test('el filtro de habitación mixta devuelve todas las camas de habitaciones mixtas', async () => {
        const req = { query: { sexo_habitacion: 'Mixta' }, flash: jest.fn(() => []) };
        const res = crearRespuesta();
        await camaController.listarCamas(req, res);

        const locals = res.render.mock.calls[0][1];
        expect(locals.filtroSexoHabitacion).toBe('Mixto');
        expect(locals.camasVisibles).toBe(4);
    });

    test('enfermería puede regularizar una cama ocupada sin admisión activa enviándola a limpieza', async () => {
        const transaction = { LOCK: { UPDATE: 'UPDATE' }, finished: false, commit: jest.fn(), rollback: jest.fn() };
        const cama = { id_cama: 9, numero: 'Cama 3A', estado: 'Ocupada', reload: jest.fn(async () => { cama.estado = 'En Limpieza'; return cama; }) };
        sequelize.transaction.mockResolvedValue(transaction);
        Cama.findByPk.mockResolvedValue(cama);
        Cama.update.mockResolvedValue([1, [{ estado: 'En Limpieza' }]]);
        Admision.count.mockResolvedValue(0);

        const req = {
            params: { id: '9' },
            body: { estado: 'En Limpieza', return_to: '/camas?estado=Ocupada' },
            user: { rol: 'enfermero' },
            flash: jest.fn()
        };
        const res = crearRespuesta();
        await camaController.actualizarEstadoCama(req, res);

        expect(Cama.update).toHaveBeenCalledWith({ estado: 'En Limpieza' }, { where: { id_cama: 9, estado: 'Ocupada' }, transaction, returning: true });
        expect(transaction.commit).toHaveBeenCalled();
        expect(res.redirect).toHaveBeenCalledWith('/camas');
    });


    test('recepción puede consultar camas pero no modificar estados de higiene', async () => {
        const req = {
            params: { id: '3' },
            body: { estado: 'En Limpieza' },
            user: { rol: 'recepcion' },
            flash: jest.fn()
        };
        const res = crearRespuesta();
        await camaController.actualizarEstadoCama(req, res);

        expect(sequelize.transaction).not.toHaveBeenCalled();
        expect(req.flash).toHaveBeenCalledWith('error', expect.stringMatching(/solo enfermería o administración/i));
        expect(res.redirect).toHaveBeenCalledWith('/camas');
    });

    test('no permite regularizar ni liberar manualmente una cama con internación activa', async () => {
        const transaction = { LOCK: { UPDATE: 'UPDATE' }, finished: false, commit: jest.fn(), rollback: jest.fn() };
        const cama = { id_cama: 9, numero: 'Cama 3A', estado: 'Ocupada', update: jest.fn() };
        sequelize.transaction.mockResolvedValue(transaction);
        Cama.findByPk.mockResolvedValue(cama);
        Cama.update.mockResolvedValue([1, [{ estado: 'En Limpieza' }]]);
        Admision.count.mockResolvedValue(1);

        const req = {
            params: { id: '9' },
            body: { estado: 'En Limpieza' },
            user: { rol: 'enfermero' },
            flash: jest.fn()
        };
        const res = crearRespuesta();
        await camaController.actualizarEstadoCama(req, res);

        expect(Cama.update).not.toHaveBeenCalled();
        expect(transaction.rollback).toHaveBeenCalled();
        expect(res.redirect).toHaveBeenCalledWith('/camas');
    });
    test('administración puede cambiar una cama libre a limpieza', async () => {
        const transaction = { LOCK: { UPDATE: 'UPDATE' }, finished: false, commit: jest.fn(), rollback: jest.fn() };
        const cama = { id_cama: 12, numero: '12A', estado: 'Libre', reload: jest.fn(async () => { cama.estado = 'En Limpieza'; return cama; }) };
        sequelize.transaction.mockResolvedValue(transaction);
        Cama.findByPk.mockResolvedValue(cama);
        Cama.update.mockResolvedValue([1, [{ estado: 'En Limpieza' }]]);
        Admision.count.mockResolvedValue(0);
        const req = {
            params: { id: '12' },
            body: { estado: 'En Limpieza' },
            user: { rol: 'admin' },
            flash: jest.fn()
        };
        const res = crearRespuesta();
        await camaController.actualizarEstadoCama(req, res);
        expect(Cama.update).toHaveBeenCalledWith({ estado: 'En Limpieza' }, { where: { id_cama: 12, estado: 'Libre' }, transaction, returning: true });
        expect(transaction.commit).toHaveBeenCalled();
        expect(res.redirect).toHaveBeenCalledWith('/camas');
        expect(req.flash).toHaveBeenCalledWith('success', expect.stringMatching(/Estado actualizado correctamente: cama 12, Libre → En Limpieza/i));
    });

    test('informa y revierte si la actualización de estado no afecta ninguna fila', async () => {
        const transaction = { LOCK: { UPDATE: 'UPDATE' }, finished: false, commit: jest.fn(), rollback: jest.fn() };
        const cama = { id_cama: 14, numero: '14A', estado: 'Libre' };
        sequelize.transaction.mockResolvedValue(transaction);
        Cama.findByPk.mockResolvedValue(cama);
        Cama.update.mockResolvedValue([0, []]);
        Admision.count.mockResolvedValue(0);
        const req = { params: { id: '14' }, body: { estado: 'En Limpieza' }, user: { rol: 'admin' }, flash: jest.fn() };
        const res = crearRespuesta();
        await camaController.actualizarEstadoCama(req, res);
        expect(transaction.rollback).toHaveBeenCalled();
        expect(transaction.commit).not.toHaveBeenCalled();
        expect(req.flash).toHaveBeenCalledWith('error', expect.stringMatching(/no se modificó ninguna fila/i));
    });

    test('el filtro por sexo del paciente no queda combinado con un estado anterior al cambiar de grupo desde la vista', async () => {
        const req = { query: { sexo_ocupante: 'Femenino' }, flash: jest.fn(() => []) };
        const res = crearRespuesta();
        await camaController.listarCamas(req, res);
        const locals = res.render.mock.calls[0][1];
        expect(locals.filtroEstado).toBe('all');
        expect(locals.filtroSexoOcupante).toBe('Femenino');
    });

    test('administración puede retirar del servicio una cama libre', async () => {
        const transaction = { LOCK: { UPDATE: 'UPDATE' }, finished: false, commit: jest.fn(), rollback: jest.fn() };
        const cama = { id_cama: 13, numero: '13A', estado: 'Libre', reload: jest.fn(async () => { cama.estado = 'Fuera de Servicio'; return cama; }) };
        sequelize.transaction.mockResolvedValue(transaction);
        Cama.findByPk.mockResolvedValue(cama);
        Cama.update.mockResolvedValue([1, [{ estado: 'Fuera de Servicio' }]]);
        Admision.count.mockResolvedValue(0);
        const req = { params: { id: '13' }, body: { estado: 'Fuera de Servicio' }, user: { rol: 'admin' }, flash: jest.fn() };
        const res = crearRespuesta();
        await camaController.actualizarEstadoCama(req, res);
        expect(Cama.update).toHaveBeenCalledWith({ estado: 'Fuera de Servicio' }, { where: { id_cama: 13, estado: 'Libre' }, transaction, returning: true });
        expect(transaction.commit).toHaveBeenCalled();
    });

    test('enfermería no puede marcar una cama fuera de servicio', async () => {
        const req = { params: { id: '13' }, body: { estado: 'Fuera de Servicio' }, user: { rol: 'enfermero' }, flash: jest.fn() };
        const res = crearRespuesta();
        await camaController.actualizarEstadoCama(req, res);
        expect(sequelize.transaction).not.toHaveBeenCalled();
        expect(req.flash).toHaveBeenCalledWith('error', expect.stringMatching(/solo administración/i));
    });

    test('una internación activa prevalece sobre un estado Libre desactualizado en filtros y resumen', async () => {
        const ala = {
            id_ala: 1,
            nombre: 'Ala de prueba',
            habitaciones: [{ id_habitacion: 77, numero: '77', tipo: 'Individual', sexo_asignado: 'Mixto', camas: [
                { id_cama: 77, numero: '77A', estado: 'Libre', genero_asignado: 'F' }
            ] }]
        };
        Ala.findAll.mockReset();
        Ala.findAll.mockResolvedValueOnce([{ get: () => ala }]).mockResolvedValueOnce([]);
        Admision.findAll.mockResolvedValue([{ id_admision: 707, id_cama_asignada: 77, paciente: { genero: 'Femenino' } }]);
        const req = { query: { estado: 'Libre' }, user: { rol: 'admin' }, flash: jest.fn(() => []) };
        const res = crearRespuesta();
        await camaController.listarCamas(req, res);
        const locals = res.render.mock.calls[0][1];
        expect(locals.resumen.ocupadas).toBe(1);
        expect(locals.resumen.libres).toBe(0);
        expect(locals.camasVisibles).toBe(0);
        expect(locals.motivoSinResultados).toMatch(/no hay camas con estado libre/i);
    });

    test('los enlaces de filtros generan un criterio único y conservan la búsqueda', async () => {
        const req = { query: { buscar: 'Ala Norte', criterio: 'paciente', valor: 'Femenino', estado: 'Libre' }, flash: jest.fn(() => []) };
        const res = crearRespuesta();
        await camaController.listarCamas(req, res);
        const locals = res.render.mock.calls[0][1];
        expect(locals.filtroSexoOcupante).toBe('Femenino');
        expect(locals.filtroEstado).toBe('all');
        expect(locals.urlsFiltros.estado.Libre).toContain('criterio=estado');
        expect(locals.urlsFiltros.estado.Libre).toContain('valor=Libre');
        expect(locals.urlsFiltros.estado.Libre).toContain('buscar=Ala');
        expect(locals.currentUrl).toContain('criterio=paciente');
    });

    test('resetea combinaciones viejas de filtros cruzados', async () => {
        const req = { query: { estado: 'Libre', sexo_ocupante: 'Femenino' }, flash: jest.fn(() => []) };
        const res = crearRespuesta();
        await camaController.listarCamas(req, res);
        const locals = res.render.mock.calls[0][1];
        expect(locals.filtroEstado).toBe('all');
        expect(locals.filtroSexoOcupante).toBe('all');
        expect(locals.filtrosLegacyMultiples).toBe(true);
        expect(locals.camasVisibles).toBe(4);
    });

    test('el formulario de estado es renderizado con opciones válidas según el rol', async () => {
        const cama = { id_cama: 7, numero: '7A', estado: 'Libre', genero_asignado: null, habitacion: { numero: '101', ala: { nombre: 'Ala Norte' } } };
        Cama.findByPk.mockResolvedValue(cama);
        Admision.count.mockResolvedValue(0);
        const req = { params: { id: '7' }, query: { return_to: '/camas' }, user: { rol: 'admin' }, flash: jest.fn(() => []) };
        const res = crearRespuesta();
        await camaController.formularioEstadoCama(req, res);
        expect(res.render).toHaveBeenCalledWith('camas/estado', expect.objectContaining({
            estadosPermitidos: ['En Limpieza', 'Fuera de Servicio'],
            esAdmin: true
        }));
    });

});
