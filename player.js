/**
 * player.js — First-person player controller
 * Handles: WASD movement, sprint, jump, mouse-look, recoil, health
 */

const PlayerSystem = (() => {

    // ── Configuration ─────────────────────────────────────────────────
    const CONFIG = {
        height: 1.7,
        walkSpeed: 8,
        sprintSpeed: 14,
        jumpForce: 10,
        gravity: -25,
        mouseSensitivity: 0.002,
        maxPitch: Math.PI / 2.2,
        staminaMax: 100,
        staminaDrain: 30,       // per second sprinting
        staminaRegen: 15,       // per second idle
        bobFreq: 10,
        bobAmp: 0.04,
        maxHealth: 100
    };

    let camera = null;
    let scene = null;

    // State
    let pos = new THREE.Vector3(0, CONFIG.height, 0);
    let velocity = new THREE.Vector3();
    let yaw = 0;
    let pitch = 0;
    let onGround = true;
    let health = CONFIG.maxHealth;
    let stamina = CONFIG.staminaMax;
    let alive = true;

    // Recoil
    let recoilPitch = 0;
    let recoilYaw = 0;

    // Input state
    const keys = {};
    let mouseMovement = { x: 0, y: 0 };
    let isPointerLocked = false;

    // Bob
    let bobTimer = 0;
    let bobCurrent = 0;

    // Weapon model (visual only, attached to camera)
    let weaponModel = null;
    let weaponBob = 0;
    let weaponRecoilOffset = new THREE.Vector3();

    // Stats
    let shotsFired = 0;
    let shotsHit = 0;

    // Callbacks
    let onDeathCb = null;
    let onHitCb = null;

    // ── Init ─────────────────────────────────────────────────────────
    function init(cam, sceneRef) {
        camera = cam;
        scene = sceneRef;

        pos.set(0, CONFIG.height, 5);
        velocity.set(0, 0, 0);
        yaw = 0; pitch = 0;
        health = CONFIG.maxHealth;
        stamina = CONFIG.staminaMax;
        alive = true;
        recoilPitch = 0; recoilYaw = 0;
        bobTimer = 0;
        shotsFired = 0; shotsHit = 0;

        _buildWeaponModel();
        _setupInput();

        camera.position.copy(pos);
        camera.rotation.order = 'YXZ';
    }

    function reset(cam, sceneRef) {
        if (weaponModel && weaponModel.parent) scene.remove(weaponModel);
        init(cam, sceneRef);
    }

    // ── Weapon Visual Model ──────────────────────────────────────────
    function _buildWeaponModel() {
        if (weaponModel && weaponModel.parent) camera.remove(weaponModel);

        const group = new THREE.Group();

        const bodyMat  = new THREE.MeshLambertMaterial({ color: 0x222222 });
        const metalMat = new THREE.MeshLambertMaterial({ color: 0x444444 });
        const stockMat = new THREE.MeshLambertMaterial({ color: 0x553322 });

        // Main body
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.55), bodyMat);
        group.add(body);

        // Barrel
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.4, 8), metalMat);
        barrel.rotation.x = Math.PI / 2;
        barrel.position.set(0, 0.02, -0.47);
        group.add(barrel);

        // Stock
        const stock = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.07, 0.18), stockMat);
        stock.position.set(0, -0.01, 0.32);
        group.add(stock);

        // Magazine
        const mag = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.06), bodyMat);
        mag.position.set(0, -0.1, 0.05);
        group.add(mag);

        // Scope rail
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.3), metalMat);
        rail.position.set(0, 0.06, -0.05);
        group.add(rail);

        // Muzzle flash point
        const flashPoint = new THREE.Object3D();
        flashPoint.position.set(0, 0.02, -0.68);
        group.name = 'weaponModel';
        group.add(flashPoint);
        group.userData.flashPoint = flashPoint;

        // Position relative to camera
        group.position.set(0.22, -0.22, -0.45);
        group.rotation.y = 0.05;

        camera.add(group);
        weaponModel = group;

        // Muzzle flash light
        const flash = new THREE.PointLight(0xffaa44, 0, 3);
        flash.position.copy(flashPoint.position);
        group.add(flash);
        group.userData.flashLight = flash;
    }

    function updateWeaponModel(weaponId) {
        // Reuse model, just update colors/shape based on weapon
        if (!weaponModel) return;
        const colors = { rifle: 0x222222, pistol: 0x333333, sniper: 0x111111 };
        const scales = { rifle: 1, pistol: 0.8, sniper: 1.15 };
        weaponModel.scale.setScalar(scales[weaponId] || 1);
    }

    // ── Input Setup ──────────────────────────────────────────────────
    function _setupInput() {
        document.addEventListener('keydown', e => { keys[e.code] = true; });
        document.addEventListener('keyup',   e => { keys[e.code] = false; });

        document.addEventListener('mousemove', e => {
            if (!isPointerLocked) return;
            mouseMovement.x += e.movementX;
            mouseMovement.y += e.movementY;
        });

        document.addEventListener('pointerlockchange', () => {
            isPointerLocked = !!document.pointerLockElement;
        });
    }

    function requestPointerLock() {
        document.body.requestPointerLock();
    }

    function releasePointerLock() {
        if (document.pointerLockElement) document.exitPointerLock();
    }

    // ── Update ───────────────────────────────────────────────────────
    function update(delta) {
        if (!alive || !camera) return;

        _handleLook();
        _handleMovement(delta);
        _handleBob(delta);
        _handleWeaponBob(delta);
        _updateRecoil(delta);
        _updateCamera();
    }

    function _handleLook() {
        const sens = CONFIG.mouseSensitivity;
        yaw   -= mouseMovement.x * sens;
        pitch -= mouseMovement.y * sens;
        pitch  = Math.max(-CONFIG.maxPitch, Math.min(CONFIG.maxPitch, pitch));
        mouseMovement.x = 0;
        mouseMovement.y = 0;
    }

    function _handleMovement(delta) {
        const isSprinting = keys['ShiftLeft'] && stamina > 0;
        const speed = isSprinting ? CONFIG.sprintSpeed : CONFIG.walkSpeed;

        // Stamina
        if (isSprinting && (keys['KeyW'] || keys['KeyS'] || keys['KeyA'] || keys['KeyD'])) {
            stamina = Math.max(0, stamina - CONFIG.staminaDrain * delta);
        } else {
            stamina = Math.min(CONFIG.staminaMax, stamina + CONFIG.staminaRegen * delta);
        }

        // Horizontal input
        const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
        const right   = new THREE.Vector3(Math.cos(yaw),  0, -Math.sin(yaw));

        let move = new THREE.Vector3();
        if (keys['KeyW']) move.addScaledVector(forward, speed);
        if (keys['KeyS']) move.addScaledVector(forward, -speed * 0.7);
        if (keys['KeyA']) move.addScaledVector(right, -speed * 0.75);
        if (keys['KeyD']) move.addScaledVector(right,  speed * 0.75);

        if (move.lengthSq() > 0) {
            move.normalize().multiplyScalar(speed);
        }

        velocity.x = move.x;
        velocity.z = move.z;

        // Jump
        if (keys['Space'] && onGround) {
            velocity.y = CONFIG.jumpForce;
            onGround = false;
        }

        // Gravity
        velocity.y += CONFIG.gravity * delta;

        // Apply
        pos.addScaledVector(velocity, delta);

        // Floor
        if (pos.y <= CONFIG.height) {
            pos.y = CONFIG.height;
            velocity.y = 0;
            onGround = true;
        }

        // Map boundary clamp
        const BOUNDARY = 90;
        pos.x = Math.max(-BOUNDARY, Math.min(BOUNDARY, pos.x));
        pos.z = Math.max(-BOUNDARY, Math.min(BOUNDARY, pos.z));

        // Bob
        const isMoving = move.lengthSq() > 0.1 && onGround;
        if (isMoving) {
            bobTimer += delta * CONFIG.bobFreq * (isSprinting ? 1.5 : 1);
        }
    }

    function _handleBob(delta) {
        const isMoving = (keys['KeyW'] || keys['KeyS'] || keys['KeyA'] || keys['KeyD']) && onGround;
        const targetBob = isMoving ? CONFIG.bobAmp : 0;
        bobCurrent += (targetBob - bobCurrent) * delta * 8;
    }

    function _handleWeaponBob(delta) {
        // Weapon follows camera with slight lag
        weaponBob += delta * 8;
        if (weaponModel) {
            const bobY = Math.sin(weaponBob * 2) * 0.003;
            const bobX = Math.cos(weaponBob) * 0.002;
            weaponModel.position.set(
                0.22 + bobX + weaponRecoilOffset.x,
                -0.22 + bobY + weaponRecoilOffset.y,
                -0.45 + weaponRecoilOffset.z
            );
            weaponRecoilOffset.multiplyScalar(0.7);
        }
    }

    function _updateRecoil(delta) {
        recoilPitch *= (1 - delta * 10);
        recoilYaw   *= (1 - delta * 8);
    }

    function _updateCamera() {
        camera.position.copy(pos);
        camera.position.y += Math.sin(bobTimer) * bobCurrent;

        camera.rotation.order = 'YXZ';
        camera.rotation.y = yaw;
        camera.rotation.x = pitch + recoilPitch;
        camera.rotation.z = 0;
    }

    // ── Shooting ─────────────────────────────────────────────────────
    function applyRecoil(rx, ry) {
        pitch += ry;
        yaw   += rx;
        // Weapon kick
        if (weaponModel) {
            weaponRecoilOffset.z += 0.04;
            weaponRecoilOffset.y -= 0.01;
        }
    }

    function recordShot() { shotsFired++; }
    function recordHit()  { shotsHit++; }

    function showMuzzleFlash() {
        if (!weaponModel) return;
        const light = weaponModel.userData.flashLight;
        if (!light) return;
        light.intensity = 3;
        setTimeout(() => { light.intensity = 0; }, 50);
    }

    // ── Damage ───────────────────────────────────────────────────────
    function takeDamage(amount) {
        if (!alive) return;

        const reduction = AbilitySystem.getShieldReduction();
        const effective = amount * (1 - reduction);
        health = Math.max(0, health - effective);

        // Hit flash
        const indicator = document.getElementById('hit-indicator');
        if (indicator) {
            indicator.style.opacity = '0.7';
            setTimeout(() => { indicator.style.opacity = '0'; }, 200);
        }

        if (onHitCb) onHitCb(health, effective);

        if (health <= 0) _die();
    }

    function heal(amount) {
        health = Math.min(CONFIG.maxHealth, health + amount);
    }

    function _die() {
        alive = false;
        if (onDeathCb) onDeathCb();
    }

    // ── Getters ──────────────────────────────────────────────────────
    function getPosition()  { return pos.clone(); }
    function getDirection() {
        const dir = new THREE.Vector3(0, 0, -1);
        camera.getWorldDirection(dir);
        return dir;
    }

    function getAccuracy() {
        if (shotsFired === 0) return 0;
        return Math.round((shotsHit / shotsFired) * 100);
    }

    function onDeath(cb)  { onDeathCb = cb; }
    function onHit(cb)    { onHitCb = cb; }

    return {
        CONFIG,
        init, reset, update,
        requestPointerLock, releasePointerLock,
        applyRecoil, showMuzzleFlash,
        takeDamage, heal, recordShot, recordHit,
        updateWeaponModel,
        getPosition, getDirection, getAccuracy,
        onDeath, onHit,
        get health()  { return health; },
        get stamina() { return stamina; },
        get alive()   { return alive; },
        get isPointerLocked() { return isPointerLocked; },
        get keys() { return keys; }
    };
})();
