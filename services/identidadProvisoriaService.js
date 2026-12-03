const crypto = require('crypto');

function generarIdentificadorProvisorio(fecha = new Date()) {
    const fechaCompacta = [
        fecha.getFullYear(),
        String(fecha.getMonth() + 1).padStart(2, '0'),
        String(fecha.getDate()).padStart(2, '0')
    ].join('');
    const sufijo = crypto.randomBytes(4).toString('hex').toUpperCase();
    return `NN-${fechaCompacta}-${sufijo}`;
}

function esIdentidadProvisoria(identificador) {
    const valor = String(identificador || '').trim();
    // También reconoce identificadores EMERG_ heredados del backup original.
    return /^NN-\d{8}-[A-F0-9]{8}$/i.test(valor) || /^EMERG[_-][A-Z0-9_-]+$/i.test(valor);
}

module.exports = { generarIdentificadorProvisorio, esIdentidadProvisoria };
