const express = require('express');
const router = express.Router();
const medicoController = require('../controllers/medicoController');
const { isAuthenticated, allowRoles } = require('../middlewares/authMiddleware');

router.use(isAuthenticated, allowRoles('admin', 'recepcion'));
router.get('/', medicoController.listarMedicos);
router.get('/nuevo', medicoController.formularioNuevo);
router.post('/', medicoController.guardarMedico);
router.get('/editar/:id', medicoController.formularioEditar);
router.post('/actualizar/:id', medicoController.actualizarMedico);
router.post('/eliminar/:id', medicoController.eliminarMedico);

module.exports = router;
