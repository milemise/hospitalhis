const express = require('express');
const router = express.Router();
const admisionesController = require('../controllers/admisionesController');
const { isAuthenticated, allowRoles } = require('../middlewares/authMiddleware');

const canView = allowRoles('admin', 'recepcion', 'medico', 'enfermero');
const canAdmit = allowRoles('admin', 'recepcion');
const canDischarge = allowRoles('medico');

router.use(isAuthenticated);
router.get('/', canView, admisionesController.listarAdmisiones);
router.get('/camas-disponibles', canAdmit, admisionesController.obtenerCamasDisponibles);
router.get('/nueva', canAdmit, admisionesController.formularioNueva);
router.post('/', canAdmit, admisionesController.guardarAdmision);
router.get('/editar/:id_admision', canAdmit, admisionesController.formularioEditar);
router.post('/actualizar/:id_admision', canAdmit, admisionesController.actualizarAdmision);
router.post('/cancelar/:id_admision', canAdmit, admisionesController.cancelarAdmision);
router.get('/dar-alta/:id_admision', canDischarge, admisionesController.darAlta);
router.get('/detalles/:id_admision', canView, admisionesController.verDetalles);

module.exports = router;
