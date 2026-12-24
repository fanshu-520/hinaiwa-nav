"use strict";
(() => {
    if (!(Number(document.documentElement.dataset.stage) >= 3) ||
        !['/', '/index.html'].includes(location.pathname))
        return;
    let installPrompt;
    let installed = matchMedia('(display-mode: standalone)').matches ||
        Boolean(navigator.standalone);
    const appleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const appleDesktop = /Safari/.test(navigator.userAgent) && !/Chrome|Chromium|Edg/.test(navigator.userAgent);
    const android = /Android/.test(navigator.userAgent);
    const help = document.createElement('dialog');
    help.id = 'install-prompt';
    help.setAttribute('aria-labelledby', 'nw-install-title');
    help.setAttribute('aria-describedby', 'nw-install-help');
    const title = document.createElement('h2');
    title.id = 'nw-install-title';
    const copy = document.createElement('p');
    copy.id = 'nw-install-help';
    const offline = document.createElement('p');
    offline.className = 'nw-offline';
    const done = document.createElement('button');
    done.type = 'button';
    done.textContent = '知道了';
    done.addEventListener('click', () => help.close());
    help.append(title, copy, offline, done);
    document.body.append(help);
    function guide() {
        title.textContent = installed ? '已安装奶蛙导航' : '把维港带到桌面';
        if (installed)
            copy.textContent = '下次从桌面图标直接打开奶蛙导航。';
        else if (appleMobile)
            copy.textContent = '在 Safari 中点「分享」，选择「添加到主屏幕」，然后点「添加」。';
        else if (android)
            copy.textContent = '打开 Chrome 浏览器菜单，选择「添加到主屏幕」或「安装应用」。';
        else if (appleDesktop)
            copy.textContent = '在 Safari 的「文件」菜单中选择「添加到程序坞」。';
        else
            copy.textContent = '在 Chrome 或 Edge 地址栏右侧点安装图标。若没有该图标，可从浏览器菜单中选择「安装」或「创建快捷方式」。';
        if (!help.open)
            help.showModal();
    }
    window.addEventListener('beforeinstallprompt', event => {
        event.preventDefault();
        installPrompt = event;
    });
    window.addEventListener('appinstalled', () => {
        installed = true;
        installPrompt = undefined;
        if (help.open)
            guide();
    });
    window.addEventListener('naiwa:install', async () => {
        if (!installPrompt || installed)
            return guide();
        const prompt = installPrompt;
        installPrompt = undefined;
        try {
            await prompt.prompt();
        }
        catch {
            guide();
        }
    });
    async function enableOffline() {
        if (!window.isSecureContext || !('serviceWorker' in navigator))
            throw new Error();
        const sw = navigator.serviceWorker;
        const existing = await sw.getRegistration('/');
        const expected = new URL('/sw.js', location.origin).href;
        if ([existing?.active, existing?.waiting, existing?.installing].some(w => w && w.scriptURL !== expected)) {
            throw new Error('Another worker already owns this scope');
        }
        const trusted = window.trustedTypes;
        const path = '/sw.js';
        const worker = trusted ? trusted.createPolicy('naiwa-worker', {
            createScriptURL(value) {
                if (value !== path)
                    throw new TypeError('Invalid worker URL');
                return path;
            }
        }).createScriptURL(path) : path;
        const registration = await sw.register(worker, { scope: '/', updateViaCache: 'none' });
        if (!registration.active && registration.installing) {
            const installing = registration.installing;
            await new Promise((resolve, reject) => {
                function check() {
                    if (installing.state === 'activated' || installing.state === 'redundant') {
                        installing.removeEventListener('statechange', check);
                        if (installing.state === 'activated')
                            resolve();
                        else
                            reject(new Error('Offline installation failed'));
                    }
                }
                installing.addEventListener('statechange', check);
                check();
            });
        }
        await sw.ready;
        offline.textContent = '首页与本机收藏可离线查看。打开外站、博客和实时数据需要联网。';
    }
    offline.textContent = '正在准备离线首页…';
    void enableOffline().catch(() => {
        offline.textContent = '暂时无法启用离线浏览。请联网后重新打开首页。';
    });
})();
