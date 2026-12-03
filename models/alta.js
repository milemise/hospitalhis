const { Model, DataTypes } = require('sequelize');
const sequelize = require('./sequelize');

class Alta extends Model {}

Alta.init({
    id_alta: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    id_admision: { type: DataTypes.INTEGER, allowNull: false },
    id_medico: { type: DataTypes.INTEGER, allowNull: false },
    tipo_alta: { type: DataTypes.STRING, allowNull: true },
    resumen_epicrisis: { type: DataTypes.TEXT, allowNull: true },
    diagnostico_final: { type: DataTypes.TEXT, allowNull: true },
    tratamiento_indicado: { type: DataTypes.TEXT, allowNull: true },
    medicamentos_recetados: { type: DataTypes.TEXT, allowNull: true },
    fecha_control_sugerido: { type: DataTypes.DATEONLY, allowNull: true },
    observaciones_alta: { type: DataTypes.TEXT, allowNull: true },
    fecha_alta_real: { type: DataTypes.DATE, allowNull: true },
    fecha_alta: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, {
    sequelize,
    modelName: 'Alta',
    tableName: 'altas',
    timestamps: false
});

module.exports = Alta;
