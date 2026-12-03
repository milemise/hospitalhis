const TRANSICIONES_BASE = Object.freeze({
    Libre: ['En Limpieza'],
    // Una cama marcada como ocupada pero sin admisión activa queda en estado
    // inconsistente. Solo puede pasar a limpieza para reconciliarla e higienizarla.
    Ocupada: ['En Limpieza'],
    'En Limpieza': ['Libre'],
    'Fuera de Servicio': ['En Limpieza']
});

function obtenerEstadosSiguientes(estadoActual, esAdmin = false) {
    const siguientes = [...(TRANSICIONES_BASE[estadoActual] || [])];
    if (esAdmin && ['Libre', 'En Limpieza'].includes(estadoActual)) {
        siguientes.push('Fuera de Servicio');
    }
    return siguientes;
}

function esTransicionValida(estadoActual, estadoNuevo, esAdmin = false) {
    if (estadoActual === estadoNuevo) return true;
    return obtenerEstadosSiguientes(estadoActual, esAdmin).includes(estadoNuevo);
}

module.exports = { obtenerEstadosSiguientes, esTransicionValida };
