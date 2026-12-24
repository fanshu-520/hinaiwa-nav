"use strict";
(() => {
    const stage = Number(document.documentElement.dataset.stage);
    const get = (id) => document.getElementById(id);
    const dialog = get('compass'), shelf = get('shelf');
    const needle = get('needle'), title = get('compass-title'), back = get('previous');
    const probe = document.querySelector('a.probe');
    const bookmarks = () => window.naiwaBookmarks?.read() ?? [];
    let posts = [], journal, weather = null;
    let toastTimer = 0, view = '', lastPost = '', loading = true;
    const icons = {
        star: 'M12 2l3 6.5 7 .9-5 5 1.3 7L12 18l-6.3 3.4 1.3-7-5-5 7-.9Z',
        book: 'M4 4h6l2 2 2-2h6v15h-6l-2 2-2-2H4Zm8 2v15',
        heart: 'M2 12h5l3-8 4 16 3-8h5',
        lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14.5v2',
        pen: 'M5 15 16 4q2-2 4 0t0 4L9 19l-6 2Zm9-9 4 4',
        frog: 'M7 9V7m10 2V7M6 14q6 7 12 0M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0',
        cup: 'M3 8h14v6a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6Zm14 1h2a3 3 0 0 1 0 6h-2M7 2v2m5-2v2',
        sky: 'M9 17h10a3.5 3.5 0 0 0 0-7 5.5 5.5 0 0 0-10 0 3.5 3.5 0 0 0 0 7ZM4 4l2 2M10 2v2M2 10h2',
        art: 'M3 4h18v16H3Zm0 13 6-6 4 4 2-2 6 6M16 8h1v1h-1Z',
        globe: 'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M2 12h20M12 2Q3 12 12 22Q21 12 12 2',
        map: 'M2 6l7-3 6 3 7-3v15l-7 3-6-3-7 3Zm7-3v15m6-12v15',
        wifi: 'M2 8q10-9 20 0M5 12q7-6 14 0M8 16q4-4 8 0M12 20h.01',
        save: 'M5 13v7h14v-7M12 2v13m-5-5 5 5 5-5'
    };
    function node(parent, tag, text = '', cls = '') {
        const el = document.createElement(tag);
        if (text)
            el.textContent = text;
        if (cls)
            el.className = cls;
        parent.append(el);
        return el;
    }
    function row(parent, label, action, icon, detail = '') {
        const el = typeof action === 'string' ? node(parent, 'a') : node(parent, 'button');
        if (el instanceof HTMLAnchorElement) {
            el.href = action;
            el.target = '_blank';
            el.rel = 'noopener noreferrer';
        }
        else {
            el.type = 'button';
            el.onclick = action;
        }
        if (icon) {
            const ns = 'http://www.w3.org/2000/svg';
            const svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
            svg.setAttribute('viewBox', '0 0 24 24');
            svg.setAttribute('aria-hidden', 'true');
            path.setAttribute('d', icons[icon]);
            svg.append(path);
            el.append(svg);
        }
        const caption = node(el, 'span', label, 'caption');
        if (detail)
            node(caption, 'small', detail);
        return el;
    }
    function notice(message) {
        const toast = get('toast');
        (dialog.open ? dialog : document.body).append(toast);
        toast.textContent = message;
        toast.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = window.setTimeout(() => { toast.hidden = true; }, 3500);
    }
    function readJournal() {
        return journal ??= new Promise(resolve => {
            loading = true;
            const req = new XMLHttpRequest();
            req.open('GET', '/blog/rss.xml');
            req.responseType = 'document';
            req.overrideMimeType('application/xml');
            req.timeout = 7000;
            req.onloadend = () => {
                const list = [], seen = new Set();
                if (req.status === 200 && req.responseXML) {
                    const canonical = document.querySelector('link[rel="canonical"]');
                    const site = new URL(canonical.href).origin;
                    for (const item of req.responseXML.querySelectorAll('channel > item')) {
                        try {
                            const tag = (s) => item.querySelector(s)?.textContent?.trim() || '';
                            const title = tag('title'), dest = new URL(tag('link'), site);
                            if (!title || dest.origin !== site || !/^\/blog\/[a-z0-9-]+\/$/.test(dest.pathname))
                                continue;
                            if (seen.has(dest.pathname))
                                continue;
                            const date = new Date(tag('pubDate')).toISOString().slice(0, 10);
                            seen.add(dest.pathname);
                            list.push({ title: title.slice(0, 160), url: dest.pathname, date, ai: /^【AI 生成】/.test(tag('description')) });
                        }
                        catch { }
                    }
                }
                posts = list;
                loading = false;
                if (posts.length) {
                    const latest = get('newest');
                    latest.textContent = '最新 · ' + posts[0].title;
                    latest.title = posts[0].title;
                }
                else
                    journal = undefined;
                if (dialog.open && (view === 'home' || view === 'posts') && !shelf.contains(document.activeElement))
                    render();
                resolve(list);
            };
            req.send();
        });
    }
    Object.assign(window, { naiwaJournal: readJournal });
    function randomPost() {
        if (!posts.length) {
            notice(loading ? '正在读取文章，请稍后再点一次。' : '暂时读不到订阅，正在重试。');
            void readJournal();
            return;
        }
        const pool = posts.length > 1 ? posts.filter(p => p.url !== lastPost) : posts;
        lastPost = pool[Math.floor(Math.random() * pool.length)].url;
        window.open(lastPost, '_blank', 'noopener,noreferrer');
    }
    function summarize() {
        const list = bookmarks(), pinned = list.filter(i => i.pinned).length;
        get('saved-count').textContent = list.length ? list.length + ' 个网站' + (pinned ? ' · ' + pinned + ' 个置顶' : ' · 搜索与管理') : '管理本机常用链接';
        if (dialog.open && view === 'home')
            render();
    }
    function openView(name, heading) {
        view = name;
        title.textContent = heading;
        shelf.replaceChildren();
        shelf.scrollTop = 0;
        needle.hidden = name !== 'home';
        back.hidden = name === 'home';
        if (!dialog.open)
            dialog.showModal();
        if (name !== 'home')
            back.focus();
    }
    function home(focus = false) {
        openView('home', '探索维港');
        needle.value = '';
        render();
        if (focus)
            needle.focus();
        else
            get('dismiss').focus();
    }
    function closeThen(fn) { dialog.close(); fn(); }
    function retry(fn) { row(node(shelf, 'div', '', 'pair'), '重试', fn); }
    function articles() {
        openView('posts', '个人博客');
        if (!posts.length)
            void readJournal();
        render();
    }
    const actions = [
        { key: 'star', name: '我的收藏', fn: () => closeThen(() => get('shortcuts').click()), tags: '书签 备份 导入 导出' },
        { key: 'book', name: '全部文章', fn: articles, tags: '博客 归档' },
        { key: 'heart', name: '哪吒探针', fn: probe.href, tags: '服务器 状态 监控 nezha' },
        { key: 'frog', name: '和奶蛙打招呼', fn: () => closeThen(() => window.dispatchEvent(new Event('naiwa:pet'))), tags: '对话 奶蛙' }
    ];
    for (const [id, tags] of [['honey-direct', '蜜罐 安全 SSH honeypot'], ['oci-direct', '甲骨文 云主机 Oracle Cloud A1']]) {
        const link = get(id);
        if (link?.href)
            actions.push({ key: 'lock', name: link.textContent.trim(), fn: link.href, tags: tags + ' Cloudflare Access' });
    }
    if (stage >= 2) {
        actions.push({ key: 'cup', name: '随机读一篇', fn: randomPost, tags: '咖啡 博客' }, { key: 'art', name: '维港壁纸', fn: wallpapers, tags: '下载 手机 电脑' }, { key: 'sky', name: '天气与节日', fn: settings, tags: '香港 天文台 生日 日出 日落' });
        window.addEventListener('naiwa:coffee', randomPost);
    }
    if (stage >= 3) {
        const maps = (detail) => () => {
            if (dialog.open)
                dialog.close();
            window.dispatchEvent(new CustomEvent('naiwa:maps', { detail }));
        };
        if (stage >= 4) {
            get('travel-direct').onclick = maps('travel');
            get('visits-direct').onclick = maps('visits');
            get('events-direct').onclick = settings;
            window.addEventListener('naiwa:network', network);
        }
        actions.push({ key: 'map', name: '旅行足迹', fn: maps('travel'), tags: '地图 博客' }, { key: 'globe', name: '访客地图', fn: maps('visits'), tags: '统计 国家 地区' }, { key: 'wifi', name: '我的网络', fn: network, tags: '出口 IP IPv4 IPv6 运营商 ASN' }, { key: 'save', name: '安装到桌面', fn: () => closeThen(() => window.dispatchEvent(new Event('naiwa:install'))), tags: 'PWA 离线' });
    }
    function render() {
        shelf.replaceChildren();
        const query = view === 'home' ? needle.value.trim().toLowerCase() : '';
        const match = (s) => s.toLowerCase().includes(query);
        if (view === 'home') {
            const options = actions.filter(a => match(a.name + ' ' + a.tags));
            const list = bookmarks().filter(b => match([b.name, b.url, b.group].join(' ')) && (query || b.pinned));
            if (list.length) {
                node(shelf, 'h3', query ? '我的收藏' : '置顶网站');
                for (const b of list.slice(0, query ? 50 : 4)) {
                    const host = new URL(b.url).host;
                    row(shelf, b.name || host, b.url, 'star', [b.group, b.name ? host : ''].filter(Boolean).join(' · '));
                }
            }
            if (options.length) {
                node(shelf, 'h3', '快捷操作');
                const grid = node(shelf, 'div', '', 'group');
                for (const a of options)
                    row(grid, a.name, a.fn, a.key);
            }
        }
        else
            row(shelf, '进入博客首页', '/blog/', 'book');
        const list = posts.filter(p => match(p.title + ' ' + p.date));
        if (list.length) {
            node(shelf, 'h3', query ? '文章 · ' + list.length : view === 'home' ? '最近更新' : '全部文章 · ' + list.length);
            for (const p of list.slice(0, query || view === 'posts' ? list.length : 3)) {
                const entry = row(shelf, p.title, p.url, 'pen', p.ai ? 'AI 生成' : '');
                entry.classList.add('post');
                node(entry, 'time', view === 'home' ? p.date.slice(5) : p.date).dateTime = p.date;
            }
        }
        else if (!shelf.children.length || view === 'posts') {
            node(shelf, 'p', loading ? '正在读取文章…' : posts.length ? '没有找到匹配的内容。' : '暂时无法读取文章列表。');
            if (view === 'posts' && !loading)
                retry(articles);
        }
    }
    function settings() {
        openView('weather', '天气与节日');
        const hhmm = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
        const sun = naiwaSolarPeriod(new Date());
        const words = { clear: '天晴', cloudy: '多云', rain: '有雨', thunder: '雷雨', fog: '有雾' };
        node(shelf, 'h3', '香港 · 维多利亚港');
        const time = weather && new Date(weather.at).toLocaleTimeString('zh-CN', { timeZone: 'Asia/Hong_Kong', hour: '2-digit', minute: '2-digit' });
        node(shelf, 'p', weather ? words[weather.condition] + ' · ' + weather.temp + ' °C　香港天文台 ' + time + ' 更新' : '暂时没有最新天气，保留维港原景。');
        node(shelf, 'p', '日出约 ' + hhmm(sun.sunrise) + '　日落约 ' + hhmm(sun.sunset) + '（香港时间）');
        node(shelf, 'h3', '生日彩蛋');
        node(shelf, 'p', '只需填写月日，如 08-16。生日保存在当前浏览器，按香港时间庆祝。');
        const pair = node(shelf, 'div', '', 'pair'), date = node(pair, 'input');
        date.maxLength = 5;
        date.placeholder = 'MM-DD';
        date.setAttribute('aria-label', '生日月日');
        try {
            date.value = localStorage.getItem('naiwa:birthday') || '';
        }
        catch { }
        const result = node(shelf, 'p');
        result.setAttribute('role', 'status');
        function save(value) {
            if (value && (!/^\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse('2000-' + value)) ||
                new Date('2000-' + value).toISOString().slice(5, 10) !== value)) {
                result.textContent = '请填写有效的月日，如 08-16。';
                return;
            }
            try {
                if (value)
                    localStorage.setItem('naiwa:birthday', value);
                else
                    localStorage.removeItem('naiwa:birthday');
                date.value = value;
                window.dispatchEvent(new Event('naiwa:birthday'));
                result.textContent = value ? '已保存，生日当天见！' : '已清除生日。';
            }
            catch {
                result.textContent = '浏览器不允许保存设置。';
            }
        }
        row(pair, '保存', () => save(date.value.trim()));
        row(pair, '清除', () => save(''));
        node(shelf, 'p', '圣诞有飘雪，12 月 31 日最后一分钟有跨年倒数，元旦和春节有烟花。');
        node(shelf, 'p', '天气资料由香港天文台经 DATA.GOV.HK 提供，知识产权归香港特别行政区政府及相关机构所有。场景仅供欣赏。');
    }
    function wallpapers() {
        openView('art', '维港壁纸');
        for (const day of [true, false]) {
            const file = day ? 'harbour-day' : 'harbour', label = day ? '维港白昼' : '维港夜色';
            const img = node(shelf, 'img', '', 'preview');
            img.alt = label;
            img.src = '/assets/' + file + '.webp';
            const group = node(shelf, 'div', '', 'group');
            const desktop = row(group, '电脑原图', img.src, 'save', '1672 × 941');
            desktop.download = file + '.webp';
            row(group, '手机竖版', async () => {
                try {
                    await img.decode();
                    const canvas = document.createElement('canvas');
                    canvas.width = 1080;
                    canvas.height = 1920;
                    const ctx = canvas.getContext('2d');
                    ctx.imageSmoothingEnabled = false;
                    const w = img.naturalHeight * 9 / 16;
                    ctx.drawImage(img, (img.naturalWidth - w) * .93, 0, w, img.naturalHeight, 0, 0, 1080, 1920);
                    canvas.toBlob(blob => {
                        if (!blob)
                            return notice('图片生成失败。');
                        const a = document.createElement('a');
                        a.download = file + '-phone.png';
                        a.href = URL.createObjectURL(blob);
                        a.click();
                        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
                    }, 'image/png');
                }
                catch {
                    notice('图片暂时不可用。');
                }
            }, 'save', '1080 × 1920');
        }
    }
    async function network() {
        openView('network', '我的网络');
        const info = node(shelf, 'p', '正在读取这次连接的出口信息…');
        info.setAttribute('role', 'status');
        try {
            const response = await fetch('/network.json', { headers: { 'X-Naiwa-Network': '1' }, credentials: 'omit', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(6000) });
            if (!response.ok)
                throw new Error();
            const data = await response.json();
            if (!info.isConnected)
                return;
            if (![4, 6].includes(data.version) || typeof data.ip !== 'string')
                throw new Error();
            const country = /^[A-Z]{2}$/.test(data.country) && data.country !== 'XX' ? new Intl.DisplayNames(['zh-CN'], { type: 'region' }).of(data.country) : '未知地区';
            info.textContent = [country, 'IPv' + data.version, '当前连接'].join(' · ');
            node(shelf, 'h3', '出口网络');
            node(shelf, 'p', data.asn ? 'AS' + data.asn + ' · ' + (data.operator || '未知运营商') : '暂无运营商资料');
            const status = node(shelf, 'p', '已隐藏公网地址');
            status.style.overflowWrap = 'anywhere';
            const control = row(shelf, '显示公网 IP', () => {
                const reveal = control.textContent === '显示公网 IP';
                status.textContent = reveal ? data.ip : '已隐藏公网地址';
                control.textContent = reveal ? '隐藏公网 IP' : '显示公网 IP';
            });
            node(shelf, 'p', '只显示本次访问使用的协议和出口。使用代理时，显示的是代理出口。归属网络来自本机 IPtoASN 数据库。');
        }
        catch {
            if (!info.isConnected)
                return;
            info.textContent = '暂时无法读取出口网络。请稍后重试。';
            retry(network);
        }
    }
    const fallback = '查看服务器状态';
    let generation = 0, timer = 0;
    async function update() {
        const index = ++generation;
        clearTimeout(timer);
        if (document.hidden)
            return;
        const label = get('probe-summary');
        let data;
        try {
            const r = await fetch('/harbour.json', { cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(5500) });
            if (r.ok)
                data = await r.json();
        }
        catch { }
        if (index !== generation)
            return;
        const p = data?.probe;
        if (p && p.total > 0 && Number.isInteger(p.online) && Number.isInteger(p.total) &&
            p.online >= 0 && p.online <= p.total && Number.isFinite(p.at) && Math.abs(Date.now() - p.at) < 120000) {
            label.textContent = p.online + ' / ' + p.total + ' 节点在线';
            label.dataset.ok = String(p.online === p.total);
        }
        else {
            label.textContent = fallback;
            delete label.dataset.ok;
        }
        if (stage >= 2) {
            weather = data?.weather && Math.abs(Date.now() - data.weather.at) < 7200000 ? data.weather : null;
            window.dispatchEvent(new CustomEvent('naiwa:weather', { detail: weather }));
        }
        timer = window.setTimeout(update, 60000);
    }
    document.addEventListener('visibilitychange', update);
    const ownerEntry = get('owner-entry'), ownerLabel = get('owner-label');
    let ownerCheck = 0;
    function resetOwner() {
        ++ownerCheck;
        ownerEntry.href = '/account/';
        ownerLabel.textContent = '站长登录';
    }
    async function refreshOwner() {
        resetOwner();
        const check = ownerCheck;
        try {
            if (document.hidden || localStorage.getItem('naiwa.owner.hint') !== '1')
                return;
            const response = await fetch('/account/owner/session', {
                method: 'GET', mode: 'same-origin', credentials: 'same-origin', cache: 'no-store', redirect: 'manual',
                signal: AbortSignal.timeout(5000)
            });
            if (response.status !== 200 || (await response.json())?.role !== 'owner')
                return;
            if (check !== ownerCheck || document.hidden || localStorage.getItem('naiwa.owner.hint') !== '1')
                return;
            ownerEntry.href = '/account/owner/';
            ownerLabel.textContent = '站长中心';
        }
        catch { }
    }
    if (ownerEntry && ownerLabel) {
        window.addEventListener('pageshow', refreshOwner);
        window.addEventListener('pagehide', resetOwner);
        document.addEventListener('visibilitychange', refreshOwner);
        window.addEventListener('storage', event => {
            if (event.key === null || (event.key === 'naiwa.owner.hint' && event.newValue !== '1'))
                resetOwner();
        });
    }
    document.addEventListener('keydown', e => {
        if (e.isComposing || e.altKey || e.shiftKey || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'k')
            return;
        if (document.querySelector('dialog[open]') && !dialog.open)
            return;
        e.preventDefault();
        home(true);
    });
    needle.addEventListener('input', () => { shelf.scrollTop = 0; render(); });
    dialog.addEventListener('keydown', e => {
        if (e.isComposing || !['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key))
            return;
        const choices = Array.from(shelf.querySelectorAll('a,button'));
        if (!choices.length)
            return;
        if (e.key === 'Enter') {
            if (document.activeElement === needle && needle.value.trim()) {
                e.preventDefault();
                choices[0].click();
            }
            return;
        }
        if (document.activeElement !== needle && !choices.includes(document.activeElement))
            return;
        e.preventDefault();
        const at = choices.indexOf(document.activeElement);
        if (at === 0 && e.key === 'ArrowUp' && !needle.hidden)
            needle.focus();
        else
            choices[(at + (e.key === 'ArrowDown' ? 1 : at < 0 ? 0 : -1) + choices.length) % choices.length].focus();
    });
    dialog.addEventListener('click', e => { if (e.target === dialog)
        dialog.close(); });
    dialog.addEventListener('close', () => { if (!dialog.open) {
        shelf.replaceChildren();
        needle.value = '';
    } });
    get('dismiss').onclick = () => dialog.close();
    back.onclick = () => home();
    get('find').onclick = () => home(true);
    get('explore').onclick = () => home();
    if (navigator.platform.startsWith('Mac'))
        document.querySelector('kbd').textContent = '⌘ K';
    document.querySelector('.quick').hidden = false;
    window.addEventListener('naiwa:bookmarks', summarize);
    window.addEventListener('online', () => { void update(); void readJournal(); });
    summarize();
    void readJournal();
    void update();
})();
