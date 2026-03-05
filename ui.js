/**
 * ui.js — HUD update helpers, menu transitions, kill feed, wave announcements
 */

const UI = (() => {

    let totalKills = 0;
    let currentWave = 1;
    let startTime = 0;

    function init() {
        totalKills = 0;
        currentWave = 1;
        startTime = Date.now();

        // Show HUD, hide all menus
        document.getElementById('hud').style.display = 'block';
        showMenu(null);
        updateHealth(100);
        updateAmmo(30, 120, 'ASSAULT RIFLE');
        updateKills(0);
        updateWave(1);
        updateStamina(100);
    }

    function showMenu(id) {
        ['start-menu', 'pause-menu', 'gameover-menu'].forEach(m => {
            const el = document.getElementById(m);
            if (el) el.classList.toggle('hidden', m !== id);
        });
    }

    // ── Health ───────────────────────────────────────────────────────
    function updateHealth(hp) {
        const fill = document.getElementById('health-bar-fill');
        const value = document.getElementById('health-value');
        if (!fill || !value) return;
        const pct = Math.max(0, Math.min(100, hp));
        fill.style.width = pct + '%';
        value.textContent = Math.ceil(hp);

        // Color shift
        if (hp < 30) {
            fill.style.background = 'linear-gradient(90deg, #ff0000, #ff3300)';
            fill.style.boxShadow = '0 0 12px rgba(255,0,0,0.9)';
        } else if (hp < 60) {
            fill.style.background = 'linear-gradient(90deg, #ff6600, #ffaa00)';
            fill.style.boxShadow = '0 0 8px rgba(255,100,0,0.7)';
        } else {
            fill.style.background = 'linear-gradient(90deg, #ff3333, #ff6644)';
            fill.style.boxShadow = '0 0 8px rgba(255,50,50,0.6)';
        }
    }

    // ── Ammo ─────────────────────────────────────────────────────────
    function updateAmmo(current, reserve, weaponName) {
        const cur  = document.getElementById('ammo-current');
        const res  = document.getElementById('ammo-reserve');
        const name = document.getElementById('weapon-name');
        if (cur)  cur.textContent  = current;
        if (res)  res.textContent  = '/ ' + reserve;
        if (name) name.textContent = weaponName || '';

        // Low ammo warning
        if (cur) cur.style.color = current <= 5 ? '#ff4444' : '#ffffff';
    }

    // ── Stamina ──────────────────────────────────────────────────────
    function updateStamina(pct) {
        const fill = document.getElementById('sprint-bar-fill');
        if (fill) fill.style.width = pct + '%';
    }

    // ── Reload bar ───────────────────────────────────────────────────
    function showReloading(show) {
        const el = document.getElementById('reload-indicator');
        if (el) el.classList.toggle('show', show);
        if (!show) {
            const fill = document.getElementById('reload-bar-fill');
            if (fill) fill.style.width = '0%';
        }
    }

    function updateReloadBar(progress) {
        const fill = document.getElementById('reload-bar-fill');
        if (fill) fill.style.width = (progress * 100) + '%';
    }

    // ── Kills / Wave ─────────────────────────────────────────────────
    function updateKills(kills) {
        totalKills = kills;
        const el = document.getElementById('kill-display');
        if (el) el.textContent = 'KILLS: ' + kills;
    }

    function updateWave(wave) {
        currentWave = wave;
        const el = document.getElementById('wave-info');
        if (el) el.textContent = 'WAVE ' + wave;
    }

    function addKillFeedEntry(text) {
        const feed = document.getElementById('kill-feed');
        if (!feed) return;
        const entry = document.createElement('div');
        entry.className = 'kill-entry';
        entry.textContent = text;
        feed.insertBefore(entry, feed.firstChild);
        setTimeout(() => { if (entry.parentNode) feed.removeChild(entry); }, 3000);
        // Limit entries
        while (feed.children.length > 5) feed.removeChild(feed.lastChild);
    }

    // ── Wave announcement ────────────────────────────────────────────
    function announceWave(waveNumber) {
        const el  = document.getElementById('wave-announcement');
        const txt = document.getElementById('wave-text');
        if (!el || !txt) return;
        txt.textContent = 'WAVE ' + waveNumber;
        el.classList.remove('show');
        void el.offsetWidth; // reflow
        el.classList.add('show');
        setTimeout(() => el.classList.remove('show'), 3100);
    }

    // ── Scope ────────────────────────────────────────────────────────
    function showScope(show) {
        const el = document.getElementById('scope-overlay');
        const ch = document.getElementById('crosshair');
        if (el) el.classList.toggle('active', show);
        if (ch) ch.style.opacity = show ? '0' : '1';
    }

    // ── FPS ──────────────────────────────────────────────────────────
    function updateFPS(fps) {
        const el = document.getElementById('fps-counter');
        if (el) el.textContent = Math.round(fps) + ' FPS';
    }

    // ── Game Over ────────────────────────────────────────────────────
    function showGameOver(kills, survivalMs, accuracy) {
        document.getElementById('hud').style.display = 'none';

        const secs = Math.floor(survivalMs / 1000);
        const mins = Math.floor(secs / 60);
        const s    = secs % 60;

        const fKills = document.getElementById('final-kills');
        const fTime  = document.getElementById('final-time');
        const fAcc   = document.getElementById('final-accuracy');
        if (fKills) fKills.textContent = kills;
        if (fTime)  fTime.textContent  = `${mins}:${s.toString().padStart(2,'0')}`;
        if (fAcc)   fAcc.textContent   = accuracy + '%';

        showMenu('gameover-menu');
    }

    // ── Crosshair spread ────────────────────────────────────────────
    function setCrosshairSpread(amount) {
        const ch = document.getElementById('crosshair');
        if (!ch) return;
        const lines = ch.querySelectorAll('.ch-line');
        const pad = 4 + amount * 20;
        const top    = ch.querySelector('.ch-top');
        const bottom = ch.querySelector('.ch-bottom');
        const left   = ch.querySelector('.ch-left');
        const right  = ch.querySelector('.ch-right');
        if (top)    { top.style.top = -pad + 'px'; }
        if (bottom) { bottom.style.bottom = -pad + 'px'; }
        if (left)   { left.style.left = -pad + 'px'; }
        if (right)  { right.style.right = -pad + 'px'; }
    }

    return {
        init,
        showMenu,
        updateHealth,
        updateAmmo,
        updateStamina,
        showReloading,
        updateReloadBar,
        updateKills,
        updateWave,
        addKillFeedEntry,
        announceWave,
        showScope,
        updateFPS,
        showGameOver,
        setCrosshairSpread
    };
})();
