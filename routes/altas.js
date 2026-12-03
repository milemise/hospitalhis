const express = require('express');
const router = express.Router();
const altaController = require('../controllers/altaController');
const { isAuthenticated, allowRoles } = require('../middlewares/authMiddleware');

router.use(isAuthenticated);
// Administración puede consultar el historial de altas, pero la autorización/registro del alta es médica.
router.get('/', allowRoles('admin', 'medico'), altaController.listarAltas);
router.get('/nueva/:id_admision', allowRoles('medico'), altaController.formularioNueva);
router.post('/nueva/:id_admision', allowRoles('medico'), altaController.guardarAlta);

module.exports = router;
