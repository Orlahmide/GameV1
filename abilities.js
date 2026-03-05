/**
 * abilities.js — Ultimate abilities: Airstrike, Time Slow, Shield, Shockwave
 * Each ability has a cooldown, visual effect, and enemy interaction.
 */

const AbilitySystem = (() => {

    const ABILITY_DEFS = {
        airstrike: {
            id: 'airstrike',
            key: 'q',
            cooldown: 30000,
            name: 'AIRSTRIKE',
            color: '#ff6600',
            radius: 20,
            damage: 150
        },
        timeslow: {
            id: 'timeslow',
            key: 'e',
            cooldown: 25000,
            duration: 5000,
            name: 'TIME SLOW',
            color: '#00aaff',
            slowFactor: 0.2
        },
        shield: {
            id: 'shield',
            key: 'f',
            cooldown: 20000,
            duration: 6000,
            name: 'ENERGY SHIELD',
            color: '#00ffaa',
            damageReduction: 0.9
        },
        shockwave: {
            id: 'shockwave',
            key: 'g',
            cooldown: 35000,
            name: 'SHOCKWAVE',
            color: '#ffff00',
            radius: 15,
            damage: 80,
            knockback: 30
        }
    };

    let cooldowns = {};       // ms remaining
    let activeEffects = {};   // currently active time-based effects
    let lastUpdate = 0;

    // Callbacks
    let onActivateCb = null;
    let onEnemyHitCb = null;  // (enemyObj, damage)

    function init() {
        cooldowns = { airstrike: 0, timeslow: 0, shield: 0, shockwave: 0 };
        activeEffects = {};
    }

    function reset() { init(); }

    // ── Per-frame update ─────────────────────────────────────────────
    function update(delta) {
        // Tick down cooldowns
        Object.keys(cooldowns).forEach(id => {
            if (cooldowns[id] > 0) {
                cooldowns[id] = Math.max(0, cooldowns[id] - delta * 1000);
            }
        });

        // Tick active effects
        Object.keys(activeEffects).forEach(id => {
            activeEffects[id] -= delta * 1000;
            if (activeEffects[id] <= 0) {
                delete activeEffects[id];
                _onEffectEnd(id);
            }
        });

        // Update HUD cooldown displays
        _updateHUD();
    }

    function _updateHUD() {
        const uiMap = { airstrike: 'q', timeslow: 'e', shield: 'f', shockwave: 'g' };
        Object.entries(uiMap).forEach(([id, key]) => {
            const cd = cooldowns[id];
            const el = document.getElementById(`ability-cd-${key}`);
            const icon = document.getElementById(`ability-icon-${key}`);
            if (!el || !icon) return;
            if (cd <= 0) {
                el.style.opacity = '0';
                icon.classList.add('ready');
            } else {
                el.style.opacity = '1';
                el.textContent = (cd / 1000).toFixed(1) + 's';
                icon.classList.remove('ready');
            }
        });
    }

    // ── Activation ───────────────────────────────────────────────────
    function activate(abilityId, playerPos, enemies) {
        const def = ABILITY_DEFS[abilityId];
        if (!def) return false;
        if (cooldowns[abilityId] > 0) return false;

        cooldowns[abilityId] = def.cooldown;

        switch (abilityId) {
            case 'airstrike':     _doAirstrike(def, playerPos, enemies); break;
            case 'timeslow':      _doTimeSlow(def); break;
            case 'shield':        _doShield(def); break;
            case 'shockwave':     _doShockwave(def, playerPos, enemies); break;
        }

        if (onActivateCb) onActivateCb(abilityId, def);
        return true;
    }

    // ── Airstrike ────────────────────────────────────────────────────
    function _doAirstrike(def, playerPos, enemies) {
        // Target furthest cluster of enemies
        let target = playerPos.clone().add(
            new THREE.Vector3(
                (Math.random() - 0.5) * 10,
                0,
                (Math.random() - 0.5) * 10 - 15
            )
        );

        // Find enemies in radius
        enemies.forEach(enemy => {
            if (!enemy.alive) return;
            const dist = enemy.mesh.position.distanceTo(target);
            if (dist < def.radius) {
                const falloff = 1 - dist / def.radius;
                const dmg = def.damage * falloff;
                enemy.takeDamage(dmg, true);
                if (onEnemyHitCb) onEnemyHitCb(enemy, dmg);
            }
        });

        // Visual: flash + particles handled in main.js via callback
        _flashScreen('#ff6600', 0.4);
        _spawnExplosionParticles(target);
    }

    // ── Time Slow ────────────────────────────────────────────────────
    function _doTimeSlow(def) {
        activeEffects.timeslow = def.duration;
        _flashScreen('#0088ff', 0.3);
    }

    // ── Shield ───────────────────────────────────────────────────────
    function _doShield(def) {
        activeEffects.shield = def.duration;
        _flashScreen('#00ffaa', 0.3);
    }

    // ── Shockwave ────────────────────────────────────────────────────
    function _doShockwave(def, playerPos, enemies) {
        enemies.forEach(enemy => {
            if (!enemy.alive) return;
            const dist = enemy.mesh.position.distanceTo(playerPos);
            if (dist < def.radius) {
                const falloff = 1 - dist / def.radius;
                const dmg = def.damage * falloff;
                enemy.takeDamage(dmg, false);

                // Knockback direction
                const dir = enemy.mesh.position.clone().sub(playerPos).normalize();
                enemy.applyKnockback(dir, def.knockback * falloff);

                if (onEnemyHitCb) onEnemyHitCb(enemy, dmg);
            }
        });

        _flashScreen('#ffff00', 0.5);
    }

    // ── Effect helpers ───────────────────────────────────────────────
    function _flashScreen(color, intensity) {
        const el = document.getElementById('ability-flash');
        if (!el) return;
        el.style.background = color;
        el.style.opacity = intensity;
        setTimeout(() => { el.style.opacity = '0'; }, 200);
        el.style.transition = 'opacity 0.3s';
        setTimeout(() => { el.style.transition = ''; }, 500);
    }

    function _spawnExplosionParticles(pos) {
        // Handled by main.js particle system via global callback
        if (window.GameParticles && window.GameParticles.spawnExplosion) {
            window.GameParticles.spawnExplosion(pos);
        }
    }

    function _onEffectEnd(id) {
        if (id === 'timeslow') _flashScreen('#0088ff', 0.15);
        if (id === 'shield')   _flashScreen('#00ffaa', 0.15);
    }

    // ── State queries ────────────────────────────────────────────────
    function isTimeSlow()  { return !!activeEffects.timeslow; }
    function isShielded()  { return !!activeEffects.shield; }
    function getSlowFactor() { return isTimeSlow() ? ABILITY_DEFS.timeslow.slowFactor : 1; }
    function getShieldReduction() { return isShielded() ? ABILITY_DEFS.shield.damageReduction : 0; }

    function onActivate(cb) { onActivateCb = cb; }
    function onEnemyHit(cb) { onEnemyHitCb = cb; }

    return {
        ABILITY_DEFS,
        init, reset, update,
        activate,
        isTimeSlow, isShielded,
        getSlowFactor, getShieldReduction,
        onActivate, onEnemyHit,
        get cooldowns() { return cooldowns; },
        get activeEffects() { return activeEffects; }
    };
})();
