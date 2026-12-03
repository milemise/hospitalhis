(() => {
    'use strict';

    const MIN_LENGTH = 2;
    const DEBOUNCE_MS = 220;
    function createMenu(input) {
        const host = input.closest('.input-group, .bed-search-field') || input.parentElement;
        host.classList.add('his-live-search-host');

        const menu = document.createElement('div');
        menu.className = 'his-live-search-menu';
        menu.id = `his-live-search-${Math.random().toString(36).slice(2, 10)}`;
        menu.setAttribute('role', 'listbox');
        menu.hidden = true;
        host.appendChild(menu);

        input.setAttribute('aria-autocomplete', 'list');
        input.setAttribute('aria-controls', menu.id);
        input.setAttribute('aria-expanded', 'false');
        return menu;
    }

    function hideMenu(input, menu) {
        menu.hidden = true;
        menu.replaceChildren();
        input.setAttribute('aria-expanded', 'false');
        input.removeAttribute('aria-activedescendant');
    }

    function submitSuggestion(input, menu, item) {
        input.value = item.value || item.label || '';
        hideMenu(input, menu);
        if (input.form) {
            const page = input.form.querySelector('input[name="page"]');
            if (page) page.remove();
            if (typeof input.form.requestSubmit === 'function') input.form.requestSubmit();
            else input.form.submit();
        }
    }

    function renderMenu(input, menu, items, term) {
        menu.replaceChildren();
        if (!items.length) {
            const empty = document.createElement('div');
            empty.className = 'his-live-search-empty';
            empty.textContent = `No se encontraron coincidencias para “${term}”.`;
            menu.appendChild(empty);
            menu.hidden = false;
            input.setAttribute('aria-expanded', 'true');
            return;
        }

        items.forEach((item, index) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'his-live-search-item';
            button.id = `${menu.id}-option-${index}`;
            button.setAttribute('role', 'option');
            button.setAttribute('aria-selected', 'false');
            button.dataset.value = item.value || item.label || '';

            const label = document.createElement('span');
            label.className = 'his-live-search-label';
            label.textContent = item.label || item.value || '';
            button.appendChild(label);

            if (item.detail) {
                const detail = document.createElement('small');
                detail.className = 'his-live-search-detail';
                detail.textContent = item.detail;
                button.appendChild(detail);
            }

            button.addEventListener('click', () => submitSuggestion(input, menu, item));
            menu.appendChild(button);
        });

        const footer = document.createElement('div');
        footer.className = 'his-live-search-footer';
        footer.textContent = 'Seleccioná una sugerencia o presioná Enter para buscar el texto completo.';
        menu.appendChild(footer);
        menu.hidden = false;
        input.setAttribute('aria-expanded', 'true');
    }

    async function loadSuggestions(input, menu, term, controller) {
        menu.replaceChildren();
        const loading = document.createElement('div');
        loading.className = 'his-live-search-empty';
        loading.textContent = 'Buscando…';
        menu.appendChild(loading);
        menu.hidden = false;
        input.setAttribute('aria-expanded', 'true');

        const url = `/buscar/sugerencias?tipo=${encodeURIComponent(input.dataset.liveSearch)}&q=${encodeURIComponent(term)}`;
        try {
            const response = await fetch(url, {
                method: 'GET',
                headers: { Accept: 'application/json' },
                credentials: 'same-origin',
                signal: controller.signal
            });
            if (!response.ok) throw new Error(`Respuesta ${response.status}`);
            const data = await response.json();
            if (input.value.trim() !== term) return;
            renderMenu(input, menu, Array.isArray(data.items) ? data.items : [], term);
        } catch (error) {
            if (error.name !== 'AbortError') hideMenu(input, menu);
        }
    }

    function attach(input) {
        const menu = createMenu(input);
        let timer = null;
        let activeIndex = -1;
        let requestController = null;

        input.addEventListener('input', () => {
            window.clearTimeout(timer);
            if (requestController) requestController.abort();
            activeIndex = -1;
            const term = input.value.trim();
            if (term.length < MIN_LENGTH) {
                hideMenu(input, menu);
                return;
            }
            timer = window.setTimeout(() => {
                requestController = new AbortController();
                loadSuggestions(input, menu, term, requestController);
            }, DEBOUNCE_MS);
        });

        input.addEventListener('keydown', (event) => {
            if (menu.hidden) return;
            const options = [...menu.querySelectorAll('.his-live-search-item')];
            if (event.key === 'Escape') {
                hideMenu(input, menu);
                return;
            }
            if (event.key === 'ArrowDown' && options.length) {
                event.preventDefault();
                activeIndex = Math.min(activeIndex + 1, options.length - 1);
                options[activeIndex].focus();
            } else if (event.key === 'ArrowUp' && options.length) {
                event.preventDefault();
                if (activeIndex <= 0) {
                    activeIndex = -1;
                    input.focus();
                } else {
                    activeIndex -= 1;
                    options[activeIndex].focus();
                }
            }
        });

        menu.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                hideMenu(input, menu);
                input.focus();
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                const options = [...menu.querySelectorAll('.his-live-search-item')];
                const current = options.indexOf(document.activeElement);
                const next = event.key === 'ArrowDown'
                    ? Math.min(current + 1, options.length - 1)
                    : Math.max(current - 1, 0);
                if (options[next]) {
                    event.preventDefault();
                    options[next].focus();
                }
            }
        });

        document.addEventListener('click', (event) => {
            if (!menu.contains(event.target) && event.target !== input) hideMenu(input, menu);
        });
        input.addEventListener('focus', () => {
            if (input.value.trim().length >= MIN_LENGTH && menu.childElementCount) {
                menu.hidden = false;
                input.setAttribute('aria-expanded', 'true');
            }
        });
    }

    document.addEventListener('DOMContentLoaded', () => {
        document.querySelectorAll('input[data-live-search]').forEach(attach);
    });
})();
