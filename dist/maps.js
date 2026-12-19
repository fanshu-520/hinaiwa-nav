"use strict";
(() => {
    const host = window;
    const trips = [
        { name: '香港', point: [114.17, 22.30], label: [-48, 19],
            stories: ['note-disneyland-station-lamppost', 'dy-hong-kong-central-tram', 'dy-hong-kong-new-year-horns'] },
        { name: '台北', point: [121.56, 25.04], label: [54, -24],
            stories: ['dy-taipei-liberty-square-zoom', 'note-ningxia-night-market', 'dy-taipei-101-from-the-curb'] },
        { name: '花莲', point: [121.60, 23.98], label: [54, 25],
            stories: ['dy-hualien-dolphins', 'note-hualien-railway-bento', 'dy-qingshui-cliffs'] },
        { name: '东京', point: [139.69, 35.69], label: [41, 8],
            stories: ['note-first-solo-trip-tokyo', 'dy-shibuya-sky-rooftop-lawn', 'dy-shibuya-crossing-pink-umbrella'] },
        { name: '北京', point: [116.40, 39.90], label: [46, 5],
            stories: ['note-forbidden-city-night', 'dy-hutong-by-beihai-park', 'note-beijing-sijiminfu-duck'] },
        { name: '武功山', point: [114.17, 27.46], label: [-48, -10],
            stories: ['dy-wugong-mountain-fog', 'dy-wugong-mountain-cats'] }
    ];
    const positions = {
        AD: [1.5, 42.5], AE: [54.5, 23.5], AF: [66.5, 34.2], AG: [-61.8, 17.4], AI: [-63, 18.2], AL: [20.1, 40.7],
        AM: [44.8, 40.5], AO: [18, -12.2], AQ: [35.9, -79.8], AR: [-64.2, -33.5], AS: [-170.7, -14.3], AT: [14.1, 47.5],
        AU: [134, -25.5], AW: [-70, 12.5], AX: [19.9, 60.2], AZ: [47.2, 40.4], BA: [18.1, 44.1], BB: [-59.6, 13.2],
        BD: [89.7, 24.2], BE: [4.8, 50.8], BF: [-1.4, 12.7], BG: [25.2, 42.5], BH: [50.6, 26.1], BI: [29.9, -3.3],
        BJ: [2.4, 10.3], BL: [-62.8, 17.9], BM: [-64.8, 32.3], BN: [114.6, 4.4], BO: [-64.6, -16.7], BQ: [-68.3, 12.2],
        BR: [-51, -10], BS: [-77.1, 26.4], BT: [90, 27.5], BV: [3.4, -54.4], BW: [24.2, -22.1], BY: [28.4, 53.8],
        BZ: [-88.7, 17.2], CA: [-101.9, 60.3], CC: [96.8, -12.2], CD: [23.5, -1.9], CF: [20.9, 7], CG: [15.9, 0.1],
        CH: [7.5, 46.7], CI: [-5.6, 7.5], CK: [-159.8, -21.2], CL: [-72.3, -38.2], CM: [12.5, 4.6], CN: [106.3, 32.5],
        CO: [-73.2, 3.4], CR: [-84.1, 10.1], CU: [-78, 21.3], CV: [-23.6, 15.1], CW: [-68.9, 12.1], CX: [105.6, -10.5],
        CY: [33.1, 34.9], CZ: [15.4, 49.9], DE: [9.7, 51], DJ: [42.5, 12], DK: [9, 56], DM: [-61.3, 15.5],
        DO: [-70.7, 19.1], DZ: [2.8, 27.4], EC: [-78.2, -1.3], EE: [25.9, 58.7], EG: [29.4, 26.2], EH: [-12.6, 24],
        ER: [38.3, 15.8], ES: [-3.5, 40.1], ET: [39.1, 8], FI: [27.3, 63.3], FJ: [178, -17.8], FK: [-58.7, -51.6],
        FM: [158.2, 6.9], FO: [-7.1, 62.2], FR: [2.3, 46.4], GA: [11.8, -0.4], GB: [-2.1, 54.4], GD: [-61.7, 12.1],
        GE: [43.7, 41.9], GF: [-53.1, 4], GG: [-2.6, 49.5], GH: [-1, 7.7], GI: [-5.3, 36.1], GL: [-39.3, 74.3],
        GM: [-15, 13.6], GN: [-10, 10.6], GP: [-61.6, 16.2], GQ: [9, 2.3], GR: [21.7, 39.5], GS: [-36.6, -54.3],
        GT: [-90.5, 15], GU: [144.7, 13.4], GW: [-14.5, 12.2], GY: [-58.9, 5.1], HK: [114.1, 22.4], HM: [73.5, -53.1],
        HN: [-86.9, 14.8], HR: [16.4, 45.8], HT: [-72.2, 19.3], HU: [19.4, 47.1], ID: [101.9, -1], IE: [-7.8, 53.1],
        IL: [34.8, 30.9], IM: [-4.5, 54.2], IN: [79.4, 22.7], IO: [71.3, -6.2], IQ: [43.3, 33.1], IR: [54.9, 32.2],
        IS: [-18.7, 64.8], IT: [11.1, 44.7], JE: [-2.1, 49.2], JM: [-77.3, 18.1], JO: [36.4, 30.8], JP: [138.4, 36.1],
        KE: [37.9, 0.5], KG: [74.5, 41.7], KH: [104.5, 12.6], KI: [-157.4, 1.8], KM: [43.3, -11.7], KN: [-62.8, 17.3],
        KP: [126.4, 39.9], KR: [128.1, 36.4], KW: [47.3, 29.4], KY: [-81.2, 19.3], KZ: [63.4, 46], LA: [102.5, 19.4],
        LB: [36, 34.1], LC: [-61, 13.9], LI: [9.6, 47.1], LK: [80.7, 7.6], LR: [-9.5, 6.4], LS: [28.2, -29.5],
        LT: [24.1, 55.1], LU: [6.1, 49.7], LV: [25.5, 57.1], LY: [18, 26.6], MA: [-7.2, 31.7], MC: [7.4, 43.7],
        MD: [28.5, 47.4], ME: [19.1, 42.8], MF: [-63, 18.1], MG: [46.7, -18.6], MH: [171.2, 7.1], MK: [21.6, 41.6],
        ML: [-2, 18.7], MM: [95.8, 21.6], MN: [104.2, 46], MO: [113.6, 22.1], MP: [145.7, 15.2], MQ: [-61, 14.6],
        MR: [-9.7, 19.6], MS: [-62.2, 16.7], MT: [14.4, 35.9], MU: [57.6, -20.3], MV: [73.5, 4.2], MW: [33.6, -13.4],
        MX: [-102.3, 23.9], MY: [113.8, 2.5], MZ: [37.8, -13.9], NA: [17.1, -20.6], NC: [165.1, -21.1], NE: [9.5, 17.4],
        NF: [168, -29], NG: [7.5, 9.4], NI: [-85.1, 12.7], NL: [5.6, 52.4], NO: [9.7, 61.4], NP: [83.6, 28.3],
        NR: [166.9, -0.5], NU: [-169.9, -19], NZ: [172.7, -42.1], OM: [57.3, 22.1], PA: [-80.4, 8.7], PE: [-72.9, -13],
        PF: [-149.5, -17.6], PG: [143.9, -5.7], PH: [122.5, 11.2], PK: [68.5, 29.3], PL: [19.5, 52], PM: [-56.3, 47],
        PN: [-128.3, -24.4], PR: [-66.5, 18.2], PS: [35.3, 32], PT: [-8.3, 39.6], PW: [134.6, 7.5], PY: [-60.1, -21.7],
        QA: [51.1, 25.2], RE: [55.5, -21.1], RO: [25, 45.7], RS: [20.8, 44.2], RU: [90, 60], RW: [30.1, -1.9],
        SA: [44.7, 23.8], SB: [159.2, -8], SC: [55.5, -4.7], SD: [29.3, 16.3], SE: [19, 65.9], SG: [103.8, 1.4],
        SH: [-5.7, -16], SI: [14.9, 46.1], SJ: [17, 78.5], SK: [19, 48.7], SL: [-11.8, 8.6], SM: [12.4, 43.9],
        SN: [-14.8, 15.1], SO: [45.2, 3.6], SR: [-55.9, 4.1], SS: [30.4, 7.2], ST: [7, 1], SV: [-88.9, 13.7],
        SX: [-63.1, 18], SY: [38.3, 35], SZ: [31.5, -26.5], TC: [-71.8, 21.8], TD: [18.6, 15.1], TF: [69.1, -49.3],
        TG: [1.1, 8.8], TH: [101.1, 15.5], TJ: [72.6, 38.2], TK: [-171.8, -9.2], TL: [125.9, -8.8], TM: [58.7, 39.9],
        TN: [9, 33.7], TO: [-175.2, -21.2], TR: [34.5, 39.3], TT: [-60.9, 11], TV: [179.2, -8.5], TW: [120.9, 23.7],
        TZ: [35, -6.1], UA: [32.1, 49.7], UG: [32.9, 2], UM: [166.6, 19.3], US: [-97.5, 39.5], UY: [-56, -33],
        UZ: [64, 41.7], VA: [12.5, 41.9], VC: [-61.3, 13.1], VE: [-64.6, 7.2], VG: [-64.6, 18.4], VI: [-64.8, 17.7],
        VN: [105.4, 21.7], VU: [166.9, -15.4], WF: [-178.1, -14.3], WS: [-172.4, -13.6], XK: [20.9, 42.6], YE: [45.9, 15.3],
        YT: [45.2, -12.8], ZA: [23.7, -29.7], ZM: [26.4, -14.7], ZW: [29.9, -18.9],
    };
    function node(parent, tag, cls = '', text = '') {
        const el = document.createElement(tag);
        if (cls)
            el.className = cls;
        if (text)
            el.textContent = text;
        parent.append(el);
        return el;
    }
    function shape(parent, tag, attrs) {
        const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
        for (const [k, v] of Object.entries(attrs))
            el.setAttribute(k, String(v));
        parent.append(el);
        return el;
    }
    function button(parent, cls, text, onClick) {
        const el = node(parent, 'button', cls, text);
        el.type = 'button';
        el.addEventListener('click', onClick);
        return el;
    }
    function unpack(data) {
        if (!data || typeof data !== 'object' || !('countries' in data) || !Array.isArray(data.countries)) {
            throw new TypeError('Invalid atlas');
        }
        const since = 'since' in data && typeof data.since === 'string' && /^\d{4}-\d\d-\d\d$/.test(data.since)
            ? data.since : '';
        const names = typeof Intl.DisplayNames === 'function'
            ? new Intl.DisplayNames('zh-CN', { type: 'region', fallback: 'code' }) : null;
        const counts = new Map();
        for (const row of data.countries.slice(0, 512)) {
            if (!row || typeof row.code !== 'string' || !Number.isSafeInteger(row.count) || row.count <= 0)
                continue;
            const code = row.code.toUpperCase();
            if (!Object.hasOwn(positions, code))
                continue;
            const count = (counts.get(code)?.count ?? 0) + row.count;
            if (Number.isSafeInteger(count))
                counts.set(code, { code, count, name: names?.of(code) ?? code });
        }
        return { regions: [...counts.values()].filter(item => item.count >= 3).sort((a, b) => b.count - a.count), since };
    }
    function createAtlas() {
        let mode = 'travel';
        let world = false;
        let stop;
        let selection = 0;
        let entries = null;
        let regions = [];
        const fmt = new Intl.NumberFormat('zh-CN');
        const dialog = node(document.body, 'dialog');
        dialog.id = 'nw-atlas';
        dialog.setAttribute('aria-label', '奶蛙的地图');
        const shell = node(dialog, 'div', 'na-shell');
        const head = node(shell, 'div', 'na-head');
        const tabs = node(head, 'div', 'na-tabs');
        tabs.setAttribute('role', 'tablist');
        tabs.setAttribute('aria-label', '地图内容');
        const travel = button(tabs, '', '旅行足迹', () => selectTab('travel'));
        const visits = button(tabs, '', '访客地图', () => selectTab('visits'));
        const close = button(head, 'na-close', '×', () => dialog.close());
        close.setAttribute('aria-label', '关闭地图');
        const panel = node(shell, 'div', 'na-panel');
        panel.id = 'na-panel';
        panel.setAttribute('role', 'tabpanel');
        const summary = node(panel, 'div', 'na-summary');
        const info = node(summary, 'p');
        info.setAttribute('role', 'status');
        const zoom = button(summary, 'na-zoom', '世界全图', () => {
            world = !world;
            draw();
        });
        const ocean = node(panel, 'div', 'na-ocean');
        const chart = shape(ocean, 'svg', { viewBox: '0 0 720 378', 'aria-hidden': 'true' });
        const choices = node(panel, 'div', 'na-choices');
        choices.setAttribute('role', 'group');
        const details = node(panel, 'div', 'na-details');
        details.setAttribute('aria-live', 'polite');
        const hint = node(panel, 'p', 'na-hint');
        function draw() {
            const regional = mode === 'travel' && !world;
            zoom.textContent = regional ? '世界全图' : '放大东亚';
            const [west, north, dx, dy] = regional ? [101, 43.5, 15, 15.5] : [-185, 97, 720 / 370, 378 / 194];
            const point = ([lon, lat]) => [(lon - west) * dx, (north - lat) * dy];
            chart.replaceChildren();
            const [x0, y0] = point([-180, 90]);
            shape(chart, 'use', { href: '/assets/world.svg#land', class: 'na-land',
                transform: 'translate(' + x0 + ' ' + y0 + ') scale(' + (dx / 10) + ' ' + (dy / 10) + ')' });
            const step = regional ? 5 : 30;
            let grid = '';
            for (let x = -180; x <= 180; x += step)
                grid += 'M' + point([x, 0])[0] + ' 0v378';
            for (let y = -90; y <= 90; y += step)
                grid += 'M0 ' + point([0, y])[1] + 'h720';
            shape(chart, 'path', { class: 'na-grid', d: grid });
            const records = mode === 'travel' ? trips.map(t => t.point) : regions.map(r => positions[r.code]);
            const pins = records.map((p, i) => {
                const [x, y] = point(p);
                const group = shape(chart, 'g', { class: 'na-pin', transform: 'translate(' + x + ' ' + y + ')' });
                const r = regional ? 8 : mode === 'visits' ? 4 + 5 * Math.sqrt(regions[i].count / regions[0].count) : 5;
                shape(group, 'circle', { r: r + 9, class: 'na-hit' });
                shape(group, 'circle', { r, class: 'na-core' });
                if (regional) {
                    const [tx, ty] = trips[i].label;
                    const align = tx > 0 ? 'start' : 'end';
                    shape(group, 'path', { d: 'M0 0L' + tx * .72 + ' ' + ty + 'H' + tx * .82 });
                    shape(group, 'text', { x: tx, y: ty + 1, 'text-anchor': align, 'dominant-baseline': 'middle' }).textContent = trips[i].name;
                }
                group.addEventListener('click', () => highlight(i, true));
                return group;
            });
            if (pins[selection]) {
                pins[selection].classList.add('na-current');
                chart.append(pins[selection]);
            }
        }
        function describe() {
            details.replaceChildren();
            if (mode === 'visits') {
                if (regions.length) {
                    const item = regions[selection];
                    node(details, 'strong', '', item.name + ' · ' + fmt.format(item.count) + ' 人次');
                }
                return;
            }
            const place = trips[selection];
            const line = node(details, 'div', 'na-journal');
            node(line, 'strong', '', place.name + '游记');
            node(line, 'a', '', '全部归档 ↗').href = '/blog/archive/';
            if (!entries)
                return;
            for (const slug of place.stories) {
                const path = '/blog/' + slug + '/';
                const story = entries.find(item => item.url === path);
                if (!story)
                    continue;
                const link = node(details, 'a', 'na-post');
                link.href = path;
                node(link, 'span', '', story.title);
                node(link, 'time', '', story.date.replaceAll('-', '.'));
            }
            if (!details.querySelector('.na-post'))
                node(details, 'p', 'na-empty', '暂时没有可显示的游记，试试博客归档。');
        }
        function highlight(i, fromMap = false) {
            selection = i;
            Array.from(choices.children).forEach((el, n) => el.setAttribute('aria-pressed', String(n === i)));
            if (fromMap) {
                const target = choices.children[i];
                choices.scrollTop = target.offsetTop - (choices.clientHeight - target.offsetHeight) / 2;
            }
            draw();
            describe();
        }
        function buildChoices() {
            const trip = mode === 'travel';
            choices.replaceChildren();
            choices.classList.toggle('na-regions', !trip);
            choices.setAttribute('aria-label', trip ? '选择旅行地点' : '选择国家或地区');
            const items = trip ? trips : regions;
            items.forEach((item, i) => {
                const btn = button(choices, '', item.name, () => highlight(i));
                if ('count' in item)
                    node(btn, 'span', '', fmt.format(item.count));
            });
            choices.hidden = !items.length;
            choices.scrollTop = 0;
            highlight(0);
        }
        async function load(next) {
            stop?.abort();
            const controller = stop = new AbortController();
            const { signal } = controller;
            mode = next;
            world = false;
            regions = [];
            entries = null;
            const trip = next === 'travel';
            zoom.hidden = !trip;
            const privacy = '仅显示累计满 3 人次的国家和地区。标记为地区参考点。';
            hint.textContent = trip ? '选一个地点，打开那一站的旅行记录。' : privacy;
            info.textContent = trip ? '正在读取旅行记录…' : '正在读取访客统计…';
            buildChoices();
            if (trip) {
                const data = await host.naiwaJournal?.().catch(() => []);
                if (signal.aborted)
                    return;
                entries = data ?? [];
                info.textContent = '已到访 ' + trips.length + ' 个地方';
                describe();
                return;
            }
            const timer = window.setTimeout(() => controller.abort(), 7000);
            try {
                const response = await fetch('/atlas.json', { credentials: 'omit', mode: 'same-origin', cache: 'no-store', redirect: 'error', signal });
                if (!response.ok)
                    throw new Error('Atlas unavailable');
                const result = unpack(await response.json());
                if (signal.aborted)
                    return;
                regions = result.regions;
                info.textContent = regions.length ? '已显示 ' + regions.length + ' 个国家和地区' : '访客数据积累中';
                if (result.since)
                    hint.textContent = '自 ' + result.since + ' 起，' + privacy;
                buildChoices();
            }
            catch {
                if (controller === stop && dialog.open)
                    info.textContent = '访客统计暂不可用，稍后再试。';
            }
            finally {
                clearTimeout(timer);
            }
        }
        function selectTab(next) {
            const active = next === 'travel' ? travel : visits;
            for (const tab of [travel, visits]) {
                tab.tabIndex = tab === active ? 0 : -1;
                tab.setAttribute('aria-selected', String(tab === active));
            }
            panel.setAttribute('aria-labelledby', active.id);
            if (!dialog.open)
                dialog.showModal();
            active.focus({ preventScroll: true });
            dialog.scrollTop = 0;
            void load(next);
        }
        for (const tab of [travel, visits]) {
            tab.id = tab === travel ? 'na-travel' : 'na-visits';
            tab.setAttribute('role', 'tab');
            tab.setAttribute('aria-controls', panel.id);
            tab.addEventListener('keydown', event => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key))
                    return;
                event.preventDefault();
                selectTab(event.key === 'Home' ? 'travel' : event.key === 'End' ? 'visits' : mode === 'visits' ? 'travel' : 'visits');
            });
        }
        dialog.addEventListener('click', event => { if (event.target === dialog)
            dialog.close(); });
        dialog.addEventListener('close', () => { stop?.abort(); stop = undefined; });
        return selectTab;
    }
    let show;
    window.addEventListener('naiwa:maps', event => {
        const next = event.detail;
        if (next !== 'travel' && next !== 'visits')
            return;
        show ??= createAtlas();
        show(next);
    });
})();
