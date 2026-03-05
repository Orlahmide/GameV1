/**
 * weapons.js — Weapon definitions, state, and firing logic
 * Each weapon: damage, firerate, recoil, spread, reload time, ammo, range
 */

const WeaponSystem = (() => {

    // ── Weapon Definitions ──────────────────────────────────────────
    const WEAPON_DEFS = {
        rifle: {
            id: 'rifle',
            name: 'ASSAULT RIFLE',
            damage: 25,
            fireRate: 120,          // ms between shots
            reloadTime: 2200,       // ms
            magSize: 30,
            reserveMax: 180,
            spread: 0.022,
            range: 200,
            auto: true,
            recoilX: 0.008,
            recoilY: 0.018,
            color: '#aaa',
            muzzleFlashSize: 0.8,
            bulletSpeed: 400,
            pellets: 1
        },
        pistol: {
            id: 'pistol',
            name: 'COMBAT PISTOL',
            damage: 35,
            fireRate: 300,
            reloadTime: 1400,
            magSize: 15,
            reserveMax: 90,
            spread: 0.012,
            range: 120,
            auto: false,
            recoilX: 0.005,
            recoilY: 0.025,
            color: '#888',
            muzzleFlashSize: 0.5,
            bulletSpeed: 350,
            pellets: 1
        },
        sniper: {
            id: 'sniper',
            name: 'SNIPER RIFLE',
            damage: 120,
            fireRate: 1500,
            reloadTime: 3000,
            magSize: 5,
            reserveMax: 30,
            spread: 0.002,
            range: 600,
            auto: false,
            recoilX: 0.002,
            recoilY: 0.05,
            color: '#666',
            muzzleFlashSize: 1.2,
            bulletSpeed: 800,
            pellets: 1,
            scoped: true
        }
    };

    // Active weapon state per weapon type
    let weaponStates = {};
    let currentWeaponId = 'rifle';
    let isReloading = false;
    let reloadTimer = null;
    let reloadProgress = 0;
    let reloadInterval = null;
    let lastShotTime = 0;

    // Callbacks
    let onShootCb = null;
    let onReloadStartCb = null;
    let onReloadEndCb = null;

    // ── Init ──────────────────────────────────────────────────────────
    function init() {
        weaponStates = {};
        Object.keys(WEAPON_DEFS).forEach(id => {
            weaponStates[id] = {
                ammo: WEAPON_DEFS[id].magSize,
                reserve: WEAPON_DEFS[id].reserveMax
            };
        });
        currentWeaponId = 'rifle';
        isReloading = false;
        lastShotTime = 0;
    }

    function reset() { init(); }

    // ── Accessors ────────────────────────────────────────────────────
    function getCurrent() {
        return WEAPON_DEFS[currentWeaponId];
    }

    function getCurrentState() {
        return weaponStates[currentWeaponId];
    }

    function switchWeapon(id) {
        if (!WEAPON_DEFS[id] || id === currentWeaponId) return false;
        cancelReload();
        currentWeaponId = id;
        return true;
    }

    // ── Shooting ─────────────────────────────────────────────────────
    /**
     * Attempt to fire. Returns array of shot descriptors or null.
     * Each shot: { spread, damage, range, bulletSpeed }
     */
    function tryShoot(now) {
        const def = getCurrent();
        const state = getCurrentState();

        if (isReloading) return null;
        if (now - lastShotTime < def.fireRate) return null;
        if (state.ammo <= 0) {
            startReload();
            return null;
        }

        lastShotTime = now;
        state.ammo--;

        // Auto-reload when empty
        if (state.ammo <= 0 && state.reserve > 0) {
            setTimeout(startReload, 200);
        }

        const shots = [];
        for (let i = 0; i < def.pellets; i++) {
            shots.push({
                spreadX: (Math.random() - 0.5) * def.spread,
                spreadY: (Math.random() - 0.5) * def.spread,
                damage: def.damage + (Math.random() - 0.5) * def.damage * 0.2,
                range: def.range,
                bulletSpeed: def.bulletSpeed,
                recoilX: (Math.random() - 0.5) * def.recoilX * 2,
                recoilY: def.recoilY + Math.random() * def.recoilY * 0.5
            });
        }

        if (onShootCb) onShootCb(def, state);
        return shots;
    }

    // ── Reload ───────────────────────────────────────────────────────
    function startReload() {
        const def = getCurrent();
        const state = getCurrentState();

        if (isReloading) return;
        if (state.ammo === def.magSize) return;
        if (state.reserve <= 0) return;

        isReloading = true;
        reloadProgress = 0;

        if (onReloadStartCb) onReloadStartCb(def);

        // Update progress bar
        const step = 50;
        reloadInterval = setInterval(() => {
            reloadProgress = Math.min(1, reloadProgress + step / def.reloadTime);
            UI.updateReloadBar(reloadProgress);
        }, step);

        reloadTimer = setTimeout(() => {
            clearInterval(reloadInterval);
            const needed = def.magSize - state.ammo;
            const got = Math.min(needed, state.reserve);
            state.ammo += got;
            state.reserve -= got;
            isReloading = false;
            if (onReloadEndCb) onReloadEndCb(def, state);
        }, def.reloadTime);
    }

    function cancelReload() {
        if (reloadTimer) { clearTimeout(reloadTimer); reloadTimer = null; }
        if (reloadInterval) { clearInterval(reloadInterval); reloadInterval = null; }
        isReloading = false;
        reloadProgress = 0;
    }

    function addAmmo(weaponId, amount) {
        if (weaponStates[weaponId]) {
            weaponStates[weaponId].reserve = Math.min(
                WEAPON_DEFS[weaponId].reserveMax,
                weaponStates[weaponId].reserve + amount
            );
        }
    }

    // ── Callbacks ────────────────────────────────────────────────────
    function onShoot(cb) { onShootCb = cb; }
    function onReloadStart(cb) { onReloadStartCb = cb; }
    function onReloadEnd(cb) { onReloadEndCb = cb; }

    return {
        WEAPON_DEFS,
        init, reset,
        getCurrent, getCurrentState,
        switchWeapon,
        tryShoot,
        startReload, cancelReload,
        addAmmo,
        onShoot, onReloadStart, onReloadEnd,
        get isReloading() { return isReloading; },
        get currentId() { return currentWeaponId; }
    };
})();
