const querystring = require('node:querystring');

const PAGE_SIZE = 10;

function safePage(value) {
    const parsed = Number.parseInt(value, 10);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
}

function buildPageNumbers(currentPage, totalPages) {
    if (totalPages <= 7) {
        return Array.from({ length: totalPages }, (_, index) => ({ number: index + 1 }));
    }

    const included = new Set([1, totalPages]);
    for (let page = Math.max(1, currentPage - 2); page <= Math.min(totalPages, currentPage + 2); page += 1) {
        included.add(page);
    }

    const ordered = [...included].sort((a, b) => a - b);
    const result = [];
    let previous = 0;
    for (const page of ordered) {
        if (previous && page - previous > 1) result.push({ ellipsis: true });
        result.push({ number: page });
        previous = page;
    }
    return result;
}

/**
 * Pagina una colección ya filtrada y ordenada. Mantiene los demás parámetros
 * de búsqueda/filtro en los enlaces y permite paginadores independientes
 * dentro de una misma pantalla usando pageParam.
 */
function paginateArray(items, req, basePath, options = {}) {
    const collection = Array.isArray(items) ? items : [];
    const pageSize = PAGE_SIZE;
    const pageParam = options.pageParam || 'page';
    const itemLabel = options.itemLabel || 'registros';
    const totalItems = collection.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const requestedPage = safePage(req?.query?.[pageParam]);
    const currentPage = Math.min(requestedPage, totalPages);
    const offset = (currentPage - 1) * pageSize;

    const query = { ...(req?.query || {}) };
    delete query[pageParam];
    // Los parámetros de página nunca deben pasar como arreglos u objetos.
    const serializedQuery = querystring.stringify(query);
    const hrefFor = (page) => `${basePath}${serializedQuery ? `?${serializedQuery}&` : '?'}${encodeURIComponent(pageParam)}=${page}`;

    const pages = buildPageNumbers(currentPage, totalPages).map((entry) => ({
        ...entry,
        active: entry.number === currentPage,
        href: entry.number ? hrefFor(entry.number) : null
    }));

    const pagination = {
        currentPage,
        totalPages,
        totalItems,
        pageSize,
        itemLabel,
        startItem: totalItems === 0 ? 0 : offset + 1,
        endItem: Math.min(offset + pageSize, totalItems),
        hasPrevious: currentPage > 1,
        hasNext: currentPage < totalPages,
        previousUrl: currentPage > 1 ? hrefFor(currentPage - 1) : null,
        nextUrl: currentPage < totalPages ? hrefFor(currentPage + 1) : null,
        pages
    };

    return {
        items: collection.slice(offset, offset + pageSize),
        pagination
    };
}

module.exports = { PAGE_SIZE, paginateArray };
