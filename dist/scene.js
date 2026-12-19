"use strict";
function naiwaSolarPeriod(now) {
    const hk = new Date(now.valueOf() + 8 * 3600000);
    const year = hk.getUTCFullYear(), start = Date.UTC(year, 0, 1);
    const index = Math.floor((hk.valueOf() - start) / 86400000);
    const g = 2 * Math.PI * index / ((Date.UTC(year + 1, 0, 1) - start) / 86400000);
    const { sin, cos, tan, acos } = Math;
    const eq = 229.18 * (.000075 + .001868 * cos(g) - .032077 * sin(g) -
        .014615 * cos(2 * g) - .040849 * sin(2 * g));
    const dec = .006918 - .399912 * cos(g) + .070257 * sin(g) - .006758 * cos(2 * g) +
        .000907 * sin(2 * g) - .002697 * cos(3 * g) + .00148 * sin(3 * g);
    const rad = Math.PI / 180, lat = 22.29 * rad;
    const angle = acos(cos(90.833 * rad) / (cos(lat) * cos(dec)) - tan(lat) * tan(dec)) / rad;
    const noon = 720 + 8 * 60 - 4 * 114.17 - eq;
    const sunrise = Math.round(noon - angle * 4), sunset = Math.round(noon + angle * 4);
    const minute = hk.getUTCHours() * 60 + hk.getUTCMinutes();
    const period = minute < sunrise - 25 || minute >= sunset + 35 ? 'dark' :
        minute < sunrise + 55 ? 'dawn' : minute >= sunset - 45 ? 'dusk' : 'light';
    return { period, sunrise, sunset };
}
function naiwaCalendar(now, birthday) {
    const hk = new Date(now.valueOf() + 8 * 3600000);
    const date = hk.toISOString().slice(5, 10), hour = hk.getUTCHours();
    const countdown = date === '12-31' && hour === 23 && hk.getUTCMinutes() === 59 ?
        60 - hk.getUTCSeconds() : 0;
    const snow = date === '12-24' || date === '12-25';
    let fireworks = date === '01-01';
    if (hk.getUTCFullYear() === 2027 && date.startsWith('02-')) {
        fireworks = date >= '02-06' && date <= '02-08';
    }
    else if (/^0[12]-/.test(date)) {
        try {
            const formatter = new Intl.DateTimeFormat('en-US-u-ca-chinese', { timeZone: 'Asia/Hong_Kong', month: 'numeric', day: 'numeric' });
            const parts = formatter.formatToParts(now);
            const value = (type) => Number(parts.find(p => p.type === type)?.value);
            fireworks ||= formatter.resolvedOptions().calendar === 'chinese' &&
                value('month') === 1 && value('day') <= 3;
        }
        catch { }
    }
    return { hour, date, birthday: date === birthday, countdown, snow, fireworks };
}
function createNaiwaScene(ctx, background) {
    const root = document.documentElement;
    const extended = root.dataset.stage !== '1';
    const page = background.closest('.page');
    const layer = document.createElement('div');
    layer.className = 'harbour-actions';
    page.append(layer);
    const speech = document.createElement('div');
    speech.className = 'naiwa-speech';
    speech.setAttribute('role', 'status');
    speech.setAttribute('aria-atomic', 'true');
    page.append(speech);
    let bubbleTimer = 0;
    function say(words, duration = 3800) {
        clearTimeout(bubbleTimer);
        speech.textContent = words;
        bubbleTimer = window.setTimeout(() => { speech.textContent = ''; }, duration);
    }
    function storedBirthday() {
        try {
            return localStorage.getItem('naiwa:birthday') || '';
        }
        catch {
            return '';
        }
    }
    let birthday = storedBirthday();
    let calendar = naiwaCalendar(new Date(), birthday);
    let lastDate = calendar.date;
    const celebration = document.createElement('div');
    celebration.className = 'naiwa-celebration';
    if (extended)
        page.append(celebration);
    function clock() {
        const now = new Date();
        calendar = naiwaCalendar(now, birthday);
        if (extended) {
            const banner = calendar.countdown ? '维港跨年 · ' + calendar.countdown + ' 秒' :
                calendar.birthday ? '生日快乐，许个愿吧！' : '';
            if (celebration.textContent !== banner)
                celebration.textContent = banner;
            if (lastDate === '12-31' && calendar.date === '01-01')
                say('新年快乐！下一班船，开往新的一年。');
        }
        lastDate = calendar.date;
        clearTimeout(nextTick);
        if (!document.hidden) {
            const step = calendar.countdown ? 1000 : 60000;
            nextTick = window.setTimeout(clock, step - now.valueOf() % step + 5);
        }
    }
    let nextTick = 0;
    clock();
    function updateBirthday() { birthday = storedBirthday(); clock(); }
    document.addEventListener('visibilitychange', clock);
    window.addEventListener('naiwa:birthday', updateBirthday);
    window.addEventListener('storage', e => { if (!e.key || e.key === 'naiwa:birthday')
        updateBirthday(); });
    let weather = 'clear';
    if (extended)
        window.addEventListener('naiwa:weather', e => {
            const conditions = e.detail;
            const code = conditions?.condition;
            weather = code === 'rain' || code === 'thunder' || code === 'cloudy' || code === 'fog' ? code : 'clear';
            root.dataset.sky = weather;
        });
    let moment = 0, lastTap = -Infinity, combo = 0, pose = 0, action = -Infinity;
    let music = -Infinity, shooting = -Infinity, boost = -Infinity;
    let paused = false, previous = '';
    let visibleLeft = 0, visibleWidth = 1672, visibleTop = 0;
    function greeting() {
        const { hour } = calendar;
        const words = hour < 6 ? ['这个点还在折腾 VPS 呀？', '我在等第一班船。你也睡不着吗？', '别忘了保存，早点休息呀。'] :
            hour < 11 ? ['早安，第一杯咖啡给你！', '我数到第七只海鸥啦。', '今天想从哪一页开始？'] :
                hour < 14 ? ['午餐时间！给键盘也放个假吧。', '给你留了个靠窗的位置。', '冰咖啡分你一半？'] :
                    hour < 18 ? ['海风正好，歇一会儿吧。', extended ? '下午茶到了，点杯子读篇文章吧。' : '下午茶到了！', '要不要去搭天星小轮？'] :
                        hour < 22 ? ['维港亮灯啦，记得抬头看看。', '今晚的海风，刚好够吹散烦恼。', '今天有什么值得写进博客的事？'] :
                            ['今天辛苦了，明天见。', '我的电脑在加班，我在看星星。', '最后一口咖啡，留给明天吧。'];
        if (weather === 'rain' || weather === 'thunder')
            words.unshift('维港下雨啦，进来避一避。');
        if (weather === 'fog')
            words.unshift('雾里的灯塔，你找到了吗？');
        if (extended && calendar.birthday)
            return '生日快乐！奶蛙给你留了块小蛋糕。';
        if (extended && calendar.snow)
            return '圣诞快乐！接住这片雪花。';
        if (extended && calendar.fireworks)
            return '新年快乐，和我一起看烟花！';
        const options = words.filter(text => text !== previous);
        previous = options[Math.floor(Math.random() * options.length)];
        return previous;
    }
    function pat() {
        const now = performance.now();
        combo = now - lastTap < 660 ? combo + 1 : 1;
        lastTap = now;
        pose = combo >= 3 ? 3 : pose === 1 ? 2 : 1;
        action = paused ? -Infinity : moment;
        say(pose === 3 ? '好痒呀！再戳一下就要蹦进海里啦。' : greeting());
    }
    window.addEventListener('naiwa:pet', pat);
    const targets = [];
    function target(label, x, y, w, h, run) {
        const el = document.createElement('button');
        el.type = 'button';
        el.setAttribute('aria-label', label);
        el.title = label;
        el.addEventListener('click', run);
        layer.append(el);
        targets.push({ el, x, y, w, h });
        return el;
    }
    target('和奶蛙打招呼', 1328, 509, 249, 272, pat);
    if (extended) {
        target('点杯咖啡，随机读一篇博客', 1519, 644, 90, 134, () => window.dispatchEvent(new CustomEvent('naiwa:coffee')));
        target('让摩天轮加速', 1029, 546, 74, 75, () => {
            if (!paused && moment - boost >= 3)
                boost = moment;
            say(paused ? '开启动效后，摩天轮就能转快一点。' : '抓稳啦，下一圈要加速！', 2400);
        });
        target('让帆船鸣笛', 638, 598, 108, 89, () => {
            if (performance.now() - hornTime < 1450)
                return;
            hornTime = performance.now();
            music = paused ? -Infinity : moment;
            say('呜——下一站，尖沙咀！', 2300);
            soundHorn();
        });
        const moon = target('向月亮许愿，看流星雨', 1108, 137, 84, 82, () => {
            if (!paused)
                shooting = moment;
            say(paused ? '月亮收到你的愿望啦。' : '快许个愿吧！', 2600);
        });
        moon.className = 'naiwa-moon';
    }
    let hornTime = -Infinity;
    function fit(width, height, left, top, scale) {
        visibleLeft = -left / scale;
        visibleTop = -top / scale;
        visibleWidth = width / scale;
        layer.style.height = height + 'px';
        for (const { el, x, y, w, h } of targets) {
            const cx = left + x * scale, cy = top + y * scale;
            const widthPx = Math.max(40, w * scale), heightPx = Math.max(40, h * scale);
            el.hidden = cx < 0 || cx > width || cy < 0 || cy > height;
            el.style.left = cx - widthPx / 2 + 'px';
            el.style.top = cy - heightPx / 2 + 'px';
            el.style.width = widthPx + 'px';
            el.style.height = heightPx + 'px';
        }
        const anchor = Math.max(16, Math.min(width - 16, left + 1325 * scale));
        const center = Math.max(Math.min(150, width / 2), Math.min(width - 150, anchor));
        speech.style.left = center + 'px';
        speech.style.setProperty('--above', Math.max(142, top + 362 * scale) + 'px');
        speech.style.setProperty('--tip', anchor - center + 'px');
        speech.style.setProperty('--chin', top + 507 * scale + 'px');
        celebration.style.left = Math.min(width - 96, Math.max(96, left + 1328 * scale)) + 'px';
        celebration.style.setProperty('--above', Math.max(86, top + 295 * scale) + 'px');
        celebration.style.setProperty('--chin', top + 507 * scale + 'px');
    }
    function pause(value) {
        if (value)
            action = music = shooting = boost = -Infinity;
        paused = value;
    }
    function wheel(t) {
        const p = (t - boost) / 3;
        return p < 1 ? Math.PI * 2 * p * p * (3 - 2 * p) : 0;
    }
    function paint(t, day) {
        moment = t;
        ctx.save();
        if (extended) {
            drawHarbourWeather(ctx, t, weather, day, calendar.snow);
            if (calendar.fireworks)
                drawNaiwaFireworks(ctx, t, visibleLeft, visibleTop, visibleWidth);
            if (calendar.birthday)
                drawNaiwaCake(ctx, t);
            if (t - shooting < 3.7 && !day)
                drawNaiwaMeteors(ctx, t - shooting, visibleLeft, visibleTop, visibleWidth);
            if (t - music < 1.6)
                drawHornRings(ctx, t - music);
        }
        if (t - action < 2.25)
            drawNaiwaGreeting(ctx, pose, t - action, day);
        ctx.restore();
    }
    return { fit, paint, wheel, pause };
}
function drawNaiwaGreeting(c, pose, t, day) {
    const oval = (x, y, w, h, ink) => {
        c.fillStyle = ink;
        c.beginPath();
        c.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
        c.fill();
    };
    const ease = (x) => .5 - .5 * Math.cos(Math.PI * Math.max(0, Math.min(1, x)));
    const envelope = ease(t / .24) * ease((2.05 - t) / .25);
    const blush = day ? '#ff8274a8' : '#ff776ba8';
    const blink = pose === 2 ? ease((t - .43) / .16) * ease((1.6 - t) / .22) :
        ease(t / .11) * ease((.34 - t) / .15);
    c.save();
    c.globalAlpha = envelope;
    for (const x of [1270, 1367])
        oval(x, 473, 13, 5.5, blush);
    if (blink > 0) {
        c.globalAlpha = blink;
        for (const [x, w] of [[1276, 18], [1360, 22]]) {
            oval(x, 443, w + 1, 23, day ? '#ffcd48' : '#ffbf39');
            c.strokeStyle = '#39232b';
            c.lineWidth = 4;
            c.lineCap = 'round';
            c.beginPath();
            c.moveTo(x - 13, 447);
            c.quadraticCurveTo(x, 435, x + 13, 447);
            c.stroke();
        }
    }
    c.globalAlpha = envelope;
    if (pose === 2) {
        const reach = ease(t / .49) * ease((2.07 - t) / .42);
        const dx = 1535 - 218 * reach, dy = 541 - 64 * reach;
        c.lineJoin = 'round';
        c.lineCap = 'round';
        for (const [ink, size] of [['#2c1a29', 10], ['#714358', 6], ['#c78272', 2]]) {
            c.strokeStyle = ink;
            c.lineWidth = size;
            c.beginPath();
            c.moveTo(1535, 541);
            c.lineTo(dx + 105 * reach, dy);
            c.lineTo(dx, dy);
            c.stroke();
        }
        if (reach > .99) {
            oval(1316, 477, 7, 7, '#472537');
            for (let i = 0; i < 3; i++) {
                const p = (t * 1.7 + i / 3) % 1;
                oval(1535 - p * 218, 541 - 64 * Math.min(1, p * 1.93), 3, 2.6, '#ffe1ad');
            }
        }
    }
    else if (envelope > 0) {
        c.save();
        c.translate(1205, 560);
        c.rotate(-.52 + .22 * Math.sin(t * 9.1));
        c.scale(envelope, envelope);
        const shade = c.createLinearGradient(-21, 0, 19, 0);
        shade.addColorStop(0, '#fff3a1');
        shade.addColorStop(.28, '#ffda48');
        shade.addColorStop(.7, '#ffbd29');
        shade.addColorStop(1, day ? '#e79b31' : '#b86928');
        c.lineWidth = 2.5;
        c.strokeStyle = '#392338';
        c.fillStyle = shade;
        c.beginPath();
        c.moveTo(-21, 2);
        c.bezierCurveTo(-28, -18, -19, -60, -13, -77);
        c.lineTo(14, -74);
        c.quadraticCurveTo(21, -36, 14, 7);
        c.fill();
        c.stroke();
        c.translate(0, -74);
        c.rotate(.35 * Math.sin(t * 9.1 - .9));
        c.fillStyle = '#493141';
        c.beginPath();
        c.moveTo(-10, 5);
        c.quadraticCurveTo(-23, 0, -22, -23);
        c.bezierCurveTo(-22, -37, -11, -35, -10, -20);
        c.bezierCurveTo(-12, -46, 2, -49, 2, -21);
        c.bezierCurveTo(7, -43, 20, -38, 13, -15);
        c.bezierCurveTo(29, -26, 29, -9, 13, 3);
        c.quadraticCurveTo(0, 10, -10, 5);
        c.fill();
        c.stroke();
        oval(-3, -8, 9, 7, '#815254');
        oval(-5, -33, 2, 3, '#c3937e');
        c.restore();
    }
    if (pose === 3) {
        const heart = ['0110110', '1111111', '1111111', '0111110', '0011100', '0001000'];
        for (let i = 0; i < 8; i++) {
            const p = (t - i * .13) / 1.24;
            if (p < 0 || p >= 1)
                continue;
            c.globalAlpha = Math.sin(p * Math.PI);
            const x = 1317 + (i % 2 ? -1 : 1) * (66 + 47 * p + 26 * Math.sin(i + p * 5));
            const y = 406 - 145 * p;
            const side = 3 + i % 3;
            c.fillStyle = i % 2 ? '#ff8ab7' : '#ffe180';
            heart.forEach((row, j) => {
                for (let k = 0; k < row.length; k++)
                    if (row[k] === '1')
                        c.fillRect(x + k * side, y + j * side, side, side);
            });
        }
    }
    c.restore();
}
function soundHorn() {
    try {
        const audio = new AudioContext();
        const amp = audio.createGain(), start = audio.currentTime;
        amp.connect(audio.destination);
        amp.gain.setValueAtTime(0, start);
        amp.gain.linearRampToValueAtTime(.046, start + .08);
        amp.gain.linearRampToValueAtTime(.035, start + .56);
        amp.gain.exponentialRampToValueAtTime(.0001, start + 1.24);
        for (const frequency of [132, 165, 198]) {
            const note = audio.createOscillator();
            note.type = 'triangle';
            note.frequency.setValueAtTime(frequency, start);
            note.frequency.linearRampToValueAtTime(frequency * .98, start + 1.23);
            note.connect(amp);
            note.start();
            note.stop(start + 1.25);
        }
        window.setTimeout(() => { void audio.close().catch(() => { }); }, 1500);
    }
    catch { }
}
function drawHornRings(c, t) {
    c.save();
    c.strokeStyle = '#fff0c7';
    c.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
        const p = t - i * .22;
        if (p < 0 || p > 1)
            continue;
        c.globalAlpha = .96 - .95 * p;
        c.beginPath();
        c.arc(619, 574, 18 + p * 60, Math.PI * 1.03, Math.PI * 1.41);
        c.stroke();
    }
    c.restore();
}
function drawHarbourWeather(c, t, weather, day, snow) {
    if (!snow && weather !== 'rain' && weather !== 'thunder')
        return;
    c.save();
    if (snow) {
        for (let i = 0; i < 185; i++) {
            const depth = 1 + i % 4;
            const x = (i * 271.49 + 18 * t) % 1732 - 30 + Math.sin(t + i) * 21;
            const y = (i * 57.5 + t * (17 + depth * 9)) % 963 - 12;
            c.fillStyle = '#f7fbff';
            c.globalAlpha = .35 + depth * .14;
            c.fillRect(x, y, depth + 1, depth + 1);
            if (depth === 4) {
                c.fillRect(x - 2, y + 2, 9, 1);
                c.fillRect(x + 2, y - 2, 1, 9);
            }
        }
    }
    else {
        const storm = weather === 'thunder';
        c.fillStyle = day ? '#f7ffff' : '#c1daff';
        for (let i = 0; i < (storm ? 410 : 245); i++) {
            const depth = 1 + i % 4;
            const y = (i * 173.1 + t * (316 + depth * 106)) % 987 - 23;
            const x = (i * 443.3 + 191 - y * .14) % 1700;
            c.globalAlpha = .14 + depth * .094;
            for (let n = 0; n < depth; n++)
                c.fillRect(x - n, y + n * 5, 1.8, 6);
        }
        c.strokeStyle = '#dcf5ff';
        c.lineWidth = 1.5;
        for (let i = 0; i < 29; i++) {
            const p = (t * 1.55 + i * .269) % 1, x = 95 + (i * 193) % 1010;
            const y = 588 + (i * 13) % 75;
            if (x > 565 && x < 698 && y < 640)
                continue;
            c.globalAlpha = .81 * (1 - p);
            c.beginPath();
            c.ellipse(x, y, 3 + 16 * p, 1 + p * 3, 0, 0, Math.PI * 2);
            c.stroke();
        }
        const phase = t % 12;
        if (storm && phase < 1.25) {
            c.globalAlpha = .8 * Math.sin(phase / 1.25 * Math.PI);
            c.strokeStyle = '#e1f2ff';
            c.lineWidth = 3;
            c.shadowColor = '#ceedff';
            c.shadowBlur = 12;
            c.beginPath();
            c.moveTo(1440, 85);
            c.lineTo(1400, 161);
            c.lineTo(1416, 157);
            c.lineTo(1381, 217);
            c.lineTo(1402, 206);
            c.lineTo(1346, 295);
            c.stroke();
        }
    }
    c.restore();
}
function drawNaiwaFireworks(c, t, left, top, width) {
    c.save();
    const inks = ['#ffe889', '#ff92a4', '#cbf6ff'];
    for (let i = 0; i < 3; i++) {
        const p = (t + 1.89 * i) % 6.1;
        if (p > 1.8)
            continue;
        const cx = left + width * [.59, .79, .33][i], cy = top + [171, 233, 135][i];
        c.fillStyle = inks[i];
        if (p < .45) {
            c.fillRect(cx, cy + 184 * (1 - p / .45) ** 2, 3, 15);
            continue;
        }
        const d = (p - .45) / 1.35;
        c.globalAlpha = Math.min(1, (1 - d) * 1.65);
        for (let n = 0; n < 38; n++) {
            const angle = n * 2.4 + i, radius = (1 - (1 - d) ** 3) * (53 + (n * 11) % 52);
            const x = cx + radius * Math.cos(angle), y = cy + radius * Math.sin(angle) + d * d * 62;
            c.fillRect(x, y, 4, 4);
            c.fillRect(x - 6 * Math.cos(angle), y - 6 * Math.sin(angle) - d * 7, 2, 2);
        }
    }
    c.restore();
}
function drawNaiwaMeteors(c, t, left, top, width) {
    c.save();
    for (let i = 0; i < 11; i++) {
        const p = (t - .23 * i) / 1.15;
        if (p < 0 || p > 1)
            continue;
        const x = left + (width * .41 + i * 167) % width + 137 - 314 * p;
        const y = top + 24 + i * 37 % 160 + 131 * p;
        c.fillStyle = i % 2 ? '#ffe6ac' : '#d8fbff';
        for (let j = 0; j < 25; j++) {
            c.globalAlpha = Math.sin(p * Math.PI) * (1 - j / 25) ** 1.6;
            c.fillRect(x + j * 3, y - j * 1.3, 4, j === 0 ? 5 : 2);
        }
    }
    c.restore();
}
function drawNaiwaCake(c, t) {
    c.save();
    c.translate(1087, 682);
    c.fillStyle = '#4b2847';
    c.fillRect(-37, 3, 74, 6);
    c.fillRect(-30, -26, 60, 30);
    c.fillStyle = '#ffe1a6';
    c.fillRect(-28, -23, 56, 25);
    c.fillStyle = '#ed7490';
    c.fillRect(-28, -12, 56, 6);
    c.fillStyle = '#fff8ea';
    c.fillRect(-31, -28, 62, 8);
    c.fillRect(-34, 3, 68, 3);
    for (const x of [-18, 0, 18]) {
        c.fillStyle = '#ff8b9a';
        c.fillRect(x - 3, -42, 6, 14);
        c.fillStyle = '#ffc74a';
        c.fillRect(x - 3, -49, 6, 7);
        c.fillStyle = '#fffbd7';
        c.fillRect(x - 1, -52 + Math.sin(6 * t + x) * 2, 3, 8);
    }
    c.restore();
}
