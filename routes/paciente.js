const express = require('express');
const router = express.Router();
const pacienteController = require('../controllers/pacienteController');
const { isAuthenticated, allowRoles, isAdmin } = require('../middlewares/authMiddleware');

router.use(isAuthenticated);
router.get('/', allowRoles('admin', 'recepcion', 'medico', 'enfermero'), pacienteController.listarPacientes);
router.get('/buscar-personal', allowRoles('admin', 'recepcion'), pacienteController.buscarPersonal);
router.get('/nuevo', allowRoles('admin', 'recepcion'), pacienteController.formularioNueva);
router.post('/', allowRoles('admin', 'recepcion'), pacienteController.guardarPaciente);
router.get('/editar/:id_paciente', allowRoles('admin', 'recepcion'), pacienteController.formularioEditar);
router.post('/actualizar/:id_paciente', allowRoles('admin', 'recepcion'), pacienteController.actualizarPaciente);
router.post('/eliminar/:id_paciente', isAdmin, pacienteController.eliminarPaciente);
router.post('/cancelar/:id', allowRoles('admin', 'recepcion'), pacienteController.cancelarPaciente);
router.get('/historia/:id', allowRoles('admin', 'medico', 'enfermero'), pacienteController.historiaClinica);
router.post('/historia/:id/consulta', allowRoles('medico'), pacienteController.guardarConsulta);
router.post('/historia/:id/medicacion', allowRoles('medico'), pacienteController.actualizarMedicacion);

module.exports = router;
