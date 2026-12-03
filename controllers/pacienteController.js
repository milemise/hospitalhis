const { Paciente, ObraSocial, Admision, Cama, Habitacion, Ala, Usuario, Medico, Evaluacion, Alta, Consulta, Turno } = require('../models');
const { Op } = require('sequelize');
const { paginateArray } = require('../utils/pagination');
const { getSafeReturnTo } = require('../utils/navigation');
const { esIdentidadProvisoria } = require('../services/identidadProvisoriaService');

exports.listarPacientes = async (req, res) => {
    try {
        const buscar = (req.query.buscar || '').toLowerCase().trim();
        const filtro = req.query.filtro || 'activos';

        let pacientes = await Paciente.findAll({
            include: [
                { model: ObraSocial, as: 'obraSocial' },
                {
                    model: Admision,
                    as: 'admisiones',
                    where: { estado_admision: { [Op.in]: ['Activo', 'En Proceso'] } },
                    required: false,
                    limit: 1,
                    order: [['fecha_ingreso', 'DESC']],
                    include: [{ model: Cama, as: 'cama', include: [{ model: Habitacion, as: 'habitacion' }] }]
                }
            ],
            order: [['apellido', 'ASC'], ['nombre', 'ASC']]
        });

        if (filtro === 'activos') pacientes = pacientes.filter(p => p.activo !== false);
        else if (filtro === 'inactivos') pacientes = pacientes.filter(p => p.activo === false);

        if (buscar) {
            pacientes = pacientes.filter(p => {
                const nombreCompleto = `${p.nombre || ''} ${p.apellido || ''}`.toLowerCase();
                const dni = (p.dni || '').toLowerCase();
                return nombreCompleto.includes(buscar) || dni.includes(buscar);
            });
        }

        const pagina = paginateArray(pacientes, req, '/pacientes', { itemLabel: 'pacientes' });
        res.render('pacientes/index', {
            title: 'Padrón de pacientes',
            pacientes: pagina.items, pagination: pagina.pagination, buscar, filtro,
            currentUrl: req.originalUrl || '/pacientes',
            success: req.flash('success'), error: req.flash('error')
        });
    } catch (error) {
        console.error('Error al cargar pacientes:', error);
        req.flash('error', 'Error al cargar pacientes.');
        res.redirect('/');
    }
};

exports.formularioNueva = async (req, res) => {
    try {
        const obrasSociales = await ObraSocial.findAll();
        res.render('pacientes/nuevo', { title: 'Nuevo paciente', obrasSociales, returnTo: getSafeReturnTo(req, '/pacientes'), success: req.flash('success'), error: req.flash('error') });
    } catch (error) {
        req.flash('error', 'Error al preparar el formulario.');
        res.redirect('/pacientes');
    }
};

exports.buscarPersonal = async (req, res) => {
    try {
        const termino = (req.query.termino || '').trim();
        if (!termino) return res.json({ encontrado: false });

        const partes = termino.split(/\s+/).filter(Boolean);
        
        let whereConds = [
            { email: { [Op.iLike]: `%${termino}%` } },
            { dni: { [Op.iLike]: `%${termino}%` } },
            { matricula: { [Op.iLike]: `%${termino}%` } },
            { nombre: { [Op.iLike]: `%${termino}%` } },
            { apellido: { [Op.iLike]: `%${termino}%` } }
        ];

        // Si escriben nombre y apellido separados por espacio (ej: "Juan Pérez")
        if (partes.length > 1) {
            whereConds.push({
                [Op.and]: [
                    { nombre: { [Op.iLike]: `%${partes[0]}%` } },
                    { apellido: { [Op.iLike]: `%${partes[partes.length - 1]}%` } }
                ]
            });
        }

        let medico = await Medico.findOne({
            where: { [Op.or]: whereConds }
        });

        if (medico) {
            let fechaFmt = '';
            if (medico.fecha_nacimiento) {
                fechaFmt = typeof medico.fecha_nacimiento.toISOString === 'function' 
                    ? medico.fecha_nacimiento.toISOString().split('T')[0] 
                    : String(medico.fecha_nacimiento).split('T')[0];
            }

            return res.json({ 
                encontrado: true, 
                datos: { 
                    dni: medico.dni || '',
                    nombre: medico.nombre, 
                    apellido: medico.apellido, 
                    email: medico.email || '', 
                    telefono: medico.telefono || '',
                    fecha_nacimiento: fechaFmt,
                    genero: medico.genero || '',
                    direccion: medico.direccion || ''
                } 
            });
        }

        let usuario = await Usuario.findOne({
            where: { 
                [Op.or]: [
                    { email: { [Op.iLike]: `%${termino}%` } }, 
                    { nombre_usuario: { [Op.iLike]: `%${termino}%` } }
                ] 
            }
        });

        if (usuario) {
            let partesUsr = (usuario.nombre_usuario || '').split(' ');
            return res.json({ 
                encontrado: true, 
                datos: { 
                    dni: '',
                    nombre: partesUsr[0] || '', 
                    apellido: partesUsr.slice(1).join(' ') || '', 
                    email: usuario.email, 
                    telefono: '',
                    fecha_nacimiento: '',
                    genero: '',
                    direccion: ''
                } 
            });
        }

        res.json({ encontrado: false });
    } catch (error) {
        console.error('Error en buscarPersonal:', error);
        res.status(500).json({ encontrado: false });
    }
};

exports.guardarPaciente = async (req, res) => {
    try {
        const { nombre, apellido, dni, fecha_nacimiento, genero, telefono, email, direccion, id_obra_social, numero_afiliado,
            grupo_sanguineo, alergias, medicamentos_actuales } = req.body;
        const datos = {
            nombre: String(nombre || '').trim(),
            apellido: String(apellido || '').trim(),
            dni: String(dni || '').trim(),
            fecha_nacimiento: String(fecha_nacimiento || '').trim(),
            genero: String(genero || '').trim(),
            telefono: String(telefono || '').trim() || null,
            email: String(email || '').trim().toLowerCase() || null,
            direccion: String(direccion || '').trim() || null,
            id_obra_social: id_obra_social ? Number.parseInt(id_obra_social, 10) : null,
            numero_afiliado: String(numero_afiliado || '').trim() || null,
            grupo_sanguineo: String(grupo_sanguineo || '').trim() || null,
            alergias: String(alergias || '').trim() || null,
            medicamentos_actuales: String(medicamentos_actuales || '').trim() || null
        };
        if (!datos.nombre || !datos.apellido || !datos.dni || !/^\d{4}-\d{2}-\d{2}$/.test(datos.fecha_nacimiento)) throw new Error('Nombre, apellido, DNI y fecha de nacimiento son obligatorios.');
        if (datos.nombre.length > 100 || datos.apellido.length > 100 || datos.dni.length > 20) throw new Error('Revisá la longitud de los datos ingresados.');
        if (!['Masculino', 'Femenino', 'Otro', 'No especificado'].includes(datos.genero)) throw new Error('Seleccioná un género válido.');
        const fechaNacimiento = new Date(`${datos.fecha_nacimiento}T00:00:00`);
        if (Number.isNaN(fechaNacimiento.getTime()) || fechaNacimiento.toISOString().slice(0, 10) !== datos.fecha_nacimiento || fechaNacimiento > new Date()) {
            throw new Error('La fecha de nacimiento no es válida o es futura.');
        }
        if (datos.email && (datos.email.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(datos.email))) throw new Error('Ingresá un correo electrónico válido.');
        if (datos.telefono && datos.telefono.length > 20) throw new Error('El teléfono no puede superar los 20 caracteres.');
        if (datos.direccion && datos.direccion.length > 255) throw new Error('La dirección no puede superar los 255 caracteres.');
        if (datos.numero_afiliado && datos.numero_afiliado.length > 50) throw new Error('El número de afiliado no puede superar los 50 caracteres.');
        if (datos.grupo_sanguineo && !['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].includes(datos.grupo_sanguineo)) throw new Error('El grupo sanguíneo no es válido.');
        if (datos.id_obra_social !== null && (!Number.isInteger(datos.id_obra_social) || !(await ObraSocial.findByPk(datos.id_obra_social)))) throw new Error('La obra social seleccionada no existe.');

        await Paciente.create({ ...datos, activo: true });
        req.flash('success', 'Paciente creado con éxito.');
        res.redirect(getSafeReturnTo(req, '/pacientes'));
    } catch (error) {
        const errMsg = error.name === 'SequelizeUniqueConstraintError'
            ? `Ya existe el DNI ${req.body.dni}.`
            : (error.message && !error.message.startsWith('Sequelize') ? error.message : 'Error al crear paciente.');
        req.flash('error', errMsg);
        res.redirect(`/pacientes/nuevo?return_to=${encodeURIComponent(getSafeReturnTo(req, '/pacientes'))}`);
    }
};

exports.formularioEditar = async (req, res) => {
    try {
        const paciente = await Paciente.findByPk(req.params.id_paciente, { include: [{ model: ObraSocial, as: 'obraSocial' }] });
        if (!paciente) return res.redirect('/pacientes');
        const obrasSociales = await ObraSocial.findAll();
        res.render('pacientes/editar', { title: 'Editar paciente', paciente, obrasSociales, esIdentidadProvisoria: esIdentidadProvisoria(paciente.dni), returnTo: getSafeReturnTo(req, '/pacientes'), success: req.flash('success'), error: req.flash('error') });
    } catch (error) {
        res.redirect('/pacientes');
    }
};

exports.actualizarPaciente = async (req, res) => {
    try {
        const { id_paciente } = req.params;
        const { nombre, apellido, dni, fecha_nacimiento, genero, telefono, email, direccion, id_obra_social, numero_afiliado, activo } = req.body;
        const paciente = await Paciente.findByPk(id_paciente);
        if (!paciente) throw new Error('Paciente no encontrado.');
        const datos = {
            nombre: String(nombre || '').trim(),
            apellido: String(apellido || '').trim(),
            dni: String(dni || '').trim(),
            fecha_nacimiento: String(fecha_nacimiento || '').trim(),
            genero: String(genero || '').trim(),
            telefono: String(telefono || '').trim() || null,
            email: String(email || '').trim().toLowerCase() || null,
            direccion: String(direccion || '').trim() || null,
            id_obra_social: id_obra_social ? Number.parseInt(id_obra_social, 10) : null,
            numero_afiliado: String(numero_afiliado || '').trim() || null,
            activo: activo === 'on'
        };
        if (!datos.nombre || !datos.apellido || !datos.dni || !/^\d{4}-\d{2}-\d{2}$/.test(datos.fecha_nacimiento)) throw new Error('Nombre, apellido, DNI y fecha de nacimiento son obligatorios.');
        if (!['Masculino', 'Femenino', 'Otro', 'No especificado'].includes(datos.genero)) throw new Error('Seleccioná un género válido.');
        const nacimiento = new Date(`${datos.fecha_nacimiento}T00:00:00`);
        if (Number.isNaN(nacimiento.getTime()) || nacimiento.toISOString().slice(0, 10) !== datos.fecha_nacimiento || nacimiento > new Date()) throw new Error('La fecha de nacimiento no es válida o es futura.');
        if (datos.nombre.length > 100 || datos.apellido.length > 100 || datos.dni.length > 20) throw new Error('Revisá la longitud de nombre, apellido o DNI.');
        if (datos.email && (datos.email.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(datos.email))) throw new Error('Ingresá un correo electrónico válido.');
        if (datos.telefono && datos.telefono.length > 20) throw new Error('El teléfono no puede superar los 20 caracteres.');
        if (datos.direccion && datos.direccion.length > 255) throw new Error('La dirección no puede superar los 255 caracteres.');
        if (datos.numero_afiliado && datos.numero_afiliado.length > 50) throw new Error('El número de afiliado no puede superar los 50 caracteres.');
        if (datos.id_obra_social !== null && (!Number.isInteger(datos.id_obra_social) || !(await ObraSocial.findByPk(datos.id_obra_social)))) throw new Error('La obra social seleccionada no existe.');
        if (paciente.activo && !datos.activo) {
            const [internaciones, turnosPendientes] = await Promise.all([
                Admision.count({ where: { id_paciente, estado_admision: { [Op.in]: ['Activo', 'En Proceso'] } } }),
                Turno.count({ where: { id_paciente, estado: { [Op.in]: ['pendiente', 'confirmado'] }, fecha_hora: { [Op.gte]: new Date() } } })
            ]);
            if (internaciones > 0) throw new Error('No se puede desactivar un paciente mientras tenga una internación activa.');
            if (turnosPendientes > 0) throw new Error('No se puede desactivar un paciente mientras tenga turnos futuros pendientes o confirmados. Reprogramalos o cancelalos primero.');
        }
        await paciente.update(datos);
        req.flash('success', 'Datos demográficos actualizados.');
        res.redirect(getSafeReturnTo(req, '/pacientes'));
    } catch (error) {
        const mensaje = error.name === 'SequelizeUniqueConstraintError'
            ? `Ya existe el DNI ${req.body.dni}.`
            : (error.message && !error.message.startsWith('Sequelize') ? error.message : 'Error al actualizar el paciente.');
        req.flash('error', mensaje);
        res.redirect(`/pacientes/editar/${req.params.id_paciente}?return_to=${encodeURIComponent(getSafeReturnTo(req, '/pacientes'))}`);
    }
};

exports.cancelarPaciente = async (req, res) => {
    try {
        const paciente = await Paciente.findByPk(req.params.id);
        if (!paciente) throw new Error('Paciente no encontrado.');
        const nuevoEstado = !paciente.activo;
        if (!nuevoEstado) {
            const [internaciones, turnosPendientes] = await Promise.all([
                Admision.count({ where: { id_paciente: paciente.id_paciente, estado_admision: { [Op.in]: ['Activo', 'En Proceso'] } } }),
                Turno.count({ where: { id_paciente: paciente.id_paciente, estado: { [Op.in]: ['pendiente', 'confirmado'] }, fecha_hora: { [Op.gte]: new Date() } } })
            ]);
            if (internaciones > 0) throw new Error('No se puede desactivar un paciente con una internación activa.');
            if (turnosPendientes > 0) throw new Error('No se puede desactivar un paciente con turnos futuros pendientes o confirmados. Reprogramalos o cancelalos primero.');
        }
        paciente.activo = nuevoEstado;
        await paciente.save();
        req.flash('success', nuevoEstado ? 'Paciente reactivado.' : 'Paciente desactivado.');
        res.redirect('/pacientes');
    } catch (error) {
        req.flash('error', error.message || 'No se pudo actualizar el estado del paciente.');
        res.redirect('/pacientes');
    }
};

exports.eliminarPaciente = async (req, res) => {
    try {
        const paciente = await Paciente.findByPk(req.params.id_paciente);
        if (!paciente) throw new Error('Paciente no encontrado.');
        const [internaciones, evaluaciones, turnos, consultas] = await Promise.all([
            Admision.count({ where: { id_paciente: paciente.id_paciente } }),
            Evaluacion.count({ where: { id_paciente: paciente.id_paciente } }),
            Turno.count({ where: { id_paciente: paciente.id_paciente } }),
            Consulta.count({ where: { id_paciente: paciente.id_paciente } })
        ]);
        if (internaciones + evaluaciones + turnos + consultas > 0) {
            throw new Error('El paciente tiene información clínica o administrativa asociada. Para preservar su historial, desactivalo en lugar de eliminarlo.');
        }
        await paciente.destroy();
        req.flash('success', 'Paciente eliminado.');
        res.redirect('/pacientes');
    } catch (error) {
        req.flash('error', error.message || 'No se pudo eliminar el paciente.');
        res.redirect('/pacientes');
    }
};

exports.historiaClinica = async (req, res) => {
    try {
        const paciente = await Paciente.findByPk(req.params.id, {
            include: [
                { model: ObraSocial, as: 'obraSocial' },
                {
                    model: Admision,
                    as: 'admisiones',
                    include: [
                        { model: Evaluacion, as: 'evaluaciones', include: [{ model: Medico, as: 'medico' }] },
                        { model: Alta, as: 'alta', include: [{ model: Medico, as: 'medico' }] },
                        { model: Cama, as: 'cama', include: [{ model: Habitacion, as: 'habitacion', include: [{ model: Ala, as: 'ala' }] }] }
                    ]
                }
            ]
        });

        if (!paciente) {
            req.flash('error', 'Paciente no encontrado.');
            return res.redirect('/pacientes');
        }

        if (paciente.admisiones) {
            paciente.admisiones.sort((a, b) => new Date(b.fecha_ingreso) - new Date(a.fecha_ingreso));
            for (const admision of paciente.admisiones) {
                if (admision.evaluaciones) {
                    admision.evaluaciones.sort((a, b) => new Date(b.fecha_evaluacion) - new Date(a.fecha_evaluacion));
                }
            }
        }

        const rutaHistoria = `/pacientes/historia/${req.params.id}`;
        const paginaAdmisiones = paginateArray(paciente.admisiones || [], req, rutaHistoria, {
            pageParam: 'pageAdmisiones', itemLabel: 'internaciones'
        });
        paciente.admisiones = paginaAdmisiones.items;
        const paginacionEvaluacionesPorAdmision = {};
        for (const admision of paciente.admisiones) {
            const paginaEvaluaciones = paginateArray(admision.evaluaciones || [], req, rutaHistoria, {
                pageParam: `pageEvaluaciones_${admision.id_admision}`,
                itemLabel: 'registros clínicos'
            });
            admision.evaluaciones = paginaEvaluaciones.items;
            paginacionEvaluacionesPorAdmision[admision.id_admision] = paginaEvaluaciones.pagination;
        }

        let consultas = [];
        try {
            if (Consulta) {
                consultas = await Consulta.findAll({
                    where: { id_paciente: req.params.id },
                    order: [['fecha', 'DESC']]
                });
            }
        } catch (err) {
            console.error('Aviso al buscar consultas ambulatorias:', err.message);
        }

        const paginaConsultas = paginateArray(consultas, req, rutaHistoria, {
            pageParam: 'pageConsultas', itemLabel: 'consultas y notas'
        });
        res.render('pacientes/historia', {
            paciente,
            esIdentidadProvisoria: esIdentidadProvisoria(paciente.dni),
            returnTo: getSafeReturnTo(req, '/pacientes'),
            currentUrl: req.originalUrl || rutaHistoria,
            consultas: paginaConsultas.items,
            paginationConsultas: paginaConsultas.pagination,
            paginationAdmisiones: paginaAdmisiones.pagination,
            paginacionEvaluacionesPorAdmision,
            title: `Historia Clínica - ${paciente.nombre} ${paciente.apellido}`,
            success: req.flash('success'),
            error: req.flash('error')
        });
    } catch (error) {
        console.error('ERROR CRÍTICO AL ABRIR HISTORIA CLÍNICA:', error);
        req.flash('error', 'Error al cargar la historia clínica: ' + error.message);
        res.redirect('/pacientes');
    }
};

exports.guardarConsulta = async (req, res) => {
    try {
        const { id } = req.params;
        const { tipo, motivo, observaciones, receta } = req.body;
        const paciente = await Paciente.findByPk(id);
        if (!paciente) throw new Error('Paciente no encontrado.');
        if (!paciente.activo) throw new Error('No se pueden agregar notas a un paciente desactivado.');
        const tipoLimpio = String(tipo || '').trim();
        const motivoLimpio = String(motivo || '').trim();
        const observacionesLimpias = String(observaciones || '').trim();
        if (!['Consulta Médica', 'Emisión de Receta'].includes(tipoLimpio)) throw new Error('El tipo de registro no es válido.');
        if (!motivoLimpio || !observacionesLimpias) throw new Error('El motivo y las observaciones son obligatorios.');
        if (motivoLimpio.length > 255) throw new Error('El motivo no puede superar los 255 caracteres.');
        const profesional = req.user ? (req.user.nombre_usuario || req.user.email) : 'Profesional';

        await Consulta.create({
            id_paciente: id,
            profesional,
            tipo: tipoLimpio,
            motivo: motivoLimpio,
            observaciones: observacionesLimpias,
            receta: String(receta || '').trim() || null,
            fecha: new Date()
        });

        req.flash('success', 'Registro clínico guardado con éxito.');
        res.redirect(getSafeReturnTo(req, '/pacientes/historia/' + id));
    } catch (error) {
        console.error(error);
        req.flash('error', 'Error al guardar registro: ' + error.message);
        res.redirect(getSafeReturnTo(req, '/pacientes/historia/' + req.params.id));
    }
};

exports.actualizarMedicacion = async (req, res) => {
    try {
        const { id } = req.params;
        const { grupo_sanguineo, alergias, medicamentos_actuales } = req.body;
        const paciente = await Paciente.findByPk(id);
        if (!paciente) throw new Error('Paciente no encontrado.');
        const grupo = String(grupo_sanguineo || '').trim() || null;
        const gruposValidos = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
        if (grupo && !gruposValidos.includes(grupo)) throw new Error('El grupo sanguíneo seleccionado no es válido.');
        const alergiasLimpias = String(alergias || '').trim();
        const medicamentosLimpios = String(medicamentos_actuales || '').trim();
        if (alergiasLimpias.length > 10000 || medicamentosLimpios.length > 10000) throw new Error('La información clínica supera el tamaño permitido.');
        await paciente.update({
            grupo_sanguineo: grupo,
            alergias: alergiasLimpias || null,
            medicamentos_actuales: medicamentosLimpios || null
        });
        req.flash('success', 'Información clínica actualizada.');
        res.redirect(getSafeReturnTo(req, '/pacientes/historia/' + id));
    } catch (error) {
        req.flash('error', error.message || 'Error al actualizar información clínica.');
        res.redirect(getSafeReturnTo(req, '/pacientes/historia/' + req.params.id));
    }
};