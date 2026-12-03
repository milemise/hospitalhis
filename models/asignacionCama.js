const { DataTypes } = require('sequelize');
const sequelize = require('./sequelize');

const AsignacionCama = sequelize.define('AsignacionCama', {
  id_asignacion_cama: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
  id_admision: { type: DataTypes.INTEGER, allowNull: false },
  id_cama: { type: DataTypes.INTEGER, allowNull: false },
  fecha_asignacion: { type: DataTypes.DATE, allowNull: false },
  fecha_liberacion: { type: DataTypes.DATE, allowNull: true },
  es_actual: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true }
}, {
  tableName: 'asignacion_cama',
  timestamps: false
});

module.exports = AsignacionCama;
