"use strict";
(() => {
    const key = 'hinaiwa-theme';
    const root = document.documentElement;
    const tint = document.querySelector('meta[name="theme-color"]');
    let preference = 'auto';
    let timer;
    let toggle = null;
    let choice = null;
    let memoryOnly = false;
    function apply() {
        const now = new Date();
        const hour = now.getHours();
        const light = preference === 'auto' ? hour >= 7 && hour < 19 : preference === 'light';
        const theme = light ? 'light' : 'dark';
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
                preference = stored === 'light' || stored === 'dark' ? stored : 'auto';
            }
            catch {
                memoryOnly = true;
            }
        }
        apply();
    }
    function choose(value) {
        preference = value === 'light' || value === 'dark' ? value : 'auto';
        try {
            if (preference === 'auto')
                localStorage.removeItem(key);
            else
                localStorage.setItem(key, preference);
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
        toggle.addEventListener('click', () => choose(root.dataset.theme === 'light' ? 'dark' : 'light'));
        choice.addEventListener('change', () => choose(choice.value));
        apply();
        document.querySelector('.theme-control').hidden = false;
    });
    window.addEventListener('storage', event => {
        if (event.key === key || event.key === null)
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
    tick();
    window.setInterval(tick, 1000);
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
    const sky = document.querySelector('#sky');
    const image = document.querySelector('#view');
    const context = sky.getContext('2d');
    if (!context)
        return;
    const ctx = context;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const stars = Array.from({ length: 80 }, (_, i) => ({
        x: Math.random() * 1672, y: 12 + Math.random() * 245, rate: .5 + Math.random() * .9,
        phase: Math.random() * 2 * Math.PI, large: i % 7 === 0
    }));
    const reflections = Array.from({ length: 90 }, (_, i) => ({
        x: Math.random() * 1060, y: 575 + Math.random() * 60, width: 2 + Math.random() * 10,
        rate: 1.1 + Math.random() * 2, phase: Math.random() * 6.28, tint: ['#ffc066', '#f797ce', '#9bcdff', '#fff2ce'][i % 4]
    }));
    let scale = 1, left = 0, top = 0, last = -100, raf = 0;
    function fit() {
        const w = sky.clientWidth, h = sky.clientHeight;
        const [px, py] = getComputedStyle(image).backgroundPosition.split(' ').map(parseFloat);
        scale = Math.max(w / 1672, h / 941);
        left = (w - 1672 * scale) * px / 100;
        top = (h - 941 * scale) * py / 100;
        sky.width = w;
        sky.height = h;
    }
    function light(x, y, length, height) {
        ctx.fillRect(Math.round(x * scale + left), Math.round(y * scale + top), Math.max(1, Math.round(length * scale)), Math.max(1, Math.round(height * scale)));
    }
    function paint(ms) {
        raf = requestAnimationFrame(paint);
        if (ms - last < (sky.width < 720 ? 64 : 42))
            return;
        last = ms;
        const t = ms / 1000;
        ctx.clearRect(0, 0, sky.width, sky.height);
        ctx.fillStyle = '#fff5ce';
        for (const s of stars) {
            const v = (1 + Math.sin(t * s.rate + s.phase)) * .5;
            ctx.globalAlpha = .1 + .8 * v * v;
            light(s.x, s.y, 2, 2);
            if (s.large && v > .77) {
                ctx.globalAlpha = 3 * (v - .77);
                light(s.x - 3, s.y, 8, 2);
                light(s.x, s.y - 3, 2, 8);
            }
        }
        const cycle = Math.floor((t + 7) / 10);
        const phase = (t + 7) % 10;
        if (phase < 1.25) {
            const x = 1300 - (cycle % 3) * 172 - phase * 310;
            const y = 22 + phase * 146;
            for (let i = 0; i < 28; i++) {
                ctx.globalAlpha = Math.sin(phase * Math.PI / 1.25) * (1 - i / 28) ** 2;
                light(x + i * 4, y - i * 1.9, 5, i < 3 ? 3 : 1.5);
            }
        }
        for (const r of reflections) {
            const wave = Math.sin(r.rate * t + r.phase);
            ctx.globalAlpha = .46 * Math.max(0, wave);
            ctx.fillStyle = r.tint;
            light(r.x + 5 * Math.cos(r.phase + t), r.y, r.width * (.8 + .5 * wave), 1.8);
        }
        ctx.globalAlpha = 1;
    }
    function schedule() {
        cancelAnimationFrame(raf);
        ctx.clearRect(0, 0, sky.width, sky.height);
        if (!reduced.matches && !document.hidden && document.documentElement.dataset.theme !== 'light') {
            raf = requestAnimationFrame(paint);
        }
    }
    new ResizeObserver(fit).observe(image);
    new MutationObserver(schedule).observe(document.documentElement, { attributeFilter: ['data-theme'] });
    document.addEventListener('visibilitychange', schedule);
    reduced.addEventListener('change', schedule);
    fit();
    schedule();
});
