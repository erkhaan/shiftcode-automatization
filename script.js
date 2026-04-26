// ==UserScript==
// @name         SHiFT Auto-Redeemer v30.1 (Fixed "not exist" loop)
// @namespace    http://tampermonkey.net/
// @version      30.1
// @description  Fixes infinite skip on "code does not exist" by reloading after each failure.
// @author       AI
// @match        https://shift.gearboxsoftware.com/*
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_addStyle
// @run-at       document-idle
// ==/UserScript==

(function() {
    'use strict';

    // --------------------------------------------------------------
    // 🔑 ИСХОДНЫЙ МАССИВ КОДОВ (дубликаты удаляются)
    // --------------------------------------------------------------
    const RAW_CODES = [

    ];

    // Удаляем дубликаты
    const CODES = [...new Map(RAW_CODES.map((c, i) => [c, i])).keys()];
    console.log(`[SHiFT] Удалено дубликатов: ${RAW_CODES.length - CODES.length}. Осталось: ${CODES.length}`);

    // --------------------------------------------------------------
    // СОСТОЯНИЕ
    // --------------------------------------------------------------
    const STATE_KEY = 'shift_v30_state';
    let state = GM_getValue(STATE_KEY, {
        codeIdx: 0,
        platIdx: 0,
        totalPlatforms: 0,
        running: false,
        pendingReload: false,
        waitingForGame: false
    });
    const saveState = () => GM_setValue(STATE_KEY, state);
    const delay = ms => new Promise(r => setTimeout(r, ms));

    // --------------------------------------------------------------
    // БЫСТРЫЕ ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
    // --------------------------------------------------------------
    function setReactValue(input, value) {
        const proto = window.HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
        if (setter) setter.call(input, value);
        else input.value = value;
        ['input', 'change', 'blur'].forEach(e => input.dispatchEvent(new Event(e, { bubbles: true })));
    }

    async function waitForVisible(sel, timeout = 5000) {
        const start = Date.now();
        while (Date.now() - start < timeout) {
            const el = document.querySelector(sel);
            if (el && el.offsetParent !== null) return el;
            await delay(200);
        }
        return null;
    }

    function isSubmitEnabled() {
        const submit = document.querySelector('#shift_code_check');
        return submit && !submit.disabled && submit.offsetParent !== null;
    }

    function isGameLaunchRequired() {
        return document.body.textContent.includes('Чтобы продолжить использование кодов SHiFT, вам нужно сначала запустить игру, где используется SHiFT!');
    }

    function isCodeNotExist() {
        return document.body.textContent.includes('Этот код SHiFT не существует');
    }

    function getPlatformButtonsCount() {
        const panel = document.getElementById('code_results');
        if (!panel || panel.offsetParent === null) return 0;
        const btns = panel.querySelectorAll('input[type="submit"].redeem_button');
        return [...btns].filter(b => b.offsetParent !== null).length;
    }

    function getFirstPlatformButton() {
        const panel = document.getElementById('code_results');
        if (!panel || panel.offsetParent === null) return null;
        const btns = panel.querySelectorAll('input[type="submit"].redeem_button');
        const visible = [...btns].filter(b => b.offsetParent !== null);
        return visible.length > 0 ? visible[0] : null;
    }

    // --------------------------------------------------------------
    // UI
    // --------------------------------------------------------------
    function updateProgressDisplay() {
        const progSpan = document.getElementById('prog');
        if (progSpan) {
            const total = state.totalPlatforms ? `/${state.totalPlatforms}` : '';
            progSpan.textContent = `Код ${state.codeIdx+1}/${CODES.length} | Пл.${state.platIdx+1}${total}`;
        }
        renderStatusTable();
    }

    function renderStatusTable() {
        const container = document.getElementById('code-status-table');
        if (!container) return;
        let html = '<table style="width:100%; font-size:10px;">';
        for (let i = 0; i < CODES.length; i++) {
            const short = CODES[i].slice(0,8)+'...';
            let status = '', cls = '';
            if (i < state.codeIdx) { status = '✅ готов'; cls = 'status-done'; }
            else if (i === state.codeIdx) {
                if (state.totalPlatforms > 0 && state.platIdx >= state.totalPlatforms) status = '✅ готов';
                else status = `▶ в процессе (${state.platIdx+1}${state.totalPlatforms?'/'+state.totalPlatforms:''})`;
                cls = 'status-active';
            } else { status = '⏳ ожидает'; cls = 'status-wait'; }
            html += `<tr class="${cls}"><td>${i+1}</td><td>${short}</td><td>${status}</td></tr>`;
        }
        html += '</table>';
        container.innerHTML = html;
    }

    function stopForGameLaunch() {
        log("🎮 ТРЕБУЕТСЯ ЗАПУСТИТЬ ИГРУ. Нажмите кнопку '✅ Я запустил игру' после запуска.", "error");
        state.running = false;
        state.waitingForGame = true;
        saveState();
        document.getElementById('btn-start').style.display = 'none';
        document.getElementById('btn-pause').style.display = 'none';
        document.getElementById('btn-resume-game').style.display = 'block';
        updateProgressDisplay();
    }

    function resumeAfterGameLaunch() {
        log("✅ Игра запущена. Продолжаем...", "success");
        state.waitingForGame = false;
        state.running = true;
        saveState();
        document.getElementById('btn-start').style.display = 'none';
        document.getElementById('btn-pause').style.display = 'block';
        document.getElementById('btn-resume-game').style.display = 'none';
        updateProgressDisplay();
        setTimeout(() => runLoop(), 1000);
    }

    // --------------------------------------------------------------
    // ОСНОВНОЙ ЦИКЛ (ускоренный, с исправлением "не существует")
    // --------------------------------------------------------------
    async function runLoop() {
        if (!state.running || state.waitingForGame) return;
        if (state.codeIdx >= CODES.length) {
            log("🎉 Все коды обработаны!", "success");
            state.running = false;
            saveState();
            updateProgressDisplay();
            return;
        }
        if (state.pendingReload) return;

        // Проверяем только требование запустить игру (оно глобальное и не меняется без перезагрузки)
        if (isGameLaunchRequired()) { stopForGameLaunch(); return; }

        const code = CODES[state.codeIdx];
        const short = code.slice(0,8)+'...';
        log(`🔑 ${state.codeIdx+1}/${CODES.length} ${short} | пл.${state.platIdx+1}${state.totalPlatforms?'/'+state.totalPlatforms:''}`, "action");
        updateProgressDisplay();

        const input = await waitForVisible('#shift_code_input', 4000);
        const submit = await waitForVisible('#shift_code_check', 4000);
        if (!input || !submit || submit.disabled) {
            log("❌ Форма недоступна. Перезагрузка...", "error");
            location.reload();
            return;
        }

        setReactValue(input, code);
        await delay(300);
        submit.click();
        log("📤 Отправлено", "info");

        // Ожидание ответа (макс 10 сек, проверка каждые 500 мс)
        let resultStatus = 'loading';
        let buttonsCount = 0;
        for (let i = 0; i < 20; i++) {
            await delay(500);
            if (isGameLaunchRequired()) { resultStatus = 'need_game'; break; }
            if (isCodeNotExist()) { resultStatus = 'not_exist'; break; }
            const btns = getPlatformButtonsCount();
            if (btns > 0) { resultStatus = 'panel'; buttonsCount = btns; break; }
            const txt = document.body.textContent || '';
            if (txt.includes('уже использован')) { resultStatus = 'used'; break; }
            if (txt.includes('Срок действия истек')) { resultStatus = 'expired'; break; }
            if (txt.includes('недействителен')) { resultStatus = 'invalid'; break; }
        }

        log(`📊 ${resultStatus}`, "info");

        if (resultStatus === 'need_game') { stopForGameLaunch(); return; }

        // НЕ СУЩЕСТВУЕТ -> перезагружаем страницу, чтобы сбросить сообщение, и переходим к следующему коду
        if (resultStatus === 'not_exist') {
            log("❌ Код не существует. Пропускаем.", "invalid");
            state.codeIdx++;
            state.platIdx = 0;
            state.totalPlatforms = 0;
            saveState();
            updateProgressDisplay();
            // Принудительная перезагрузка для очистки сообщения
            location.reload();
            return;
        }

        if (['used','expired','invalid'].includes(resultStatus)) {
            let reason = {used:'использован',expired:'просрочен',invalid:'недействителен'}[resultStatus];
            log(`⚠️ ${reason}. Следующий.`, "used");
            state.codeIdx++;
            state.platIdx = 0;
            state.totalPlatforms = 0;
            saveState();
            updateProgressDisplay();
            await delay(500);
            runLoop();
            return;
        }

        if (resultStatus === 'panel') {
            if (state.totalPlatforms === 0) {
                state.totalPlatforms = buttonsCount;
                log(`📌 Платформ: ${state.totalPlatforms}`, "info");
                saveState(); updateProgressDisplay();
            }
            const btn = getFirstPlatformButton();
            if (!btn) {
                log("⚠️ Кнопка не найдена. Пропуск.", "error");
                state.codeIdx++;
                state.platIdx = 0;
                state.totalPlatforms = 0;
                saveState(); updateProgressDisplay();
                await delay(500);
                runLoop();
                return;
            }
            log(`🖱 ${btn.value} (${state.platIdx+1}/${state.totalPlatforms})`, "action");
            btn.scrollIntoView({ block: 'center' });
            await delay(300);
            state.platIdx++;
            if (state.platIdx >= state.totalPlatforms) {
                log(`✅ Код ${state.codeIdx+1} полностью готов.`, "success");
                state.codeIdx++;
                state.platIdx = 0;
                state.totalPlatforms = 0;
                state.pendingReload = false;
                saveState(); updateProgressDisplay();
                btn.click();
                return;
            } else {
                state.pendingReload = true;
                saveState();
                btn.click();
                return;
            }
        }
        // fallback
        log("❓ Неизвестно. Перезагрузка.", "error");
        location.reload();
    }

    async function handleReload() {
        log("🔄 Перезагрузка. Восстановление...", "info");
        await delay(1500);
        if (isGameLaunchRequired()) { stopForGameLaunch(); return; }
        if (state.pendingReload && state.totalPlatforms > 0) {
            state.pendingReload = false;
            saveState();
            log(`⏳ Продолжаем код ${state.codeIdx+1}, платформа ${state.platIdx+1}/${state.totalPlatforms}`, "info");
            updateProgressDisplay();
            await delay(800);
            runLoop();
            return;
        }
        if (state.running) {
            log("🟢 Возобновление...", "info");
            await delay(1000);
            runLoop();
        }
    }

    // --------------------------------------------------------------
    // ПОЛЬЗОВАТЕЛЬСКИЙ ИНТЕРФЕЙС
    // --------------------------------------------------------------
    GM_addStyle(`
        #shift-ui { position:fixed; top:10px; right:10px; background:#1a1a2e; color:#eee;
            padding:12px; border-radius:8px; z-index:9999; font-family:monospace; font-size:12px;
            box-shadow:0 4px 20px rgba(0,0,0,0.7); width:360px; max-height:85vh; display:flex; flex-direction:column; }
        #shift-ui button { background:#16213e; color:#00d4aa; border:1px solid #444; padding:6px; margin:3px 0; cursor:pointer; border-radius:4px; }
        #shift-ui button:hover { background:#1f3052; }
        #shift-log { flex:1; overflow-y:auto; background:#0f0f1a; padding:8px; border-radius:4px; margin-top:8px; font-size:11px; max-height:200px; }
        #code-status-table { max-height:300px; overflow-y:auto; background:#0f0f1a; border-radius:4px; margin:8px 0; padding:4px; font-size:10px; }
        .log { margin:2px 0; padding:2px 4px; border-left:3px solid #555; }
        .log.info{border-color:#569cd6}.log.success{border-color:#4ec9b0}.log.used{border-color:#dcdcaa}.log.invalid{border-color:#f44747}.log.error{border-color:#ff6b6b}.log.action{border-color:#ce9178}
        .status-done{color:#4ec9b0}.status-active{color:#ce9178;font-weight:bold}.status-wait{color:#888}
        .button-row{display:flex;gap:8px;margin:5px 0}
        table{width:100%;border-collapse:collapse} td{padding:2px 4px;border-bottom:1px solid #333}
        #btn-resume-game{display:none;background:#2a6b3c;color:white;font-weight:bold}
    `);

    function createUI() {
        if (document.getElementById('shift-ui')) return;
        const panel = document.createElement('div');
        panel.id = 'shift-ui';
        panel.innerHTML = `
            <header><span>⚙ SHiFT Auto v30.1</span><span id="prog"></span></header>
            <div class="button-row">
                <button id="btn-start" style="flex:1">▶ Старт</button>
                <button id="btn-pause" style="display:none; flex:1">⏸ Пауза</button>
                <button id="btn-skip" style="flex:1">⏩ Пропустить</button>
            </div>
            <button id="btn-resume-game" style="display:none;">✅ Я запустил игру</button>
            <button id="btn-reset">↻ Сброс</button>
            <div id="code-status-table"></div>
            <div id="shift-log"></div>
        `;
        document.body.appendChild(panel);
        document.getElementById('btn-start').onclick = () => {
            if (state.waitingForGame) state.waitingForGame = false;
            state.running = true;
            state.pendingReload = false;
            saveState();
            document.getElementById('btn-start').style.display = 'none';
            document.getElementById('btn-pause').style.display = 'block';
            document.getElementById('btn-resume-game').style.display = 'none';
            updateProgressDisplay();
            runLoop();
        };
        document.getElementById('btn-pause').onclick = () => {
            state.running = false;
            state.waitingForGame = false;
            saveState();
            document.getElementById('btn-start').style.display = 'block';
            document.getElementById('btn-pause').style.display = 'none';
            document.getElementById('btn-resume-game').style.display = 'none';
            log("⏸ Пауза", "info");
        };
        document.getElementById('btn-skip').onclick = () => {
            if (!state.running) { log("Не запущен", "info"); return; }
            log(`⏩ Пропуск кода ${state.codeIdx+1}`, "action");
            state.codeIdx++; state.platIdx = 0; state.totalPlatforms = 0;
            state.pendingReload = false; state.waitingForGame = false;
            saveState(); updateProgressDisplay();
            if (state.codeIdx >= CODES.length) {
                log("Все коды обработаны!", "success");
                state.running = false;
                document.getElementById('btn-start').style.display = 'block';
                document.getElementById('btn-pause').style.display = 'none';
            } else runLoop();
        };
        document.getElementById('btn-resume-game').onclick = () => {
            if (state.waitingForGame) resumeAfterGameLaunch();
        };
        document.getElementById('btn-reset').onclick = () => {
            state = { codeIdx:0, platIdx:0, totalPlatforms:0, running:false, pendingReload:false, waitingForGame:false };
            saveState(); updateProgressDisplay();
            document.getElementById('btn-start').style.display = 'block';
            document.getElementById('btn-pause').style.display = 'none';
            document.getElementById('btn-resume-game').style.display = 'none';
            log("↻ Прогресс сброшен", "info");
        };
        renderStatusTable();
    }

    function log(msg, type="info") {
        const el = document.getElementById('shift-log');
        if (!el) { console.log(`[SHiFT] ${msg}`); return; }
        const line = document.createElement('div');
        line.className = `log ${type}`;
        line.textContent = `[${new Date().toLocaleTimeString()}] ${msg}`;
        el.appendChild(line);
        el.scrollTop = el.scrollHeight;
    }

    // --------------------------------------------------------------
    // ЗАПУСК
    // --------------------------------------------------------------
    setTimeout(async () => {
        createUI();
        updateProgressDisplay();
        if (state.pendingReload) await handleReload();
        else if (state.running) {
            log("🟢 Возобновление...", "info");
            document.getElementById('btn-start').style.display = 'none';
            document.getElementById('btn-pause').style.display = 'block';
            await delay(1000);
            runLoop();
        } else {
            log(`🟢 v30.1 (исправлен бесконечный пропуск "не существует"). Дубликатов: ${RAW_CODES.length - CODES.length}`, "info");
        }
    }, 500);
})();
