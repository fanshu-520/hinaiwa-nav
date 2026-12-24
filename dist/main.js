"use strict";
(() => {
    const key = 'hinaiwa-theme';
    const variant = 'naiwa:twilight';
    const root = document.documentElement;
    const extended = root.dataset.stage !== '1' && typeof naiwaSolarPeriod === 'function';
    const tint = document.querySelector('meta[name="theme-color"]');
    let preference = 'auto';
    let timer;
    let toggle = null;
    let choice = null;
    let memoryOnly = false;
    function apply() {
        const now = new Date();
        const period = preference !== 'auto' ? preference :
            extended ? naiwaSolarPeriod(now).period :
                now.getHours() >= 7 && now.getHours() < 19 ? 'light' : 'dark';
        const light = period === 'light' || period === 'dawn';
        const theme = light ? 'light' : 'dark';
        if (root.dataset.period !== period)
            root.dataset.period = period;
        if (root.dataset.theme !== theme) {
            root.dataset.theme = theme;
            tint.content = light ? '#e4f3ff' : '#1e2685';
        }
        if (toggle && choice) {
            toggle.title = light ? '切换到深色' : '切换到亮色';
            toggle.setAttribute('aria-label', toggle.title);
            choice.value = preference;
        }
        clearTimeout(timer);
        if (preference === 'auto' && !document.hidden) {
            timer = window.setTimeout(apply, 60000 - now.getSeconds() * 1000 - now.getMilliseconds());
        }
    }
    function restore() {
        if (!memoryOnly) {
            try {
                const stored = localStorage.getItem(key);
                const extra = extended ? localStorage.getItem(variant) : null;
                preference = stored === 'light' ? extra === 'dawn' ? 'dawn' : 'light' :
                    stored === 'dark' ? extra === 'dusk' ? 'dusk' : 'dark' : 'auto';
            }
            catch {
                memoryOnly = true;
            }
        }
        apply();
    }
    function choose(value) {
        preference = value === 'light' || value === 'dark' || value === 'dawn' || value === 'dusk' ? value : 'auto';
        try {
            if (preference === 'dawn' || preference === 'dusk')
                localStorage.setItem(variant, preference);
            else
                localStorage.removeItem(variant);
            if (preference === 'auto')
                localStorage.removeItem(key);
            else
                localStorage.setItem(key, preference === 'dawn' ? 'light' : preference === 'dusk' ? 'dark' : preference);
            memoryOnly = false;
        }
        catch {
            memoryOnly = true;
        }
        apply();
    }
    restore();
    document.addEventListener('DOMContentLoaded', () => {
        toggle = document.querySelector('#theme-toggle');
        choice = document.querySelector('#theme-choice');
        if (!extended && choice.options) {
            for (const option of [...choice.options]) {
                if (option.value === 'auto')
                    option.textContent = '自动（07:00–19:00 亮色）';
                if (option.value === 'dawn' || option.value === 'dusk')
                    option.remove();
            }
            const note = '主题设置（按设备当地时间）';
            choice.setAttribute('aria-label', note);
            if (choice.parentElement)
                choice.parentElement.title = note;
        }
        toggle.addEventListener('click', () => choose(root.dataset.theme === 'light' ? 'dark' : 'light'));
        choice.addEventListener('change', () => choose(choice.value));
        apply();
        document.querySelector('.theme-control').hidden = false;
    });
    window.addEventListener('storage', event => {
        if (event.key === key || event.key === variant || event.key === null)
            restore();
    });
    window.addEventListener('pageshow', restore);
    document.addEventListener('visibilitychange', restore);
})();
document.addEventListener('DOMContentLoaded', () => {
    const time = document.querySelector('#clock');
    const hkt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Hong_Kong',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
    function tick() {
        const now = new Date();
        time.dateTime = now.toISOString();
        time.textContent = hkt.format(now);
    }
    let ticking;
    function runClock() {
        clearInterval(ticking);
        if (document.hidden)
            return;
        tick();
        ticking = window.setInterval(tick, 1000);
    }
    runClock();
    document.addEventListener('visibilitychange', runClock);
    const years = document.querySelector('[data-years]');
    if (years) {
        const year = new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'Asia/Hong_Kong' }).format(new Date());
        if (Number(year) > 2026)
            years.textContent = '2026–' + year;
    }
    const mode = document.querySelector('#mode');
    const page = document.querySelector('.page');
    const nav = document.querySelector('nav');
    function setScenery(active) {
        page.classList.toggle('quiet', active);
        mode.setAttribute('aria-pressed', String(active));
        mode.title = active ? '返回导航' : '欣赏风景';
        mode.setAttribute('aria-label', mode.title);
        nav.inert = active;
    }
    mode.hidden = false;
    mode.addEventListener('click', () => setScenery(!page.classList.contains('quiet')));
    document.addEventListener('keydown', ev => {
        if (ev.key === 'Escape' && page.classList.contains('quiet'))
            setScenery(false);
    });
    startVisitors();
    startHarbour(document.querySelector('#sky'), document.querySelector('#view'), document.querySelector('#motion'));
    revealOnScroll('.tile');
});
function startVisitors() {
    const strip = document.querySelector('#visitors');
    if (!strip)
        return;
    const fields = strip.querySelectorAll('strong');
    const format = new Intl.NumberFormat('zh-CN');
    let timer;
    let request;
    let atlasSent = false;
    async function recordAtlas() {
        if (atlasSent || !(Number(document.documentElement?.dataset?.stage) >= 3))
            return;
        atlasSent = true;
        try {
            await fetch('/atlas.json', {
                credentials: 'omit', cache: 'no-store', mode: 'same-origin', redirect: 'error',
                headers: { 'X-Naiwa-Atlas': '1' }, signal: AbortSignal.timeout(4000)
            });
        }
        catch { }
    }
    async function refresh(count) {
        if (document.visibilityState !== 'visible')
            return;
        if (count)
            void recordAtlas();
        timer = window.setTimeout(() => refresh(true), count ? 30000 : 5000);
        request?.abort();
        const controller = request = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 4000);
        try {
            const response = await fetch('/visitors.json', {
                credentials: 'omit', cache: 'no-store', mode: 'same-origin', redirect: 'error',
                headers: count ? { 'X-Naiwa-Visit': '1' } : {}, signal: controller.signal
            });
            if (!response.ok)
                throw new Error('Visitor service unavailable');
            const data = await response.json();
            const values = [data.online, data.today, data.total];
            if (!values.every(n => Number.isSafeInteger(n) && n >= 0))
                throw new Error('Invalid counts');
            if (request !== controller || controller.signal.aborted)
                return;
            fields.forEach((field, i) => { field.textContent = format.format(values[i]); });
            strip.hidden = false;
        }
        catch {
            if (request === controller)
                strip.hidden = true;
        }
        finally {
            clearTimeout(timeout);
            if (request === controller)
                request = undefined;
        }
    }
    function stop() {
        clearTimeout(timer);
        timer = undefined;
        request?.abort();
        request = undefined;
    }
    function resume() {
        if (document.visibilityState !== 'visible')
            stop();
        else if (timer === undefined)
            void refresh(false);
    }
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pagehide', stop);
    window.addEventListener('pageshow', resume);
    resume();
}
function revealOnScroll(selector) {
    const root = document.documentElement;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    if (!('IntersectionObserver' in window) || reduced.matches || root.classList.contains('still'))
        return;
    const nodes = [...document.querySelectorAll(selector)];
    if (!nodes.length)
        return;
    const peek = [];
    const observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
            if (!entry.isIntersecting)
                continue;
            observer.unobserve(entry.target);
            entry.target.classList.add('float-in');
        }
    }, { rootMargin: '0px 0px 8px 0px' });
    const positions = nodes.map(node => node.getBoundingClientRect());
    nodes.forEach((node, i) => {
        const box = positions[i];
        if (box.bottom <= 0 || box.top < 0)
            return;
        if (box.top >= innerHeight + (node.matches('.tile') ? 50 : 0)) {
            observer.observe(node);
        }
        else if (scrollY < 2 && (node.matches('.tile,.card') || box.bottom > innerHeight - 14)) {
            node.classList.add('peek');
            peek.push(node);
        }
    });
    function release() {
        for (const node of peek) {
            node.classList.remove('peek');
            node.classList.add('float-up');
        }
        peek.length = 0;
        window.removeEventListener('scroll', onScroll);
        window.removeEventListener('resize', release);
        document.removeEventListener('focusin', focus);
    }
    function onScroll() { if (scrollY > 1)
        release(); }
    function focus(e) {
        if (e.target instanceof Element && e.target.matches(':focus-visible') && e.target.closest('.peek'))
            release();
    }
    if (peek.length) {
        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', release);
        document.addEventListener('focusin', focus);
    }
}
function startHarbour(canvas, background, button) {
    const ctx = canvas.getContext('2d');
    if (!ctx)
        return;
    const root = document.documentElement;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const key = 'naiwa:still';
    const sky = createSky(ctx);
    const waterfront = createWaterfront(ctx);
    const stage = typeof createNaiwaScene === 'function' ? createNaiwaScene(ctx, background) : null;
    let stopped = reduced.matches, visible = false, frame = 0;
    let painting = '', ready = false;
    let last = -1, next = 0, seconds = 0, interval = 1000 / 30;
    let width = 0, height = 0, left = 0, top = 0, scale = 1;
    try {
        stopped ||= localStorage.getItem(key) === 'yes';
    }
    catch { }
    function fit() {
        width = canvas.clientWidth;
        height = canvas.clientHeight;
        if (!width || !height)
            return;
        const position = getComputedStyle(background).backgroundPosition.split(' ');
        const dpr = Math.min(devicePixelRatio, 1.75, Math.sqrt(2400000 / (width * height)));
        scale = Math.max(width / 1672, height / 941);
        left = (width - 1672 * scale) * parseFloat(position[0]) / 100;
        top = (height - 941 * scale) * parseFloat(position[1]) / 100;
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        ctx.setTransform(scale * dpr, 0, 0, scale * dpr, left * dpr, top * dpr);
        ctx.imageSmoothingEnabled = false;
        stage?.fit(width, height, left, top, scale);
        interval = 1000 / (width < 720 ? 24 : 30);
    }
    function clear() {
        ctx.clearRect(-left / scale - 2, -top / scale - 2, width / scale + 4, height / scale + 4);
    }
    function paint(now) {
        frame = requestAnimationFrame(paint);
        if (now + .5 < next || !width || !height)
            return;
        if (last >= 0)
            seconds += Math.min(now - last, 120) / 1000;
        last = now;
        next = now - next >= interval ? now + interval : next + interval;
        clear();
        const day = root.dataset.theme === 'light';
        ctx.save();
        sky(seconds, day);
        ctx.restore();
        ctx.save();
        waterfront(seconds, day, stage?.wheel(seconds));
        ctx.restore();
        stage?.paint(seconds, day);
    }
    function schedule() {
        cancelAnimationFrame(frame);
        last = -1;
        next = 0;
        clear();
        root.classList.toggle('still', stopped);
        stage?.pause(stopped);
        button.title = stopped ? '开启动效' : '暂停动效';
        button.setAttribute('aria-label', button.title);
        if (!stopped && visible && ready && !document.hidden)
            frame = requestAnimationFrame(paint);
    }
    function follow() {
        const url = /url\("?(.+?)"?\)/.exec(getComputedStyle(background).backgroundImage)?.[1] || '';
        if (url !== painting) {
            painting = url;
            ready = false;
            const art = new Image();
            art.onload = art.onerror = () => { if (url === painting) {
                ready = true;
                schedule();
            } };
            art.src = url;
        }
        schedule();
    }
    new ResizeObserver(fit).observe(background);
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; schedule(); }).observe(canvas);
    new MutationObserver(follow).observe(root, { attributeFilter: ['data-theme', 'data-period'] });
    document.addEventListener('visibilitychange', schedule);
    reduced.addEventListener('change', () => {
        stopped = reduced.matches;
        try {
            stopped ||= localStorage.getItem(key) === 'yes';
        }
        catch { }
        schedule();
    });
    window.addEventListener('storage', event => {
        if (event.key !== key && event.key !== null)
            return;
        stopped = reduced.matches || event.newValue === 'yes';
        schedule();
    });
    button.hidden = false;
    button.addEventListener('click', () => {
        stopped = !stopped;
        try {
            localStorage.setItem(key, stopped ? 'yes' : 'no');
        }
        catch { }
        schedule();
    });
    fit();
    follow();
}
function createSky(ctx) {
    let seed = 128;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const sprite = (width, height) => {
        const c = document.createElement('canvas');
        c.width = width;
        c.height = height;
        return c.getContext('2d');
    };
    const clouds = [0, 1, 2].map(i => {
        const g = sprite(156, 39);
        for (let j = 0; j < 75; j++) {
            const x = 10 + random() * 136;
            const bank = .5 + .5 * Math.sin(x / (10 + 3 * i) + i * 2);
            const height = Math.sin(x * Math.PI / 156) * (4 + bank * 9);
            const y = 35 - x * .14 - random() * height + (j % 8 === 0 ? 3 : 0);
            const w = 2 + random() * 7;
            const h = .5 + random() * height * .42;
            for (let dy = -Math.floor(h); dy <= h; dy++) {
                const half = Math.round(w * Math.sqrt(1 - (dy / h) ** 2));
                g.fillStyle = dy < -h * .35 ? '#fffbe6' : dy < h * .22 ? '#fffdf9' : '#e0efff';
                g.globalAlpha = .5 + random() * .39;
                g.fillRect(Math.round(x + random() * 2) - half, Math.round(y) + dy, 2 * half + 1, 1);
            }
        }
        return g.canvas;
    });
    const banks = [
        [20, 80, 1.45, 6, .48], [712, 41, 2.3, 10, .81], [1150, 171, 1.64, 7, .5],
        [1370, 10, 1.8, 9, .64], [468, 233, 1.54, 5, .47]
    ];
    const gulls = Array.from({ length: 13 }, (_, pose) => {
        const g = sprite(36, 24);
        const lift = (pose - 6) / 6;
        for (let d = 0; d < 16; d++) {
            const bend = Math.sin(d / 15 * Math.PI);
            const y = Math.round(11 - lift * d * .59 - 3 * bend);
            const h = d >= 13 ? 1 : d < 6 ? 3 : 2;
            for (const x of [17 - d, 18 + d]) {
                g.fillStyle = '#34517a';
                g.fillRect(x, y, 1, h + (d < 11 ? 2 : 1));
                if (d < 13) {
                    g.fillStyle = lift < -.3 ? '#c1d9f1' : '#fffef5';
                    g.fillRect(x, y, 1, h);
                }
            }
        }
        g.fillStyle = '#385075';
        g.fillRect(15, 12, 6, 3);
        g.fillStyle = '#fffef9';
        g.fillRect(15, 11, 6, 3);
        g.fillRect(14, 10, 3, 3);
        g.fillStyle = '#f1a447';
        g.fillRect(12, 12, 2, 1);
        return g.canvas;
    });
    const flock = [[0, 0, 1.12], [56, -20, .84], [98, 13, .96], [159, -5, .67]];
    function daylight(t, narrow) {
        for (let i = 0; i < banks.length; i++) {
            const [x, y, scale, speed, alpha] = banks[i];
            ctx.globalAlpha = alpha;
            ctx.drawImage(clouds[i % 3], (x + 390 + t * speed) % 2080 - 390, y, 156 * scale, 39 * scale);
        }
        for (let lane = 0; lane < 2; lane++) {
            const offset = lane ? 330 + t * 54 : (narrow ? 522 : 876) + t * 68;
            const center = 1710 - offset % (narrow ? 930 : 1280);
            const level = lane ? (narrow ? 333 : 268) : 136;
            for (let i = 0; i < (lane ? 4 : 3); i++) {
                const [dx, dy, size] = flock[i];
                const a = t + i * 1.57 + lane;
                const x = center + dx + 7 * Math.cos(a * .6);
                const fade = Math.min(1, (x - (narrow ? 1010 : 680)) / 125);
                if (fade <= 0 || x > 1700)
                    continue;
                const beat = Math.max(0, Math.sin(a * 1.66));
                const lift = .25 + beat * (.95 * Math.sin(a * 12) - .18);
                const scale = size * (lane ? 1.25 : .9);
                const y = level + dy + Math.sin(.84 * a) * 9 + lift * 2;
                ctx.globalAlpha = fade * (lane ? .98 : .82);
                ctx.drawImage(gulls[Math.round(6 + 6 * lift)], x, y - 12 * scale, 36 * scale, 24 * scale);
            }
        }
    }
    const stars = Array.from({ length: 167 }, (_, i) => ({
        x: random() * 1672, y: random() * 321, size: i % 7 === 0 ? 3 : 1 + random() * 1.3,
        phase: random() * Math.PI * 2, speed: .94 + random() * 1.7
    })).filter(s => Math.hypot(s.x - 1107, s.y - 136) > 54 && (s.y < 287 || Math.abs(s.x - 950) > 33));
    const halo = sprite(32, 32);
    const glow = halo.createRadialGradient(16, 16, 0, 16, 16, 16);
    glow.addColorStop(0, '#fffcdfc0');
    glow.addColorStop(.3, '#cadcff59');
    glow.addColorStop(1, '#cbdfff00');
    halo.fillStyle = glow;
    halo.fillRect(0, 0, 32, 32);
    function spark(x, y, strength) {
        const r = 6 * strength;
        ctx.globalAlpha = strength * .73;
        ctx.drawImage(halo.canvas, x - 12, y - 12, 24, 24);
        ctx.globalAlpha = strength;
        ctx.fillRect(x - r, y - .75, r * 2, 1.5);
        ctx.fillRect(x - .75, y - r * 1.3, 1.5, r * 2.6);
    }
    function night(t) {
        ctx.fillStyle = '#fff9dd';
        for (const s of stars) {
            const p = (.5 + .5 * Math.sin(s.phase + t * s.speed)) ** 2;
            ctx.globalAlpha = .13 + .8 * p;
            ctx.fillRect(s.x, s.y, s.size, s.size);
            if (s.size === 3 && p > .36)
                spark(s.x + 1.5, s.y + 1.5, (p - .36) * 1.5);
        }
        const cycle = Math.floor((t + .29) / 5.8) % 3;
        const phase = (t + .29) % 5.8 / 1.36;
        if (phase >= 1)
            return;
        const x = [1540, 1010, 1650][cycle] - 440 * phase;
        const y = [157, 99, 39][cycle] + 158 * phase;
        const power = Math.sin(phase * Math.PI);
        for (let i = 0; i < 43; i++) {
            ctx.globalAlpha = power * (1 - i / 43) ** 2;
            ctx.fillStyle = i < 9 ? '#fffbdd' : '#c7deff';
            ctx.fillRect(x + i * 3, y - i, 4, i < 10 ? 3 : 1.8);
        }
        ctx.fillStyle = '#fff9dd';
        spark(x, y, power);
    }
    return (t, day) => {
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        if (day)
            daylight(t, ctx.canvas.width < 1.1 * ctx.canvas.height);
        else
            night(t);
        ctx.restore();
    };
}
function createWaterfront(ctx) {
    let seed = 41;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const colors = ['#ffb46f', '#ff90b6', '#ffe7a5', '#8fdfff', '#ddd1ff'];
    const ripples = Array.from({ length: 245 }, (_, i) => {
        const x = i < 215 ? random() * 1126 : 1567 + random() * 103;
        const deep = x < 180 || x > 1500 ? 50 : x < 590 ? 86 : 104;
        const y = 579 + random() * deep;
        return { x, y, len: 3 + random() * 14, phase: random() * 6.28,
            speed: 1.5 + random() * 2, color: colors[Math.floor(x / 46) % colors.length] };
    }).filter(r => r.x < 565 || r.x > 690 || r.y > 638);
    const towers = [
        [59, 527], [159, 502], [239, 453], [333, 511], [405, 451], [459, 475],
        [566, 461], [620, 457], [663, 465], [719, 464], [816, 462], [853, 471],
        [939, 341], [946, 390], [950, 449], [1015, 465], [1062, 477], [1101, 497],
        [1140, 437], [1198, 503], [1484, 477], [1509, 492], [1575, 508], [1612, 471]
    ];
    const windows = towers.flatMap(([x, y], i) => Array.from({ length: 5 }, (_, j) => ({
        x: x + Math.floor(random() * 3) * 5, y: y + j * 9,
        phase: random() * 6.28, speed: .45 + random() * .74, ink: colors[(i + j) % 5]
    })));
    function glint(x, y, size, alpha, tint) {
        ctx.fillStyle = tint;
        ctx.globalAlpha = alpha * .22;
        ctx.fillRect(x - size * .55, y - size * .55, size * 1.1, size * 1.1);
        ctx.globalAlpha = alpha;
        ctx.fillRect(x - 1, y - size, 2, 2 * size);
        ctx.fillRect(x - size, y - 1, 2 * size, 2);
        ctx.fillStyle = '#fffef4';
        ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
    }
    function ferry(t, day) {
        const x = 1050 - (t * 23 + 133) % 975;
        const y = 662 + Math.sin(t * 2.7) * 1.5;
        const fade = Math.min(1, (1050 - x) / 70, (x - 75) / 70);
        ctx.save();
        ctx.translate(Math.round(x), Math.round(y));
        for (let i = 0; i < 29; i++) {
            const offset = (i * 7 + t * 30) % 98;
            ctx.globalAlpha = fade * (.8 - offset * .008);
            ctx.fillStyle = day ? '#fffef0' : '#91dbff';
            ctx.fillRect(27 + offset, (i % 5 - 2) * (1.1 + offset * .035), 5 + i % 7, 1.6);
        }
        for (let i = 0; i < 7; i++) {
            ctx.globalAlpha = fade * (.55 - .065 * i);
            ctx.fillStyle = day ? '#136c7d' : '#ffd994';
            ctx.fillRect(-25 + Math.sin(i + t * 4) * 8, 2 + i * 3, 46 - 3 * i, 2);
        }
        ctx.globalAlpha = fade;
        ctx.fillStyle = day ? '#175869' : '#171f46';
        ctx.fillRect(-38, -9, 75, 5);
        ctx.fillRect(-34, -4, 67, 4);
        ctx.fillRect(-21, -22, 47, 3);
        ctx.fillRect(4, -28, 7, 7);
        ctx.fillRect(-15, -26, 2, 5);
        ctx.fillStyle = day ? '#f4f2d9' : '#9ba5ca';
        ctx.fillRect(-32, -15, 63, 7);
        ctx.fillRect(-21, -20, 46, 5);
        ctx.fillStyle = day ? '#163f5a' : '#ffda83';
        for (let i = -28; i < 29; i += 6) {
            ctx.fillRect(i, -13, 4, 3);
            if (i >= -17 && i < 22)
                ctx.fillRect(i, -19, 4, 3);
        }
        ctx.fillStyle = day ? '#45a488' : '#38678d';
        ctx.fillRect(-26, -16, 54, 2);
        ctx.fillRect(-36, -8, 72, 2);
        ctx.fillStyle = day ? '#fff' : '#fff4bd';
        ctx.fillRect(-40, -2, 14, 2);
        ctx.fillRect(-37, -4, 5, 2);
        if (!day)
            glint(-15, -26, 3, fade, '#ff9b51');
        ctx.restore();
    }
    return (t, day, extra = 0) => {
        if (!day) {
            for (const w of windows) {
                const lit = Math.sin(t * w.speed + w.phase);
                ctx.fillStyle = lit > 0 ? w.ink : '#222053';
                ctx.globalAlpha = Math.abs(lit) ** 3 * .92;
                ctx.fillRect(w.x, w.y, 4, 3);
                ctx.fillRect(w.x + 5, w.y, 2, 3);
            }
            for (const [x, y] of [[600, 364], [764, 342], [777, 342], [949, 310], [1145, 431], [1618, 464]]) {
                const pulse = (.5 + .5 * Math.sin(t * 2.5 + x * .12)) ** 4;
                glint(x, y, 3 + 4 * pulse, .15 + .8 * pulse, '#ff6c70');
            }
        }
        for (let i = 0; i < 12; i++) {
            const a = i * Math.PI / 6 + t * .155 + extra;
            const x = 1029 + 23.5 * Math.cos(a), y = 546 + 23.5 * Math.sin(a);
            ctx.fillStyle = day ? '#c74462' : (i % 2 ? '#ff75ae' : '#fff0bb');
            ctx.globalAlpha = .93;
            ctx.fillRect(x - 2.4, y - 1.8, 4.8, 4.2);
            if (!day && i % 3 === 0)
                glint(x, y, 4, .75, '#ffb5ff');
        }
        for (const r of ripples) {
            const wave = Math.sin(t * r.speed + r.phase), strength = (.5 + .5 * wave) ** 3;
            const x = r.x + Math.sin(t * 1.4 + r.phase) * 7;
            ctx.globalAlpha = .09 + strength * (day ? .85 : .72);
            ctx.fillStyle = day ? '#fffef6' : r.color;
            ctx.fillRect(x, r.y + wave, r.len * (.58 + strength), 1.7);
            if (r.len > 14 && strength > .5)
                glint(x, r.y, 5 * strength, (strength - .5) * 1.75, day ? '#fffdf0' : r.color);
        }
        ferry(t, day);
        const shine = (.5 + .5 * Math.sin(t * 1.85)) ** 3;
        glint(1228, 617, 8 + shine * 14, .1 + .75 * shine, '#ffeb8b');
        const ice = Math.max(0, Math.sin(t * 1.42 - 1.6)) ** 5;
        if (ice > .01)
            glint(1548, 610, ice * 8, .93 * ice, '#fffdf0');
        for (const x of [1275, 1359]) {
            ctx.fillStyle = '#fffed9';
            ctx.globalAlpha = .73 + .21 * Math.sin(t * 2.2);
            ctx.fillRect(x - 5 + 1.6 * Math.sin(t * .92), 435 + Math.cos(t * .86), 3.7, 3.7);
        }
    };
}
