const express = require('express');
const router = express.Router();
const habitacionController = require('../controllers/habitacionController');
const { isAuthenticated, isAdmin } = require('../middlewares/authMiddleware');

router.use(isAuthenticated, isAdmin);
router.get('/', habitacionController.listarHabitaciones);
router.get('/nuevo', habitacionController.formularioNueva);
router.post('/', habitacionController.guardarHabitacion);
router.get('/editar/:id', habitacionController.formularioEditar);
router.post('/actualizar/:id', habitacionController.actualizarHabitacion);
router.post('/eliminar/:id', habitacionController.eliminarHabitacion);

module.exports = router;
