const express = require('express');
const router = express.Router();
const turnosController = require('../controllers/turnoController');
const { isAuthenticated, allowRoles } = require('../middlewares/authMiddleware');

router.use(isAuthenticated, allowRoles('admin', 'recepcion', 'medico'));
router.get('/', turnosController.listarTurnos);
router.get('/nuevo', turnosController.formularioNueva);
router.post('/', turnosController.guardarTurno);
router.get('/editar/:id', turnosController.formularioEditar);
router.post('/actualizar/:id', turnosController.actualizarTurno);
router.post('/eliminar/:id', turnosController.eliminarTurno);

module.exports = router;
