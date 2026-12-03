jest.mock('../models', () => {
    const model = () => ({ findAll: jest.fn() });
    return {
        Paciente: model(),
        Medico: model(),
        Especialidad: model(),
        Usuario: model(),
        Admision: model(),
        Cama: model(),
        Habitacion: model(),
        Ala: model(),
        Turno: model(),
        Evaluacion: model(),
        Alta: model()
    };
});

const models = require('../models');
const busquedaController = require('../controllers/busquedaController');

function response() {
    return {
        status: jest.fn().mockReturnThis(),
        json: jest.fn().mockReturnThis()
    };
}

describe('sugerencias de búsqueda en vivo', () => {
    beforeEach(() => jest.clearAllMocks());

    test('devuelve nombres de pacientes al escribir al menos dos caracteres', async () => {
        models.Paciente.findAll.mockResolvedValue([
            { nombre: 'Maria', apellido: 'Gomez', dni: '30111222' },
            { nombre: 'Marta', apellido: 'Lopez', dni: '28999111' }
        ]);
        const req = { query: { tipo: 'pacientes', q: 'mar' }, user: { rol: 'enfermero' } };
        const res = response();

        await busquedaController.sugerencias(req, res);

        expect(models.Paciente.findAll).toHaveBeenCalledTimes(1);
        expect(res.json).toHaveBeenCalledWith({ items: expect.arrayContaining([
            expect.objectContaining({ value: 'Maria Gomez', label: 'Maria Gomez' }),
            expect.objectContaining({ value: 'Marta Lopez', label: 'Marta Lopez' })
        ]) });
    });

    test('no consulta la base cuando el término tiene menos de dos caracteres', async () => {
        const req = { query: { tipo: 'pacientes', q: 'm' }, user: { rol: 'medico' } };
        const res = response();
        await busquedaController.sugerencias(req, res);
        expect(models.Paciente.findAll).not.toHaveBeenCalled();
        expect(res.json).toHaveBeenCalledWith({ items: [] });
    });

    test('reconoce alias de rol de enfermería y administración', async () => {
        models.Paciente.findAll.mockResolvedValue([]);
        const req = { query: { tipo: 'pacientes', q: 'ma' }, user: { rol: 'Enfermería' } };
        const res = response();
        await busquedaController.sugerencias(req, res);
        expect(res.status).not.toHaveBeenCalled();
        expect(models.Paciente.findAll).toHaveBeenCalledTimes(1);
    });

    test('limita las sugerencias de usuarios a administradores', async () => {
        const req = { query: { tipo: 'usuarios', q: 'mar' }, user: { rol: 'medico' } };
        const res = response();
        await busquedaController.sugerencias(req, res);
        expect(res.status).toHaveBeenCalledWith(403);
        expect(res.json).toHaveBeenCalledWith({ items: [] });
        expect(models.Usuario.findAll).not.toHaveBeenCalled();
    });

    test('permite buscar altas por información de pacientes y devuelve sugerencias identificables', async () => {
        models.Alta.findAll.mockResolvedValue([{
            id_alta: 12,
            diagnostico_final: 'Neumonía',
            admision: { paciente: { nombre: 'Maria', apellido: 'Sosa', dni: '30123456' } },
            medico: { nombre: 'Luis', apellido: 'Perez' }
        }]);
        const req = { query: { tipo: 'altas', q: 'mar' }, user: { rol: 'medico' } };
        const res = response();
        await busquedaController.sugerencias(req, res);
        expect(models.Alta.findAll).toHaveBeenCalledTimes(1);
        expect(res.json).toHaveBeenCalledWith({ items: [expect.objectContaining({
            value: 'Maria Sosa',
            label: 'Maria Sosa',
            detail: expect.stringContaining('DNI 30123456')
        })] });
    });

    test('rechaza contextos no declarados', async () => {
        const req = { query: { tipo: 'passwords', q: 'mar' }, user: { rol: 'admin' } };
        const res = response();
        await busquedaController.sugerencias(req, res);
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json).toHaveBeenCalledWith({ items: [] });
    });
});
