const express = require('express');
const router = express.Router();
const alaController = require('../controllers/alaController');
const { isAuthenticated, isAdmin } = require('../middlewares/authMiddleware');

router.use(isAuthenticated, isAdmin);
router.get('/', alaController.listarAlas);
router.get('/nuevo', alaController.formularioNueva);
router.post('/', alaController.guardarAla);
router.get('/editar/:id', alaController.formularioEditar);
router.post('/actualizar/:id', alaController.actualizarAla);
router.post('/eliminar/:id', alaController.eliminarAla);

module.exports = router;
