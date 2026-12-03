const {
    normalizarFiltros,
    seleccionarFiltroUnico,
    coincideEstadoCama,
    coincideSexoHabitacion,
    coincideGeneroCama,
    coincideSexoOcupante,
    obtenerCapacidadMaxima,
    obtenerCamasDentroCapacidad,
    puedeAdmitirOtroPaciente,
    analizarOcupacionHabitacion,
    evaluarDisponibilidadCama
} = require('../services/camasFilterService');

describe('filtros de Gestión de camas', () => {
    test('cada botón selecciona un único criterio y limpia los filtros de otros grupos', () => {
        const seleccion = seleccionarFiltroUnico({ criterio: 'paciente', valor: 'Femenino', estado: 'Libre' });
        expect(seleccion.criterio).toBe('paciente');
        expect(seleccion.valor).toBe('Femenino');
        expect(seleccion.filtros).toEqual({ estado: 'all', sexoHabitacion: 'all', generoCama: 'all', sexoOcupante: 'Femenino' });
    });

    test('limpia combinaciones incompatibles antiguas en lugar de mantener filtros cruzados', () => {
        const seleccion = seleccionarFiltroUnico({ estado: 'Libre', sexo_ocupante: 'Femenino' });
        expect(seleccion.filtrosLegacyMultiples).toBe(true);
        expect(seleccion.criterio).toBe('');
        expect(seleccion.filtros).toEqual({ estado: 'all', sexoHabitacion: 'all', generoCama: 'all', sexoOcupante: 'all' });
    });

    test('mantiene una URL antigua con un único criterio', () => {
        const seleccion = seleccionarFiltroUnico({ genero_cama: 'F' });
        expect(seleccion.criterio).toBe('reserva');
        expect(seleccion.valor).toBe('F');
    });
    test('normaliza todos los filtros válidos y descarta parámetros desconocidos', () => {
        expect(normalizarFiltros({
            estado: 'En Limpieza',
            sexo_habitacion: 'Femenino',
            genero_cama: 'F',
            sexo_ocupante: 'Masculino'
        })).toEqual({
            estado: 'En Limpieza',
            sexoHabitacion: 'Femenino',
            generoCama: 'F',
            sexoOcupante: 'Masculino'
        });
        expect(normalizarFiltros({ estado: 'no-valido', sexo_habitacion: 'M', genero_cama: 'x', sexo_ocupante: 'X' })).toEqual({
            estado: 'all', sexoHabitacion: 'all', generoCama: 'all', sexoOcupante: 'all'
        });
    });

    test('filtra por estado de cama', () => {
        expect(coincideEstadoCama({ estado: 'Libre' }, 'Libre')).toBe(true);
        expect(coincideEstadoCama({ estado: 'Ocupada' }, 'Libre')).toBe(false);
        expect(coincideEstadoCama({ estado: 'Ocupada' }, 'all')).toBe(true);
        expect(normalizarFiltros({ estado: 'en limpieza' }).estado).toBe('En Limpieza');
        expect(normalizarFiltros({ estado: 'disponibles' }).estado).toBe('Libre');
    });

    test('filtra por configuración de habitación sin confundir Mixto con Masculino o Femenino', () => {
        expect(coincideSexoHabitacion({ sexo_asignado: 'Mixto' }, 'Mixto')).toBe(true);
        expect(coincideSexoHabitacion({ sexo_asignado: 'Mixto' }, 'Masculino')).toBe(false);
        expect(coincideSexoHabitacion({ sexo_asignado: 'Femenino' }, 'Femenino')).toBe(true);
        expect(coincideSexoHabitacion({}, 'Mixto')).toBe(true);
        expect(normalizarFiltros({ sexo_habitacion: 'Femenina' }).sexoHabitacion).toBe('Femenino');
        expect(normalizarFiltros({ sexo_habitacion: 'MASCULINA' }).sexoHabitacion).toBe('Masculino');
    });

    test('filtra camas por reserva masculina, femenina y sin reserva', () => {
        expect(coincideGeneroCama({ genero_asignado: 'M' }, 'M')).toBe(true);
        expect(coincideGeneroCama({ genero_asignado: 'F' }, 'M')).toBe(false);
        expect(coincideGeneroCama({ genero_asignado: null }, 'none')).toBe(true);
        expect(normalizarFiltros({ genero_cama: 'masculino' }).generoCama).toBe('M');
        expect(normalizarFiltros({ genero_cama: 'femenina' }).generoCama).toBe('F');
        expect(normalizarFiltros({ genero_cama: 'sin reserva' }).generoCama).toBe('none');
    });

    test('filtra por el sexo del paciente vinculado a una internación activa', () => {
        expect(coincideSexoOcupante({ sexo_paciente_actual: 'Masculino' }, 'Masculino')).toBe(true);
        expect(coincideSexoOcupante({ sexo_paciente_actual: 'Femenino' }, 'Masculino')).toBe(false);
        expect(coincideSexoOcupante({ sexo_paciente_actual: null }, 'none')).toBe(true);
        expect(coincideSexoOcupante({ sexo_paciente_actual: 'No especificado' }, 'other')).toBe(true);
        expect(coincideSexoOcupante({ sexo_paciente_actual: 'Conflicto' }, 'conflict')).toBe(true);
        expect(coincideSexoOcupante({ sexo_paciente_actual: 'Masculino' }, 'all')).toBe(true);
    });

    test('combina criterios independientes para una cama', () => {
        const cama = { estado: 'Libre', genero_asignado: 'F', sexo_paciente_actual: null };
        const habitacion = { sexo_asignado: 'Femenino' };
        expect(
            coincideEstadoCama(cama, 'Libre') &&
            coincideGeneroCama(cama, 'F') &&
            coincideSexoOcupante(cama, 'none') &&
            coincideSexoHabitacion(habitacion, 'Femenino')
        ).toBe(true);
    });
});

describe('capacidad de habitaciones', () => {
    test('una habitación compartida admite hasta dos pacientes y una individual uno', () => {
        expect(obtenerCapacidadMaxima('Compartida')).toBe(2);
        expect(obtenerCapacidadMaxima('Individual')).toBe(1);
    });

    test('el límite se aplica sobre pacientes internados, no sobre filas cama heredadas', () => {
        expect(puedeAdmitirOtroPaciente('Individual', 0)).toBe(true);
        expect(puedeAdmitirOtroPaciente('Individual', 1)).toBe(false);
        expect(puedeAdmitirOtroPaciente('Compartida', 1)).toBe(true);
        expect(puedeAdmitirOtroPaciente('Compartida', 2)).toBe(false);
    });
});


describe('ocupación real y capacidad de habitaciones', () => {
    const admisionPaciente = (id, cama, paciente, genero = 'Masculino') => ({
        id_admision: id,
        id_cama_asignada: cama,
        id_paciente: paciente,
        estado_admision: 'En Proceso',
        paciente: { id_paciente: paciente, genero }
    });

    test('una habitación compartida con un paciente y una cama libre queda parcialmente ocupada', () => {
        const camas = [
            { id_cama: 1, estado: 'Ocupada', genero_asignado: 'M' },
            { id_cama: 2, estado: 'Libre', genero_asignado: 'M' }
        ];
        const admisiones = [admisionPaciente(10, 1, 20)];
        const ocupacion = analizarOcupacionHabitacion({ tipo: 'Compartida', camas, admisiones });
        expect(ocupacion.cantidadPacientes).toBe(1);
        expect(ocupacion.ocupacionEfectiva).toBe(1);
        expect(ocupacion.plazasDisponibles).toBe(1);
        expect(ocupacion.estado).toBe('Parcial');
        expect(evaluarDisponibilidadCama({
            cama: camas[1],
            habitacion: { tipo: 'Compartida', sexo_asignado: 'Mixto' },
            camas,
            admisiones,
            generoPaciente: 'Masculino'
        }).disponible).toBe(true);
    });

    test('una segunda cama en limpieza no se cuenta como paciente ni como plaza utilizable', () => {
        const camas = [
            { id_cama: 1, estado: 'Ocupada' },
            { id_cama: 2, estado: 'En Limpieza' }
        ];
        const ocupacion = analizarOcupacionHabitacion({
            tipo: 'Compartida', camas,
            admisiones: [admisionPaciente(11, 1, 21)]
        });
        expect(ocupacion.cantidadPacientes).toBe(1);
        expect(ocupacion.plazasDisponibles).toBe(0);
        expect(ocupacion.estado).toBe('Parcial');
    });

    test('un mismo paciente duplicado en admisiones activas no ocupa dos plazas, pero sus camas siguen bloqueadas', () => {
        const camas = [
            { id_cama: 1, estado: 'Ocupada' },
            { id_cama: 2, estado: 'Ocupada' }
        ];
        const admisiones = [admisionPaciente(12, 1, 22), admisionPaciente(13, 2, 22)];
        const ocupacion = analizarOcupacionHabitacion({ tipo: 'Compartida', camas, admisiones });
        expect(ocupacion.cantidadPacientes).toBe(1);
        expect(ocupacion.ocupacionEfectiva).toBe(1);
        expect(ocupacion.conflictoAsignacionesDuplicadas).toBe(true);
        expect(ocupacion.plazasDisponibles).toBe(0);
        expect(ocupacion.estado).toBe('Parcial');
    });

    test('una habitación individual no ofrece plazas cuando ya tiene un paciente', () => {
        const camas = [
            { id_cama: 1, estado: 'Ocupada' },
            { id_cama: 2, estado: 'Libre' }
        ];
        const admisiones = [admisionPaciente(14, 1, 23)];
        const ocupacion = analizarOcupacionHabitacion({ tipo: 'Individual', camas, admisiones });
        expect(ocupacion.capacidad).toBe(1);
        expect(ocupacion.cantidadPacientes).toBe(1);
        expect(ocupacion.plazasDisponibles).toBe(0);
        expect(ocupacion.estado).toBe('Completa');
        expect(obtenerCamasDentroCapacidad(camas, 'Individual', admisiones).map(cama => cama.id_cama)).toEqual([1]);
    });


    test('una emergencia con género no especificado puede ocupar una compartida vacía y mixta sin reserva', () => {
        const camas = [
            { id_cama: 31, estado: 'Libre', genero_asignado: null },
            { id_cama: 32, estado: 'Libre', genero_asignado: null }
        ];
        const resultado = evaluarDisponibilidadCama({
            cama: camas[0],
            habitacion: { tipo: 'Compartida', sexo_asignado: 'Mixto' },
            camas,
            admisiones: [],
            generoPaciente: 'No especificado'
        });
        expect(resultado.disponible).toBe(true);
    });

    test('no permite compartir con otra persona si el género del paciente de emergencia no está verificado', () => {
        const camas = [
            { id_cama: 41, estado: 'Ocupada', genero_asignado: null },
            { id_cama: 42, estado: 'Libre', genero_asignado: null }
        ];
        const admisiones = [{
            id_admision: 99,
            id_paciente: 77,
            id_cama_asignada: 41,
            estado_admision: 'Activo',
            paciente: { id_paciente: 77, genero: 'Masculino' }
        }];
        const resultado = evaluarDisponibilidadCama({
            cama: camas[1],
            habitacion: { tipo: 'Compartida', sexo_asignado: 'Mixto' },
            camas,
            admisiones,
            generoPaciente: 'No especificado'
        });
        expect(resultado.disponible).toBe(false);
        expect(resultado.motivo).toMatch(/verificá el género/i);
    });

    test('un paciente de sexo verificado puede compartir solo con otra persona del mismo sexo', () => {
        const camas = [
            { id_cama: 51, estado: 'Ocupada', genero_asignado: null },
            { id_cama: 52, estado: 'Libre', genero_asignado: null }
        ];
        const admisiones = [{
            id_admision: 100,
            id_paciente: 78,
            id_cama_asignada: 51,
            estado_admision: 'En Proceso',
            paciente: { id_paciente: 78, genero: 'Femenino' }
        }];
        const mismaCompatibilidad = evaluarDisponibilidadCama({
            cama: camas[1], habitacion: { tipo: 'Compartida', sexo_asignado: 'Mixto' },
            camas, admisiones, generoPaciente: 'Femenino'
        });
        const distintoGenero = evaluarDisponibilidadCama({
            cama: camas[1], habitacion: { tipo: 'Compartida', sexo_asignado: 'Mixto' },
            camas, admisiones, generoPaciente: 'Masculino'
        });
        expect(mismaCompatibilidad.disponible).toBe(true);
        expect(distintoGenero.disponible).toBe(false);
    });

    test('la cama huérfana marcada ocupada no suma otro paciente y una cama libre de la doble sigue disponible', () => {
        const camas = [
            { id_cama: 1, estado: 'Ocupada' },
            { id_cama: 2, estado: 'Ocupada' },
            { id_cama: 3, estado: 'Libre' }
        ];
        const admisiones = [admisionPaciente(15, 1, 24)];
        const ocupacion = analizarOcupacionHabitacion({ tipo: 'Compartida', camas, admisiones });
        expect(ocupacion.cantidadPacientes).toBe(1);
        expect(ocupacion.plazasDisponibles).toBe(1);
        expect(ocupacion.camasPendientesLimpieza).toHaveLength(0); // la cama extra no se habilita como capacidad física
        expect(ocupacion.camasHabilitadas.map(cama => cama.id_cama)).toEqual([1, 3]);
    });
});
