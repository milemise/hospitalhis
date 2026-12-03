/**
 * Resuelve una ruta de retorno interna. Rechaza URLs absolutas, protocolos,
 * rutas // externas y barras invertidas para evitar redirecciones abiertas.
 */
function getSafeReturnTo(req, fallback = '/') {
    let candidate = req?.body?.return_to || req?.query?.return_to;

    // Cuando una vista antigua no incluye return_to, recuperar el Referer solo si
    // pertenece al mismo host. Nunca aceptar dominios externos ni protocolos.
    if (!candidate) {
        const referer = req?.get?.('referer') || req?.headers?.referer;
        const host = req?.get?.('host') || req?.headers?.host;
        if (referer && host) {
            try {
                const parsed = new URL(referer);
                if (parsed.host === host) candidate = `${parsed.pathname}${parsed.search}${parsed.hash}`;
            } catch (_) {
                candidate = null;
            }
        }
    }

    if (typeof candidate !== 'string') return fallback;
    const value = candidate.trim();
    if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\') || /[\r\n\u0000]/.test(value)) {
        return fallback;
    }
    return value;
}

function withReturnTo(path, returnTo) {
    if (!returnTo) return path;
    const separator = String(path).includes('?') ? '&' : '?';
    return `${path}${separator}return_to=${encodeURIComponent(returnTo)}`;
}

module.exports = { getSafeReturnTo, withReturnTo };
