const { normalizeRole, hasRole } = require('../middlewares/authMiddleware');

describe('normalización y autorización de roles', () => {
  test('normaliza espacios y mayúsculas', () => {
    expect(normalizeRole('  MÉDICO ')).toBe('médico');
  });

  test('reconoce alias habituales de médico y enfermería', () => {
    expect(hasRole({ rol: 'médico' }, ['medico'])).toBe(true);
    expect(hasRole({ rol: 'enfermera' }, ['enfermero'])).toBe(true);
  });

  test('no concede permisos a roles desconocidos', () => {
    expect(hasRole({ rol: 'superusuario' }, ['admin', 'medico'])).toBe(false);
    expect(hasRole(null, ['admin'])).toBe(false);
  });
});
