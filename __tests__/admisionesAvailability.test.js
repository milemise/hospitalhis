jest.mock('../models', () => ({
    sequelize: { transaction: jest.fn() },
    Admision: { findAll: jest.fn(), findOne: jest.fn(), count: jest.fn(), create: jest.fn() },
    Paciente: { findAll: jest.fn(), findByPk: jest.fn(), findOne: jest.fn(), create: jest.fn() },
    Cama: { findAll: jest.fn(), findByPk: jest.fn(), update: jest.fn() },
    Habitacion: { findAll: jest.fn(), findByPk: jest.fn() },
    Ala: { findAll: jest.fn(), findByPk: jest.fn() },
    ObraSocial: { findAll: jest.fn(), findByPk: jest.fn() },
    Medico: { findAll: jest.fn(), findByPk: jest.fn() },
    Evaluacion: { findAll: jest.fn() },
    Alta: { findAll: jest.fn() },
    AsignacionCama: { findAll: jest.fn(), create: jest.fn() }
}));

const { Habitacion, Cama, Admision } = require('../models');
const controller = require('../controllers/admisionesController');

function responseMock() {
    const res = {
        statusCode: 200,
        payload: null,
        set: jest.fn(),
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.payload = payload; return this; }
    };
    return res;
}

function modeloPlano(datos) {
    return { get: () => datos };
}

function prepararHabitaciones({ habitaciones, camas, admisiones = [] }) {
    Habitacion.findAll.mockResolvedValue(habitaciones.map(modeloPlano));
    Cama.findAll.mockResolvedValue(camas.map(modeloPlano));
    Admision.findAll.mockResolvedValue(admisiones.map(modeloPlano));
}

function habitacionCompartidaConPaciente() {
    const habitaciones = [{
        id_habitacion: 5, id_ala: 2, numero: '202', tipo: 'Compartida', sexo_asignado: 'Mixto',
        ala: { id_ala: 2, nombre: 'Internación' }
    }];
    const camas = [
        { id_cama: 51, id_habitacion: 5, numero: '202-A', estado: 'Ocupada', genero_asignado: null },
        { id_cama: 52, id_habitacion: 5, numero: '202-B', estado: 'Libre', genero_asignado: null },
        { id_cama: 53, id_habitacion: 5, numero: '202-C', estado: 'Libre', genero_asignado: null }
    ];
    const admisiones = [{ id_admision: 1, id_paciente: 10, id_cama_asignada: 51, estado_admision: 'Activo', paciente: { id_paciente: 10, genero: 'Masculino' } }];
    prepararHabitaciones({ habitaciones, camas, admisiones });
}

describe('disponibilidad de camas para nuevas admisiones', () => {
    beforeEach(() => jest.clearAllMocks());

    test('devuelve la segunda plaza de una habitación compartida con un paciente del mismo género', async () => {
        habitacionCompartidaConPaciente();
        const req = { query: { genero: 'Masculino' } };
        const res = responseMock();

        await controller.obtenerCamasDisponibles(req, res);

        expect(res.statusCode).toBe(200);
        expect(res.payload.ok).toBe(true);
        expect(res.payload.camas.map((item) => item.id_cama)).toEqual([52]);
    });

    test('no ofrece la segunda plaza de una habitación compartida a una persona de otro género', async () => {
        habitacionCompartidaConPaciente();
        const req = { query: { genero: 'Femenino' } };
        const res = responseMock();

        await controller.obtenerCamasDisponibles(req, res);

        expect(res.statusCode).toBe(200);
        expect(res.payload.camas).toHaveLength(0);
        expect(res.payload.mensaje).toMatch(/mismo género verificado/i);
    });

    test('permite una emergencia sin género especificado en una habitación compartida vacía y sin reserva', async () => {
        prepararHabitaciones({
            habitaciones: [{ id_habitacion: 6, id_ala: 2, numero: '203', tipo: 'Compartida', sexo_asignado: 'Mixto', ala: { id_ala: 2, nombre: 'Internación' } }],
            camas: [
                { id_cama: 61, id_habitacion: 6, numero: '203-A', estado: 'Libre', genero_asignado: null },
                { id_cama: 62, id_habitacion: 6, numero: '203-B', estado: 'Libre', genero_asignado: null }
            ]
        });
        const req = { query: { genero: 'No especificado' } };
        const res = responseMock();

        await controller.obtenerCamasDisponibles(req, res);

        expect(res.statusCode).toBe(200);
        expect(res.payload.camas.map((item) => item.id_cama)).toEqual([61, 62]);
    });

    test('no ofrece una cama libre si la habitación tiene otra cama ocupada sin admisión activa', async () => {
        prepararHabitaciones({
            habitaciones: [{ id_habitacion: 7, id_ala: 2, numero: '204', tipo: 'Compartida', sexo_asignado: 'Mixto', ala: { id_ala: 2, nombre: 'Internación' } }],
            camas: [
                { id_cama: 71, id_habitacion: 7, numero: '204-A', estado: 'Ocupada', genero_asignado: null },
                { id_cama: 72, id_habitacion: 7, numero: '204-B', estado: 'Libre', genero_asignado: null }
            ]
        });
        const res = responseMock();
        await controller.obtenerCamasDisponibles({ query: { genero: 'Masculino' } }, res);
        expect(res.payload.camas).toHaveLength(0);
        expect(res.payload.mensaje).toMatch(/ocupada sin internación activa/i);
    });

    test('requiere un valor de género reconocido para consultar camas', async () => {
        const req = { query: { genero: 'desconocido' } };
        const res = responseMock();

        await controller.obtenerCamasDisponibles(req, res);

        expect(res.statusCode).toBe(400);
        expect(res.payload.ok).toBe(false);
        expect(Habitacion.findAll).not.toHaveBeenCalled();
    });
});
