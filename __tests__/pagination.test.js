const { paginateArray, PAGE_SIZE } = require('../utils/pagination');

function mockRequest(query = {}) {
    return { query };
}

describe('paginación común de listados', () => {
    test('muestra 10 elementos por página y calcula el rango', () => {
        const values = Array.from({ length: 25 }, (_, index) => index + 1);
        const result = paginateArray(values, mockRequest({}), '/pacientes');

        expect(PAGE_SIZE).toBe(10);
        expect(result.items).toHaveLength(10);
        expect(result.items[0]).toBe(1);
        expect(result.items[9]).toBe(10);
        expect(result.pagination.startItem).toBe(1);
        expect(result.pagination.endItem).toBe(10);
        expect(result.pagination.totalItems).toBe(25);
        expect(result.pagination.totalPages).toBe(3);
    });

    test('un listado de 100 pacientes se divide en diez páginas de diez', () => {
        const values = Array.from({ length: 100 }, (_, index) => index + 1);
        const first = paginateArray(values, mockRequest({}), '/pacientes');
        const last = paginateArray(values, mockRequest({ page: '10' }), '/pacientes');

        expect(first.pagination.totalPages).toBe(10);
        expect(first.items).toHaveLength(10);
        expect(last.items).toHaveLength(10);
        expect(last.items[0]).toBe(91);
        expect(last.items[9]).toBe(100);
        expect(last.pagination.currentPage).toBe(10);
    });

    test('avanza a la página solicitada y preserva búsqueda y filtros', () => {
        const values = Array.from({ length: 25 }, (_, index) => index + 1);
        const result = paginateArray(
            values,
            mockRequest({ buscar: 'ana perez', filtro: 'activos', page: '2' }),
            '/pacientes'
        );

        expect(result.items).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
        expect(result.pagination.previousUrl).toContain('buscar=ana%20perez');
        expect(result.pagination.previousUrl).toContain('filtro=activos');
        expect(result.pagination.previousUrl).toContain('page=1');
        expect(result.pagination.nextUrl).toContain('page=3');
    });

    test('limita una página fuera de rango a la última página disponible', () => {
        const values = Array.from({ length: 12 }, (_, index) => index + 1);
        const result = paginateArray(values, mockRequest({ page: '99' }), '/medicos');

        expect(result.pagination.currentPage).toBe(2);
        expect(result.items).toEqual([11, 12]);
        expect(result.pagination.hasNext).toBe(false);
    });

    test('admite paginadores independientes en una misma vista', () => {
        const values = Array.from({ length: 22 }, (_, index) => index + 1);
        const result = paginateArray(
            values,
            mockRequest({ pageConsultas: '2', pageAdmisiones: '3', buscar: 'clínica' }),
            '/pacientes/historia/9',
            { pageParam: 'pageConsultas', itemLabel: 'consultas' }
        );

        expect(result.pagination.currentPage).toBe(2);
        expect(result.pagination.nextUrl).toContain('pageAdmisiones=3');
        expect(result.pagination.nextUrl).toContain('buscar=cl%C3%ADnica');
        expect(result.pagination.nextUrl).toContain('pageConsultas=3');
    });

    test('una colección vacía no genera rangos negativos', () => {
        const result = paginateArray([], mockRequest({}), '/alas');
        expect(result.items).toEqual([]);
        expect(result.pagination.startItem).toBe(0);
        expect(result.pagination.endItem).toBe(0);
        expect(result.pagination.totalPages).toBe(1);
        expect(result.pagination.hasPrevious).toBe(false);
        expect(result.pagination.hasNext).toBe(false);
    });
});
