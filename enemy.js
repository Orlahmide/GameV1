/**
 * enemy.js — Enemy AI: multiple types, patrol/chase/attack FSM, wave spawning
 */

const EnemySystem = (() => {

    // ── Enemy Type Definitions ───────────────────────────────────────
    const ENEMY_TYPES = {
        grunt: {
            id: 'grunt',
            health: 80,
            speed: 5,
            damage: 8,
            fireRate: 1500,
            range: 35,
            detectionRange: 40,
            color: 0x8B0000,
            height: 1.8,
            scale: 1,
            xp: 1,
            shootRange: 20
        },
        heavy: {
            id: 'heavy',
            health: 200,
            speed: 2.5,
            damage: 20,
            fireRate: 2500,
            range: 25,
            detectionRange: 30,
            color: 0x4a0000,
            height: 2.2,
            scale: 1.3,
            xp: 3,
            shootRange: 15
        },
        scout: {
            id: 'scout',
            health: 40,
            speed: 10,
            damage: 5,
            fireRate: 800,
            range: 50,
            detectionRange: 60,
            color: 0xaa2200,
            height: 1.6,
            scale: 0.85,
            xp: 2,
            shootRange: 30
        }
    };

    let enemies = [];
    let scene = null;
    let onEnemyDeathCb = null;
    let onPlayerHitCb = null;
    let totalSpawned = 0;

    // ── Enemy class ──────────────────────────────────────────────────
    class Enemy {
        constructor(type, position) {
            this.type = ENEMY_TYPES[type] || ENEMY_TYPES.grunt;
            this.typeName = type;
            this.maxHealth = this.type.health;
            this.health = this.maxHealth;
            this.alive = true;
            this.speed = this.type.speed;
            this.state = 'patrol';      // patrol | chase | attack | dead
            this.patrolTarget = null;
            this.lastShotTime = 0;
            this.knockbackVelocity = new THREE.Vector3();
            this.stuckTimer = 0;
            this.lastPos = null;
            this.id = totalSpawned++;

            this._buildMesh(position);
            this._buildPatrolPoint();
        }

        _buildMesh(position) {
            const group = new THREE.Group();

            const s = this.type.scale;
            const mat = new THREE.MeshLambertMaterial({ color: this.type.color });
            const darkMat = new THREE.MeshLambertMaterial({ color: 0x222222 });
            const eyeMat = new THREE.MeshLambertMaterial({ color: 0xff2200, emissive: 0xff0000, emissiveIntensity: 0.8 });

            // Body
            const body = new THREE.Mesh(new THREE.BoxGeometry(0.6 * s, 1.0 * s, 0.4 * s), mat);
            body.position.y = 0.5 * s;
            body.castShadow = true;
            group.add(body);

            // Head
            const head = new THREE.Mesh(new THREE.BoxGeometry(0.4 * s, 0.4 * s, 0.4 * s), mat);
            head.position.y = 1.2 * s;
            head.castShadow = true;
            group.add(head);

            // Eyes (glowing)
            const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.06 * s, 6, 6), eyeMat);
            eyeL.position.set(-0.1 * s, 1.25 * s, 0.2 * s);
            group.add(eyeL);

            const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.06 * s, 6, 6), eyeMat);
            eyeR.position.set(0.1 * s, 1.25 * s, 0.2 * s);
            group.add(eyeR);

            // Legs
            const legGeo = new THREE.BoxGeometry(0.22 * s, 0.7 * s, 0.22 * s);
            const legL = new THREE.Mesh(legGeo, darkMat);
            legL.position.set(-0.18 * s, -0.35 * s, 0);
            group.add(legL);
            const legR = new THREE.Mesh(legGeo, darkMat);
            legR.position.set(0.18 * s, -0.35 * s, 0);
            group.add(legR);

            // Arms
            const armGeo = new THREE.BoxGeometry(0.18 * s, 0.7 * s, 0.18 * s);
            const armL = new THREE.Mesh(armGeo, mat);
            armL.position.set(-0.44 * s, 0.4 * s, 0);
            group.add(armL);
            this._armL = armL;
            const armR = new THREE.Mesh(armGeo, mat);
            armR.position.set(0.44 * s, 0.4 * s, 0);
            group.add(armR);
            this._armR = armR;

            // Weapon (held)
            const weaponMat = new THREE.MeshLambertMaterial({ color: 0x333333 });
            const weapon = new THREE.Mesh(new THREE.BoxGeometry(0.1 * s, 0.1 * s, 0.6 * s), weaponMat);
            weapon.position.set(0.44 * s, 0.4 * s, 0.3 * s);
            group.add(weapon);

            // Health bar (2D sprite above head)
            const barCanvas = document.createElement('canvas');
            barCanvas.width = 64; barCanvas.height = 8;
            this._healthBarCtx = barCanvas.getContext('2d');
            this._healthBarTex = new THREE.CanvasTexture(barCanvas);
            const barMat = new THREE.SpriteMaterial({ map: this._healthBarTex, depthTest: false });
            this._healthSprite = new THREE.Sprite(barMat);
            this._healthSprite.scale.set(1.5 * s, 0.2 * s, 1);
            this._healthSprite.position.y = (this.type.height + 0.4) * s;
            group.add(this._healthSprite);
            this._updateHealthBar();

            group.position.copy(position);
            group.position.y = 0;

            this.mesh = group;
            this._walkTimer = 0;
            scene.add(this.mesh);
        }

        _buildPatrolPoint() {
            const angle = Math.random() * Math.PI * 2;
            const dist = 8 + Math.random() * 12;
            this.patrolTarget = this.mesh.position.clone().add(
                new THREE.Vector3(Math.cos(angle) * dist, 0, Math.sin(angle) * dist)
            );
        }

        _updateHealthBar() {
            const ctx = this._healthBarCtx;
            const pct = this.health / this.maxHealth;
            ctx.clearRect(0, 0, 64, 8);
            ctx.fillStyle = '#333';
            ctx.fillRect(0, 0, 64, 8);
            ctx.fillStyle = pct > 0.5 ? '#00ff44' : pct > 0.25 ? '#ffaa00' : '#ff3300';
            ctx.fillRect(1, 1, (62 * pct), 6);
            this._healthBarTex.needsUpdate = true;
        }

        update(delta, playerPos, now, slowFactor) {
            if (!this.alive) return;

            const effectiveDelta = delta * slowFactor;

            // Knockback decay
            if (this.knockbackVelocity.lengthSq() > 0.001) {
                this.mesh.position.addScaledVector(this.knockbackVelocity, effectiveDelta);
                this.knockbackVelocity.multiplyScalar(0.85);
            }

            const distToPlayer = this.mesh.position.distanceTo(playerPos);

            // ── State machine ──
            if (this.state === 'patrol') {
                if (distToPlayer < this.type.detectionRange) {
                    this.state = 'chase';
                } else {
                    this._patrol(effectiveDelta);
                }
            } else if (this.state === 'chase') {
                if (distToPlayer < this.type.shootRange) {
                    this.state = 'attack';
                } else if (distToPlayer > this.type.detectionRange * 1.5) {
                    this.state = 'patrol';
                } else {
                    this._moveToward(playerPos, effectiveDelta);
                }
            } else if (this.state === 'attack') {
                if (distToPlayer > this.type.shootRange * 1.3) {
                    this.state = 'chase';
                } else {
                    this._attack(playerPos, delta, now, effectiveDelta);
                }
            }

            // Face player when aware
            if (this.state !== 'patrol') {
                const dir = playerPos.clone().sub(this.mesh.position);
                dir.y = 0;
                if (dir.lengthSq() > 0.001) {
                    const angle = Math.atan2(dir.x, dir.z);
                    this.mesh.rotation.y = angle;
                }
            }

            // Walk animation
            this._walkTimer += effectiveDelta * 5;
            this._armL.rotation.x = Math.sin(this._walkTimer) * 0.4;
            this._armR.rotation.x = -Math.sin(this._walkTimer) * 0.4;

            // Floor clamp
            this.mesh.position.y = 0;
        }

        _patrol(delta) {
            if (!this.patrolTarget) { this._buildPatrolPoint(); return; }
            const dist = this.mesh.position.distanceTo(this.patrolTarget);
            if (dist < 1.5) { this._buildPatrolPoint(); return; }
            this._moveToward(this.patrolTarget, delta * 0.5);
        }

        _moveToward(target, delta) {
            const dir = target.clone().sub(this.mesh.position);
            dir.y = 0;
            if (dir.lengthSq() < 0.001) return;
            dir.normalize();
            this.mesh.position.addScaledVector(dir, this.speed * delta);
        }

        _attack(playerPos, delta, now, effectiveDelta) {
            // Small strafe
            const strafe = new THREE.Vector3(
                Math.sin(now * 0.001 + this.id),
                0,
                Math.cos(now * 0.001 + this.id * 0.7)
            );
            this.mesh.position.addScaledVector(strafe, this.speed * 0.3 * effectiveDelta);

            // Shoot
            if (now - this.lastShotTime > this.type.fireRate) {
                this.lastShotTime = now;
                if (onPlayerHitCb) {
                    // Simple line-of-sight: always hits but with variance
                    const hitChance = 0.6;
                    if (Math.random() < hitChance) {
                        onPlayerHitCb(this.type.damage);
                    }
                }
                this._showMuzzleFlash();
            }
        }

        _showMuzzleFlash() {
            // Brief scale pulse on weapon
            const origScale = this.mesh.scale.clone();
            this.mesh.scale.multiplyScalar(1.02);
            setTimeout(() => this.mesh.scale.copy(origScale), 60);
        }

        takeDamage(amount, isExplosion = false) {
            if (!this.alive) return;
            this.health -= amount;
            this._updateHealthBar();

            // Flash red
            this.mesh.traverse(child => {
                if (child.isMesh && child.material) {
                    const orig = child.material.color.clone();
                    child.material.color.set(0xffffff);
                    setTimeout(() => { if (child.material) child.material.color.copy(orig); }, 80);
                }
            });

            if (this.health <= 0) this.die();
        }

        applyKnockback(direction, force) {
            this.knockbackVelocity.copy(direction).multiplyScalar(force);
            this.knockbackVelocity.y = 0;
        }

        die() {
            this.alive = false;
            this.state = 'dead';

            // Death animation: fall over
            let t = 0;
            const origRot = this.mesh.rotation.x;
            const interval = setInterval(() => {
                t += 0.1;
                this.mesh.rotation.x = origRot + t * 1.2;
                this.mesh.position.y = Math.max(-0.5, -t * 0.5);
                if (t >= 1) {
                    clearInterval(interval);
                    setTimeout(() => {
                        if (scene && this.mesh.parent) scene.remove(this.mesh);
                    }, 3000);
                }
            }, 30);

            if (onEnemyDeathCb) onEnemyDeathCb(this);
        }
    }

    // ── Spawn helpers ────────────────────────────────────────────────
    function spawnEnemy(type, position) {
        const enemy = new Enemy(type, position);
        enemies.push(enemy);
        return enemy;
    }

    function spawnWave(waveNumber, playerPos) {
        const baseCount = 4 + waveNumber * 2;
        const spawnRadius = 40 + waveNumber * 3;

        const composition = _getWaveComposition(waveNumber);

        composition.forEach((type, i) => {
            const angle = (i / composition.length) * Math.PI * 2 + Math.random() * 0.5;
            const dist = spawnRadius + Math.random() * 10;
            const pos = new THREE.Vector3(
                playerPos.x + Math.cos(angle) * dist,
                0,
                playerPos.z + Math.sin(angle) * dist
            );
            setTimeout(() => spawnEnemy(type, pos), i * 300);
        });

        return composition.length;
    }

    function _getWaveComposition(wave) {
        const types = [];
        const grunt = Math.floor(4 + wave * 1.5);
        const heavy = wave >= 2 ? Math.floor(wave * 0.5) : 0;
        const scout = wave >= 3 ? Math.floor(wave * 0.7) : 0;

        for (let i = 0; i < grunt; i++) types.push('grunt');
        for (let i = 0; i < heavy; i++) types.push('heavy');
        for (let i = 0; i < scout; i++) types.push('scout');

        // Shuffle
        for (let i = types.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [types[i], types[j]] = [types[j], types[i]];
        }
        return types;
    }

    // ── Update all ───────────────────────────────────────────────────
    function update(delta, playerPos, now) {
        const slowFactor = AbilitySystem.getSlowFactor();
        enemies.forEach(e => {
            if (e.alive) e.update(delta, playerPos, now, slowFactor);
        });
        // Clean dead enemies
        enemies = enemies.filter(e => e.alive || e.state === 'dead');
    }

    function getAliveEnemies() {
        return enemies.filter(e => e.alive);
    }

    function clearAll() {
        enemies.forEach(e => {
            if (scene && e.mesh && e.mesh.parent) scene.remove(e.mesh);
        });
        enemies = [];
    }

    function init(sceneRef) {
        scene = sceneRef;
        enemies = [];
        totalSpawned = 0;
    }

    function onEnemyDeath(cb) { onEnemyDeathCb = cb; }
    function onPlayerHit(cb) { onPlayerHitCb = cb; }

    return {
        ENEMY_TYPES,
        init, update, clearAll,
        spawnEnemy, spawnWave,
        getAliveEnemies,
        onEnemyDeath, onPlayerHit,
        get enemies() { return enemies; }
    };
})();
