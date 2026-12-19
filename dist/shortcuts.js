"use strict";
(() => {
    'use strict';
    const trigger = document.getElementById('shortcuts');
    if (!trigger)
        return;
    const key = 'hinaiwa.favourites.v1';
    const dialog = document.createElement('dialog');
    dialog.id = 'nw-favourites';
    dialog.lang = 'zh-CN';
    dialog.setAttribute('aria-labelledby', 'nw-fav-title');
    dialog.setAttribute('aria-describedby', 'nw-fav-info');
    function element(parent, tag, attrs = {}, text = '') {
        const node = document.createElement(tag);
        for (const [key, value] of Object.entries(attrs))
            node.setAttribute(key, value);
        if (text)
            node.textContent = text;
        parent.append(node);
        return node;
    }
    const wrap = element(dialog, 'div', { class: 'nw-wrap' });
    const head = element(wrap, 'div', { class: 'nw-head' });
    element(head, 'h2', { id: 'nw-fav-title' }, '我的收藏');
    const close = element(head, 'button', {
        type: 'button', class: 'nw-close', 'aria-label': '关闭', title: '关闭', autofocus: ''
    }, '×');
    element(wrap, 'p', { id: 'nw-fav-info' }, '收藏只保存在当前浏览器中，不会上传到服务器。');
    const warning = element(wrap, 'p', { class: 'nw-storage', role: 'alert', hidden: '' });
    const list = element(wrap, 'ul', { 'aria-label': '已收藏的网站' });
    const form = element(wrap, 'form', { novalidate: '', autocomplete: 'off' });
    const heading = element(form, 'h3', {}, '新增收藏');
    element(form, 'label', { for: 'nw-url' }, '网址');
    const url = element(form, 'input', {
        id: 'nw-url', type: 'text', placeholder: 'https://example.com', inputmode: 'url',
        required: '', maxlength: '2048', autocapitalize: 'none', spellcheck: 'false',
        'aria-describedby': 'nw-message'
    });
    const nameLabel = element(form, 'label', { for: 'nw-name' }, '名称');
    element(nameLabel, 'span', {}, '（选填）');
    const name = element(form, 'input', {
        id: 'nw-name', type: 'text', maxlength: '48', placeholder: '留空则使用域名'
    });
    const message = element(form, 'p', {
        id: 'nw-message', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true'
    });
    const actions = element(form, 'div', { class: 'nw-actions' });
    const cancel = element(actions, 'button', { type: 'button', class: 'nw-cancel', hidden: '' }, '取消');
    const submit = element(actions, 'button', { type: 'submit' }, '加入收藏');
    document.body.append(dialog);
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-controls', dialog.id);
    let links = [];
    let editing = null;
    let memoryOnly = false;
    const forbidden = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
    function cleanName(value) {
        return typeof value === 'string' && !forbidden.test(value) ? value.trim().slice(0, 48) : '';
    }
    function parse(value) {
        if (typeof value !== 'string' || forbidden.test(value))
            return null;
        const raw = value.trim();
        if (!raw || raw.length > 2048 || /[\s\\<>"`]|%(?:0[0-9a-f]|1[0-9a-f]|7f)/iu.test(raw))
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
    function temporary() {
        memoryOnly = true;
        warning.textContent = '当前浏览器无法保存收藏，刷新页面后本次修改将丢失。';
        warning.hidden = false;
    }
    function load() {
        if (memoryOnly)
            return;
        try {
            const data = JSON.parse(localStorage.getItem(key) || '[]');
            if (!Array.isArray(data))
                throw new TypeError();
            links = data.flatMap((item) => {
                if (!item || typeof item !== 'object' || !('url' in item) || !('name' in item))
                    return [];
                const dest = parse(item.url);
                if (!dest || typeof item.name !== 'string')
                    return [];
                return [{ url: dest.href, name: cleanName(item.name) }];
            });
        }
        catch {
            temporary();
        }
    }
    function persist() {
        if (memoryOnly)
            return;
        try {
            localStorage.setItem(key, JSON.stringify(links));
        }
        catch {
            temporary();
        }
    }
    function feedback(text = '', error = false) {
        message.textContent = text;
        message.classList.toggle('nw-error', error);
        if (error) {
            url.setAttribute('aria-invalid', 'true');
            url.focus();
        }
        else
            url.removeAttribute('aria-invalid');
    }
    function reset() {
        editing = null;
        form.reset();
        heading.textContent = '新增收藏';
        submit.textContent = '加入收藏';
        cancel.hidden = true;
        feedback();
    }
    function action(label, subject, handler) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        button.setAttribute('aria-label', label + '「' + subject + '」');
        button.addEventListener('click', handler);
        return button;
    }
    function render() {
        list.replaceChildren();
        list.hidden = !links.length;
        for (const item of links) {
            const domain = new URL(item.url).host;
            const label = item.name || domain;
            const row = document.createElement('li');
            const a = document.createElement('a');
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            a.href = item.url;
            a.title = label + '（在新标签页打开）';
            const title = document.createElement('strong');
            title.textContent = label;
            a.append(title);
            if (label !== domain) {
                const host = document.createElement('span');
                host.textContent = domain;
                a.append(host);
            }
            const edit = action('编辑', label, () => {
                render();
                editing = item;
                url.value = item.url;
                name.value = item.name;
                heading.textContent = '编辑收藏';
                submit.textContent = '保存修改';
                cancel.hidden = false;
                feedback();
                name.focus();
                name.select();
            });
            const remove = action('删除', label, () => {
                const confirm = action('确认删除', label, () => {
                    links = links.filter(entry => entry !== item);
                    if (editing === item)
                        reset();
                    persist();
                    render();
                    feedback('已删除收藏。');
                    url.focus();
                });
                confirm.className = 'nw-danger';
                const keep = action('取消', label, () => {
                    row.replaceChildren(a, edit, remove);
                    remove.focus();
                });
                row.replaceChildren(a, keep, confirm);
                keep.focus();
            });
            row.append(a, edit, remove);
            list.append(row);
        }
    }
    form.addEventListener('submit', event => {
        event.preventDefault();
        const dest = parse(url.value);
        if (!dest)
            return feedback('请输入有效的 HTTPS 网址，不能包含账号或密码。', true);
        if (links.some(item => item !== editing && item.url === dest.href)) {
            return feedback('这个网址已经收藏过了。', true);
        }
        const item = { url: dest.href, name: cleanName(name.value) };
        const result = editing ? '已更新收藏。' : '已加入收藏。';
        if (editing)
            Object.assign(editing, item);
        else
            links.unshift(item);
        persist();
        reset();
        render();
        feedback(result);
        list.scrollTop = 0;
        url.focus();
    });
    trigger.addEventListener('click', () => {
        if (dialog.open)
            return;
        load();
        reset();
        render();
        dialog.showModal();
        dialog.scrollTop = list.scrollTop = 0;
    });
    cancel.addEventListener('click', () => { reset(); url.focus(); });
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => {
        if (event.target === dialog)
            dialog.close();
    });
    url.addEventListener('input', () => feedback());
    window.addEventListener('storage', event => {
        if (!dialog.open || memoryOnly || (event.key && event.key !== key))
            return;
        load();
        if (editing) {
            editing = null;
            heading.textContent = '新增收藏';
            submit.textContent = '加入收藏';
            cancel.hidden = true;
        }
        render();
        feedback('收藏已在其他标签页更新，请确认后再保存。');
    });
})();
