const { Model, DataTypes } = require('sequelize');
const sequelize = require('./sequelize');

class Medico extends Model {}

Medico.init({
    id_medico: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    dni: { type: DataTypes.STRING(50), allowNull: true, unique: true },
    nombre: { type: DataTypes.STRING(100), allowNull: false },
    apellido: { type: DataTypes.STRING(100), allowNull: true },
    fecha_nacimiento: { type: DataTypes.DATEONLY, allowNull: true },
    genero: { type: DataTypes.STRING(50), allowNull: true },
    telefono: { type: DataTypes.STRING(20), allowNull: true },
    email: { type: DataTypes.STRING(100), allowNull: false, unique: true },
    direccion: { type: DataTypes.STRING(255), allowNull: true },
    matricula: { type: DataTypes.STRING(50), allowNull: false },
    id_especialidad: { type: DataTypes.INTEGER, allowNull: false },
    activo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true }
}, {
    sequelize,
    modelName: 'Medico',
    tableName: 'medicos',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at'
});

module.exports = Medico;
