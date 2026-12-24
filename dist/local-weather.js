"use strict";
(() => {
    const tools = document.querySelector('header .tools');
    if (!tools || document.getElementById('local-weather'))
        return;
    const codes = {
        0: ['clear', '晴'], 1: ['partly', '少云'], 2: ['partly', '多云'], 3: ['cloud', '阴'],
        45: ['mist', '雾'], 48: ['mist', '雾凇'],
        51: ['rain', '毛毛雨'], 53: ['rain', '细雨'], 55: ['rain', '密集细雨'], 56: ['rain', '冻毛雨'], 57: ['rain', '冻毛雨'],
        61: ['rain', '小雨'], 63: ['rain', '中雨'], 65: ['rain', '大雨'], 66: ['rain', '冻雨'], 67: ['rain', '强冻雨'],
        71: ['snow', '小雪'], 73: ['snow', '中雪'], 75: ['snow', '大雪'], 77: ['snow', '雪粒'],
        80: ['rain', '阵雨'], 81: ['rain', '阵雨'], 82: ['rain', '强阵雨'], 85: ['snow', '阵雪'], 86: ['snow', '强阵雪'],
        95: ['storm', '雷雨'], 96: ['storm', '雷雹'], 97: ['storm', '强雷雨'], 99: ['storm', '强雷雹']
    };
    const names = {
        'Hong Kong': '香港', Kowloon: '九龙', 'New Territories': '新界', Macau: '澳门', Macao: '澳门',
        Singapore: '新加坡', Taipei: '台北', Tokyo: '东京', Osaka: '大阪', Seoul: '首尔', Beijing: '北京',
        Shanghai: '上海', Guangzhou: '广州', Shenzhen: '深圳', Chongqing: '重庆', Chengdu: '成都', Hangzhou: '杭州',
        Sydney: '悉尼', London: '伦敦', Frankfurt: '法兰克福', Paris: '巴黎', Amsterdam: '阿姆斯特丹',
        'New York': '纽约', 'Los Angeles': '洛杉矶', 'San Jose': '圣何塞', 'San Francisco': '旧金山', Seattle: '西雅图'
    };
    function place(value) {
        if (typeof value !== 'string' || value.length > 96 || !/\p{L}/u.test(value) ||
            /[\p{Cc}\p{Cf}<>:/\\]|\d+\.\d+\.\d+\.\d+/u.test(value))
            return '';
        const s = value.trim();
        return Object.hasOwn(names, s) ? names[s] : s;
    }
    function fresh(at) {
        if (typeof at !== 'number' || !Number.isSafeInteger(at))
            return false;
        const age = Date.now() - at;
        return age >= -15 * 60000 && age <= 2 * 3600000;
    }
    const temperature = (n) => typeof n === 'number' && Number.isFinite(n) && n >= -100 && n <= 65;
    function readLocal(raw) {
        const d = raw;
        if (!d || typeof d.code !== 'number' || !Number.isInteger(d.code) || !codes[d.code] ||
            !fresh(d.at) || !temperature(d.temp) || typeof d.day !== 'boolean')
            return null;
        const city = place(d.city), region = place(d.region);
        const iso = typeof d.country === 'string' && /^[a-z]{2}$/i.test(d.country) ? d.country.toUpperCase() : '';
        let country = iso === 'XX' ? '' : iso;
        if (country && typeof Intl.DisplayNames === 'function') {
            country = new Intl.DisplayNames('zh-CN', { type: 'region' }).of(country) || country;
        }
        if (!city && !region)
            return null;
        const [sky, label] = codes[d.code];
        const area = [...new Set([city, region, country].filter(Boolean))].join(' · ');
        return { city: city || region, area, sky, label, day: d.day, temp: d.temp, at: d.at };
    }
    function readHarbour(raw) {
        const d = raw;
        const fallback = {
            clear: ['clear', '晴'], cloudy: ['partly', '多云'], rain: ['rain', '有雨'], thunder: ['storm', '雷雨'], fog: ['mist', '有雾']
        };
        if (!d || !fresh(d.at) || !temperature(d.temp) || typeof d.condition !== 'string' ||
            !Object.hasOwn(fallback, d.condition))
            return null;
        const [sky, label] = fallback[d.condition];
        const h = new Date(d.at + 8 * 3600000).getUTCHours();
        return { city: '香港', area: '香港 · 备用天气', temp: d.temp, at: d.at, day: h >= 6 && h < 19, sky, label };
    }
    function symbol(sky, day) {
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('shape-rendering', 'crispEdges');
        svg.setAttribute('aria-hidden', 'true');
        function path(fill, d, transform = '') {
            const layer = document.createElementNS(ns, 'path');
            layer.setAttribute('fill', fill);
            layer.setAttribute('d', d);
            if (transform)
                layer.setAttribute('transform', transform);
            svg.append(layer);
        }
        if (sky === 'clear' || sky === 'partly') {
            const shift = sky === 'partly' ? 'translate(0 0) scale(.7)' : '';
            if (day) {
                path('#ffe890', 'M11 1h2v4h-2zM11 19h2v4h-2zM1 11h4v2H1zM19 11h4v2h-4zM4 4h2v1h1v2H5V6H4zM18 4h2v2h-1v1h-2V5h1zM17 17h2v1h1v2h-2v-1h-1zM5 17h2v2H6v1H4v-2h1z', shift);
                path('#ff9b44', 'M9 6h6v1h2v2h1v6h-1v2h-2v1H9v-1H7v-2H6V9h1V7h2z', shift);
                path('#ffcf46', 'M9 6h5v1h2v2h1v5h-1v1h-2v1H9v-1H7V9h1V7h1z', shift);
                path('#fff6c0', 'M9 8h4v1h-3v2H8V9h1z', shift);
            }
            else {
                path('#ffcf61', 'M9 2h4v2h-2v6h2v2h2v2h5v-2h2v5h-2v2h-3v2H8v-2H5v-3H3V8h2V5h2V4h2z', shift);
                path('#fff1a0', 'M9 2h3v2h-2v7h2v2h2v2h6v1h-2v2H8v-1H6v-2H5V8h1V6h2V4h1zM18 3h1v2h2v1h-2v2h-1V6h-2V5h2z', shift);
            }
            if (sky === 'clear')
                return svg;
        }
        const shift = sky === 'partly' || sky === 'cloud' ? 'translate(0 3)' : '';
        path('#7ca2da', 'M3 9h2V6h3V4h7v2h3v3h3v2h2v4h-2v2H3v-2H1v-4h2z', shift);
        path('#e4f4ff', 'M3 9h3V6h2V4h7v2h2v3h3v2h2v3H3v-1H2v-2h1z', shift);
        path('#ffffff', 'M7 7h2V5h5v1h-4v2H8v3H5v-1h2z', shift);
        path('#bddafa', 'M3 13h5v1h5v-2h2v1h5v-2h2v3h-2v1H3z', shift);
        if (sky === 'rain')
            path('#69ddff', 'M6 18h2v2H7v2H5v-2h1zM12 18h2v2h-1v3h-2v-3h1zM18 18h2v2h-1v2h-2v-2h1z');
        if (sky === 'snow')
            path('#edfbff', 'M5 18h2v1h1v2H7v1H5v-1H4v-2h1zM11 19h2v1h1v2h-1v1h-2v-1h-1v-2h1zM17 18h2v1h1v2h-1v1h-2v-1h-1v-2h1z');
        if (sky === 'mist')
            path('#c6e8f6', 'M2 18h15v1H2zM6 21h16v1H6z');
        if (sky === 'storm')
            path('#ffdc5a', 'M11 12h5v2h-2v2h3v2h-2v2h-2v2h-2v1H9v-2h1v-3H7v-2h2v-2h2z');
        return svg;
    }
    function el(parent, tag, cls, text = '') {
        const node = document.createElement(tag);
        node.className = cls;
        if (text)
            node.textContent = text;
        parent.append(node);
        return node;
    }
    function link(parent, label, href) {
        const a = el(parent, 'a', '', label);
        a.href = href;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        return a;
    }
    const locationSource = 'https://db-ip.com/', weatherSource = 'https://open-meteo.com/';
    const badge = document.createElement('div');
    badge.id = 'local-weather';
    const open = el(badge, 'button', 'lw-open');
    open.type = 'button';
    open.setAttribute('aria-haspopup', 'dialog');
    open.setAttribute('aria-controls', 'local-weather-dialog');
    const mini = el(open, 'span', 'lw-symbol');
    const line = el(open, 'span', 'lw-line');
    const city = el(line, 'b', 'lw-city'), temp = el(line, 'strong', 'lw-temp'), state = el(line, 'span', 'lw-sky');
    const credits = el(badge, 'span', 'lw-sources');
    link(credits, 'DB-IP', locationSource);
    link(credits, 'Open-Meteo', weatherSource);
    const hk = el(badge, 'span', 'lw-hk', '备用 ·\u00a0');
    el(hk, 'span', '', '香港');
    hk.append('天文台');
    tools.prepend(badge);
    const dialog = el(document.body, 'dialog', '');
    dialog.id = 'local-weather-dialog';
    dialog.setAttribute('aria-labelledby', 'lw-heading');
    const wrap = el(dialog, 'div', 'lw-panel');
    const head = el(wrap, 'div', 'lw-head');
    const title = el(head, 'h2', '');
    title.id = 'lw-heading';
    const close = el(head, 'button', 'lw-x', '×');
    close.type = 'button';
    close.setAttribute('aria-label', '关闭天气');
    close.autofocus = true;
    const area = el(wrap, 'p', 'lw-area');
    const current = el(wrap, 'div', 'lw-now');
    const glyph = el(current, 'span', 'lw-symbol'), reading = el(current, 'strong', ''), condition = el(current, 'span', '');
    const timestamp = el(wrap, 'p', 'lw-time');
    const status = el(wrap, 'p', 'lw-status');
    status.setAttribute('role', 'status');
    el(wrap, 'p', 'lw-note', '城市按当前网络出口估算。使用代理、漫游或移动网络时，显示的城市可能与你所在的位置不同。');
    const source = el(wrap, 'p', 'lw-cite');
    source.append('定位来自 ');
    link(source, 'DB-IP', locationSource);
    source.append('，天气来自 ');
    link(source, 'Open-Meteo', weatherSource);
    source.append('。地名与天气描述已本地化，温度按显示精度取整。');
    link(source, 'CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/');
    const hkSource = el(wrap, 'p', 'lw-cite', '备用天气由香港天文台经 DATA.GOV.HK 提供，知识产权归香港特别行政区政府及相关机构所有。');
    const retry = el(wrap, 'button', 'lw-refresh', '刷新天气');
    retry.type = 'button';
    const clock = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Hong_Kong', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    let local = null, harbour = null;
    let busy = false, failed = false, misses = 0, timer = 0, due = 0;
    let request;
    function render() {
        if (local && !fresh(local.at))
            local = null;
        if (harbour && !fresh(harbour.at))
            harbour = null;
        const report = local || (failed ? harbour : null);
        const backup = !!report && !local;
        const caption = report ? (backup ? '香港备用天气' : '所在地天气') : '所在地天气';
        badge.dataset.mode = local ? 'local' : backup ? 'backup' : 'empty';
        credits.hidden = !local;
        hk.hidden = !backup;
        const headline = report?.city || (busy ? '天气加载中' : '天气待更新');
        const small = report ? Math.round(report.temp) + '°' : '';
        city.textContent = headline;
        temp.textContent = small;
        state.textContent = report?.label || '';
        mini.replaceChildren(symbol(report?.sky || 'cloud', report?.day ?? true));
        const label = report ? caption + ' · ' + report.city + ' ' + small + 'C · ' + report.label : headline + '，点击查看详情';
        open.title = label;
        open.setAttribute('aria-label', label);
        title.textContent = caption;
        area.textContent = report?.area || '暂时没有可显示的地点';
        current.hidden = !report;
        timestamp.hidden = !report;
        if (report) {
            glyph.replaceChildren(symbol(report.sky, report.day));
            reading.textContent = Number(report.temp.toFixed(1)) + ' °C';
            condition.textContent = report.label + ' · ' + (report.day ? '白天' : '夜间');
            timestamp.textContent = '更新于 ' + clock.format(report.at) + '（香港时间）';
        }
        status.textContent = busy ? '正在更新所在地天气…' : failed ?
            (backup ? '暂时无法获取所在地天气，当前显示香港天气。' : '暂时无法获取所在地天气，请稍后重试。') : '';
        hkSource.hidden = !backup;
        retry.disabled = busy;
        retry.textContent = busy ? '更新中…' : failed ? '重新获取' : '刷新天气';
    }
    const schedule = (delay) => {
        clearTimeout(timer);
        due = Date.now() + delay;
        if (!document.hidden)
            timer = window.setTimeout(refresh, delay);
    };
    async function refresh() {
        if (document.hidden || request)
            return;
        const controller = request = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 9000);
        busy = true;
        render();
        try {
            const res = await fetch('/local-weather.json', { credentials: 'omit', cache: 'no-store', mode: 'same-origin',
                redirect: 'error', headers: { 'X-Naiwa-Weather': '1' }, signal: controller.signal });
            if (!res.ok)
                throw new Error();
            const next = readLocal(await res.json());
            if (request !== controller)
                return;
            if (controller.signal.aborted)
                throw new Error();
            if (!next)
                throw new Error();
            local = next;
            failed = false;
            misses = 0;
        }
        catch {
            if (request !== controller)
                return;
            local = null;
            failed = true;
            misses++;
        }
        finally {
            clearTimeout(timeout);
            if (request === controller) {
                request = undefined;
                busy = false;
                render();
                schedule(failed ? Math.min(300000, 30000 * 2 ** Math.min(4, misses - 1)) : 900000);
            }
        }
    }
    function suspend() {
        clearTimeout(timer);
        if (request) {
            request.abort();
            request = undefined;
            due = 0;
            busy = false;
        }
    }
    function resume() {
        if (document.hidden || request)
            return;
        const remaining = due - Date.now();
        if (remaining <= 0)
            void refresh();
        else
            schedule(remaining);
    }
    window.addEventListener('naiwa:weather', event => {
        harbour = readHarbour(event.detail);
        if (failed)
            render();
    });
    window.addEventListener('online', () => { void refresh(); });
    document.addEventListener('visibilitychange', () => document.hidden ? suspend() : resume());
    window.addEventListener('pagehide', suspend);
    window.addEventListener('pageshow', resume);
    retry.addEventListener('click', () => { void refresh(); });
    open.addEventListener('click', () => {
        render();
        if (!dialog.open)
            dialog.showModal();
    });
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', e => { if (e.target === dialog)
        dialog.close(); });
    render();
    resume();
})();
