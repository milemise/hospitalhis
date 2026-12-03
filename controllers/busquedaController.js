const { Op } = require('sequelize');
const {
    Paciente, Medico, Especialidad, Usuario, Admision, Cama,
    Habitacion, Ala, Turno, Evaluacion, Alta
} = require('../models');

const ROLES_POR_BUSQUEDA = {
    pacientes: ['admin', 'recepcion', 'medico', 'enfermero'],
    medicos: ['admin', 'recepcion'],
    usuarios: ['admin'],
    admisiones: ['admin', 'recepcion', 'medico', 'enfermero'],
    turnos: ['admin', 'recepcion', 'medico'],
    evaluaciones: ['admin', 'medico', 'enfermero'],
    camas: ['admin', 'recepcion', 'medico', 'enfermero'],
    altas: ['admin', 'medico']
};

function normalizarRol(rol) {
    const normalizado = String(rol || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (['admin', 'administrador'].includes(normalizado)) return 'admin';
    if (['medico'].includes(normalizado)) return 'medico';
    if (['enfermero', 'enfermera', 'enfermeria'].includes(normalizado)) return 'enfermero';
    if (['recepcion', 'admision'].includes(normalizado)) return 'recepcion';
    return normalizado;
}

function patronSeguro(texto) {
    return `%${String(texto).replace(/[\\%_]/g, '\\$&')}%`;
}

function opcion(valor, detalle = '') {
    const limpio = String(valor || '').trim();
    if (!limpio) return null;
    return { value: limpio, label: limpio, detail: detalle };
}

function nombreCompleto(persona) {
    return [persona?.nombre, persona?.apellido].filter(Boolean).join(' ').trim();
}

exports.sugerencias = async (req, res) => {
    const tipo = String(req.query.tipo || '').trim().toLowerCase();
    const termino = String(req.query.q || '').trim().slice(0, 80);
    const rol = normalizarRol(req.user?.rol);

    if (!Object.prototype.hasOwnProperty.call(ROLES_POR_BUSQUEDA, tipo)) {
        return res.status(400).json({ items: [] });
    }
    if (!ROLES_POR_BUSQUEDA[tipo].includes(rol)) {
        return res.status(403).json({ items: [] });
    }
    if (termino.length < 2) return res.json({ items: [] });

    const like = patronSeguro(termino);
    try {
        let items = [];
        switch (tipo) {
            case 'pacientes': {
                const registros = await Paciente.findAll({
                    where: { [Op.or]: [
                        { nombre: { [Op.iLike]: like } },
                        { apellido: { [Op.iLike]: like } },
                        { dni: { [Op.iLike]: like } }
                    ] },
                    attributes: ['id_paciente', 'nombre', 'apellido', 'dni'],
                    order: [['apellido', 'ASC'], ['nombre', 'ASC']],
                    limit: 8
                });
                items = registros.map((p) => opcion(nombreCompleto(p), `DNI ${p.dni || 'sin dato'}`)).filter(Boolean);
                break;
            }
            case 'medicos': {
                const registros = await Medico.findAll({
                    where: { [Op.or]: [
                        { nombre: { [Op.iLike]: like } },
                        { apellido: { [Op.iLike]: like } },
                        { dni: { [Op.iLike]: like } },
                        { matricula: { [Op.iLike]: like } },
                        { '$especialidad.nombre$': { [Op.iLike]: like } }
                    ] },
                    attributes: ['id_medico', 'nombre', 'apellido', 'dni', 'matricula'],
                    include: [{ model: Especialidad, as: 'especialidad', attributes: ['nombre'], required: false }],
                    order: [['apellido', 'ASC'], ['nombre', 'ASC']],
                    limit: 8,
                    subQuery: false
                });
                items = registros.map((m) => opcion(nombreCompleto(m), [m.especialidad?.nombre, m.matricula ? `Matrícula ${m.matricula}` : ''].filter(Boolean).join(' · '))).filter(Boolean);
                break;
            }
            case 'usuarios': {
                const registros = await Usuario.findAll({
                    where: { [Op.or]: [
                        { nombre_usuario: { [Op.iLike]: like } },
                        { email: { [Op.iLike]: like } },
                        { rol: { [Op.iLike]: like } }
                    ] },
                    attributes: ['id_usuario', 'nombre_usuario', 'email', 'rol'],
                    order: [['nombre_usuario', 'ASC']],
                    limit: 8
                });
                items = registros.map((u) => opcion(u.nombre_usuario, `${u.email || ''}${u.rol ? ` · ${u.rol}` : ''}`)).filter(Boolean);
                break;
            }
            case 'admisiones': {
                const condiciones = [
                        { '$paciente.nombre$': { [Op.iLike]: like } },
                        { '$paciente.apellido$': { [Op.iLike]: like } },
                        { '$paciente.dni$': { [Op.iLike]: like } },
                        { '$cama.numero$': { [Op.iLike]: like } },
                        { '$cama.habitacion.numero$': { [Op.iLike]: like } }
                    ];
                if (/^\d+$/.test(termino)) condiciones.push({ id_admision: Number(termino) });
                const registros = await Admision.findAll({
                    where: { [Op.or]: condiciones },
                    include: [
                        { model: Paciente, as: 'paciente', attributes: ['nombre', 'apellido', 'dni'], required: false },
                        { model: Cama, as: 'cama', attributes: ['numero'], required: false, include: [{ model: Habitacion, as: 'habitacion', attributes: ['numero'], required: false }] }
                    ],
                    order: [['fecha_ingreso', 'DESC']],
                    limit: 8,
                    subQuery: false
                });
                items = registros.map((a) => {
                    const p = a.paciente;
                    const label = nombreCompleto(p) || `Admisión #${a.id_admision}`;
                    const cama = a.cama ? `Cama ${a.cama.numero}${a.cama.habitacion?.numero ? ` · Hab. ${a.cama.habitacion.numero}` : ''}` : 'Sin cama asignada';
                    return opcion(label, `${p?.dni ? `DNI ${p.dni} · ` : ''}${cama} · ${a.estado_admision || ''}`);
                }).filter(Boolean);
                break;
            }
            case 'turnos': {
                const registros = await Turno.findAll({
                    where: { [Op.or]: [
                        { '$paciente.nombre$': { [Op.iLike]: like } },
                        { '$paciente.apellido$': { [Op.iLike]: like } },
                        { '$paciente.dni$': { [Op.iLike]: like } },
                        { '$medico.nombre$': { [Op.iLike]: like } },
                        { '$medico.apellido$': { [Op.iLike]: like } }
                    ] },
                    include: [
                        { model: Paciente, as: 'paciente', attributes: ['nombre', 'apellido', 'dni'], required: false },
                        { model: Medico, as: 'medico', attributes: ['nombre', 'apellido'], required: false }
                    ],
                    order: [['fecha_hora', 'ASC']],
                    limit: 8,
                    subQuery: false
                });
                const vistos = new Set();
                items = registros.map((t) => {
                    const paciente = nombreCompleto(t.paciente);
                    const medico = nombreCompleto(t.medico);
                    const coincidePaciente = `${paciente} ${t.paciente?.dni || ''}`.toLocaleLowerCase('es').includes(termino.toLocaleLowerCase('es'));
                    const value = coincidePaciente ? paciente : medico || paciente;
                    const detail = `${paciente ? `Paciente: ${paciente}` : ''}${medico ? ` · Médico: ${medico}` : ''}`;
                    const key = `${value}|${detail}`;
                    if (vistos.has(key)) return null;
                    vistos.add(key);
                    return opcion(value, detail);
                }).filter(Boolean);
                break;
            }
            case 'evaluaciones': {
                const condiciones = [
                        { diagnostico: { [Op.iLike]: like } },
                        { observaciones_medicas: { [Op.iLike]: like } },
                        { '$admision.paciente.nombre$': { [Op.iLike]: like } },
                        { '$admision.paciente.apellido$': { [Op.iLike]: like } },
                        { '$admision.paciente.dni$': { [Op.iLike]: like } },
                        { '$medico.nombre$': { [Op.iLike]: like } },
                        { '$medico.apellido$': { [Op.iLike]: like } }
                    ];
                if (/^\d+$/.test(termino)) condiciones.push({ id_evaluacion: Number(termino) });
                const registros = await Evaluacion.findAll({
                    where: { [Op.or]: condiciones },
                    include: [
                        { model: Admision, as: 'admision', required: false, include: [{ model: Paciente, as: 'paciente', attributes: ['nombre', 'apellido', 'dni'], required: false }] },
                        { model: Medico, as: 'medico', attributes: ['nombre', 'apellido'], required: false }
                    ],
                    order: [['fecha_evaluacion', 'DESC']],
                    limit: 8,
                    subQuery: false
                });
                items = registros.map((e) => {
                    const p = e.admision?.paciente;
                    return opcion(nombreCompleto(p) || `Evaluación #${e.id_evaluacion}`, [p?.dni ? `DNI ${p.dni}` : '', e.diagnostico || '', nombreCompleto(e.medico)].filter(Boolean).join(' · '));
                }).filter(Boolean);
                break;
            }
            case 'camas': {
                const [alas, habitaciones, camas] = await Promise.all([
                    Ala.findAll({ where: { nombre: { [Op.iLike]: like } }, attributes: ['nombre'], order: [['nombre', 'ASC']], limit: 4 }),
                    Habitacion.findAll({ where: { numero: { [Op.iLike]: like } }, attributes: ['numero'], include: [{ model: Ala, as: 'ala', attributes: ['nombre'], required: false }], order: [['numero', 'ASC']], limit: 4 }),
                    Cama.findAll({ where: { numero: { [Op.iLike]: like } }, attributes: ['numero'], include: [{ model: Habitacion, as: 'habitacion', attributes: ['numero'], required: false, include: [{ model: Ala, as: 'ala', attributes: ['nombre'], required: false }] }], order: [['numero', 'ASC']], limit: 4 })
                ]);
                items = [
                    ...alas.map((a) => opcion(a.nombre, 'Ala / sector')),
                    ...habitaciones.map((h) => opcion(h.numero, `Habitación${h.ala?.nombre ? ` · ${h.ala.nombre}` : ''}`)),
                    ...camas.map((c) => opcion(c.numero, `Cama${c.habitacion?.numero ? ` · Hab. ${c.habitacion.numero}` : ''}${c.habitacion?.ala?.nombre ? ` · ${c.habitacion.ala.nombre}` : ''}`))
                ].filter(Boolean);
                break;
            }
            case 'altas': {
                const condiciones = [
                    { diagnostico_final: { [Op.iLike]: like } },
                    { resumen_epicrisis: { [Op.iLike]: like } },
                    { tratamiento_indicado: { [Op.iLike]: like } },
                    { medicamentos_recetados: { [Op.iLike]: like } },
                    { observaciones_alta: { [Op.iLike]: like } },
                    { '$admision.paciente.nombre$': { [Op.iLike]: like } },
                    { '$admision.paciente.apellido$': { [Op.iLike]: like } },
                    { '$admision.paciente.dni$': { [Op.iLike]: like } },
                    { '$medico.nombre$': { [Op.iLike]: like } },
                    { '$medico.apellido$': { [Op.iLike]: like } }
                ];
                if (/^\d+$/.test(termino)) condiciones.push({ id_alta: Number(termino) }, { id_admision: Number(termino) });
                const registros = await Alta.findAll({
                    where: { [Op.or]: condiciones },
                    include: [
                        { model: Admision, as: 'admision', required: false, include: [{ model: Paciente, as: 'paciente', attributes: ['nombre', 'apellido', 'dni'], required: false }] },
                        { model: Medico, as: 'medico', attributes: ['nombre', 'apellido'], required: false }
                    ],
                    order: [['fecha_alta_real', 'DESC']],
                    limit: 8,
                    subQuery: false
                });
                items = registros.map((a) => {
                    const p = a.admision?.paciente;
                    const label = nombreCompleto(p) || `Alta #${a.id_alta}`;
                    const detail = [`Alta #${a.id_alta}`, p?.dni ? `DNI ${p.dni}` : '', a.diagnostico_final || '', nombreCompleto(a.medico)].filter(Boolean).join(' · ');
                    return opcion(label, detail);
                }).filter(Boolean);
                break;
            }
            default:
                items = [];
        }

        const unicos = [];
        const vistos = new Set();
        for (const item of items) {
            if (!item) continue;
            const key = `${item.value.toLocaleLowerCase('es')}|${item.detail.toLocaleLowerCase('es')}`;
            if (vistos.has(key)) continue;
            vistos.add(key);
            unicos.push(item);
            if (unicos.length >= 8) break;
        }
        return res.json({ items: unicos });
    } catch (error) {
        console.error(`Error en sugerencias (${tipo}):`, error.message);
        return res.status(500).json({ items: [] });
    }
};
