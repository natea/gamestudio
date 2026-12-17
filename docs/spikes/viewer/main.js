// Opens every test asset in Phaser or three.js and reports the result in window.results.
import * as Phaser from 'phaser';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const results = (window.results = { ok: [], failed: [] });
const note = (good, text) => { results[good ? 'ok' : 'failed'].push(text); document.querySelector('#log').textContent = [...results.ok, ...results.failed.map(x => 'FAILED ' + x)].join('\n'); };
const sounds = ['music-loop', 'voice-storyteller', 'sfx-chest', 'sfx-coin', 'sfx-sword', 'sfx-footstep'];

const phaser = new Promise(done => new Phaser.Game({
  type: Phaser.AUTO, width: 640, height: 480, parent: 'phaser', backgroundColor: '#8ec9e8',
  scene: {
    preload() {
      this.load.on('loaderror', f => note(false, `phaser ${f.key}`));
      for (const k of ['sprite-fox', 'sprite-slime']) this.load.image(k, `../images/${k}.png`);
      this.load.image('ground', '../images/texture-moss.jpg');
      for (const k of sounds) this.load.audio(k, `../audio/${k}.ogg`);
    },
    create() {
      this.add.tileSprite(320, 420, 640, 120, 'ground').setTileScale(0.25);
      for (const [k, x, h] of [['sprite-fox', 190, 280], ['sprite-slime', 460, 180]]) {
        if (!this.textures.exists(k)) continue;
        const s = this.add.image(x, 385, k).setOrigin(0.5, 1); s.setScale(h / s.height);
        note(true, `phaser ${k} ${s.width}x${s.height}, corner alpha ${this.textures.getPixelAlpha(2, 2, k)}`);
      }
      for (const k of sounds) if (this.cache.audio.exists(k)) note(true, `phaser ${k} ${this.sound.add(k).duration.toFixed(2)} s`);
      done();
    },
  },
}));

const three = (async () => {
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(640, 480); r.toneMapping = THREE.NeutralToneMapping;
  document.querySelector('#three').append(r.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0xadd8e6);
  scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
  const cam = new THREE.PerspectiveCamera(40, 4 / 3, 0.1, 50); cam.position.set(0, 1.9, 4.2); cam.lookAt(0, 0.45, 0);
  const tex = new THREE.TextureLoader();
  for (const [n, x] of [['texture-moss', -2], ['texture-cobble', 2]]) try {
    const t = await tex.loadAsync(`../images/${n}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 6); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(4, 8), new THREE.MeshStandardMaterial({ map: t, roughness: 1 })); m.rotation.x = -Math.PI / 2; m.position.x = x; scene.add(m); note(true, `three ${n}`);
  } catch (e) { note(false, `three ${n}`); }
  const models = [];
  for (const [n, x] of [['chest-trellis2', -1], ['lantern-trellis2', 1]]) try {
    const o = (await new GLTFLoader().loadAsync(`../models/${n}.glb`)).scene; let tris = 0; o.traverse(c => { if (c.isMesh) tris += (c.geometry.index?.count ?? c.geometry.attributes.position.count) / 3; });
    const b = new THREE.Box3().setFromObject(o), s = b.getSize(new THREE.Vector3()), k = 1.3 / Math.max(s.x, s.y, s.z), c = b.getCenter(new THREE.Vector3());
    const g = new THREE.Group(); o.position.set(-c.x, -b.min.y, -c.z); g.add(o); g.scale.setScalar(k); g.position.x = x; g.rotation.y = -0.4; scene.add(g); models.push(g); note(true, `three ${n} ${tris} triangles`);
  } catch (e) { note(false, `three ${n} ${e.message}`); }
  r.setAnimationLoop(() => { for (const m of models) m.rotation.y += 0.005; r.render(scene, cam); });
})();
Promise.all([phaser, three]).then(() => { window.done = true; });
