const { AsignacionCama } = require('../models');

async function cerrarAsignacionActual(admision, transaction, fechaLiberacion = new Date()) {
    const actual = await AsignacionCama.findOne({
        where: { id_admision: admision.id_admision, es_actual: true },
        order: [['fecha_asignacion', 'DESC']],
        transaction,
        lock: transaction.LOCK.UPDATE
    });

    if (actual) {
        await actual.update({ es_actual: false, fecha_liberacion: fechaLiberacion }, { transaction });
        return actual;
    }

    // El backup original no trae filas en asignacion_cama. Para internaciones
    // antiguas, se reconstruye un tramo histórico usando fecha_ingreso como
    // referencia disponible, sin tocar la información existente.
    if (admision.id_cama_asignada) {
        return AsignacionCama.create({
            id_admision: admision.id_admision,
            id_cama: admision.id_cama_asignada,
            fecha_asignacion: admision.fecha_ingreso || fechaLiberacion,
            fecha_liberacion: fechaLiberacion,
            es_actual: false
        }, { transaction });
    }
    return null;
}

async function registrarAsignacionInicial(admision, camaId, transaction) {
    return AsignacionCama.create({
        id_admision: admision.id_admision,
        id_cama: camaId,
        fecha_asignacion: admision.fecha_ingreso || new Date(),
        fecha_liberacion: null,
        es_actual: true
    }, { transaction });
}

async function cambiarAsignacion(admision, nuevaCamaId, transaction) {
    const ahora = new Date();
    await cerrarAsignacionActual(admision, transaction, ahora);
    return registrarAsignacionInicial({ ...admision.get({ plain: true }), fecha_ingreso: ahora }, nuevaCamaId, transaction);
}

module.exports = { cerrarAsignacionActual, registrarAsignacionInicial, cambiarAsignacion };
