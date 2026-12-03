jest.mock('../models', () => ({
    Alta: { findAll: jest.fn() },
    Admision: {},
    Paciente: {},
    Medico: {},
    Cama: {},
    sequelize: {}
}));

const { Alta } = require('../models');
const altaController = require('../controllers/altaController');

function response() {
    return { render: jest.fn(), redirect: jest.fn() };
}

describe('buscador del historial de altas', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        Alta.findAll.mockResolvedValue([
            {
                id_alta: 1, id_admision: 10, tipo_alta: 'Alta Médica', diagnostico_final: 'Neumonía',
                resumen_epicrisis: '', tratamiento_indicado: '', medicamentos_recetados: '', observaciones_alta: '',
                fecha_alta_real: new Date('2026-11-20T10:00:00Z'),
                admision: { paciente: { nombre: 'Maria', apellido: 'Sosa', dni: '30123456' } },
                medico: { nombre: 'Luis', apellido: 'Perez' }
            },
            {
                id_alta: 2, id_admision: 11, tipo_alta: 'Alta Médica', diagnostico_final: 'Fractura',
                resumen_epicrisis: '', tratamiento_indicado: '', medicamentos_recetados: '', observaciones_alta: '',
                fecha_alta_real: new Date('2026-11-19T10:00:00Z'),
                admision: { paciente: { nombre: 'Juan', apellido: 'Diaz', dni: '28999111' } },
                medico: { nombre: 'Ana', apellido: 'Lopez' }
            }
        ]);
    });

    test('filtra el historial por nombre de paciente sin distinguir mayúsculas ni acentos', async () => {
        const req = { query: { buscar: 'maría' }, flash: jest.fn(() => []) };
        const res = response();
        await altaController.listarAltas(req, res);
        const rendered = res.render.mock.calls[0][1];
        expect(rendered.buscar).toBe('maría');
        expect(rendered.pagination.totalItems).toBe(1);
        expect(rendered.altas[0].id_alta).toBe(1);
    });

    test('permite buscar por DNI, diagnóstico y profesional', async () => {
        for (const buscar of ['30123456', 'neumonia', 'luis perez']) {
            const req = { query: { buscar }, flash: jest.fn(() => []) };
            const res = response();
            await altaController.listarAltas(req, res);
            expect(res.render.mock.calls[0][1].pagination.totalItems).toBe(1);
        }
    });
});
