const { obtenerEstadosSiguientes, esTransicionValida } = require('../services/estadoCamaService');

describe('transiciones de estado de camas', () => {
    test('una cama libre debe pasar por limpieza antes de ser habilitada nuevamente', () => {
        expect(obtenerEstadosSiguientes('Libre', false)).toEqual(['En Limpieza']);
        expect(esTransicionValida('Libre', 'En Limpieza', false)).toBe(true);
        expect(esTransicionValida('Libre', 'Ocupada', false)).toBe(false);
    });

    test('una cama en limpieza puede habilitarse cuando termina la higienización', () => {
        expect(obtenerEstadosSiguientes('En Limpieza', false)).toEqual(['Libre']);
        expect(esTransicionValida('En Limpieza', 'Libre', false)).toBe(true);
    });

    test('una cama fuera de servicio solo puede volver a limpieza', () => {
        expect(obtenerEstadosSiguientes('Fuera de Servicio', true)).toEqual(['En Limpieza']);
        expect(esTransicionValida('Fuera de Servicio', 'Libre', true)).toBe(false);
    });

    test('solo administración puede retirar camas del servicio', () => {
        expect(obtenerEstadosSiguientes('Libre', false)).not.toContain('Fuera de Servicio');
        expect(obtenerEstadosSiguientes('Libre', true)).toContain('Fuera de Servicio');
    });

    test('una cama ocupada sin internación activa puede regularizarse enviándola a limpieza', () => {
        expect(obtenerEstadosSiguientes('Ocupada', true)).toEqual(['En Limpieza']);
        expect(esTransicionValida('Ocupada', 'En Limpieza', true)).toBe(true);
        expect(esTransicionValida('Ocupada', 'Libre', true)).toBe(false);
    });
});
