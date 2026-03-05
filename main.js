/**
 * main.js — Game orchestration: Three.js setup, world, game loop, input, waves
 */

// ═══════════════════════════════════════════════════════════════════════════
// RENDERER & SCENE
// ═══════════════════════════════════════════════════════════════════════════

const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance'
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.fog = null;

let scene, camera;
let gameState = 'menu'; // menu | playing | paused | gameover
let clock;
let waveNumber = 1;
let kills = 0;
let gameStartTime = 0;
let frameCount = 0;
let fpsTimer = 0;
let fps = 60;
let enemiesInWave = 0;
let enemiesKilledInWave = 0;
let mouseDown = false;
let isAiming = false;

// Particle pool
const particles = [];
const MAX_PARTICLES = 300;

// Bullet holes / decals
const bulletHoles = [];
const MAX_BULLET_HOLES = 50;

// ═══════════════════════════════════════════════════════════════════════════
// WORLD BUILDING
// ═══════════════════════════════════════════════════════════════════════════

function buildWorld() {
    scene = new THREE.Scene();

    // Fog
    scene.fog = new THREE.FogExp2(0x1a2a1a, 0.008);
    scene.background = new THREE.Color(0x0d1a0d);

    // ── Sky gradient ──
    const skyGeo  = new THREE.SphereGeometry(500, 16, 8);
    const skyMat  = new THREE.MeshBasicMaterial({
        color: 0x0d1a2d,
        side: THREE.BackSide
    });
    scene.add(new THREE.Mesh(skyGeo, skyMat));

    // Stars
    _addStars();

    // ── Lighting ──
    const ambient = new THREE.AmbientLight(0x334433, 0.6);
    scene.add(ambient);

    const sun = new THREE.DirectionalLight(0xffe0a0, 1.2);
    sun.position.set(30, 60, 20);
    sun.castShadow = true;
    sun.shadow.mapSize.width  = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.near  = 1;
    sun.shadow.camera.far   = 200;
    sun.shadow.camera.left  = -80;
    sun.shadow.camera.right =  80;
    sun.shadow.camera.top   =  80;
    sun.shadow.camera.bottom= -80;
    sun.shadow.bias = -0.001;
    scene.add(sun);

    // Moonlight fill
    const moon = new THREE.DirectionalLight(0x4466aa, 0.3);
    moon.position.set(-20, 40, -30);
    scene.add(moon);

    // Hemisphere
    const hemi = new THREE.HemisphereLight(0x334433, 0x111122, 0.4);
    scene.add(hemi);

    // ── Ground ──
    _buildTerrain();

    // ── Structures ──
    _buildRuins();
    _buildForest();
    _buildRocks();
    _buildBunkers();
}

function _addStars() {
    const geo = new THREE.BufferGeometry();
    const positions = [];
    for (let i = 0; i < 2000; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi   = Math.random() * Math.PI;
        const r = 490;
        positions.push(
            r * Math.sin(phi) * Math.cos(theta),
            r * Math.cos(phi),
            r * Math.sin(phi) * Math.sin(theta)
        );
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.8 });
    scene.add(new THREE.Points(geo, mat));
}

function _buildTerrain() {
    // Base ground
    const groundGeo = new THREE.PlaneGeometry(200, 200, 40, 40);
    // Slight height variation
    const pos = groundGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i);
        if (Math.abs(x) > 5 || Math.abs(z) > 5) {
            pos.setY(i, (Math.sin(x * 0.1) * Math.cos(z * 0.12) * 0.5) + (Math.random() - 0.5) * 0.3);
        }
    }
    groundGeo.computeVertexNormals();

    const groundMat = new THREE.MeshLambertMaterial({
        color: 0x2a3d1a,
        side: THREE.FrontSide
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // Dirt patches
    for (let i = 0; i < 20; i++) {
        const patch = new THREE.Mesh(
            new THREE.CircleGeometry(2 + Math.random() * 4, 8),
            new THREE.MeshLambertMaterial({ color: 0x5a3d1a })
        );
        patch.rotation.x = -Math.PI / 2;
        patch.position.set((Math.random() - 0.5) * 160, 0.01, (Math.random() - 0.5) * 160);
        scene.add(patch);
    }

    // Border mountains
    _buildMountains();
}

function _buildMountains() {
    const positions = [
        [0, -95], [0, 95], [95, 0], [-95, 0],
        [70, -70], [-70, -70], [70, 70], [-70, 70]
    ];
    positions.forEach(([x, z]) => {
        const height = 20 + Math.random() * 30;
        const geo = new THREE.ConeGeometry(15 + Math.random() * 10, height, 6 + Math.floor(Math.random() * 4));
        const mat = new THREE.MeshLambertMaterial({
            color: new THREE.Color().setHSL(0.3, 0.1, 0.2 + Math.random() * 0.1)
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(x, height / 2, z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        scene.add(mesh);
    });
}

function _buildRuins() {
    const wallMat = new THREE.MeshLambertMaterial({ color: 0x888066 });
    const damagedMat = new THREE.MeshLambertMaterial({ color: 0x6a5e4a });

    // Ruined building clusters
    const buildingPositions = [
        [20, -15], [-18, -20], [5, 25], [-25, 10], [30, 5],
        [-10, -35], [15, 35], [-35, -10], [40, -30]
    ];

    buildingPositions.forEach(([x, z]) => {
        _spawnRuin(x, z, wallMat, damagedMat);
    });
}

function _spawnRuin(cx, cz, mat, mat2) {
    const w = 8 + Math.random() * 6;
    const d = 6 + Math.random() * 4;
    const h = 3 + Math.random() * 4;

    // Walls
    const wallDefs = [
        { pos: [0, h/2, -d/2], size: [w, h, 0.4] },
        { pos: [0, h/2,  d/2], size: [w * (0.4 + Math.random() * 0.6), h * (0.3 + Math.random() * 0.7), 0.4] },
        { pos: [-w/2, h/2, 0], size: [0.4, h, d] },
        { pos: [ w/2, h/2, 0], size: [0.4, h * (0.5 + Math.random() * 0.5), d] },
    ];

    wallDefs.forEach(def => {
        const geo = new THREE.BoxGeometry(...def.size);
        const mesh = new THREE.Mesh(geo, Math.random() > 0.5 ? mat : mat2);
        mesh.position.set(cx + def.pos[0], def.pos[1], cz + def.pos[2]);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.isWall = true;
        scene.add(mesh);
    });

    // Rubble
    for (let i = 0; i < 6; i++) {
        const size = 0.3 + Math.random() * 0.8;
        const rock = new THREE.Mesh(
            new THREE.BoxGeometry(size, size * 0.6, size),
            mat2
        );
        rock.position.set(
            cx + (Math.random() - 0.5) * w * 1.2,
            size * 0.3,
            cz + (Math.random() - 0.5) * d * 1.2
        );
        rock.rotation.y = Math.random() * Math.PI;
        rock.castShadow = true;
        scene.add(rock);
    }
}

function _buildForest() {
    for (let i = 0; i < 120; i++) {
        const angle = Math.random() * Math.PI * 2;
        const dist  = 15 + Math.random() * 70;
        const x = Math.cos(angle) * dist;
        const z = Math.sin(angle) * dist;
        _spawnTree(x, z);
    }
}

function _spawnTree(x, z) {
    const trunkH = 3 + Math.random() * 4;
    const trunkR = 0.15 + Math.random() * 0.2;

    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x3a2010 });
    const leafMat  = new THREE.MeshLambertMaterial({
        color: new THREE.Color().setHSL(0.28 + Math.random() * 0.08, 0.6, 0.15 + Math.random() * 0.1)
    });

    const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(trunkR, trunkR * 1.3, trunkH, 6),
        trunkMat
    );
    trunk.position.set(x, trunkH / 2, z);
    trunk.castShadow = true;
    scene.add(trunk);

    // Foliage layers
    for (let layer = 0; layer < 3; layer++) {
        const r = (1.5 - layer * 0.3) + Math.random() * 0.5;
        const h = 2 + layer * 0.5 + Math.random();
        const foliage = new THREE.Mesh(
            new THREE.ConeGeometry(r, h, 7),
            leafMat
        );
        foliage.position.set(x, trunkH + layer * 1.2, z);
        foliage.rotation.y = Math.random() * Math.PI;
        foliage.castShadow = true;
        scene.add(foliage);
    }
}

function _buildRocks() {
    for (let i = 0; i < 40; i++) {
        const angle = Math.random() * Math.PI * 2;
        const dist  = 10 + Math.random() * 60;
        const x = Math.cos(angle) * dist;
        const z = Math.sin(angle) * dist;
        const scale = 0.5 + Math.random() * 2.5;
        const mat = new THREE.MeshLambertMaterial({
            color: new THREE.Color().setHSL(0.0, 0.05, 0.2 + Math.random() * 0.2)
        });
        const rock = new THREE.Mesh(
            new THREE.DodecahedronGeometry(scale * 0.5, 0),
            mat
        );
        rock.position.set(x, scale * 0.2, z);
        rock.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
        rock.castShadow = true;
        rock.receiveShadow = true;
        scene.add(rock);
    }
}

function _buildBunkers() {
    // Two bunkers for cover
    [[10, -10], [-10, 10]].forEach(([x, z]) => {
        const concreteMat = new THREE.MeshLambertMaterial({ color: 0x707060 });
        // Main bunker body
        const bunker = new THREE.Mesh(new THREE.BoxGeometry(8, 2.5, 5), concreteMat);
        bunker.position.set(x, 1.25, z);
        bunker.castShadow = bunker.receiveShadow = true;
        bunker.userData.isWall = true;
        scene.add(bunker);

        // Sandbags
        for (let i = 0; i < 6; i++) {
            const bag = new THREE.Mesh(
                new THREE.SphereGeometry(0.3, 6, 4),
                new THREE.MeshLambertMaterial({ color: 0x8b7355 })
            );
            bag.scale.set(1, 0.6, 0.9);
            bag.position.set(x + (i - 2.5) * 0.7, 2.8, z - 2.7);
            scene.add(bag);
        }
    });
}

// ═══════════════════════════════════════════════════════════════════════════
// PARTICLES
// ═══════════════════════════════════════════════════════════════════════════

class Particle {
    constructor(pos, vel, color, life, size) {
        this.pos  = pos.clone();
        this.vel  = vel.clone();
        this.color = color;
        this.life = life;
        this.maxLife = life;
        this.size = size;

        const geo = new THREE.SphereGeometry(size, 4, 4);
        const mat = new THREE.MeshBasicMaterial({ color });
        this.mesh = new THREE.Mesh(geo, mat);
        this.mesh.position.copy(pos);
        scene.add(this.mesh);
    }

    update(delta) {
        this.life -= delta;
        this.vel.y -= 15 * delta;  // gravity
        this.pos.addScaledVector(this.vel, delta);
        this.mesh.position.copy(this.pos);
        const alpha = this.life / this.maxLife;
        this.mesh.material.opacity = alpha;
        this.mesh.scale.setScalar(alpha * 0.8 + 0.2);
        return this.life > 0;
    }

    dispose() {
        scene.remove(this.mesh);
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
    }
}

function spawnMuzzleParticles(pos, dir) {
    const count = 6;
    for (let i = 0; i < count; i++) {
        const vel = dir.clone().multiplyScalar(8 + Math.random() * 5).add(
            new THREE.Vector3((Math.random()-0.5)*3, (Math.random()-0.5)*3, (Math.random()-0.5)*3)
        );
        particles.push(new Particle(pos, vel, 0xffaa22, 0.08 + Math.random() * 0.1, 0.03 + Math.random() * 0.02));
    }
}

function spawnImpactParticles(pos, normal) {
    const count = 8;
    for (let i = 0; i < count; i++) {
        const vel = normal.clone().multiplyScalar(2 + Math.random() * 4).add(
            new THREE.Vector3((Math.random()-0.5)*3, Math.random()*3, (Math.random()-0.5)*3)
        );
        particles.push(new Particle(pos, vel, 0xccaa88, 0.3 + Math.random() * 0.3, 0.05));
    }
}

function spawnBloodParticles(pos) {
    for (let i = 0; i < 10; i++) {
        const vel = new THREE.Vector3(
            (Math.random()-0.5)*6, Math.random()*5, (Math.random()-0.5)*6
        );
        particles.push(new Particle(pos, vel, 0xcc1100, 0.4 + Math.random() * 0.3, 0.06));
    }
}

function spawnExplosion(pos) {
    // Fireball
    for (let i = 0; i < 30; i++) {
        const vel = new THREE.Vector3(
            (Math.random()-0.5)*15, Math.random()*12, (Math.random()-0.5)*15
        );
        const color = [0xff6600, 0xff3300, 0xff9900, 0xffdd00][Math.floor(Math.random()*4)];
        particles.push(new Particle(pos, vel, color, 0.5 + Math.random() * 0.5, 0.1 + Math.random() * 0.15));
    }
    // Smoke
    for (let i = 0; i < 15; i++) {
        const vel = new THREE.Vector3(
            (Math.random()-0.5)*5, 2 + Math.random()*5, (Math.random()-0.5)*5
        );
        particles.push(new Particle(pos, vel, 0x444444, 1 + Math.random(), 0.2 + Math.random() * 0.2));
    }
}

// Expose for abilities
window.GameParticles = { spawnExplosion };

function updateParticles(delta) {
    for (let i = particles.length - 1; i >= 0; i--) {
        if (!particles[i].update(delta)) {
            particles[i].dispose();
            particles.splice(i, 1);
        }
    }
    // Hard limit
    while (particles.length > MAX_PARTICLES) {
        particles[0].dispose();
        particles.shift();
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// SHOOTING & RAYCASTING
// ═══════════════════════════════════════════════════════════════════════════

const raycaster = new THREE.Raycaster();

function shoot() {
    const weapon = WeaponSystem.getCurrent();
    const shots = WeaponSystem.tryShoot(performance.now());
    if (!shots) return;

    PlayerSystem.recordShot();
    PlayerSystem.showMuzzleFlash();

    shots.forEach(shot => {
        PlayerSystem.applyRecoil(shot.recoilX, -shot.recoilY);

        // Ray direction with spread
        const dir = PlayerSystem.getDirection().clone();
        dir.x += shot.spreadX;
        dir.y += shot.spreadY;
        dir.normalize();

        const origin = PlayerSystem.getPosition().clone();
        origin.y += 0.1;

        raycaster.set(origin, dir);
        raycaster.far = shot.range;

        // Check enemies
        const alive = EnemySystem.getAliveEnemies();
        const enemyMeshes = alive.map(e => e.mesh);

        // Flatten all children
        const targets = [];
        enemyMeshes.forEach(m => {
            m.traverse(child => { if (child.isMesh) targets.push(child); });
        });

        const hits = raycaster.intersectObjects(targets, false);
        let hitEnemy = false;

        if (hits.length > 0) {
            const hit = hits[0];
            // Find which enemy
            for (let e of alive) {
                let isThis = false;
                e.mesh.traverse(child => { if (child === hit.object) isThis = true; });
                if (isThis) {
                    e.takeDamage(shot.damage, false);
                    spawnBloodParticles(hit.point);
                    PlayerSystem.recordHit();
                    hitEnemy = true;
                    break;
                }
            }
        }

        // Muzzle particles
        const camWorldPos = new THREE.Vector3();
        camera.getWorldPosition(camWorldPos);
        const muzzlePos = camWorldPos.clone().addScaledVector(dir, 1.2);
        muzzlePos.y -= 0.1;
        spawnMuzzleParticles(muzzlePos, dir);

        // World impact
        if (!hitEnemy) {
            const worldHits = raycaster.intersectObjects(scene.children, true);
            if (worldHits.length > 0) {
                const wh = worldHits[0];
                if (!wh.object.userData.isGround) {
                    spawnImpactParticles(wh.point, wh.face ? wh.face.normal : new THREE.Vector3(0,1,0));
                }
            }
        }
    });

    // Update HUD
    const state = WeaponSystem.getCurrentState();
    UI.updateAmmo(state.ammo, state.reserve, weapon.name);
    UI.setCrosshairSpread(weapon.spread * 40);
    setTimeout(() => UI.setCrosshairSpread(0), 200);
}

// ═══════════════════════════════════════════════════════════════════════════
// WAVE MANAGEMENT
// ═══════════════════════════════════════════════════════════════════════════

function startWave(num) {
    waveNumber = num;
    enemiesKilledInWave = 0;

    const playerPos = PlayerSystem.getPosition();
    enemiesInWave = EnemySystem.spawnWave(num, playerPos);

    UI.updateWave(num);
    UI.announceWave(num);
}

function onEnemyKilled(enemy) {
    kills++;
    enemiesKilledInWave++;

    UI.updateKills(kills);

    const typeNames = { grunt: 'GRUNT', heavy: 'HEAVY UNIT', scout: 'SCOUT' };
    UI.addKillFeedEntry('✗ ' + (typeNames[enemy.typeName] || 'ENEMY') + ' eliminated');

    // Check wave clear
    const alive = EnemySystem.getAliveEnemies().length;
    if (alive === 0 || enemiesKilledInWave >= enemiesInWave) {
        setTimeout(() => {
            if (gameState === 'playing') startWave(waveNumber + 1);
        }, 4000);
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// GAME INIT / START / END
// ═══════════════════════════════════════════════════════════════════════════

function initGame() {
    // Camera
    camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);

    // Build world
    buildWorld();

    // Systems
    EnemySystem.init(scene);
    WeaponSystem.init();
    AbilitySystem.init();
    PlayerSystem.init(camera, scene);

    // Callbacks
    EnemySystem.onEnemyDeath(onEnemyKilled);
    EnemySystem.onPlayerHit(dmg => {
        if (gameState !== 'playing') return;
        PlayerSystem.takeDamage(dmg);
        UI.updateHealth(PlayerSystem.health);
    });

    PlayerSystem.onDeath(() => endGame());
    PlayerSystem.onHit((hp) => UI.updateHealth(hp));

    WeaponSystem.onShoot(() => {
        const s = WeaponSystem.getCurrentState();
        UI.updateAmmo(s.ammo, s.reserve, WeaponSystem.getCurrent().name);
    });
    WeaponSystem.onReloadStart(() => UI.showReloading(true));
    WeaponSystem.onReloadEnd((def, state) => {
        UI.showReloading(false);
        UI.updateAmmo(state.ammo, state.reserve, def.name);
    });

    // Resize
    window.addEventListener('resize', onResize);

    // Input
    _setupGameInput();

    clock = new THREE.Clock();
}

function startGame() {
    kills = 0;
    waveNumber = 1;
    gameStartTime = Date.now();
    gameState = 'playing';

    // Reset systems
    EnemySystem.clearAll();
    WeaponSystem.reset();
    AbilitySystem.reset();

    // Rebuild scene if needed
    if (!scene) buildWorld();

    // Re-init player
    PlayerSystem.reset(camera, scene);

    UI.init();
    startWave(1);

    PlayerSystem.requestPointerLock();
}

function endGame() {
    gameState = 'gameover';
    PlayerSystem.releasePointerLock();

    const elapsed = Date.now() - gameStartTime;
    const acc = PlayerSystem.getAccuracy();
    UI.showGameOver(kills, elapsed, acc);
}

function pauseGame() {
    if (gameState !== 'playing') return;
    gameState = 'paused';
    PlayerSystem.releasePointerLock();
    UI.showMenu('pause-menu');
}

function resumeGame() {
    if (gameState !== 'paused') return;
    gameState = 'playing';
    UI.showMenu(null);
    PlayerSystem.requestPointerLock();
}

// ═══════════════════════════════════════════════════════════════════════════
// INPUT
// ═══════════════════════════════════════════════════════════════════════════

function _setupGameInput() {
    // Keyboard
    document.addEventListener('keydown', e => {
        if (gameState !== 'playing') return;

        switch (e.code) {
            case 'Escape':     pauseGame(); break;
            case 'Digit1':     if (WeaponSystem.switchWeapon('rifle'))  { UI.updateAmmo(..._ammoArgs()); PlayerSystem.updateWeaponModel('rifle'); } break;
            case 'Digit2':     if (WeaponSystem.switchWeapon('pistol')) { UI.updateAmmo(..._ammoArgs()); PlayerSystem.updateWeaponModel('pistol'); } break;
            case 'Digit3':     if (WeaponSystem.switchWeapon('sniper')) { UI.updateAmmo(..._ammoArgs()); PlayerSystem.updateWeaponModel('sniper'); } break;
            case 'KeyR':       WeaponSystem.startReload(); break;
            case 'KeyQ':       _activateAbility('airstrike'); break;
            case 'KeyE':       _activateAbility('timeslow'); break;
            case 'KeyF':       _activateAbility('shield'); break;
            case 'KeyG':       _activateAbility('shockwave'); break;
        }
    });

    // Mouse buttons
    document.addEventListener('mousedown', e => {
        if (gameState !== 'playing') return;
        if (!PlayerSystem.isPointerLocked) {
            PlayerSystem.requestPointerLock();
            return;
        }
        if (e.button === 0) {
            mouseDown = true;
            // Fire immediately on click (handles semi-auto too)
            shoot();
        }
        if (e.button === 2) {
            // ADS / scope
            isAiming = true;
            if (WeaponSystem.currentId === 'sniper') UI.showScope(true);
        }
    });

    document.addEventListener('mouseup', e => {
        if (e.button === 0) mouseDown = false;
        if (e.button === 2) {
            isAiming = false;
            UI.showScope(false);
        }
    });

    document.addEventListener('contextmenu', e => e.preventDefault());

    // Pointer lock click-to-lock
    canvas.addEventListener('click', () => {
        if (gameState === 'playing' && !PlayerSystem.isPointerLocked) {
            PlayerSystem.requestPointerLock();
        }
    });

    // Menus
    document.getElementById('btn-start').addEventListener('click', startGame);
    document.getElementById('btn-resume').addEventListener('click', resumeGame);
    document.getElementById('btn-quit-pause').addEventListener('click', () => {
        gameState = 'menu';
        EnemySystem.clearAll();
        UI.showMenu('start-menu');
        document.getElementById('hud').style.display = 'none';
    });
    document.getElementById('btn-restart').addEventListener('click', startGame);
    document.getElementById('btn-quit-gameover').addEventListener('click', () => {
        UI.showMenu('start-menu');
    });
}

function _activateAbility(id) {
    const playerPos = PlayerSystem.getPosition();
    const enemies   = EnemySystem.getAliveEnemies();
    AbilitySystem.activate(id, playerPos, enemies);
}

function _ammoArgs() {
    const s = WeaponSystem.getCurrentState();
    return [s.ammo, s.reserve, WeaponSystem.getCurrent().name];
}

// ═══════════════════════════════════════════════════════════════════════════
// GAME LOOP
// ═══════════════════════════════════════════════════════════════════════════

function gameLoop() {
    requestAnimationFrame(gameLoop);

    const delta = Math.min(clock.getDelta(), 0.05); // cap at 50ms

    // FPS counter
    frameCount++;
    fpsTimer += delta;
    if (fpsTimer >= 0.5) {
        fps = frameCount / fpsTimer;
        frameCount = 0;
        fpsTimer = 0;
        UI.updateFPS(fps);
    }

    if (gameState === 'playing') {
        const now = performance.now();

        // Auto-fire
        if (mouseDown && PlayerSystem.isPointerLocked) {
            const weapon = WeaponSystem.getCurrent();
            if (weapon.auto) {
                shoot(); // Full auto: fire every frame (rate-limited in WeaponSystem)
            }
        }

        // Update systems
        PlayerSystem.update(delta);
        const playerPos = PlayerSystem.getPosition();

        EnemySystem.update(delta, playerPos, now);
        AbilitySystem.update(delta);
        updateParticles(delta);

        // Stamina HUD
        UI.updateStamina((PlayerSystem.stamina / PlayerSystem.CONFIG.staminaMax) * 100);

        // Ambient effects
        _updateAmbient(now);
    }

    renderer.render(scene, camera);
}

function _updateAmbient(now) {
    // Subtle fog pulse for atmosphere
    if (scene.fog) {
        scene.fog.density = 0.007 + Math.sin(now * 0.0003) * 0.001;
    }
}

function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

// ═══════════════════════════════════════════════════════════════════════════
// BOOT
// ═══════════════════════════════════════════════════════════════════════════

initGame();
gameLoop();

// Show start menu
UI.showMenu('start-menu');
