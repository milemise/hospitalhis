const express = require('express');
const router = express.Router();
const evaluacionesController = require('../controllers/evaluacionController');
const { isAuthenticated, allowRoles } = require('../middlewares/authMiddleware');

router.use(isAuthenticated);
// Admin puede consultar el registro, pero solo los profesionales agregan nuevos eventos clínicos.
router.get('/', allowRoles('admin', 'medico', 'enfermero'), evaluacionesController.listarEvaluaciones);
router.get('/nueva/:id_admision', allowRoles('medico', 'enfermero'), evaluacionesController.formularioNueva);
router.post('/nueva/:id_admision', allowRoles('medico', 'enfermero'), evaluacionesController.guardarEvaluacion);

module.exports = router;
