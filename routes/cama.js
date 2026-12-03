const express = require('express');
const router = express.Router();
const camaController = require('../controllers/camaController');
const { isAuthenticated, allowRoles, isAdmin } = require('../middlewares/authMiddleware');

router.use(isAuthenticated);
router.get('/', allowRoles('admin', 'recepcion', 'medico', 'enfermero'), camaController.listarCamas);
router.get('/estado/:id', allowRoles('admin', 'enfermero'), camaController.formularioEstadoCama);
router.get('/nueva', isAdmin, camaController.formularioNueva);
router.post('/', isAdmin, camaController.guardarCama);
router.post('/habitacion', isAdmin, camaController.guardarHabitacion);
router.post('/ala', isAdmin, camaController.guardarAla);
router.post('/ala/actualizar/:id_ala', isAdmin, camaController.actualizarAla);
router.get('/editar/:id_cama', isAdmin, camaController.formularioEditar);
router.post('/actualizar/:id_cama', isAdmin, camaController.actualizarCama);
router.post('/eliminar/:id_cama', isAdmin, camaController.eliminarCama);
router.post('/actualizar-estado/:id', allowRoles('admin', 'enfermero'), camaController.actualizarEstadoCama);

module.exports = router;
