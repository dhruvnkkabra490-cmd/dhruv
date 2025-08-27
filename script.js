// Dhruv — simple Three.js FPS prototype (single-file main script)
(() => {
  if (typeof THREE === 'undefined') {
    alert('Three.js not found. Ensure you have network access or add Three.js locally.');
    return;
  }

  // DOM
  const overlay = document.getElementById('overlay');
  const startBtn = document.getElementById('startBtn');
  const hudHP = document.getElementById('hp');
  const hudAmmo = document.getElementById('ammo');
  const hudScore = document.getElementById('score');

  // Renderer
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  document.body.appendChild(renderer.domElement);

  // Scene & Camera
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x07101a);
  const camera = new THREE.PerspectiveCamera(75, window.innerWidth/window.innerHeight, 0.1, 1000);
  camera.position.set(0, 1.6, 0);

  // Lights
  const hemi = new THREE.HemisphereLight(0xddeeff, 0x101020, 0.8);
  scene.add(hemi);
  const dir = new THREE.DirectionalLight(0xffffff, 0.8);
  dir.position.set(6, 10, 6);
  dir.castShadow = true;
  scene.add(dir);

  // Floor
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.95 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(400,400), floorMat);
  floor.rotation.x = -Math.PI/2;
  floor.receiveShadow = true; scene.add(floor);

  // Simple world grid helper
  const grid = new THREE.GridHelper(400, 80, 0x1b2a44, 0x0f1724);
  scene.add(grid);

  // Player state
  const player = { health: 100, score: 0, ammo: 12, mag: 12, reloading: false };
  let lastShot = 0;

  // Controls & input
  const keys = {};
  window.addEventListener('keydown', e => { keys[e.code] = true; if (e.code === 'KeyR') startReload(); });
  window.addEventListener('keyup', e => keys[e.code] = false);

  let controlsEnabled = false;
  let yaw = 0, pitch = 0;
  const sensitivity = 0.0026;
  function onMouseMove(e) {
    if (!controlsEnabled) return;
    yaw -= e.movementX * sensitivity;
    pitch -= e.movementY * sensitivity;
    pitch = Math.max(-Math.PI/2+0.01, Math.min(Math.PI/2-0.01, pitch));
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
  }
  document.addEventListener('mousemove', onMouseMove);

  // Pointer lock & start
  startBtn.addEventListener('click', () => {
    overlay.style.display = 'none';
    renderer.domElement.requestPointerLock();
  });
  document.addEventListener('pointerlockchange', () => {
    controlsEnabled = document.pointerLockElement === renderer.domElement;
    if (!controlsEnabled) overlay.style.display = 'flex';
  });

  // Basic enemy
  const enemies = [];
  const enemyGeo = new THREE.SphereGeometry(0.8, 12, 12);
  function spawnEnemy() {
    const mat = new THREE.MeshStandardMaterial({ color: 0xff6b6b, roughness: 0.6 });
    const mesh = new THREE.Mesh(enemyGeo, mat);
    mesh.castShadow = true;
    const angle = Math.random() * Math.PI * 2;
    const dist = 20 + Math.random()*30;
    mesh.position.set(camera.position.x + Math.cos(angle)*dist, 0.8, camera.position.z + Math.sin(angle)*dist);
    scene.add(mesh);
    enemies.push({ mesh, hp: 40, speed: 0.9 + Math.random()*0.8, cooldown: 0 });
  }

  // Particles (simple meshes)
  const particles = [];
  function spawnExplosion(pos, count=8) {
    for (let i=0;i<count;i++) {
      const g = new THREE.SphereGeometry(0.07, 6, 6);
      const m = new THREE.MeshStandardMaterial({ color: 0xffb86b, emissive:0xff8a32, emissiveIntensity:0.9 });
      const mesh = new THREE.Mesh(g,m);
      mesh.position.copy(pos).add(new THREE.Vector3((Math.random()-0.5)*0.6, Math.random()*0.6, (Math.random()-0.5)*0.6));
      scene.add(mesh);
      particles.push({ mesh, vel: new THREE.Vector3((Math.random()-0.5)*3, Math.random()*2, (Math.random()-0.5)*3), life: 0.6+Math.random()*0.8 });
    }
  }

  function spawnTracer(from, dir) {
    const len = 40;
    const geo = new THREE.CylinderGeometry(0.02,0.02,len,6);
    const mat = new THREE.MeshBasicMaterial({ color: 0x8fdcff });
    const mesh = new THREE.Mesh(geo, mat);
    const dirN = dir.clone().normalize();
    mesh.quaternion.copy(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0), dirN));
    mesh.position.copy(from).add(dirN.multiplyScalar(len/2));
    scene.add(mesh);
    particles.push({ mesh, vel: new THREE.Vector3(0,0,0), life: 0.08 });
  }

  function spawnImpact(pos) {
    const g = new THREE.SphereGeometry(0.12, 6, 6);
    const m = new THREE.MeshStandardMaterial({ color: 0xfff1e0, emissive:0xfff1e0, emissiveIntensity:1.0 });
    const mesh = new THREE.Mesh(g, m);
    mesh.position.copy(pos);
    scene.add(mesh);
    particles.push({ mesh, vel: new THREE.Vector3(0,0,0), life: 0.18 });
  }

  // Simple SFX
  let audioCtx = null;
  function getAudioCtx(){ if(!audioCtx) audioCtx = new (window.AudioContext||window.webkitAudioContext)(); return audioCtx; }
  function sfxShot(){ const ac=getAudioCtx(); const o=ac.createOscillator(); const g=ac.createGain(); o.type='square'; o.frequency.value=900; g.gain.value=0.02; o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime+0.06); }
  function sfxReload(){ const ac=getAudioCtx(); const o=ac.createOscillator(); const g=ac.createGain(); o.type='sine'; o.frequency.value=520; g.gain.value=0.015; o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime+0.22); }
  function sfxKill(){ const ac=getAudioCtx(); const o=ac.createOscillator(); const g=ac.createGain(); o.type='sawtooth'; o.frequency.value=220; g.gain.value=0.02; o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime+0.12); }

  // Shooting (hitscan)
  function shoot() {
    if (!controlsEnabled) return;
    const now = performance.now();
    const fireDelay = 110;
    if (now - lastShot < fireDelay) return;
    if (player.reloading) return;
    if (player.ammo <= 0) { startReload(); return; }
    lastShot = now;
    player.ammo--;
    hudAmmo.innerText = `Ammo: ${player.ammo}/${player.mag}`;
    sfxShot();

    const ray = new THREE.Raycaster();
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    ray.set(camera.position, dir);

    const enemyMeshes = enemies.map(e => e.mesh);
    const hits = ray.intersectObjects(enemyMeshes, false);
    if (hits.length > 0) {
      const hit = hits[0];
      const enemy = enemies.find(x => x.mesh === hit.object);
      if (enemy) {
        enemy.hp -= 34;
        spawnImpact(hit.point);
        if (enemy.hp <= 0) killEnemy(enemy);
      }
    } else {
      spawnTracer(camera.position.clone(), dir);
    }
  }

  function startReload() {
    if (player.reloading || player.ammo === player.mag) return;
    player.reloading = true;
    hudAmmo.innerText = `Reloading...`;
    setTimeout(() => {
      player.ammo = player.mag; player.reloading = false;
      hudAmmo.innerText = `Ammo: ${player.ammo}/${player.mag}`; sfxReload();
    }, 1400);
  }

  function killEnemy(enemy) {
    scene.remove(enemy.mesh);
    const idx = enemies.indexOf(enemy); if (idx>=0) enemies.splice(idx,1);
    spawnExplosion(enemy.mesh.position, 12);
    player.score += 50; hudScore.innerText = `Score: ${player.score}`; sfxKill();
  }

  // Player hurt
  let invul = 0;
  function harmPlayer(amount=10) {
    if (invul>0) return;
    player.health -= amount; invul = 0.9;
    hudHP.innerText = `HP: ${Math.max(0, Math.floor(player.health))}`;
    if (player.health<=0) gameOver();
  }
  function gameOver() {
    overlay.querySelector('h1').innerText = 'YOU DIED — Dhruv';
    overlay.style.display = 'flex'; document.exitPointerLock?.();
  }

  // spawning / loop
  let spawnTimer = 0, wave=0;
  function updateSpawning(dt) {
    spawnTimer -= dt;
    if (spawnTimer<=0) {
      spawnTimer = Math.max(2.6, 4 - Math.min(2.5, wave*0.12));
      wave++;
      const count = 2 + Math.floor(Math.random()*3) + Math.floor(Math.min(6, wave/1.2));
      for (let i=0;i<count;i++) spawnEnemy();
    }
  }

  // animate
  const clock = new THREE.Clock();
  function animate() {
    const dt = Math.min(clock.getDelta(), 0.06);

    // movement
    const speed = 6.0;
    const forward = new THREE.Vector3();
    camera.getWorldDirection(forward); forward.y = 0; forward.normalize();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0,1,0)).normalize();
    const move = new THREE.Vector3();
    if (keys['KeyW']) move.add(forward);
    if (keys['KeyS']) move.sub(forward);
    if (keys['KeyA']) move.sub(right);
    if (keys['KeyD']) move.add(right);
    if (move.length()>0) move.normalize().multiplyScalar(speed*dt);
    camera.position.add(move); camera.position.y = 1.6;

    // enemies
    for (let i=enemies.length-1;i>=0;i--) {
      const e = enemies[i];
      const toPlayer = new THREE.Vector3(camera.position.x - e.mesh.position.x, 0, camera.position.z - e.mesh.position.z);
      const dist = toPlayer.length();
      if (dist>0.001) { toPlayer.normalize(); e.mesh.position.add(toPlayer.multiplyScalar(e.speed*dt)); }
      e.mesh.lookAt(camera.position.x, e.mesh.position.y, camera.position.z);
      e.cooldown -= dt;
      if (dist<1.6) { if (e.cooldown<=0) { harmPlayer(12); e.cooldown = 0.9; } }
    }

    // particles
    for (let i=particles.length-1;i>=0;i--) {
      const p = particles[i];
      p.life -= dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.mesh.material && ('opacity' in p.mesh.material)) {
        p.mesh.material.opacity = Math.max(0, p.life*1.2);
        p.mesh.material.transparent = true;
      }
      if (p.life<=0) { scene.remove(p.mesh); particles.splice(i,1); }
    }

    updateSpawning(dt);
    invul = Math.max(0, invul - dt);
    renderer.render(scene, camera);
    requestAnimationFrame(animate);
  }
  animate();

  // resize
  window.addEventListener('resize', () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth/window.innerHeight;
    camera.updateProjectionMatrix();
  });

  // mouse click to shoot
  renderer.domElement.addEventListener('mousedown', (e) => {
    if (e.button === 0) shoot();
  });

  // initial HUD
  hudHP.innerText = `HP: ${player.health}`;
  hudAmmo.innerText = `Ammo: ${player.ammo}/${player.mag}`;
  hudScore.innerText = `Score: ${player.score}`;

})();
