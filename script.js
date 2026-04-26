// ==UserScript==
// @name         SHiFT Auto-Redeemer v27.1 (Proper Multi-Platform)
// @namespace    http://tampermonkey.net/
// @version      27.1
// @description  Remembers total platforms, re-enters same code after reload until all platforms used.
// @author       AI
// @match        https://shift.gearboxsoftware.com/*
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_addStyle
// @run-at       document-idle
// ==/UserScript==

(function() {
    'use strict';

const CODES = [
    "XXXXX-XXXXX-XXXXX-XXXXX-XXXXX",
    "XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"
];

    const STATE_KEY = 'shift_v27_state';
    let state = GM_getValue(STATE_KEY, {
        codeIdx: 0,
        platIdx: 0,        // текущая платформа (0-based)
        totalPlatforms: 0, // общее количество платформ для текущего кода (узнаётся при первом вводе)
        running: false,
        pendingReload: false
    });
    const saveState = () => GM_setValue(STATE_KEY, state);
    const delay = ms => new Promise(r => setTimeout(r, ms));

    // --------------------------------------------------------------
    // UI ЭЛЕМЕНТЫ
    // --------------------------------------------------------------
    function updateProgressDisplay() {
        const progSpan = document.getElementById('prog');
        if (progSpan) {
            const total = state.totalPlatforms || '?';
            progSpan.textContent = `Код ${state.codeIdx+1}/${CODES.length} | Пл.${state.platIdx+1}/${total}`;
        }
        renderStatusTable();
    }

    // Таблица статусов всех кодов
    function renderStatusTable() {
        const container = document.getElementById('status-table-container');
        if (!container) return;
        let html = '<table style="width:100%; font-size:10px; border-collapse:collapse;">';
        html += '<tr><th>#</th><th>Код (первые 8)</th><th>Статус</th></tr>';
        for (let i = 0; i < CODES.length; i++) {
            const codeShort = CODES[i].slice(0,8)+'…';
            let statusText = '⏳ ожидает';
            let statusStyle = '';
            if (i < state.codeIdx) {
                statusText = '✅ готов';
                statusStyle = 'color:#4ec9b0;';
            } else if (i === state.codeIdx) {
                statusText = `▶ в процессе (пл.${state.platIdx+1}/${state.totalPlatforms || '?'})`;
                statusStyle = 'color:#ce9178;';
            }
            html += `<tr style="${statusStyle}"><td>${i+1}</td><td>${codeShort}</td><td>${statusText}</td></tr>`;
        }
        html += '</table>';
        container.innerHTML = html;
    }

    // --------------------------------------------------------------
    // ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
    // --------------------------------------------------------------
    function setReactValue(input, value) {
        const proto = window.HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
        if (setter) setter.call(input, value);
        else input.value = value;
        ['input', 'change', 'blur'].forEach(e => input.dispatchEvent(new Event(e, { bubbles: true })));
    }

    async function waitForVisible(sel, timeout = 8000) {
        const start = Date.now();
        while (Date.now() - start < timeout) {
            const el = document.querySelector(sel);
            if (el && el.offsetParent !== null) return el;
            await delay(300);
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

    async function forceStop(reason) {
        log(`⛔ ОСТАНОВКА: ${reason}`, "error");
        log(`👉 Нажмите ▶ Старт после решения проблемы.`, "info");
        state.running = false;
        state.pendingReload = false;
        saveState();
        document.getElementById('btn-start').style.display = 'block';
        document.getElementById('btn-pause').style.display = 'none';
        renderStatusTable();
    }

    // --------------------------------------------------------------
    // ОПРЕДЕЛЕНИЕ КОЛИЧЕСТВА ПЛАТФОРМ ПО КНОПКАМ
    // --------------------------------------------------------------
    function getPlatformButtonsCount() {
        const panel = document.getElementById('code_results');
        if (!panel || panel.offsetParent === null) return 0;
        const btns = panel.querySelectorAll('input[type="submit"].redeem_button');
        return [...btns].filter(b => b.offsetParent !== null).length;
    }

    // --------------------------------------------------------------
    // ОБРАБОТКА ОТВЕТА ПОСЛЕ ОТПРАВКИ КОДА
    // --------------------------------------------------------------
    async function determineStatusAfterSubmit() {
        await delay(3000);
        if (isGameLaunchRequired()) return { status: 'need_game', buttonsCount: 0 };

        const panel = document.getElementById('code_results');
        if (panel && panel.offsetParent !== null) {
            const buttonsCount = getPlatformButtonsCount();
            if (buttonsCount > 0) return { status: 'panel', buttonsCount: buttonsCount };
        }

        // Нет кнопок — смотрим ошибки
        const instr = document.getElementById('shift_code_instructions');
        const instrText = instr && instr.offsetParent !== null ? instr.textContent : '';
        const panelText = panel && panel.offsetParent !== null ? panel.textContent : '';
        const combined = instrText + panelText;

        if (combined.includes('Срок действия кода SHiFT истек')) return { status: 'expired', buttonsCount: 0 };
        if (combined.includes('недействителен') || combined.includes('Invalid code')) return { status: 'invalid', buttonsCount: 0 };
        if (combined.includes('Ваш код использован') || combined.includes('Этот код SHiFT уже использован')) return { status: 'used', buttonsCount: 0 };

        return { status: 'loading', buttonsCount: 0 };
    }

    // --------------------------------------------------------------
    // ОБРАБОТКА ПЕРЕЗАГРУЗКИ (ПОСЛЕ КЛИКА ПО ПЛАТФОРМЕ)
    // --------------------------------------------------------------
    async function handleReload() {
        log("🔄 Страница перезагружена. Продолжаем тот же код...", "info");
        await delay(2000); // даём DOM загрузиться

        if (isGameLaunchRequired()) {
            await forceStop('требуется запустить игру SHiFT');
            return;
        }

        // Увеличиваем счётчик платформ (так как мы только что нажали одну)
        state.platIdx++;
        state.pendingReload = false;
        saveState();
        updateProgressDisplay();

        // Проверяем, все ли платформы использованы
        if (state.totalPlatforms > 0 && state.platIdx >= state.totalPlatforms) {
            log(`✅ Код ${state.codeIdx+1} полностью обработан (все ${state.totalPlatforms} платформ). Переходим к следующему.`, "success");
            state.codeIdx++;
            state.platIdx = 0;
            state.totalPlatforms = 0;
            saveState();
            updateProgressDisplay();
            await delay(1000);
            runLoop();
            return;
        }

        // Иначе продолжаем с тем же кодом — вводим его снова
        log(`⏳ Повторно вводим тот же код для платформы ${state.platIdx+1}/${state.totalPlatforms}...`, "info");
        await delay(1000);
        runLoop(); // снова вызовет ввод кода
    }

    // --------------------------------------------------------------
    // ОСНОВНОЙ ЦИКЛ
    // --------------------------------------------------------------
    async function runLoop() {
        if (!state.running) return;
        if (state.codeIdx >= CODES.length) {
            log("🎉 Все коды обработаны!", "success");
            state.running = false;
            saveState();
            renderStatusTable();
            return;
        }

        if (isGameLaunchRequired()) {
            await forceStop('требуется запустить игру SHiFT');
            return;
        }

        if (!isSubmitEnabled()) {
            log("⚠️ Кнопка проверки неактивна. Перезагружаем страницу...", "error");
            location.reload();
            return;
        }

        const code = CODES[state.codeIdx];
        const codeShort = code.slice(0,8)+'…';
        log(`🔑 Код ${state.codeIdx+1}/${CODES.length} '${codeShort}' | Платформа ${state.platIdx+1}/${state.totalPlatforms || '?'}`, "action");
        updateProgressDisplay();

        const input = await waitForVisible('#shift_code_input', 6000);
        const submit = await waitForVisible('#shift_code_check', 5000);
        if (!input || !submit || submit.disabled) {
            log("❌ Проблема с формой. Перезагружаем...", "error");
            location.reload();
            return;
        }

        setReactValue(input, code);
        await delay(600);
        submit.click();
        log("📤 Код отправлен. Ждём ответ...", "info");

        let result = null;
        for (let i = 0; i < 15; i++) {
            result = await determineStatusAfterSubmit();
            if (result.status !== 'loading') break;
            if (i === 5) log("⏳ Всё ещё ждём сервер...", "info");
            await delay(1000);
        }

        if (!result || result.status === 'loading') {
            log("❌ Таймаут ответа. Перезагружаем страницу...", "error");
            location.reload();
            return;
        }

        if (result.status === 'need_game') {
            await forceStop('требуется запустить игру SHiFT');
            return;
        }

        log(`📊 Статус: ${result.status} (кнопок: ${result.buttonsCount})`, "info");

        // Если код безнадёжен (нет ни одной кнопки)
        if (result.status === 'used' || result.status === 'expired' || result.status === 'invalid') {
            let reason = '';
            if (result.status === 'used') reason = 'полностью использован';
            else if (result.status === 'expired') reason = 'просрочен';
            else reason = 'недействителен';
            log(`⚠️ Код ${codeShort} ${reason}. Переходим к следующему.`, "invalid");
            state.codeIdx++;
            state.platIdx = 0;
            state.totalPlatforms = 0;
            saveState();
            updateProgressDisplay();
            await delay(1000);
            return runLoop();
        }

        // Успех: появилась панель с кнопками
        if (result.status === 'panel' && result.buttonsCount > 0) {
            // Если totalPlatforms ещё не установлен (первый раз для этого кода) — запоминаем
            if (state.totalPlatforms === 0) {
                state.totalPlatforms = result.buttonsCount;
                saveState();
                log(`📌 Обнаружено ${state.totalPlatforms} платформ для этого кода. Будет обработано ${state.totalPlatforms} раз.`, "info");
                updateProgressDisplay();
            }

            // Находим кнопку для текущей платформы (по индексу platIdx)
            const panel = document.getElementById('code_results');
            const btns = panel.querySelectorAll('input[type="submit"].redeem_button');
            const visibleBtns = [...btns].filter(b => b.offsetParent !== null);
            if (state.platIdx >= visibleBtns.length) {
                log(`⚠️ Неожиданно: кнопок меньше, чем ожидалось. Переход к следующему коду.`, "error");
                state.codeIdx++;
                state.platIdx = 0;
                state.totalPlatforms = 0;
                saveState();
                updateProgressDisplay();
                await delay(1000);
                return runLoop();
            }

            const btn = visibleBtns[state.platIdx];
            const btnText = btn.value?.trim() || 'кнопка платформы';
            log(`🖱 Нажимаем платформу ${state.platIdx+1}/${state.totalPlatforms}: "${btnText}"`, "action");
            btn.scrollIntoView({ behavior: 'smooth', block: 'center' });
            await delay(500);
            state.pendingReload = true;
            saveState();
            btn.click(); // → страница перезагрузится, вызовется handleReload()
            return;
        }

        // Запасной вариант
        log("❓ Неизвестный статус. Перезагружаемся и пробуем тот же код.", "error");
        location.reload();
    }

    // --------------------------------------------------------------
    // ПОЛЬЗОВАТЕЛЬСКИЙ ИНТЕРФЕЙС
    // --------------------------------------------------------------
    GM_addStyle(`
        #shift-ui { position:fixed; top:10px; right:10px; background:#1a1a2e; color:#eee;
            padding:12px; border-radius:8px; z-index:9999; font-family:monospace; font-size:12px;
            box-shadow:0 4px 20px rgba(0,0,0,0.7); min-width:360px; max-height:80vh; display:flex; flex-direction:column; }
        #shift-ui header { font-weight:bold; margin-bottom:8px; border-bottom:1px solid #444; padding-bottom:6px; display:flex; justify-content:space-between; }
        #shift-ui button { background:#16213e; color:#00d4aa; border:1px solid #444; padding:6px; margin:3px 0; cursor:pointer; border-radius:4px; }
        #shift-ui button:hover { background:#1f3052; }
        #status-table-container { max-height: 200px; overflow-y: auto; margin-top: 10px; border: 1px solid #444; border-radius:4px; background:#0f0f1a; padding:4px; }
        #status-table-container table { width:100%; border-collapse:collapse; }
        #status-table-container th, #status-table-container td { text-align:left; padding:2px 4px; border-bottom:1px solid #333; }
        #shift-log { flex:1; overflow-y:auto; background:#0f0f1a; padding:8px; border-radius:4px; margin-top:8px; font-size:11px; max-height: 300px; }
        .log { margin:2px 0; padding:2px 4px; border-left:3px solid #555; }
        .log.info{border-color:#569cd6;color:#9cdcfe}.log.success{border-color:#4ec9b0;color:#4ec9b0}
        .log.used{border-color:#dcdcaa;color:#dcdcaa}.log.invalid{border-color:#f44747;color:#f44747}
        .log.error{border-color:#ff6b6b;color:#ff6b6b}.log.action{border-color:#ce9178;color:#ce9178}
        .button-row { display: flex; gap: 8px; margin-top: 5px; }
    `);

    function createUI() {
        if (document.getElementById('shift-ui')) return;
        const panel = document.createElement('div');
        panel.id = 'shift-ui';
        panel.innerHTML = `
            <header><span>⚙ SHiFT Auto v27.1</span><span id="prog" style="font-size:10px;color:#888">Готов</span></header>
            <div class="button-row">
                <button id="btn-start" style="flex:1">▶ Старт</button>
                <button id="btn-pause" style="display:none; flex:1">⏸ Пауза</button>
                <button id="btn-skip" style="flex:1">⏩ Пропустить код</button>
            </div>
            <button id="btn-reset">↻ Сброс прогресса</button>
            <div id="status-table-container">Загрузка...</div>
            <div id="shift-log"></div>
        `;
        document.body.appendChild(panel);

        document.getElementById('btn-start').onclick = () => {
            state.running = true;
            saveState();
            document.getElementById('btn-start').style.display = 'none';
            document.getElementById('btn-pause').style.display = 'block';
            updateProgressDisplay();
            runLoop();
        };
        document.getElementById('btn-pause').onclick = () => {
            state.running = false;
            saveState();
            document.getElementById('btn-start').style.display = 'block';
            document.getElementById('btn-pause').style.display = 'none';
            log("⏸ Пауза", "info");
        };
        document.getElementById('btn-skip').onclick = () => {
            if (!state.running) { log("Скрипт не запущен. Нажмите Старт.", "info"); return; }
            const skippedCode = CODES[state.codeIdx];
            const short = skippedCode.slice(0,8)+'…';
            log(`⏩ Принудительный пропуск кода ${state.codeIdx+1} '${short}'`, "action");
            state.codeIdx++;
            state.platIdx = 0;
            state.totalPlatforms = 0;
            state.pendingReload = false;
            saveState();
            updateProgressDisplay();
            if (state.codeIdx >= CODES.length) {
                log("🎉 Все коды обработаны!", "success");
                state.running = false;
                document.getElementById('btn-start').style.display = 'block';
                document.getElementById('btn-pause').style.display = 'none';
            } else {
                runLoop();
            }
        };
        document.getElementById('btn-reset').onclick = () => {
            state = {
                codeIdx: 0,
                platIdx: 0,
                totalPlatforms: 0,
                running: false,
                pendingReload: false
            };
            saveState();
            updateProgressDisplay();
            document.getElementById('btn-start').style.display = 'block';
            document.getElementById('btn-pause').style.display = 'none';
            log("↻ Прогресс сброшен (начнётся с первого кода)", "info");
        };
    }

    function log(msg, type = "info") {
        const logEl = document.getElementById('shift-log');
        if (!logEl) { console.log(`[SHiFT] ${msg}`); return; }
        const line = document.createElement('div');
        line.className = `log ${type}`;
        line.textContent = `[${new Date().toLocaleTimeString()}] ${msg}`;
        logEl.appendChild(line);
        logEl.scrollTop = logEl.scrollHeight;
        console.log(`[SHiFT] [${type.toUpperCase()}] ${msg}`);
    }

    // --------------------------------------------------------------
    // ЗАПУСК
    // --------------------------------------------------------------
    setTimeout(async () => {
        createUI();
        updateProgressDisplay();
        if (state.pendingReload) {
            await handleReload();
        } else if (state.running) {
            log("🟢 Возобновляем сохранённый прогресс...", "info");
            document.getElementById('btn-start').style.display = 'none';
            document.getElementById('btn-pause').style.display = 'block';
            await delay(2000);
            runLoop();
        } else {
            log("🟢 v27.1 загружен. Нажмите ▶ Старт.", "info");
        }
    }, 1000);
})();