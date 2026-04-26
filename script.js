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
        platIdx: 0,        // current platform (0-based)
        totalPlatforms: 0, // total number of platforms for the current code (detected on first entry)
        running: false,
        pendingReload: false
    });
    const saveState = () => GM_setValue(STATE_KEY, state);
    const delay = ms => new Promise(r => setTimeout(r, ms));

    // --------------------------------------------------------------
    // UI ELEMENTS
    // --------------------------------------------------------------
    function updateProgressDisplay() {
        const progSpan = document.getElementById('prog');
        if (progSpan) {
            const total = state.totalPlatforms || '?';
            progSpan.textContent = `Code ${state.codeIdx+1}/${CODES.length} | Plat.${state.platIdx+1}/${total}`;
        }
        renderStatusTable();
    }

    // Status table for all codes
    function renderStatusTable() {
        const container = document.getElementById('status-table-container');
        if (!container) return;
        let html = '<table style="width:100%; font-size:10px; border-collapse:collapse;">';
        html += '<tr><th>#</th><th>Code (first 8)</th><th>Status</th></tr>';
        for (let i = 0; i < CODES.length; i++) {
            const codeShort = CODES[i].slice(0,8)+'…';
            let statusText = '⏳ waiting';
            let statusStyle = '';
            if (i < state.codeIdx) {
                statusText = '✅ ready';
                statusStyle = 'color:#4ec9b0;';
            } else if (i === state.codeIdx) {
                statusText = `▶ in progress (plat.${state.platIdx+1}/${state.totalPlatforms || '?'})`;
                statusStyle = 'color:#ce9178;';
            }
            html += `<tr style="${statusStyle}"><td>${i+1}</td><td>${codeShort}</td><td>${statusText}</td></tr>`;
        }
        html += '</table>';
        container.innerHTML = html;
    }

    // --------------------------------------------------------------
    // HELPER FUNCTIONS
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
        return document.body.textContent.includes('To continue using SHiFT codes, you need to launch a SHiFT-enabled game first!');
    }

    async function forceStop(reason) {
        log(`⛔ STOP: ${reason}`, "error");
        log(`👉 Click ▶ Start after fixing the issue.`, "info");
        state.running = false;
        state.pendingReload = false;
        saveState();
        document.getElementById('btn-start').style.display = 'block';
        document.getElementById('btn-pause').style.display = 'none';
        renderStatusTable();
    }

    // --------------------------------------------------------------
    // DETERMINING NUMBER OF PLATFORMS BY BUTTONS
    // --------------------------------------------------------------
    function getPlatformButtonsCount() {
        const panel = document.getElementById('code_results');
        if (!panel || panel.offsetParent === null) return 0;
        const btns = panel.querySelectorAll('input[type="submit"].redeem_button');
        return [...btns].filter(b => b.offsetParent !== null).length;
    }

    // --------------------------------------------------------------
    // PROCESSING RESPONSE AFTER CODE SUBMISSION
    // --------------------------------------------------------------
    async function determineStatusAfterSubmit() {
        await delay(3000);
        if (isGameLaunchRequired()) return { status: 'need_game', buttonsCount: 0 };

        const panel = document.getElementById('code_results');
        if (panel && panel.offsetParent !== null) {
            const buttonsCount = getPlatformButtonsCount();
            if (buttonsCount > 0) return { status: 'panel', buttonsCount: buttonsCount };
        }

        // No buttons — check errors
        const instr = document.getElementById('shift_code_instructions');
        const instrText = instr && instr.offsetParent !== null ? instr.textContent : '';
        const panelText = panel && panel.offsetParent !== null ? panel.textContent : '';
        const combined = instrText + panelText;

        if (combined.includes('SHiFT code has expired')) return { status: 'expired', buttonsCount: 0 };
        if (combined.includes('invalid') || combined.includes('Invalid code')) return { status: 'invalid', buttonsCount: 0 };
        if (combined.includes('Your code has been used') || combined.includes('This SHiFT code has already been used')) return { status: 'used', buttonsCount: 0 };

        return { status: 'loading', buttonsCount: 0 };
    }

    // --------------------------------------------------------------
    // HANDLING RELOAD (AFTER CLICKING A PLATFORM)
    // --------------------------------------------------------------
    async function handleReload() {
        log("🔄 Page reloaded. Continuing the same code...", "info");
        await delay(2000); // let DOM load

        if (isGameLaunchRequired()) {
            await forceStop('requires launching SHiFT game');
            return;
        }

        // Increment platform counter (since we just clicked one)
        state.platIdx++;
        state.pendingReload = false;
        saveState();
        updateProgressDisplay();

        // Check if all platforms are used
        if (state.totalPlatforms > 0 && state.platIdx >= state.totalPlatforms) {
            log(`✅ Code ${state.codeIdx+1} fully processed (all ${state.totalPlatforms} platforms). Moving to next.`, "success");
            state.codeIdx++;
            state.platIdx = 0;
            state.totalPlatforms = 0;
            saveState();
            updateProgressDisplay();
            await delay(1000);
            runLoop();
            return;
        }

        // Otherwise continue with the same code — re-enter it
        log(`⏳ Re-entering the same code for platform ${state.platIdx+1}/${state.totalPlatforms}...`, "info");
        await delay(1000);
        runLoop(); // will re-enter the code
    }

    // --------------------------------------------------------------
    // MAIN LOOP
    // --------------------------------------------------------------
    async function runLoop() {
        if (!state.running) return;
        if (state.codeIdx >= CODES.length) {
            log("🎉 All codes processed!", "success");
            state.running = false;
            saveState();
            renderStatusTable();
            return;
        }

        if (isGameLaunchRequired()) {
            await forceStop('requires launching SHiFT game');
            return;
        }

        if (!isSubmitEnabled()) {
            log("⚠️ Submit button inactive. Reloading page...", "error");
            location.reload();
            return;
        }

        const code = CODES[state.codeIdx];
        const codeShort = code.slice(0,8)+'…';
        log(`🔑 Code ${state.codeIdx+1}/${CODES.length} '${codeShort}' | Platform ${state.platIdx+1}/${state.totalPlatforms || '?'}`, "action");
        updateProgressDisplay();

        const input = await waitForVisible('#shift_code_input', 6000);
        const submit = await waitForVisible('#shift_code_check', 5000);
        if (!input || !submit || submit.disabled) {
            log("❌ Form issue. Reloading...", "error");
            location.reload();
            return;
        }

        setReactValue(input, code);
        await delay(600);
        submit.click();
        log("📤 Code submitted. Waiting for response...", "info");

        let result = null;
        for (let i = 0; i < 15; i++) {
            result = await determineStatusAfterSubmit();
            if (result.status !== 'loading') break;
            if (i === 5) log("⏳ Still waiting for server...", "info");
            await delay(1000);
        }

        if (!result || result.status === 'loading') {
            log("❌ Response timeout. Reloading page...", "error");
            location.reload();
            return;
        }

        if (result.status === 'need_game') {
            await forceStop('requires launching SHiFT game');
            return;
        }

        log(`📊 Status: ${result.status} (buttons: ${result.buttonsCount})`, "info");

        // If code is unusable (no buttons)
        if (result.status === 'used' || result.status === 'expired' || result.status === 'invalid') {
            let reason = '';
            if (result.status === 'used') reason = 'fully used';
            else if (result.status === 'expired') reason = 'expired';
            else reason = 'invalid';
            log(`⚠️ Code ${codeShort} ${reason}. Moving to next.`, "invalid");
            state.codeIdx++;
            state.platIdx = 0;
            state.totalPlatforms = 0;
            saveState();
            updateProgressDisplay();
            await delay(1000);
            return runLoop();
        }

        // Success: panel with buttons appeared
        if (result.status === 'panel' && result.buttonsCount > 0) {
            // If totalPlatforms not set yet (first time for this code) — remember
            if (state.totalPlatforms === 0) {
                state.totalPlatforms = result.buttonsCount;
                saveState();
                log(`📌 Detected ${state.totalPlatforms} platforms for this code. Will process ${state.totalPlatforms} times.`, "info");
                updateProgressDisplay();
            }

            // Find button for current platform (by platIdx index)
            const panel = document.getElementById('code_results');
            const btns = panel.querySelectorAll('input[type="submit"].redeem_button');
            const visibleBtns = [...btns].filter(b => b.offsetParent !== null);
            if (state.platIdx >= visibleBtns.length) {
                log(`⚠️ Unexpected: fewer buttons than expected. Moving to next code.`, "error");
                state.codeIdx++;
                state.platIdx = 0;
                state.totalPlatforms = 0;
                saveState();
                updateProgressDisplay();
                await delay(1000);
                return runLoop();
            }

            const btn = visibleBtns[state.platIdx];
            const btnText = btn.value?.trim() || 'platform button';
            log(`🖱 Clicking platform ${state.platIdx+1}/${state.totalPlatforms}: "${btnText}"`, "action");
            btn.scrollIntoView({ behavior: 'smooth', block: 'center' });
            await delay(500);
            state.pendingReload = true;
            saveState();
            btn.click(); // → page will reload, handleReload() will be called
            return;
        }

        // Fallback
        log("❓ Unknown status. Reloading and trying the same code.", "error");
        location.reload();
    }

    // --------------------------------------------------------------
    // USER INTERFACE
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
            <header><span>⚙ SHiFT Auto v27.1</span><span id="prog" style="font-size:10px;color:#888">Ready</span></header>
            <div class="button-row">
                <button id="btn-start" style="flex:1">▶ Start</button>
                <button id="btn-pause" style="display:none; flex:1">⏸ Pause</button>
                <button id="btn-skip" style="flex:1">⏩ Skip Code</button>
            </div>
            <button id="btn-reset">↻ Reset Progress</button>
            <div id="status-table-container">Loading...</div>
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
            log("⏸ Pause", "info");
        };
        document.getElementById('btn-skip').onclick = () => {
            if (!state.running) { log("Script not running. Click Start.", "info"); return; }
            const skippedCode = CODES[state.codeIdx];
            const short = skippedCode.slice(0,8)+'…';
            log(`⏩ Forced skip of code ${state.codeIdx+1} '${short}'`, "action");
            state.codeIdx++;
            state.platIdx = 0;
            state.totalPlatforms = 0;
            state.pendingReload = false;
            saveState();
            updateProgressDisplay();
            if (state.codeIdx >= CODES.length) {
                log("🎉 All codes processed!", "success");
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
            log("↻ Progress reset (will start from first code)", "info");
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
    // LAUNCH
    // --------------------------------------------------------------
    setTimeout(async () => {
        createUI();
        updateProgressDisplay();
        if (state.pendingReload) {
            await handleReload();
        } else if (state.running) {
            log("🟢 Resuming saved progress...", "info");
            document.getElementById('btn-start').style.display = 'none';
            document.getElementById('btn-pause').style.display = 'block';
            await delay(2000);
            runLoop();
        } else {
            log("🟢 v27.1 loaded. Click ▶ Start.", "info");
        }
    }, 1000);
})();