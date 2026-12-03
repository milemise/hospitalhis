const ESTADOS_CAMA = Object.freeze(['Libre', 'Ocupada', 'En Limpieza', 'Fuera de Servicio']);
const SEXOS_HABITACION = Object.freeze(['Masculino', 'Femenino', 'Mixto']);
const GENEROS_CAMA = Object.freeze(['M', 'F', 'none']);
const ESTADOS_ADMISION_ACTIVA = Object.freeze(['activo', 'en proceso']);
const SEXOS_OCUPANTE = Object.freeze(['Masculino', 'Femenino', 'other', 'none', 'conflict']);

function token(valor) {
    return String(valor ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLocaleLowerCase('es');
}

function normalizarEstado(valor) {
    const valorToken = token(valor);
    const equivalencias = {
        all: 'all',
        todas: 'all',
        todos: 'all',
        libre: 'Libre',
        libres: 'Libre',
        disponible: 'Libre',
        disponibles: 'Libre',
        ocupada: 'Ocupada',
        ocupadas: 'Ocupada',
        ocupado: 'Ocupada',
        ocupados: 'Ocupada',
        'en limpieza': 'En Limpieza',
        limpieza: 'En Limpieza',
        'fuera de servicio': 'Fuera de Servicio'
    };
    return equivalencias[valorToken] || 'all';
}

function normalizarSexoHabitacion(valor) {
    const valorToken = token(valor);
    const equivalencias = {
        all: 'all',
        todas: 'all',
        masculino: 'Masculino',
        masculina: 'Masculino',
        femenino: 'Femenino',
        femenina: 'Femenino',
        mixto: 'Mixto',
        mixta: 'Mixto'
    };
    return equivalencias[valorToken] || 'all';
}

function normalizarGeneroCama(valor) {
    const valorToken = token(valor);
    const equivalencias = {
        all: 'all',
        todas: 'all',
        m: 'M',
        masculino: 'M',
        masculina: 'M',
        f: 'F',
        femenino: 'F',
        femenina: 'F',
        none: 'none',
        'sin reserva': 'none',
        'no reservada': 'none',
        'sin asignacion': 'none'
    };
    return equivalencias[valorToken] || 'all';
}

function normalizarSexoOcupante(valor) {
    const valorToken = token(valor);
    const equivalencias = {
        all: 'all',
        todas: 'all',
        masculino: 'Masculino',
        masculina: 'Masculino',
        femenino: 'Femenino',
        femenina: 'Femenino',
        other: 'other',
        otro: 'other',
        'no especificado': 'other',
        none: 'none',
        ninguno: 'none',
        'sin paciente activo': 'none',
        conflict: 'conflict',
        conflicto: 'conflict'
    };
    return equivalencias[valorToken] || 'all';
}

function normalizarFiltros(query = {}) {
    return {
        estado: normalizarEstado(query.estado || 'all'),
        sexoHabitacion: normalizarSexoHabitacion(query.sexo_habitacion || 'all'),
        generoCama: normalizarGeneroCama(query.genero_cama || 'all'),
        sexoOcupante: normalizarSexoOcupante(query.sexo_ocupante || 'all')
    };
}


const DEFINICIONES_FILTRO = Object.freeze([
    { criterio: 'estado', queryKey: 'estado', prop: 'estado' },
    { criterio: 'habitacion', queryKey: 'sexo_habitacion', prop: 'sexoHabitacion' },
    { criterio: 'reserva', queryKey: 'genero_cama', prop: 'generoCama' },
    { criterio: 'paciente', queryKey: 'sexo_ocupante', prop: 'sexoOcupante' }
]);

/**
 * La pantalla de camas trabaja con un criterio por vez para que seleccionar
 * otro grupo no acumule combinaciones contradictorias. La búsqueda textual
 * puede acompañar al criterio seleccionado. También sanea URLs antiguas que
 * podían traer varios filtros a la vez.
 */
function seleccionarFiltroUnico(query = {}) {
    const criterioSolicitado = token(query.criterio);
    const definicionSolicitada = DEFINICIONES_FILTRO.find((item) => item.criterio === criterioSolicitado);

    if (definicionSolicitada) {
        const filtros = normalizarFiltros({ [definicionSolicitada.queryKey]: query.valor || 'all' });
        return {
            filtros,
            criterio: definicionSolicitada.criterio,
            valor: filtros[definicionSolicitada.prop],
            filtrosLegacyMultiples: false
        };
    }

    const legacy = normalizarFiltros(query);
    const activos = DEFINICIONES_FILTRO.filter((item) => legacy[item.prop] !== 'all');
    if (activos.length === 1) {
        const definicion = activos[0];
        return {
            filtros: normalizarFiltros({ [definicion.queryKey]: legacy[definicion.prop] }),
            criterio: definicion.criterio,
            valor: legacy[definicion.prop],
            filtrosLegacyMultiples: false
        };
    }

    return {
        filtros: normalizarFiltros({}),
        criterio: '',
        valor: 'all',
        filtrosLegacyMultiples: activos.length > 1
    };
}

function coincideEstadoCama(cama, filtroEstado) {
    return filtroEstado === 'all' || normalizarEstado(cama.estado) === filtroEstado;
}

function coincideSexoHabitacion(habitacion, filtroSexo) {
    if (filtroSexo === 'all') return true;
    const sexo = normalizarSexoHabitacion(habitacion.sexo_asignado || 'Mixto');
    return sexo === filtroSexo;
}

function coincideGeneroCama(cama, filtroGenero) {
    if (filtroGenero === 'all') return true;
    const genero = cama.genero_asignado === 'M' || cama.genero_asignado === 'F'
        ? cama.genero_asignado
        : 'none';
    return genero === filtroGenero;
}

function coincideSexoOcupante(cama, filtroSexo) {
    if (filtroSexo === 'all') return true;
    const valor = token(cama.sexo_paciente_actual);
    const sexo = valor === 'conflicto'
        ? 'conflict'
        : valor === 'masculino'
            ? 'Masculino'
            : valor === 'femenino'
                ? 'Femenino'
                : valor
                    ? 'other'
                    : 'none';
    return sexo === filtroSexo;
}

function obtenerCapacidadMaxima(tipoHabitacion) {
    const tipo = token(tipoHabitacion);
    return tipo === 'compartida' ? 2 : 1;
}

/**
 * Devuelve las camas que representan la capacidad física configurada para una
 * habitación. El backup puede contener filas históricas/excedentes; se conservan
 * para consulta y limpieza, pero no deben ofrecerse para nuevas admisiones.
 * El orden por id_cama es estable y permite que todas las capas apliquen la
 * misma regla sin modificar la base de datos.
 */
function obtenerCamasDentroCapacidad(camas = [], tipoHabitacion, admisiones = []) {
    const capacidad = obtenerCapacidadMaxima(tipoHabitacion);
    const idsConAdmisionActiva = new Set((admisiones || [])
        .filter((admision) => ESTADOS_ADMISION_ACTIVA.includes(token(admision.estado_admision)))
        .map((admision) => admision.id_cama_asignada == null ? NaN : Number(admision.id_cama_asignada))
        .filter((id) => Number.isInteger(id) && id > 0));
    const prioridadEstado = (estado) => ({
        'Libre': 1,
        'En Limpieza': 2,
        'Ocupada': 3,
        'Fuera de Servicio': 4
    }[String(estado || '')] ?? 5);

    // Las camas que ya alojan pacientes activos siempre se conservan dentro de la
    // capacidad lógica, incluso si el backup contiene filas antiguas con IDs menores.
    // Después se priorizan camas limpias/libres para no bloquear una doble por una
    // cama huérfana que requiere higiene.
    return [...camas].sort((a, b) => {
        const aActiva = idsConAdmisionActiva.has(Number(a.id_cama)) ? 0 : 1;
        const bActiva = idsConAdmisionActiva.has(Number(b.id_cama)) ? 0 : 1;
        if (aActiva !== bActiva) return aActiva - bActiva;
        const estadoDiff = prioridadEstado(a.estado) - prioridadEstado(b.estado);
        if (estadoDiff) return estadoDiff;
        return Number(a.id_cama || 0) - Number(b.id_cama || 0);
    }).slice(0, capacidad);
}

function puedeAdmitirOtroPaciente(tipoHabitacion, cantidadOcupantesActuales) {
    return Number(cantidadOcupantesActuales) < obtenerCapacidadMaxima(tipoHabitacion);
}

function normalizarGeneroPaciente(valor) {
    const valorToken = token(valor);
    if (['masculino', 'm', 'hombre', 'varon', 'varón'].includes(valorToken)) return 'Masculino';
    if (['femenino', 'f', 'mujer'].includes(valorToken)) return 'Femenino';
    if (['otro', 'other'].includes(valorToken)) return 'Otro';
    return 'No especificado';
}


/**
 * Calcula la ocupación lógica de una habitación. La cantidad de pacientes se
 * obtiene de admisiones activas, nunca de contar camas marcadas como ocupadas.
 * Las filas de cama que exceden el tipo de habitación se conservan para consulta,
 * pero no se ofrecen para nuevas asignaciones.
 */
function analizarOcupacionHabitacion({ tipo, camas = [], admisiones = [] } = {}) {
    const capacidad = obtenerCapacidadMaxima(tipo);
    const camasOrdenadas = [...camas].sort((a, b) => Number(a.id_cama || 0) - Number(b.id_cama || 0));
    const camasHabilitadas = obtenerCamasDentroCapacidad(camasOrdenadas, tipo, admisiones);
    const idsHabilitados = new Set(camasHabilitadas.map((cama) => Number(cama.id_cama)));
    const admisionesActivas = admisiones.filter((admision) =>
        ESTADOS_ADMISION_ACTIVA.includes(token(admision.estado_admision))
    );
    const admisionesPorCama = new Map();
    const pacientesIds = new Set();
    const camasConInternacionIds = new Set();
    const admisionesUnicas = new Map();

    for (const admision of admisionesActivas) {
        const idAdmision = admision.id_admision ?? `${admision.id_paciente || 'sin-paciente'}:${admision.id_cama_asignada || 'sin-cama'}`;
        if (admisionesUnicas.has(String(idAdmision))) continue;
        admisionesUnicas.set(String(idAdmision), admision);

        const idCama = admision.id_cama_asignada == null ? NaN : Number(admision.id_cama_asignada);
        if (Number.isFinite(idCama) && idCama > 0) {
            camasConInternacionIds.add(idCama);
            if (!admisionesPorCama.has(idCama)) admisionesPorCama.set(idCama, []);
            admisionesPorCama.get(idCama).push(admision);
        }

        const idPaciente = admision.id_paciente ?? admision.paciente?.id_paciente;
        // La identidad provisoria (NN) también representa una persona única. No se
        // usa el código de cama/habitación como identidad, ya que puede cambiar.
        pacientesIds.add(idPaciente !== undefined && idPaciente !== null
            ? `paciente:${idPaciente}`
            : `admision:${idAdmision}`);
    }

    const camasPendientesLimpieza = camasHabilitadas.filter((cama) =>
        cama.estado === 'Ocupada' && !(admisionesPorCama.get(Number(cama.id_cama)) || []).length
    );
    const camasEnLimpieza = camasHabilitadas.filter((cama) => cama.estado === 'En Limpieza');
    const camasDisponibles = camasHabilitadas.filter((cama) =>
        cama.estado === 'Libre' && !(admisionesPorCama.get(Number(cama.id_cama)) || []).length
    );

    const cantidadPacientes = pacientesIds.size;
    const cantidadCamasOcupadas = camasConInternacionIds.size;
    // La ocupación clínica se cuenta por personas únicas, no por filas de admisión
    // ni por camas vinculadas. Un mismo paciente podría tener un registro activo
    // duplicado tras una carga histórica y no debe ocupar dos plazas en el resumen.
    // Las camas que conservan esas admisiones siguen bloqueadas individualmente y
    // no se ofrecen para otra persona hasta regularizar la asignación.
    const ocupacionEfectiva = cantidadPacientes;
    const conflictoAsignacionesDuplicadas = cantidadCamasOcupadas > cantidadPacientes;
    const capacidadRestante = Math.max(0, capacidad - ocupacionEfectiva);
    const plazasDisponibles = Math.min(capacidadRestante, camasDisponibles.length);

    return {
        capacidad,
        camasOrdenadas,
        camasHabilitadas,
        camasExcedentes: camasOrdenadas.filter((cama) => !idsHabilitados.has(Number(cama.id_cama))),
        idsCamasHabilitadas: idsHabilitados,
        admisionesActivas: [...admisionesUnicas.values()],
        admisionesPorCama,
        cantidadPacientes,
        cantidadCamasOcupadas,
        conflictoAsignacionesDuplicadas,
        ocupacionEfectiva,
        camasDisponibles,
        camasDisponiblesFisicas: camasDisponibles.length,
        plazasDisponibles,
        camasPendientesLimpieza,
        camasEnLimpieza,
        estado: ocupacionEfectiva > capacidad
            ? 'Sobre capacidad'
            : ocupacionEfectiva === capacidad
                ? 'Completa'
                : ocupacionEfectiva > 0 ? 'Parcial'
                    : plazasDisponibles > 0 ? 'Disponible' : 'Sin camas listas'
    };
}

function evaluarDisponibilidadCama({ cama, habitacion, camas = [], admisiones = [], generoPaciente } = {}) {
    if (!cama || !habitacion) return { disponible: false, motivo: 'Cama o habitación no disponible.' };
    const ocupacion = analizarOcupacionHabitacion({ tipo: habitacion.tipo, camas, admisiones });
    const idCama = Number(cama.id_cama);

    // Una cama que figura Ocupada sin internación activa debe regularizarse
    // mediante limpieza antes de admitir a otra persona en la misma habitación.
    // No se asume que esté vacía solo porque falta el vínculo en la base.
    const camasOcupadasSinAdmision = camas.filter((item) =>
        item.estado === 'Ocupada' && !(ocupacion.admisionesPorCama.get(Number(item.id_cama)) || []).length
    );
    if (camasOcupadasSinAdmision.length > 0) {
        return {
            disponible: false,
            motivo: 'La habitación tiene una cama marcada como ocupada sin internación activa. Enfermería debe regularizarla y confirmar la limpieza antes de asignar otra persona.'
        };
    }

    if (!ocupacion.idsCamasHabilitadas.has(idCama)) {
        return { disponible: false, motivo: 'La cama excede la capacidad permitida para la habitación.' };
    }
    if (cama.estado !== 'Libre') {
        return { disponible: false, motivo: 'La cama no está marcada como libre.' };
    }
    if ((ocupacion.admisionesPorCama.get(idCama) || []).length > 0) {
        return { disponible: false, motivo: 'La cama ya tiene una internación activa.' };
    }
    if (ocupacion.ocupacionEfectiva >= ocupacion.capacidad) {
        return { disponible: false, motivo: 'La habitación alcanzó su capacidad de pacientes o camas ocupadas.' };
    }
    const genero = normalizarGeneroPaciente(generoPaciente);
    const sexoHabitacion = token(habitacion.sexo_asignado || 'Mixto');
    const habitacionMixta = ['mixto', 'mixta'].includes(sexoHabitacion);
    if (!habitacionMixta && sexoHabitacion !== token(genero)) {
        return { disponible: false, motivo: 'El género no coincide con la asignación de la habitación.' };
    }
    const reservaCama = token(cama.genero_asignado || '');
    if (reservaCama === 'm' && genero !== 'Masculino') {
        return { disponible: false, motivo: 'La cama está reservada para pacientes masculinos.' };
    }
    if (reservaCama === 'f' && genero !== 'Femenino') {
        return { disponible: false, motivo: 'La cama está reservada para pacientes femeninos.' };
    }

    if (token(habitacion.tipo) === 'compartida') {
        // Una persona sin identificar puede ocupar una habitación compartida
        // vacía si la cama no tiene reserva individual. La regla de convivencia
        // por sexo se aplica cuando ya hay otra persona internada: en ese caso
        // ambos géneros deben estar verificados y coincidir. No se infiere género
        // a partir de que la identidad sea provisoria.
        if (ocupacion.admisionesActivas.length > 0) {
            if (!['Masculino', 'Femenino'].includes(genero)) {
                return { disponible: false, motivo: 'La habitación compartida ya tiene un paciente: verificá el género de la nueva persona antes de compartirla o elegí una habitación individual.' };
            }
            for (const admision of ocupacion.admisionesActivas) {
                const generoActual = normalizarGeneroPaciente(admision.paciente?.genero);
                if (!['Masculino', 'Femenino'].includes(generoActual) || generoActual !== genero) {
                    return { disponible: false, motivo: 'La habitación compartida solo puede alojar pacientes del mismo género verificado.' };
                }
            }
        }
    }

    return { disponible: true, motivo: '', ocupacion };
}

module.exports = {
    ESTADOS_CAMA,
    SEXOS_HABITACION,
    GENEROS_CAMA,
    SEXOS_OCUPANTE,
    normalizarFiltros,
    seleccionarFiltroUnico,
    coincideEstadoCama,
    coincideSexoHabitacion,
    coincideGeneroCama,
    coincideSexoOcupante,
    obtenerCapacidadMaxima,
    obtenerCamasDentroCapacidad,
    puedeAdmitirOtroPaciente,
    normalizarGeneroPaciente,
    analizarOcupacionHabitacion,
    evaluarDisponibilidadCama
};
