"use strict";
(() => {
    'use strict';
    const key = 'hinaiwa.favourites.v1';
    const maxItems = 50000;
    const maxBytes = 12 * 1024 * 1024;
    function backup(items) {
        return new Blob([JSON.stringify({ version: 1, bookmarks: items })], { type: 'application/json' });
    }
    function restorable(items) {
        if (items.length > maxItems)
            return false;
        const reserve = items.reduce((sum, item) => sum + Number(item.pinned), 0);
        return backup(items).size + reserve <= maxBytes;
    }
    const forbidden = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
    function clean(value, maximum = 48) {
        return typeof value === 'string' && !forbidden.test(value)
            ? value.trim().slice(0, maximum).replace(/[\uD800-\uDBFF]$/, '') : '';
    }
    function parse(value) {
        if (typeof value !== 'string' || value.length > 2048 || forbidden.test(value))
            return null;
        const raw = value.trim();
        if (!raw || /[\s\\<>"\x60]|%(?:0[0-9a-f]|1[0-9a-f]|7f)/iu.test(raw))
            return null;
        const bare = !/^https:\/\//i.test(raw);
        if (bare && /^[a-z][a-z\d+.-]*:/i.test(raw))
            return null;
        const host = raw.replace(/^https:\/\//i, '').split(/[/?#]/, 1)[0];
        if (!host || /[@%]/.test(host))
            return null;
        try {
            const dest = new URL(bare ? 'https://' + raw : raw);
            if (dest.protocol !== 'https:' || dest.username || dest.password ||
                !dest.hostname || dest.href.length > 2048)
                return null;
            return dest;
        }
        catch {
            return null;
        }
    }
    function normalize(data, existing = []) {
        if (!Array.isArray(data))
            throw new TypeError();
        const seen = new Set(existing.map(link => link.url));
        const items = [];
        let duplicate = 0, skipped = 0;
        for (const item of data) {
            const dest = parse(item?.url);
            if (!dest || typeof item?.name !== 'string') {
                skipped++;
                continue;
            }
            if (seen.has(dest.href)) {
                duplicate++;
                continue;
            }
            seen.add(dest.href);
            items.push({ url: dest.href, name: clean(item.name), group: clean(item.group, 24), pinned: item.pinned === true });
        }
        items.sort((a, b) => Number(b.pinned) - Number(a.pinned));
        return { items, duplicate, skipped };
    }
    function decode(text) {
        const named = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
        return text.replace(/&(amp|quot|apos|lt|gt|nbsp|#(?:x[\da-f]{1,6}|\d{1,7}));/gi, (_, code) => {
            if (code[0] !== '#')
                return named[code.toLowerCase()];
            const point = Number(code.slice(1).replace(/^x/i, '0x'));
            return point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff) ? '\uFFFD' : String.fromCodePoint(point);
        });
    }
    function parseFile(source) {
        source = source.trimStart();
        if (!source.startsWith('<')) {
            const data = JSON.parse(source);
            if (Array.isArray(data))
                return data;
            if (data?.version === 1 && Array.isArray(data.bookmarks))
                return data.bookmarks;
            throw new TypeError();
        }
        const stack = [];
        let folder = '';
        const data = [];
        const tokens = /<(\/?DL|A|H3)\b([^<>]*)>([^<]*)/gi;
        for (const [, tag, attrs, text] of source.matchAll(tokens)) {
            switch (tag.toUpperCase()) {
                case 'H3':
                    folder = clean(decode(text), 24);
                    break;
                case 'DL':
                    stack.push(folder);
                    folder = '';
                    break;
                case '/DL':
                    stack.pop();
                    break;
                case 'A': {
                    const href = /\sHREF\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+))/i.exec(attrs);
                    const dest = decode(href?.[1] ?? href?.[2] ?? href?.[3] ?? '');
                    data.push({ url: /^https:\/\//i.test(dest) ? dest : '', name: decode(text), group: stack.at(-1) || '' });
                    break;
                }
            }
            if (data.length > maxItems)
                throw new RangeError();
        }
        if (!data.length)
            throw new TypeError();
        return data;
    }
    function move(items, item, target) {
        const from = items.indexOf(item), to = items.indexOf(target);
        if (from < 0 || to < 0 || from === to || item.pinned !== target.pinned)
            return false;
        items.splice(from, 1);
        items.splice(to, 0, item);
        return true;
    }
    const trigger = document.getElementById('shortcuts');
    if (!trigger)
        return;
    function element(parent, tag, attrs = {}, text = '') {
        const node = document.createElement(tag);
        for (const [key, value] of Object.entries(attrs))
            node.setAttribute(key, value);
        if (text)
            node.textContent = text;
        parent.append(node);
        return node;
    }
    function button(parent, text, label = text, cls = '') {
        return element(parent, 'button', { type: 'button', 'aria-label': label, title: label, class: cls }, text);
    }
    const dialog = element(document.body, 'dialog', {
        id: 'nw-favourites', lang: 'zh-CN', 'aria-labelledby': 'nw-fav-title', 'aria-describedby': 'nw-fav-info'
    });
    const wrap = element(dialog, 'div', { class: 'nw-wrap' });
    const head = element(wrap, 'div', { class: 'nw-head' });
    element(head, 'h2', { id: 'nw-fav-title' }, '我的收藏');
    const close = button(head, '×', '关闭', 'nw-close');
    close.autofocus = true;
    element(wrap, 'p', { id: 'nw-fav-info' }, '只保存在当前浏览器中，换设备前记得导出备份。');
    const warning = element(wrap, 'p', { class: 'nw-storage', role: 'alert', hidden: '' });
    const toolbar = element(wrap, 'div', { class: 'nw-actions nw-toolbar' });
    const add = button(toolbar, '＋ 新增', '新增收藏', 'nw-primary');
    const importBtn = button(toolbar, '导入', '导入收藏');
    const exportBtn = button(toolbar, '导出', '导出收藏');
    const file = element(toolbar, 'input', { type: 'file', hidden: '', accept: '.json,.htm,.html,application/json,text/html' });
    const filters = element(wrap, 'div', { class: 'nw-filters' });
    const search = element(filters, 'input', {
        type: 'search', placeholder: '搜索名称或网址', 'aria-label': '搜索收藏', autocomplete: 'off', spellcheck: 'false'
    });
    const filter = element(filters, 'select', { 'aria-label': '筛选分类' });
    const message = element(wrap, 'p', { id: 'nw-message', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });
    const preview = element(wrap, 'section', { class: 'nw-preview', hidden: '' });
    element(preview, 'h3', {}, '导入预览');
    const previewText = element(preview, 'p');
    const previewNames = element(preview, 'p', { class: 'nw-examples' });
    const importActions = element(preview, 'div', { class: 'nw-actions' });
    const discard = button(importActions, '取消');
    const confirmImport = button(importActions, '确认合并', '确认合并', 'nw-primary');
    const form = element(wrap, 'form', { novalidate: '', autocomplete: 'off', hidden: '' });
    const heading = element(form, 'h3', {}, '新增收藏');
    element(form, 'label', { for: 'nw-url' }, '网址');
    const url = element(form, 'input', {
        id: 'nw-url', type: 'text', placeholder: 'https://example.com', inputmode: 'url',
        required: '', maxlength: '2048', autocapitalize: 'none', spellcheck: 'false',
        'aria-describedby': 'nw-message'
    });
    const fields = element(form, 'div', { class: 'nw-fields' });
    const named = element(fields, 'div');
    element(named, 'label', { for: 'nw-name' }, '名称（选填）');
    const name = element(named, 'input', { id: 'nw-name', maxlength: '48', placeholder: '默认使用域名' });
    const grouped = element(fields, 'div');
    element(grouped, 'label', { for: 'nw-group' }, '分类（选填）');
    const group = element(grouped, 'input', { id: 'nw-group', maxlength: '24', list: 'nw-groups', placeholder: '输入或选择' });
    const groups = element(grouped, 'datalist', { id: 'nw-groups' });
    const actions = element(form, 'div', { class: 'nw-actions' });
    const cancel = button(actions, '取消');
    const submit = element(actions, 'button', { type: 'submit', class: 'nw-primary' }, '加入收藏');
    const count = element(wrap, 'p', { class: 'nw-count', 'aria-live': 'polite' });
    const list = element(wrap, 'ul', { 'aria-label': '已收藏的网站' });
    const more = button(wrap, '显示更多', '显示更多收藏', 'nw-more');
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-controls', dialog.id);
    let links = [];
    let editing = null;
    let memoryOnly = false;
    let pending = [];
    let readId = 0;
    let limit = 40;
    const handles = new Map();
    function temporary() {
        memoryOnly = true;
        warning.textContent = '浏览器无法保存收藏，当前改动只在本页有效。请及时导出备份。';
        warning.hidden = false;
    }
    function load() {
        if (memoryOnly)
            return;
        try {
            links = normalize(JSON.parse(localStorage.getItem(key) || '[]')).items;
        }
        catch {
            temporary();
        }
    }
    function notify() { window.dispatchEvent(new Event('naiwa:bookmarks')); }
    function persist() {
        if (!memoryOnly) {
            try {
                localStorage.setItem(key, JSON.stringify(links));
            }
            catch {
                temporary();
            }
        }
        refreshFilters();
        render();
        notify();
    }
    function feedback(text = '', error = false) {
        message.textContent = text;
        message.classList.toggle('nw-error', error);
        if (!error)
            url.removeAttribute('aria-invalid');
    }
    function clearPreview() {
        preview.hidden = true;
        confirmImport.disabled = true;
        pending = [];
        readId++;
        importBtn.disabled = false;
    }
    function reset() {
        editing = null;
        form.reset();
        form.hidden = true;
        clearPreview();
        add.hidden = false;
        feedback();
    }
    function showForm(item) {
        reset();
        editing = item;
        form.hidden = false;
        add.hidden = true;
        heading.textContent = item ? '编辑收藏' : '新增收藏';
        submit.textContent = item ? '保存修改' : '加入收藏';
        url.value = item?.url || '';
        name.value = item?.name || '';
        group.value = item?.group ?? (filter.value === '*' ? '' : filter.value.slice(1));
    }
    function refreshFilters() {
        const previous = filter.value;
        filters.hidden = exportBtn.disabled = !links.length;
        const names = new Set(links.map(item => item.group));
        groups.replaceChildren();
        filter.replaceChildren();
        element(filter, 'option', { value: '*' }, '全部分类');
        for (const value of [...names].sort((a, b) => a.localeCompare(b, 'zh-CN'))) {
            element(filter, 'option', { value: '+' + value }, value || '未分类');
            if (value)
                element(groups, 'option', { value });
        }
        filter.value = previous.startsWith('+') && names.has(previous.slice(1)) ? previous : '*';
    }
    function clearFilters() {
        filter.value = '*';
        search.value = '';
        limit = 40;
        list.scrollTop = 0;
    }
    function reorder(item, target) {
        if (!target || !move(links, item, target)) {
            feedback('置顶和普通收藏分别排序，已到达这组的边界。');
            return;
        }
        persist();
        handles.get(item)?.focus({ preventScroll: true });
        handles.get(item)?.scrollIntoView({ block: 'nearest' });
        feedback('已调整顺序。');
    }
    function enableSort(handle, item, row, visible) {
        handles.set(item, handle);
        handle.addEventListener('keydown', event => {
            if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')
                return;
            event.preventDefault();
            reorder(item, visible[visible.indexOf(item) + (event.key === 'ArrowUp' ? -1 : 1)]);
        });
        handle.addEventListener('click', () => feedback('按住手柄拖动，或用 ↑ ↓ 键排序。置顶收藏单独排序。'));
        handle.addEventListener('pointerdown', down => {
            if (!down.isPrimary || down.button !== 0)
                return;
            handle.setPointerCapture(down.pointerId);
            let target = null;
            let moved = false;
            const clear = () => target?.classList.remove('nw-before', 'nw-after');
            const drag = (event) => {
                if (event.pointerId !== down.pointerId)
                    return;
                if (!moved && Math.abs(event.clientY - down.clientY) < 5)
                    return;
                moved = true;
                row.classList.add('nw-dragging');
                const bounds = list.getBoundingClientRect();
                if (event.clientY > bounds.bottom - 24)
                    list.scrollTop += 12;
                if (event.clientY < bounds.top + 24)
                    list.scrollTop -= 12;
                clear();
                const over = document.elementFromPoint(event.clientX, event.clientY)?.closest('li');
                target = over && list.contains(over) && over !== row ? over : null;
                if (target) {
                    const index = Number(target.dataset.index);
                    if (visible[index]?.pinned === item.pinned) {
                        target.classList.add(index < Number(row.dataset.index) ? 'nw-before' : 'nw-after');
                    }
                }
            };
            const end = (event) => {
                if (event.pointerId !== down.pointerId)
                    return;
                handle.removeEventListener('pointermove', drag);
                handle.removeEventListener('pointerup', end);
                handle.removeEventListener('lostpointercapture', end);
                handle.removeEventListener('pointercancel', end);
                clear();
                row.classList.remove('nw-dragging');
                if (event.type === 'pointerup' && target)
                    reorder(item, visible[Number(target.dataset.index)]);
            };
            handle.addEventListener('pointermove', drag);
            handle.addEventListener('pointerup', end);
            handle.addEventListener('pointercancel', end);
            handle.addEventListener('lostpointercapture', end);
        });
    }
    function render() {
        const query = search.value.trim().toLowerCase();
        const filtered = links.filter(item => (filter.value === '*' || '+' + item.group === filter.value) &&
            (!query || [item.name, item.url, item.group].some(value => value.toLowerCase().includes(query))));
        const visible = filtered.slice(0, limit);
        const offset = list.scrollTop;
        handles.clear();
        list.replaceChildren();
        list.hidden = !visible.length;
        more.hidden = filtered.length <= limit;
        count.hidden = !links.length;
        count.textContent = filtered.length
            ? '共 ' + filtered.length + ' 个收藏' + (filtered.length > 1 ? ' · 拖动左侧手柄可排序' : '')
            : '找不到匹配的收藏，试试其他关键词或分类。';
        visible.forEach((item, index) => {
            const domain = new URL(item.url).host;
            const label = item.name || domain;
            const row = element(list, 'li', { 'data-index': String(index) });
            const handle = button(row, '⠿', '排序「' + label + '」，拖动或按上下键', 'nw-handle');
            enableSort(handle, item, row, visible);
            const link = element(row, 'a', {
                target: '_blank', rel: 'noopener noreferrer', href: item.url, title: label + '（在新标签页打开）'
            });
            const host = domain.replace(/^www\./, '').toUpperCase();
            element(link, 'span', { class: 'nw-avatar', 'aria-hidden': 'true', 'data-tone': String(host.charCodeAt(0) % 4) }, host[0]);
            const details = element(link, 'div');
            element(details, 'strong', {}, label);
            const meta = [item.group, label !== domain ? domain : ''].filter(Boolean).join(' · ');
            if (meta)
                element(details, 'span', {}, meta);
            const pin = button(row, item.pinned ? '★' : '☆', (item.pinned ? '取消置顶' : '置顶') + '「' + label + '」', 'nw-pin');
            pin.setAttribute('aria-pressed', String(item.pinned));
            pin.addEventListener('click', () => {
                item.pinned = !item.pinned;
                links.splice(links.indexOf(item), 1);
                links.splice(item.pinned ? 0 : links.filter(entry => entry.pinned).length, 0, item);
                persist();
                const ref = handles.get(item)?.parentElement?.querySelector('.nw-pin');
                (ref || search).focus();
                feedback(item.pinned ? '已置顶。' : '已取消置顶。');
            });
            button(row, '编辑', '编辑「' + label + '」').addEventListener('click', () => {
                render();
                showForm(item);
                name.focus();
                name.select();
            });
            const remove = button(row, '删除', '删除「' + label + '」');
            remove.addEventListener('click', () => {
                row.replaceChildren(link);
                const keep = button(row, '取消', '取消删除「' + label + '」');
                const sure = button(row, '确认删除', '确认删除「' + label + '」', 'nw-danger');
                keep.addEventListener('click', () => {
                    render();
                    handles.get(item)?.focus();
                });
                sure.addEventListener('click', () => {
                    links.splice(links.indexOf(item), 1);
                    if (editing === item)
                        reset();
                    persist();
                    feedback('已删除收藏。');
                    (handles.get(visible[index + 1]) || handles.get(visible[index - 1]) || (add.hidden ? url : add)).focus();
                });
                keep.focus();
            });
        });
        list.scrollTop = offset;
    }
    form.addEventListener('submit', event => {
        event.preventDefault();
        const dest = parse(url.value);
        if (!dest || links.some(item => item !== editing && item.url === dest.href)) {
            feedback(!dest ? '请输入有效的 HTTPS 网址，不能包含账号或密码。' : '这个网址已经收藏过了。', true);
            url.setAttribute('aria-invalid', 'true');
            url.focus();
            return;
        }
        const item = { url: dest.href, name: clean(name.value), group: clean(group.value, 24), pinned: editing?.pinned ?? false };
        const result = editing ? '已更新收藏。' : '已加入收藏。';
        const updated = links.slice();
        if (editing)
            updated[links.indexOf(editing)] = item;
        else
            updated.splice(links.filter(entry => entry.pinned).length, 0, item);
        if (!restorable(updated))
            return feedback('收藏将超过备份上限（5 万条或 12 MB），请先精简。', true);
        links = updated;
        reset();
        clearFilters();
        persist();
        feedback(result);
        add.focus();
    });
    trigger.addEventListener('click', () => {
        if (dialog.open)
            return;
        load();
        reset();
        clearFilters();
        refreshFilters();
        render();
        if (!links.length)
            showForm(null);
        dialog.showModal();
        dialog.scrollTop = 0;
    });
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', reset);
    dialog.addEventListener('click', event => { if (event.target === dialog)
        dialog.close(); });
    add.addEventListener('click', () => { showForm(null); url.focus(); });
    cancel.addEventListener('click', () => { reset(); add.focus(); });
    url.addEventListener('input', () => feedback());
    function applyFilter() {
        limit = 40;
        list.scrollTop = 0;
        render();
    }
    filter.addEventListener('change', applyFilter);
    search.addEventListener('input', applyFilter);
    more.addEventListener('click', () => {
        const before = limit;
        limit += 40;
        render();
        list.children[before]?.querySelector('a')?.focus();
    });
    exportBtn.addEventListener('click', () => {
        const href = URL.createObjectURL(backup(links));
        const download = element(wrap, 'a', { hidden: '', href, download: 'naiwa-bookmarks-' + new Date().toISOString().slice(0, 10) + '.json' });
        download.click();
        download.remove();
        window.setTimeout(() => URL.revokeObjectURL(href), 30000);
        feedback('已生成 JSON 备份，包含完整网址，请妥善保管。');
    });
    importBtn.addEventListener('click', () => {
        file.value = '';
        file.click();
    });
    file.addEventListener('change', async () => {
        const selected = file.files?.[0];
        if (!selected)
            return;
        clearPreview();
        if (selected.size > maxBytes)
            return feedback('文件超过 12 MB，请分批导入。', true);
        const id = readId;
        importBtn.disabled = true;
        try {
            const source = await selected.text();
            if (id !== readId)
                return;
            const parsed = parseFile(source);
            if (parsed.length > maxItems)
                throw new RangeError();
            const { items, duplicate, skipped } = normalize(parsed, links);
            if (!restorable([...links, ...items])) {
                return feedback('合并后将超过备份上限（5 万条或 12 MB），请减少导入数量。', true);
            }
            reset();
            pending = items;
            previewText.textContent = '可添加 ' + items.length + ' 条，重复 ' + duplicate + ' 条，跳过无效或非 HTTPS 网址 ' + skipped + ' 条。原有收藏不会被覆盖。';
            previewNames.textContent = items.slice(0, 3).map(item => new URL(item.url).host).join('、') + (items.length > 3 ? ' 等' : '');
            preview.hidden = false;
            confirmImport.disabled = !pending.length;
            discard.focus();
        }
        catch (error) {
            if (id !== readId)
                return;
            feedback(error instanceof RangeError ? '书签超过 5 万条，请分批导入。' : '无法读取，请选择奶蛙 JSON 备份或浏览器导出的 HTML 书签文件。', true);
        }
        finally {
            if (id === readId)
                importBtn.disabled = false;
        }
    });
    discard.addEventListener('click', () => { reset(); importBtn.focus(); });
    confirmImport.addEventListener('click', () => {
        const { items } = normalize(pending, links);
        if (!items.length)
            return;
        links = [...links, ...items].sort((a, b) => Number(b.pinned) - Number(a.pinned));
        reset();
        clearFilters();
        persist();
        feedback('已合并 ' + items.length + ' 个收藏。');
        search.focus();
    });
    window.addEventListener('storage', event => {
        if (memoryOnly || (event.key && event.key !== key))
            return;
        load();
        if (dialog.open) {
            reset();
            refreshFilters();
            render();
            feedback('其他标签页已更新收藏，请确认后继续操作。');
        }
        notify();
    });
    load();
    Object.assign(window, { naiwaBookmarks: { read: () => links.map(link => ({ ...link })) } });
})();
