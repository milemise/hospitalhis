jest.mock('../models', () => ({
    sequelize: { transaction: jest.fn() },
    Evaluacion: { findAll: jest.fn() },
    Admision: {},
    Paciente: {},
    Medico: {}
}));

const { Op } = require('sequelize');
const { Evaluacion } = require('../models');
const evaluacionController = require('../controllers/evaluacionController');

function respuesta() {
    return { render: jest.fn(), redirect: jest.fn() };
}

describe('búsqueda del registro de evaluaciones', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        Evaluacion.findAll.mockResolvedValue([]);
    });

    test('combina búsqueda de paciente/profesional/diagnóstico, tipo y rango de fechas', async () => {
        const req = {
            query: {
                buscar: 'Pérez',
                tipo: 'Enfermería',
                desde: '2026-11-01',
                hasta: '2026-11-20'
            },
            flash: jest.fn(() => [])
        };
        const res = respuesta();

        await evaluacionController.listarEvaluaciones(req, res);

        expect(Evaluacion.findAll).toHaveBeenCalledTimes(1);
        const options = Evaluacion.findAll.mock.calls[0][0];
        expect(options.where[Op.and]).toHaveLength(3);
        expect(options.where[Op.and][0].observaciones_medicas[Op.iLike]).toContain('[Enfermería]');
        const search = options.where[Op.and][2][Op.or];
        expect(search).toEqual(expect.arrayContaining([
            expect.objectContaining({ diagnostico: expect.any(Object) }),
            expect.objectContaining({ '$admision.paciente.apellido$': expect.any(Object) }),
            expect.objectContaining({ '$medico.nombre$': expect.any(Object) })
        ]));
        expect(res.render).toHaveBeenCalledWith('evaluaciones/index', expect.objectContaining({
            buscar: 'Pérez', tipo: 'Enfermería', desde: '2026-11-01', hasta: '2026-11-20'
        }));
    });

    test('permite buscar por identificador de evaluación o admisión', async () => {
        const req = { query: { buscar: '123' }, flash: jest.fn(() => []) };
        const res = respuesta();
        await evaluacionController.listarEvaluaciones(req, res);
        const search = Evaluacion.findAll.mock.calls[0][0].where[Op.and][0][Op.or];
        expect(search).toEqual(expect.arrayContaining([
            expect.objectContaining({ id_evaluacion: 123 }),
            expect.objectContaining({ '$admision.id_admision$': 123 })
        ]));
    });

    test('el filtro médico incluye registros históricos sin etiqueta y excluye controles de enfermería', async () => {
        const req = { query: { tipo: 'Médica' }, flash: jest.fn(() => []) };
        const res = respuesta();
        await evaluacionController.listarEvaluaciones(req, res);
        const filtroTipo = Evaluacion.findAll.mock.calls[0][0].where[Op.and][0];
        expect(filtroTipo[Op.or]).toEqual(expect.arrayContaining([
            expect.objectContaining({ observaciones_medicas: expect.objectContaining({ [Op.notILike]: '%[Enfermería]%' }) }),
            expect.objectContaining({ observaciones_medicas: expect.objectContaining({ [Op.is]: null }) })
        ]));
    });

    test('descarta tipo de registro no reconocido', async () => {
        const req = { query: { tipo: 'Otro' }, flash: jest.fn(() => []) };
        const res = respuesta();
        await evaluacionController.listarEvaluaciones(req, res);
        expect(res.render).toHaveBeenCalledWith('evaluaciones/index', expect.objectContaining({ tipo: 'all' }));
        expect(Evaluacion.findAll.mock.calls[0][0].where).toEqual({});
    });
});
