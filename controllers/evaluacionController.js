const { sequelize, Evaluacion, Admision, Paciente, Medico } = require('../models');
const { Op } = require('sequelize');
const { paginateArray } = require('../utils/pagination');
const { getSafeReturnTo, withReturnTo } = require('../utils/navigation');

const ESTADOS_ACTIVOS = ['Activo', 'En Proceso'];
const GRUPOS_SANGUINEOS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const RANGOS_VITALES = {
    temperatura: [25, 45],
    frecuencia_cardiaca: [20, 250],
    frecuencia_respiratoria: [4, 80],
    saturacion_oxigeno: [0, 100]
};

function leerNumeroVital(nombre, valor) {
    if (valor === undefined || valor === null || String(valor).trim() === '') return null;
    const numero = Number(valor);
    const rango = RANGOS_VITALES[nombre];
    if (!Number.isFinite(numero) || (rango && (numero < rango[0] || numero > rango[1]))) {
        throw new Error(`El valor de ${nombre.replaceAll('_', ' ')} no es válido.`);
    }
    return numero;
}

function textoLimpio(valor, maximo, etiqueta) {
    const texto = String(valor || '').trim();
    if (texto.length > maximo) throw new Error(`${etiqueta} no puede superar los ${maximo} caracteres.`);
    return texto;
}

exports.listarEvaluaciones = async (req, res) => {
    try {
        const buscar = String(req.query.buscar || '').trim().slice(0, 120);
        const tipoSolicitado = String(req.query.tipo || 'all').trim();
        const tipo = ['Médica', 'Enfermería'].includes(tipoSolicitado) ? tipoSolicitado : 'all';
        const desde = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.desde || '')) ? String(req.query.desde) : '';
        const hasta = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.hasta || '')) ? String(req.query.hasta) : '';
        const where = { [Op.and]: [] };

        if (tipo === 'Enfermería') {
            where[Op.and].push({ observaciones_medicas: { [Op.iLike]: '%[Enfermería]%' } });
        } else if (tipo === 'Médica') {
            // Los registros nuevos se etiquetan. Los registros previos al cambio
            // no tenían tipo explícito y se consideran evoluciones médicas, salvo
            // que contengan la etiqueta inequívoca de un control de enfermería.
            where[Op.and].push({
                [Op.or]: [
                    { observaciones_medicas: { [Op.notILike]: '%[Enfermería]%' } },
                    { observaciones_medicas: { [Op.is]: null } }
                ]
            });
        }
        if (desde || hasta) {
            const rango = {};
            if (desde) rango[Op.gte] = new Date(`${desde}T00:00:00.000Z`);
            if (hasta) {
                const limiteSuperior = new Date(`${hasta}T00:00:00.000Z`);
                limiteSuperior.setUTCDate(limiteSuperior.getUTCDate() + 1);
                rango[Op.lt] = limiteSuperior;
            }
            where[Op.and].push({ fecha_evaluacion: rango });
        }
        if (buscar) {
            const patron = `%${buscar.replace(/[\\%_]/g, '\\$&')}%`;
            const coincidencias = [
                { diagnostico: { [Op.iLike]: patron } },
                { observaciones_medicas: { [Op.iLike]: patron } },
                { '$admision.paciente.nombre$': { [Op.iLike]: patron } },
                { '$admision.paciente.apellido$': { [Op.iLike]: patron } },
                { '$admision.paciente.dni$': { [Op.iLike]: patron } },
                { '$medico.nombre$': { [Op.iLike]: patron } },
                { '$medico.apellido$': { [Op.iLike]: patron } }
            ];
            if (/^\d+$/.test(buscar)) {
                const numero = Number(buscar);
                if (Number.isSafeInteger(numero)) {
                    coincidencias.push({ id_evaluacion: numero });
                    coincidencias.push({ '$admision.id_admision$': numero });
                }
            }
            where[Op.and].push({ [Op.or]: coincidencias });
        }
        if (!where[Op.and].length) delete where[Op.and];

        const evaluaciones = await Evaluacion.findAll({
            where,
            include: [
                { model: Admision, as: 'admision', required: false, include: [{ model: Paciente, as: 'paciente', required: false }] },
                { model: Medico, as: 'medico', required: false }
            ],
            order: [['fecha_evaluacion', 'DESC']],
            subQuery: false
        });
        const pagina = paginateArray(evaluaciones, req, '/evaluaciones', { itemLabel: 'registros clínicos' });
        res.render('evaluaciones/index', {
            title: 'Registro de evaluaciones', evaluaciones: pagina.items, pagination: pagina.pagination, buscar, tipo, desde, hasta,
            currentUrl: req.originalUrl || '/evaluaciones',
            success: req.flash('success'), error: req.flash('error')
        });
    } catch (error) {
        console.error('Error al listar evaluaciones:', error.message);
        req.flash('error', 'No se pudieron cargar las evaluaciones. Revisá los filtros e intentá nuevamente.');
        res.redirect('/');
    }
};

exports.formularioNueva = async (req, res) => {
    try {
        const admision = await Admision.findByPk(req.params.id_admision, {
            include: [{ model: Paciente, as: 'paciente' }]
        });
        if (!admision || !ESTADOS_ACTIVOS.includes(admision.estado_admision)) {
            req.flash('error', 'Solo se pueden registrar evaluaciones en admisiones activas.');
            return res.redirect('/admisiones');
        }
        const rol = String(req.user?.rol || '').trim().toLowerCase();
        const esEnfermeria = ['enfermero', 'enfermera', 'enfermería', 'enfermeria'].includes(rol);
        const esMedico = ['medico', 'médico'].includes(rol);
        const [medicos, ultimaEvaluacion] = await Promise.all([
            Medico.findAll({ where: { activo: true }, order: [['apellido', 'ASC']] }),
            esEnfermeria ? Evaluacion.findOne({ where: { id_admision: admision.id_admision }, order: [['fecha_evaluacion', 'DESC']] }) : Promise.resolve(null)
        ]);
        res.render('evaluaciones/nueva', {
            title: 'Registrar evaluación', admision, medicos,
            medicoReferenciaId: ultimaEvaluacion?.id_medico || null,
            returnTo: getSafeReturnTo(req, `/admisiones/detalles/${admision.id_admision}`),
            esEnfermeria, esMedico,
            success: req.flash('success'), error: req.flash('error')
        });
    } catch (error) {
        console.error('Error al preparar evaluación:', error.message);
        req.flash('error', 'No se pudo preparar el formulario de evaluación.');
        res.redirect('/admisiones');
    }
};

exports.guardarEvaluacion = async (req, res) => {
    let t;
    try {
        t = await sequelize.transaction();
        const { id_admision } = req.params;
        const {
            id_medico, tipo_evaluacion, diagnostico, estudios_procedimientos, observaciones, plan_cuidados,
            motivo_evolucion, anamnesis, examen_fisico, tratamiento_farmacologico, pronostico, seguimiento,
            temperatura, presion_arterial, frecuencia_cardiaca, frecuencia_respiratoria, saturacion_oxigeno,
            grupo_sanguineo, alergias, medicamentos_actuales, contacto_emergencia_nombre, contacto_emergencia_telefono,
            antecedentes_personales, antecedentes_quirurgicos, antecedentes_familiares,
            nivel_dolor, registro_medicacion
        } = req.body;

        const rol = String(req.user?.rol || '').trim().toLowerCase();
        const esEnfermeria = ['enfermero', 'enfermera', 'enfermería', 'enfermeria'].includes(rol);
        const esMedico = ['medico', 'médico'].includes(rol);
        // Administración puede consultar historias, pero no crear registros clínicos.
        // El tipo lo determina el rol en servidor; no se confía en un select manipulable.
        const tipoRegistro = esEnfermeria ? 'Enfermería' : esMedico ? 'Médica' : null;
        if (!['Enfermería', 'Médica'].includes(tipoRegistro)) throw new Error('El tipo de evaluación no es válido para tu perfil.');

        const admision = await Admision.findByPk(id_admision, { transaction: t, lock: t.LOCK.UPDATE });
        if (!admision || !ESTADOS_ACTIVOS.includes(admision.estado_admision)) throw new Error('La admisión no está activa.');
        const paciente = await Paciente.findByPk(admision.id_paciente, { transaction: t, lock: t.LOCK.UPDATE });
        if (!paciente) throw new Error('No se encontró el paciente asociado a la admisión.');

        // La tabla evaluaciones exige id_medico NOT NULL y no tiene id_usuario registrante.
        // En controles de enfermería se reutiliza el último médico asociado a la internación
        // si el formulario no envía uno; la autoría real queda estampada en observaciones.
        let medicoId = Number.parseInt(id_medico, 10);
        if (esEnfermeria && (!Number.isInteger(medicoId) || medicoId <= 0)) {
            const ultimaEvaluacion = await Evaluacion.findOne({
                where: { id_admision: admision.id_admision },
                order: [['fecha_evaluacion', 'DESC']],
                transaction: t
            });
            medicoId = Number(ultimaEvaluacion?.id_medico || 0);
        }
        if (!Number.isInteger(medicoId) || medicoId <= 0) {
            throw new Error('La base actual exige asociar un médico referente. Seleccioná al médico a cargo para el primer registro de enfermería; luego se reutilizará automáticamente.');
        }
        const medico = await Medico.findByPk(medicoId, { transaction: t });
        if (!medico || medico.activo === false) throw new Error('El médico seleccionado no está activo.');

        const notas = textoLimpio(observaciones, 10000, 'Las observaciones');
        const diagnosticoLimpio = tipoRegistro === 'Médica'
            ? textoLimpio(diagnostico, 10000, 'El diagnóstico')
            : '';
        if (tipoRegistro === 'Médica' && !diagnosticoLimpio) {
            throw new Error('El diagnóstico o impresión clínica es obligatorio para una evolución médica.');
        }
        const motivoLimpio = tipoRegistro === 'Médica' ? textoLimpio(motivo_evolucion, 3000, 'El motivo de evolución') : '';
        const anamnesisLimpia = tipoRegistro === 'Médica' ? textoLimpio(anamnesis, 7000, 'La anamnesis') : '';
        const examenFisicoLimpio = tipoRegistro === 'Médica' ? textoLimpio(examen_fisico, 7000, 'El examen físico') : '';
        if (tipoRegistro === 'Médica' && (!motivoLimpio || !anamnesisLimpia || !examenFisicoLimpio)) {
            throw new Error('Para completar la evolución médica ingresá el motivo, la anamnesis y el examen físico.');
        }
        if (tipoRegistro === 'Enfermería' && !notas) throw new Error('Las observaciones del control de enfermería son obligatorias.');
        const estudiosLimpios = tipoRegistro === 'Médica'
            ? textoLimpio(estudios_procedimientos, 5000, 'Los estudios y procedimientos')
            : '';
        const tratamientoFarmacologicoLimpio = tipoRegistro === 'Médica'
            ? textoLimpio(tratamiento_farmacologico, 5000, 'El tratamiento farmacológico')
            : '';
        const pronosticoLimpio = tipoRegistro === 'Médica' ? textoLimpio(pronostico, 3000, 'El pronóstico') : '';
        const seguimientoLimpio = tipoRegistro === 'Médica' ? textoLimpio(seguimiento, 3000, 'El seguimiento') : '';
        const planLimpio = textoLimpio(plan_cuidados, 10000, 'El plan de cuidados');
        if (!planLimpio) {
            throw new Error(tipoRegistro === 'Enfermería'
                ? 'El plan de cuidados e intervenciones de enfermería es obligatorio.'
                : 'El plan terapéutico y las indicaciones son obligatorios.');
        }
        const dolorTexto = String(nivel_dolor ?? '').trim();
        let dolorValidado = null;
        if (dolorTexto) {
            if (tipoRegistro !== 'Enfermería') throw new Error('La escala de dolor se registra desde el control de enfermería.');
            dolorValidado = Number(dolorTexto);
            if (!Number.isInteger(dolorValidado) || dolorValidado < 0 || dolorValidado > 10) {
                throw new Error('La valoración del dolor debe ser un número entero entre 0 y 10.');
            }
        }
        const antecedentes = [
            ['Contacto de emergencia', [textoLimpio(contacto_emergencia_nombre, 255, 'El contacto de emergencia'), textoLimpio(contacto_emergencia_telefono, 50, 'El teléfono de contacto')].filter(Boolean).join(' - ')],
            ['Antecedentes personales', textoLimpio(antecedentes_personales, 5000, 'Los antecedentes personales')],
            ['Antecedentes quirúrgicos', textoLimpio(antecedentes_quirurgicos, 5000, 'Los antecedentes quirúrgicos')],
            ['Antecedentes familiares', textoLimpio(antecedentes_familiares, 5000, 'Los antecedentes familiares')],
            ['Valoración del dolor (escala 0–10)', dolorValidado === null ? '' : String(dolorValidado)]
        ].filter(([, value]) => value);

        const signosVitales = {};
        const temp = leerNumeroVital('temperatura', temperatura);
        const fc = leerNumeroVital('frecuencia_cardiaca', frecuencia_cardiaca);
        const fr = leerNumeroVital('frecuencia_respiratoria', frecuencia_respiratoria);
        const sat = leerNumeroVital('saturacion_oxigeno', saturacion_oxigeno);
        if (temp !== null) signosVitales.temperatura = temp;
        if (presion_arterial && String(presion_arterial).trim()) {
            const pa = String(presion_arterial).trim();
            const coincidenciaPA = pa.match(/^(\d{2,3})\s*\/\s*(\d{2,3})$/);
            if (!coincidenciaPA) throw new Error('La presión arterial debe tener el formato 120/80.');
            const sistolica = Number(coincidenciaPA[1]);
            const diastolica = Number(coincidenciaPA[2]);
            if (sistolica < 40 || sistolica > 300 || diastolica < 20 || diastolica > 200 || sistolica <= diastolica) {
                throw new Error('La presión arterial está fuera de un rango de carga válido. Verificá el valor ingresado.');
            }
            signosVitales.presion_arterial = `${sistolica}/${diastolica}`;
        }
        if (fc !== null) signosVitales.frecuencia_cardiaca = fc;
        if (fr !== null) signosVitales.frecuencia_respiratoria = fr;
        if (sat !== null) signosVitales.saturacion_oxigeno = sat;
        if (tipoRegistro === 'Enfermería' && Object.keys(signosVitales).length === 0) {
            throw new Error('El control de enfermería debe registrar al menos un signo vital (temperatura, presión, frecuencia cardíaca, frecuencia respiratoria o saturación).');
        }

        const registroMedicacionLimpio = tipoRegistro === 'Enfermería'
            ? textoLimpio(registro_medicacion, 5000, 'El registro de medicación')
            : '';
        const usuarioRegistrante = textoLimpio(req.user?.nombre_usuario || req.user?.email || 'Usuario del sistema', 100, 'El usuario registrante');
        const rolRegistrante = esEnfermeria ? 'Enfermería' : 'Médico';
        const observacionesEstructuradas = [
            `[${tipoRegistro}] [Registrado por: ${usuarioRegistrante} (${rolRegistrante})]`,
            ...antecedentes.map(([etiqueta, valor]) => `${etiqueta}: ${valor}`),
            ...(motivoLimpio ? [`Motivo de evolución: ${motivoLimpio}`] : []),
            ...(anamnesisLimpia ? [`Anamnesis / enfermedad actual: ${anamnesisLimpia}`] : []),
            ...(examenFisicoLimpio ? [`Examen físico: ${examenFisicoLimpio}`] : []),
            ...(estudiosLimpios ? [`Estudios complementarios y procedimientos: ${estudiosLimpios}`] : []),
            ...(pronosticoLimpio ? [`Pronóstico: ${pronosticoLimpio}`] : []),
            ...(seguimientoLimpio ? [`Seguimiento y próxima reevaluación: ${seguimientoLimpio}`] : []),
            ...(registroMedicacionLimpio ? [`Registro de medicación administrada u omitida: ${registroMedicacionLimpio}`] : []),
            ...(notas ? [`Observaciones adicionales: ${notas}`] : [])
        ].join('\n');
        const planAlmacenado = tipoRegistro === 'Médica'
            ? [
                `Plan terapéutico e indicaciones: ${planLimpio}`,
                ...(tratamientoFarmacologicoLimpio ? [`Tratamiento farmacológico indicado: ${tratamientoFarmacologicoLimpio}`] : [])
            ].join('\n')
            : planLimpio;

        const grupo = String(grupo_sanguineo || '').trim();
        if (grupo && !GRUPOS_SANGUINEOS.includes(grupo)) throw new Error('El grupo sanguíneo seleccionado no es válido.');
        const alergiasLimpias = alergias === undefined
            ? paciente.alergias
            : textoLimpio(alergias, 10000, 'Las alergias') || null;
        const medicamentosLimpios = medicamentos_actuales === undefined
            ? paciente.medicamentos_actuales
            : textoLimpio(medicamentos_actuales, 10000, 'La medicación habitual') || null;

        await Evaluacion.create({
            id_admision: admision.id_admision,
            id_paciente: admision.id_paciente,
            id_medico: medicoId,
            diagnostico: diagnosticoLimpio || null,
            observaciones_medicas: observacionesEstructuradas,
            signos_vitales: Object.keys(signosVitales).length ? signosVitales : null,
            plan_cuidados: planAlmacenado || null,
            fecha_evaluacion: new Date()
        }, { transaction: t });

        await paciente.update({
            // Un select vacío no debe borrar un grupo sanguíneo que ya estaba registrado.
            grupo_sanguineo: grupo || paciente.grupo_sanguineo || null,
            alergias: alergiasLimpias,
            medicamentos_actuales: medicamentosLimpios
        }, { transaction: t });

        await t.commit();
        req.flash('success', tipoRegistro === 'Enfermería'
            ? 'Control de enfermería guardado con signos vitales, valoración y plan de cuidados.'
            : 'Evolución médica guardada con anamnesis, examen físico, diagnóstico y plan terapéutico.');
        res.redirect(getSafeReturnTo(req, `/admisiones/detalles/${id_admision}`));
    } catch (error) {
        if (t && !t.finished) await t.rollback();
        console.error('Error al registrar evaluación:', error.message);
        req.flash('error', error.message || 'No se pudo registrar la evaluación.');
        const destino = withReturnTo(`/evaluaciones/nueva/${req.params.id_admision}`, getSafeReturnTo(req, `/admisiones/detalles/${req.params.id_admision}`));
        res.redirect(destino);
    }
};
