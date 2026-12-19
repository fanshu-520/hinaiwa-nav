"use strict";
(() => {
    const tools = document.querySelector('header .tools');
    if (!tools || document.getElementById('local-network'))
        return;
    const names = [
        [/^(?:CHINANET|CHINA[ -]?TELECOM|CTGNET|CN2-)/i, '中国电信'],
        [/^(?:CHINA169|CHINA[ -]?UNICOM|CNCGROUP|UNICOM-)/i, '中国联通'],
        [/^(?:CMNET|CHINA[ -]?MOBILE|CMI-INT)/i, '中国移动'],
        [/^CERNET/i, '教育网'], [/^CLOUDFLARE/i, 'Cloudflare'],
        [/^ORACLE(?:-|\s|$)/i, 'Oracle'], [/^AMAZON(?:-|\s|$)/i, 'Amazon'],
        [/^DIGITALOCEAN/i, 'DigitalOcean'], [/^GOOGLE(?:-|\s|$)/i, 'Google'],
        [/^MICROSOFT(?:-|\s|$)/i, 'Microsoft'], [/^SINGTEL(?:-|\s|$)/i, 'Singtel']
    ];
    function shortName(value, asn) {
        const fallback = typeof asn === 'number' && Number.isInteger(asn) && asn > 0 && asn < 4294967295 ? 'AS' + asn : '我的网络';
        if (typeof value !== 'string' || value.length > 256 || !/\p{L}/u.test(value) ||
            /[\p{Cc}\p{Cf}<>:/\\]|\d+\s*\.\s*\d+/u.test(value))
            return fallback;
        const label = value.trim();
        const alias = names.find(([pattern]) => pattern.test(label));
        if (alias)
            return alias[1];
        const name = label.split(/[,，(（]/, 1)[0].trim().replace(/[- ](?:ASN?|INC\.?|LTD\.?)$/i, '');
        if (!name)
            return fallback;
        const letters = Array.from(name);
        return letters.length > 14 ? letters.slice(0, 13).join('') + '…' : name;
    }
    const badges = document.createElement('div');
    badges.id = 'local-badges';
    const weather = document.getElementById('local-weather');
    if (weather)
        badges.append(weather);
    const button = document.createElement('button');
    button.id = 'local-network';
    button.type = 'button';
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', 'compass');
    const ns = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(ns, 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', 'M2.2 8.9a15 15 0 0 1 19.6 0M5.4 12.2a10 10 0 0 1 13.2 0M8.7 15.5a5 5 0 0 1 6.6 0M12 19h.01');
    icon.append(path);
    const operator = document.createElement('b');
    const protocol = document.createElement('span');
    button.append(icon, operator, protocol);
    button.addEventListener('click', () => window.dispatchEvent(new Event('naiwa:network')));
    badges.append(button);
    tools.prepend(badges);
    function show(name = '我的网络', family = '') {
        operator.textContent = name;
        protocol.textContent = family || '网络';
        button.dataset.ready = family ? 'yes' : 'no';
        button.title = [...new Set(['我的网络', name, family].filter(Boolean))].join(' · ');
        button.setAttribute('aria-label', button.title + '，查看连接详情');
    }
    let generation = 0, timer = 0, away = false;
    let due = 0;
    function schedule() {
        window.clearTimeout(timer);
        if (document.hidden || away || due === null)
            return;
        const remaining = due - Date.now();
        if (remaining <= 0)
            void update();
        else
            timer = window.setTimeout(update, remaining);
    }
    async function update() {
        window.clearTimeout(timer);
        const ticket = ++generation;
        if (document.hidden || away) {
            due = 0;
            return;
        }
        due = null;
        let delay = 60000;
        try {
            const response = await fetch('/network.json', { mode: 'same-origin', credentials: 'omit', cache: 'no-store',
                headers: { 'X-Naiwa-Network': 'summary' }, redirect: 'error', signal: AbortSignal.timeout(6000) });
            if (!response.ok)
                throw new Error();
            const data = await response.json();
            if (ticket !== generation)
                return;
            if (data?.version !== 4 && data?.version !== 6)
                throw new Error();
            show(shortName(data.operator, data.asn), 'IPv' + data.version);
            delay = 300000;
        }
        catch {
            if (ticket === generation)
                show();
        }
        finally {
            if (ticket === generation) {
                due = Date.now() + delay;
                schedule();
            }
        }
    }
    window.addEventListener('offline', () => {
        generation++;
        show();
        due = Date.now() + 60000;
        schedule();
    });
    window.addEventListener('online', () => { void update(); });
    window.addEventListener('pagehide', () => { away = true; generation++; window.clearTimeout(timer); });
    window.addEventListener('pageshow', event => {
        if (away || event.persisted) {
            away = false;
            void update();
        }
    });
    document.addEventListener('visibilitychange', schedule);
    show();
    void update();
})();
