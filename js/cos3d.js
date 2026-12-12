/* 3D 試衣間（?page=cos3d）：選角色，換服裝、髮型、頭飾與配色，用 three.js 即時顯示遊戲裡的 3D 模型。
   模型與貼圖：sekai.best 的公開素材站（storage.sekai.best/sekai-jp-assets/live_pv/model/…，ASCII FBX，允許跨站讀取），
   本站不存任何模型。哪件衣服在哪個資料夾：data/costume3d.js（tools/build-costume3d.py 從遊戲 master 整理）。
   跟服裝圖鑑一樣用 c3Members.call(app) 拿方法、Object.assign 到元件上；three.js（vendor/three/）等真的要畫才載。

   素材站的 FBX 是 unity-rs 匯出的 ASCII 版本，three.js 的 FBXLoader 直接讀不了，載入前先修兩件事（fixFbx）：
     · 沒有縮排：FBXLoader 的文字解析靠 Tab 數判斷層級 → 照大括號重新縮排，同一行寫完的 { … } 拆成三行
     · 貼圖的 Translation／Scaling 型別寫成 "Vector"：FBXLoader 只把 "Vector3D" 轉成數字，"Vector" 留成字串，
       貼圖重複次數變成亂碼、整件衣服只取到一個像素 → 改成 "Vector3D"
   另外 vendor/three/FBXLoader.js 改了格式判斷與空的骨骼權重（見檔頭）。 */
const ST = 'https://storage.sekai.best/sekai-jp-assets/live_pv/model/';
let T = null, Loader = null, Orbit = null;
async function libs() {
  if (T) return;
  const [t, f, o] = await Promise.all([import('../vendor/three/three.module.min.js'), import('../vendor/three/FBXLoader.js'), import('../vendor/three/OrbitControls.js')]);
  T = t; Loader = f.FBXLoader; Orbit = o.OrbitControls;
}

/* ── FBX 文字修正 ── */
export function fixFbx(text) {
  const out = []; let depth = 0;
  for (let line of text.split(/\r?\n/)) {
    line = line.trim(); if (!line) continue;
    if (line[0] === ';') { out.push(line); continue; }
    if (line.startsWith('P: ')) line = line.replace('", "Vector", "', '", "Vector3D", "');
    const o = line.indexOf('{'), c = line.lastIndexOf('}');
    if (o > 0 && c > o && line.endsWith('}')) {
      const head = line.slice(0, o).trimEnd(), inner = line.slice(o + 1, c).trim();
      out.push('\t'.repeat(depth) + head + ' {'); if (inner) out.push('\t'.repeat(depth + 1) + inner); out.push('\t'.repeat(depth) + '}');
      continue;
    }
    if (line[0] === '}') depth = Math.max(0, depth - 1);
    out.push('\t'.repeat(depth) + line);
    if (line.endsWith('{')) depth++;
  }
  return out.join('\n');
}

/* ── 素材網址：新版（characterv2）優先，沒有就退回舊版（character）；預設頭 0000 素材站沒有時用 0001 ── */
const both = p => [ST + 'characterv2/' + p, ST + 'character/' + p];
const URLS = {
  body: (path, bt) => both('body/' + path + '/' + bt + '/fbx/model.fbx'),
  face: path => both('face/' + path + '/fbx/model.fbx').concat(/\/0000$/.test(path) ? both('face/' + path.replace(/0000$/, '0001') + '/fbx/model.fbx') : []),
  acc: path => both('head_optional/' + path + '/fbx/model.fbx'),
  bodyCol: (path, bt, col) => both('color_variation/body/' + path + '/' + bt + '/' + col + '/'),
  accCol: (path, col) => both('color_variation/head_optional/' + path + '/' + col + '/'),
};

/* 下載＋修正後的文字快取（同一件衣服換配色、換角色不用重抓）；最多留 10 份 */
const textCache = new Map();
function getFbx(urls, onBytes) {
  const key = urls.join('|');
  if (textCache.has(key)) { const v = textCache.get(key); textCache.delete(key); textCache.set(key, v); return v; }
  const p = (async () => {
    let last = '';
    for (const u of urls) {
      /* 以前沒有逾時：素材站連線卡住時畫面一直停在「下載模型…」；下載到一半斷線則整個 reject、連備用網址都不試。
         模型檔有好幾 MB，不能限總時間 → 改成「20 秒沒有任何進度」才放棄（每收到一段就重新計時），斷線照樣試下一個網址 */
      const ac = new AbortController(); let tm = 0;
      const arm = () => { clearTimeout(tm); tm = setTimeout(() => ac.abort(), 20000); };
      let r, text;
      try {
        arm();
        r = await fetch(u, { signal: ac.signal });
        if (!r.ok) { last = 'HTTP ' + r.status; continue; }
        if (r.body && r.body.getReader && onBytes) {
          const rd = r.body.getReader(), parts = []; let n = 0;
          for (;;) { const { done, value } = await rd.read(); if (done) break; arm(); parts.push(value); n += value.length; onBytes(n); }
          const all = new Uint8Array(n); let o = 0; for (const x of parts) { all.set(x, o); o += x.length; }
          text = new TextDecoder().decode(all);
        } else text = await r.text();
      } catch (e) { last = '連不上素材站'; continue; }
      finally { clearTimeout(tm); }
      if (!/FBXVersion/.test(text.slice(0, 2000))) { last = '不是模型檔'; continue; }
      return { dir: u.slice(0, u.lastIndexOf('/') + 1), text: fixFbx(text) };
    }
    throw new Error(last || '找不到模型');
  })();
  textCache.set(key, p);
  p.catch(() => textCache.delete(key));
  while (textCache.size > 10) textCache.delete(textCache.keys().next().value);
  return p;
}

/* 貼圖：FBX 寫的是同資料夾的檔名，但素材站常常只有其中一版有（新版資料夾沒貼圖、舊版才有，或只在 sourceimages/ 有小寫檔名）。
   載入前先用 HEAD 把每張貼圖找到真的存在的網址，FBXLoader 讀貼圖時再換過去（LoadingManager 的 URL modifier）。 */
const texFound = new Map();
async function findTex(url) {
  if (texFound.has(url)) return texFound.get(url);
  const p = (async () => {
    const name = url.slice(url.lastIndexOf('/') + 1), dir = url.slice(0, url.lastIndexOf('/') + 1);
    const alt = d => d.replace('/characterv2/', '/character/');
    const src = d => d.replace(/fbx\/$/, 'sourceimages/');
    const cands = [dir + name, alt(dir) + name, src(dir) + name.toLowerCase(), alt(src(dir)) + name.toLowerCase()];
    /* HEAD 也要逾時（卡住時整個模型停在「組合模型…」）；連線失敗的不記：以前斷線那一次的「找不到」會留到重新整理為止，網路回來貼圖還是空的 */
    let bad = false;
    for (const u of [...new Set(cands)]) { try { const r = await fetch(u, { method: 'HEAD', signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined }); if (r.ok) return u; } catch (e) { bad = true; } }
    if (bad) texFound.delete(url);
    return url;
  })();
  texFound.set(url, p);
  return p;
}
async function texMap(g) {
  const names = [...new Set([...g.text.matchAll(/(?:Relative)?Filename: "([^"]+)"/g)].map(m => m[1].split(/[\\/]/).pop()))];
  const out = {};
  await Promise.all(names.map(async n => { out[g.dir + n] = await findTex(g.dir + n); }));
  return out;
}

/* 同名節點（骨頭、掛點 a01～a10 這種空節點都算，網格除外） */
const boneOf = (o, nm) => { let b = null; o.traverse(n => { if (!b && n.name === nm && !n.isMesh) b = n; }); return b; };

/* 卡通著色：兩階明暗＋貼圖原色，跟遊戲的平塗感接近 */
let GRAD = null;
function toon(m, name) {
  if (!GRAD) {
    GRAD = new T.DataTexture(new Uint8Array([150, 150, 150, 255, 255, 255, 255, 255]), 2, 1, T.RGBAFormat);
    GRAD.minFilter = GRAD.magFilter = T.NearestFilter; GRAD.needsUpdate = true;
  }
  if (m.map) { m.map.colorSpace = T.SRGBColorSpace; m.map.anisotropy = 4; }
  const nm = (name || m.name || '').toLowerCase();
  const see = /ehl|highlight/.test(nm);
  // 眼睛高光（ehl）的貼圖是「黑底白點」、整張不透明：遊戲裡用加法混色（黑＝不加），只留白點。
  // 以前當一般半透明貼圖畫，等於在瞳孔上蓋一層黑布 → 瞳色整個看不到、只剩白點。改成加法混色，不打光（高光本來就是亮點）。
  if (see) return new T.MeshBasicMaterial({ map: m.map || null, color: 0xffffff, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
  return new T.MeshToonMaterial({ map: m.map || null, color: m.map ? 0xffffff : (m.color || 0xffffff), gradientMap: GRAD,
    alphaTest: /lash|brow|eye/.test(nm) ? 0.4 : 0, side: T.DoubleSide });
}

/* 姿勢：轉上臂（*_Arm）與前臂（*_Elbow）的骨頭，網格跟著骨架變形。模型的原始姿勢是 T 字站姿。
   每個姿勢寫「上臂、前臂要指向的方向」（模型座標：x＝往外側，y＝往上，z＝往前；o＝往外側的正負號由骨頭位置決定）。
   null＝維持 T 字。左右分開寫（L／R＝角色自己的左右手）。 */
export const POSES = [
  ['down', '手臂放下'], ['t', 'T 字站姿'], ['wave', '揮手'], ['hips', '叉腰'], ['cheer', '雙手舉高'], ['front', '雙手向前'],
];
const DOWN = { arm: [Math.cos(1.2), -Math.sin(1.2), 0], fore: null };
const POSE_DEF = {
  down: { L: DOWN, R: DOWN },
  t: { L: null, R: null },
  wave: { L: DOWN, R: { arm: [0.86, 0.5, 0.1], fore: [0.12, 1, 0.12] } },
  hips: { L: { arm: [0.62, -0.74, -0.25], fore: [-0.75, -0.45, 0.35] }, R: { arm: [0.62, -0.74, -0.25], fore: [-0.75, -0.45, 0.35] } },
  cheer: { L: { arm: [0.5, 0.86, 0.05], fore: [0.3, 1, 0.1] }, R: { arm: [0.5, 0.86, 0.05], fore: [0.3, 1, 0.1] } },
  front: { L: { arm: [0.18, -0.25, 1], fore: [0.05, -0.05, 1] }, R: { arm: [0.18, -0.25, 1], fore: [0.05, -0.05, 1] } },
};
function skelBone(o, nm) { let b = null; o.traverse(n => { if (!b && n.isSkinnedMesh && n.skeleton) b = n.skeleton.bones.find(x => x.name === nm) || null; }); return b || boneOf(o, nm); }
/* 把骨頭 b 轉到「b → 子骨頭 c」指向 dir（世界座標）；o＝外側的正負號 */
function aim(b, c, dir, o) {
  if (!dir || !b.parent) return;
  const p = b.getWorldPosition(new T.Vector3()), q0 = c.getWorldPosition(new T.Vector3()), cur = q0.sub(p).normalize();
  const target = new T.Vector3(dir[0] * o, dir[1], dir[2]).normalize();
  const q = new T.Quaternion().setFromUnitVectors(cur, target);
  const pq = b.parent.getWorldQuaternion(new T.Quaternion());
  b.quaternion.premultiply(pq.clone().invert().multiply(q).multiply(pq));
  b.updateMatrixWorld(true);
}
function posePose(body, pose) {
  const def = POSE_DEF[pose] || POSE_DEF.down;
  // 一件衣服常有好幾個 SkinnedMesh，各自帶一份骨架（同名骨頭好幾份）：每一份都要轉，不然只有一塊網格會動
  const arms = new Set();
  body.traverse(n => { if (n.isSkinnedMesh && n.skeleton) n.skeleton.bones.forEach(b => { if (/^(Left|Right)_Arm$/.test(b.name)) arms.add(b); }); });
  for (const arm of arms) {
    const elbow = arm.children.find(c => /_Elbow$/.test(c.name));
    if (!elbow || !arm.parent) continue;
    const wrist = elbow.children.find(c => /_Wrist$/.test(c.name));
    if (!arm.userData.q0) arm.userData.q0 = arm.quaternion.clone();
    if (!elbow.userData.q0) elbow.userData.q0 = elbow.quaternion.clone();
    arm.quaternion.copy(arm.userData.q0); elbow.quaternion.copy(elbow.userData.q0); arm.updateMatrixWorld(true);
    const side = /^Left/.test(arm.name) ? 'L' : 'R', d = def[side]; if (!d) continue;
    const o = Math.sign(elbow.getWorldPosition(new T.Vector3()).x - arm.getWorldPosition(new T.Vector3()).x) || 1;   // 外側是 +x 還是 -x
    aim(arm, elbow, d.arm, o);
    if (wrist) aim(elbow, wrist, d.fore, o);
  }
}

function disposeTree(o) {
  o.traverse(n => {
    if (n.geometry) n.geometry.dispose();
    [].concat(n.material || []).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); });
  });
}

/* ── 檢視器本體 ── */
export async function createViewer(host, onStatus) {
  await libs();
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  const cv = renderer.domElement; cv.style.cssText = 'display:block;width:100%;height:100%;touch-action:none';
  host.appendChild(cv);
  const scene = new T.Scene();
  scene.add(new T.AmbientLight(0xffffff, 1.5));
  const key = new T.DirectionalLight(0xffffff, 1.6); key.position.set(0.6, 1.6, 2.2); scene.add(key);
  const rim = new T.DirectionalLight(0xffffff, 0.5); rim.position.set(-1.5, 1, -1.5); scene.add(rim);
  const cam = new T.PerspectiveCamera(28, 1, 0.01, 50);
  const ctl = new Orbit(cam, cv); ctl.enableDamping = true; ctl.dampingFactor = 0.12; ctl.minDistance = 0.25; ctl.maxDistance = 6; ctl.enablePan = true;
  let need = true, raf = 0, root = null, framed = false, seq = 0, pose = 'down', alive = true;
  ctl.addEventListener('change', () => { need = true; });
  const size = () => { const w = host.clientWidth || 300, h = host.clientHeight || 400; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); need = true; };
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(size) : null; if (ro) ro.observe(host); size();
  const loop = () => { if (!alive) return; raf = requestAnimationFrame(loop); ctl.update(); if (need) { renderer.render(scene, cam); need = false; } };
  loop();
  const frame = () => {
    if (!root) return;
    const box = new T.Box3().setFromObject(root), c = box.getCenter(new T.Vector3()), sz = box.getSize(new T.Vector3());
    const h = Math.max(sz.y, 0.5), d = h / 2 / Math.tan(cam.fov * Math.PI / 360) * 1.18;
    ctl.target.set(c.x, c.y, c.z); cam.position.set(c.x, c.y + h * 0.04, c.z + d); cam.near = d / 100; cam.far = d * 20; cam.updateProjectionMatrix(); ctl.update(); need = true;
  };
  const texLoader = new T.TextureLoader(); texLoader.setCrossOrigin('anonymous');
  const loadTex = async urls => { for (const u of urls) { try { return await texLoader.loadAsync(u); } catch (e) {} } return null; };

  /* 回傳 false＝這次沒載成（c3Apply 靠它讓同一套組合可以再試一次）。組合途中任何一步丟例外（貼圖、骨架、解析）以前沒人接，
     狀態就一直停在「組合模型…」：包一層，還是最新那一次才報錯 */
  async function show(spec) {
    const my = seq + 1;
    try { return await show0(spec); }
    catch (e) { if (my === seq) onStatus && onStatus({ busy: false, err: true, text: '模型解析失敗：' + ((e && e.message) || e) }); return false; }
  }
  async function show0(spec) {
    const my = ++seq;
    const parts = [['body', URLS.body(spec.body, spec.bt)], ['face', URLS.face(spec.face)]].concat((spec.accs || []).map((a, i) => ['acc' + i, URLS.acc(a.path)]));
    const got = {}; let total = 0; const per = {};
    const tell = () => { if (my === seq) onStatus && onStatus({ busy: true, text: '下載模型 ' + (total / 1048576).toFixed(1) + ' MB…' }); };
    onStatus && onStatus({ busy: true, text: '下載模型…' });
    const res = await Promise.allSettled(parts.map(([k, urls]) => getFbx(urls, n => { total += n - (per[k] || 0); per[k] = n; tell(); }).then(v => { got[k] = v; })));
    if (my !== seq) return;
    if (!got.body || !got.face) {
      const why = res.map(r => r.status === 'rejected' ? r.reason && r.reason.message : '').filter(Boolean)[0] || '';
      onStatus && onStatus({ busy: false, err: true, text: (got.body ? '頭部' : '服裝') + '模型載不到（' + why + '）。素材站可能還沒有這件，換一件試試。' });
      return false;
    }
    onStatus && onStatus({ busy: true, text: '組合模型…' });
    await new Promise(r => setTimeout(r, 16));
    if (my !== seq) return;
    const maps = await Promise.all(Object.values(got).map(texMap));
    if (my !== seq) return;
    const tmap = Object.assign({}, ...maps);
    const mgr = new T.LoadingManager(); mgr.setURLModifier(u => tmap[u] || u);
    mgr.onProgress = mgr.onLoad = () => { need = true; };   // 貼圖是非同步載入的：每載完一張就重畫
    const parse = g => new Loader(mgr).parse(new TextEncoder().encode(g.text).buffer, g.dir);
    const group = new T.Group();
    let body, face;
    try { body = parse(got.body); face = parse(got.face); } catch (e) { onStatus && onStatus({ busy: false, err: true, text: '模型解析失敗：' + e.message }); return false; }
    group.add(body); group.add(face); group.updateMatrixWorld(true);
    // 頭接到身體：讓頭的 Neck 骨骼跟身體的 Neck 重合
    const bn = skelBone(body, 'Neck'), fn = skelBone(face, 'Neck');
    if (bn && fn) { face.position.add(bn.getWorldPosition(new T.Vector3()).sub(fn.getWorldPosition(new T.Vector3()))); group.updateMatrixWorld(true); }
    // 頭飾掛在頭部骨架的掛點（a01～a10），沒有就掛 Head
    (spec.accs || []).forEach((a, i) => {
      const g = got['acc' + i]; if (!g) return;
      let o; try { o = parse(g); } catch (e) { return; }
      const at = skelBone(face, a.part || 'Head') || skelBone(face, 'Head');
      if (at) { at.add(o); o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); } else group.add(o);
      o.userData.acc = a;
    });
    // 材質換成卡通著色；配色：只換貼圖
    group.traverse(n => { if (n.isMesh) { const ms = [].concat(n.material).map(m => toon(m, m.name)); n.material = ms.length === 1 ? ms[0] : ms; n.frustumCulled = false; } });
    if (spec.bodyCol) {
      const base = URLS.bodyCol(spec.body, spec.bt, spec.bodyCol);
      const tex = await loadTex(base.map(b => b + 'tex_body_c.png'));
      if (my !== seq) return;
      if (tex) { tex.colorSpace = T.SRGBColorSpace; tex.flipY = true; body.traverse(n => { if (n.isMesh) [].concat(n.material).forEach(m => { if (m.map) { m.map = tex; m.needsUpdate = true; } }); }); }
    }
    for (const [i, a] of (spec.accs || []).entries()) {
      if (!a.color || !got['acc' + i]) continue;
      const tex = await loadTex(URLS.accCol(a.path, a.color).map(b => b + 'tex_acc_c.png'));
      if (my !== seq) return;
      if (tex) { tex.colorSpace = T.SRGBColorSpace; group.traverse(n => { if (n.isMesh && n.parent && n.parent.userData && n.parent.userData.acc === a) [].concat(n.material).forEach(m => { m.map = tex; m.needsUpdate = true; }); }); }
    }
    posePose(body, pose);
    if (root) { scene.remove(root); disposeTree(root); }
    root = group; scene.add(root); group.userData.body = body;
    if (!framed) { frame(); framed = true; }
    need = true;
    // 貼圖是非同步載入的：載完再畫一次
    setTimeout(() => { need = true; }, 400); setTimeout(() => { need = true; }, 1500);
    onStatus && onStatus({ busy: false, text: '' });
    return true;
  }

  return {
    show,
    reset: frame,
    setPose(p) { pose = POSE_DEF[p] ? p : 'down'; if (root) { posePose(root.userData.body, pose); need = true; } },
    /* 存成圖片：scale＝輸出倍率（相對畫面上的 CSS 尺寸），bg＝底色（空字串＝透明）。
       離屏用較高的 pixelRatio 重畫一張（畫布的 CSS 尺寸不變），toBlob 在呼叫當下就複製好畫面，接著馬上換回原本的解析度；
       最長邊不超過 4096 與顯示卡上限（太大手機、平板會記憶體不足當掉），太大就自動降倍率。回傳實際輸出的寬高 */
    shot(name, o = {}) {
      if (!root) return Promise.resolve(null);   // 模型還沒載好：不存空白圖
      const v = renderer.getSize(new T.Vector2()), pr0 = renderer.getPixelRatio(), gl = renderer.getContext();
      const lim = Math.min(4096, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 4096, (gl.getParameter(gl.MAX_VIEWPORT_DIMS) || [4096])[0]);
      const pr = Math.max(0.5, Math.min(+o.scale || pr0, lim / Math.max(v.x, v.y, 1)));
      renderer.setPixelRatio(pr); renderer.setSize(v.x, v.y, false);
      renderer.render(scene, cam);
      let out = cv;
      if (o.bg) { out = document.createElement('canvas'); out.width = cv.width; out.height = cv.height; const x = out.getContext('2d'); x.fillStyle = o.bg; x.fillRect(0, 0, out.width, out.height); x.drawImage(cv, 0, 0); }
      const W = out.width, H = out.height;
      return new Promise(res => {
        out.toBlob(b => {
          if (!b) { res(null); return; }
          const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = (name || 'sekai-3d') + '.png'; document.body.appendChild(a); a.click();
          setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
          res({ w: W, h: H });
        }, 'image/png');
        renderer.setPixelRatio(pr0); renderer.setSize(v.x, v.y, false); need = true;
      });
    },
    /* 三視圖：正面、側面、背面排成一張（模型轉 0°／90°／180°，相機與燈光不動，三張的光線一樣）。
       每格高 640×倍率（不超過顯示卡上限），底下標「正面／側面／背面」；bg＝底色（空字串＝透明）。回傳實際寬高 */
    sheet(name, o = {}) {
      if (!root) return Promise.resolve(null);
      const gl = renderer.getContext(), lim = Math.min(4096, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 4096, (gl.getParameter(gl.MAX_VIEWPORT_DIMS) || [4096])[0]);
      const sc = Math.max(1, +o.scale || 2), PH = Math.min(lim, Math.round(640 * sc)), PW = Math.round(PH * 0.56), LB = Math.round(PH * 0.075), GAP = Math.round(PW * 0.04);
      const v = renderer.getSize(new T.Vector2()), pr0 = renderer.getPixelRatio();
      const keep = { pos: cam.position.clone(), q: cam.quaternion.clone(), asp: cam.aspect, near: cam.near, far: cam.far, ry: root.rotation.y, rp: root.position.clone() };
      root.updateMatrixWorld(true);
      const box = new T.Box3().setFromObject(root), c = box.getCenter(new T.Vector3()), sz = box.getSize(new T.Vector3());
      const tf = Math.tan(cam.fov * Math.PI / 360), asp = PW / PH, wide = Math.max(sz.x, sz.z, 0.2);
      const d = Math.max(Math.max(sz.y, 0.5) / 2 / tf, wide / 2 / (tf * asp)) * 1.1 + wide / 2;
      renderer.setPixelRatio(1); renderer.setSize(PW, PH, false);
      cam.aspect = asp; cam.near = d / 100; cam.far = d * 20; cam.position.set(c.x, c.y, c.z + d); cam.lookAt(c); cam.updateProjectionMatrix();
      const out = document.createElement('canvas'); out.width = PW * 3 + GAP * 2; out.height = PH + LB;
      const x = out.getContext('2d');
      if (o.bg) { x.fillStyle = o.bg; x.fillRect(0, 0, out.width, out.height); }
      const Y = new T.Vector3(0, 1, 0), off = c.clone().sub(keep.rp);
      [[0, '正面'], [Math.PI / 2, '側面'], [Math.PI, '背面']].forEach(([ang, lb], i) => {
        root.rotation.y = keep.ry + ang;
        root.position.copy(keep.rp).add(off).sub(off.clone().applyAxisAngle(Y, ang));   // 繞著模型中心轉，不是繞原點
        root.updateMatrixWorld(true);
        renderer.render(scene, cam);
        const px = i * (PW + GAP);
        x.drawImage(cv, px, 0);
        x.font = '700 ' + Math.round(LB * 0.5) + 'px system-ui,"Noto Sans TC",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.fillStyle = '#6b7080'; x.fillText(lb, px + PW / 2, PH + LB / 2);
      });
      root.rotation.y = keep.ry; root.position.copy(keep.rp); root.updateMatrixWorld(true);
      cam.position.copy(keep.pos); cam.quaternion.copy(keep.q); cam.aspect = keep.asp; cam.near = keep.near; cam.far = keep.far; cam.updateProjectionMatrix();
      renderer.setPixelRatio(pr0); renderer.setSize(v.x, v.y, false); ctl.update(); need = true;
      const W = out.width, H = out.height;
      return new Promise(res => out.toBlob(b => {
        if (!b) { res(null); return; }
        const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = (name || 'sekai-3d') + '.png'; document.body.appendChild(a); a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
        res({ w: W, h: H });
      }, 'image/png'));
    },
    move(el) { if (el && cv.parentNode !== el) { el.appendChild(cv); host = el; if (ro) { ro.disconnect(); ro.observe(el); } size(); } },
    host: () => host,
    dispose() { alive = false; cancelAnimationFrame(raf); if (ro) ro.disconnect(); ctl.dispose(); if (root) disposeTree(root); renderer.dispose(); cv.remove(); },
  };
}

/* ── 頁面邏輯（掛到 app 上）── */
export function c3Members() {
  const PART = { b: '服裝', h: '髮型', a: '頭飾' };
  return {
    /* 素材名 → 3D 對照（各角色不同時取該角色的） */
    c3Entry(asset, ch) {
      const m = (this.state.c3 || {}).map || {}, v = m[asset];
      if (!v) return null;
      return Array.isArray(v) ? v : (v[String(ch)] || v._ || null);
    },
    /* 這位角色能穿的全部部位，依 3D 種類分組：{b: [...], h: [...], a: [...]} */
    c3Options(ch) {
      const d = this.state.c3; if (!d) return { b: [], h: [], a: [] };
      if (this._c3OptCh === ch && this._c3Opt) return this._c3Opt;
      const out = { b: [], h: [], a: [] }, seen = new Set();
      const add = (r, key, cols, own) => {
        const ok = cols.filter(c => this.c3Entry(c[1], ch));
        if (!ok.length) return;
        const e = this.c3Entry(ok[0][1], ch), kind = e[0], id = r[0] + ':' + key;
        if (seen.has(id)) return; seen.add(id);
        out[kind].push({ id, cos: r[0], name: r[1], own, cols: ok, img: this.cosImg(ok[0][1]), t: r[6] || 0 });
      };
      for (const r of d.rows) {
        if (r[6] && r[6] * 1000 > Date.now()) continue;                  // 台服還沒上線的先不列
        if (r[7].includes(ch)) for (const k of ['body', 'head', 'hair']) if (r[8][k]) add(r, k, r[8][k], false);
        for (const e of r[10] || []) if (e[0] === ch) add(r, 'u' + e[1], e[2], true);
      }
      for (const k of ['b', 'h', 'a']) out[k].sort((x, y) => y.t - x.t || y.cos - x.cos);
      this._c3OptCh = ch; this._c3Opt = out;
      return out;
    },
    /* 目前選的組合 → 檢視器要的規格 */
    c3Spec(s) {
      const d = s.c3, ch = s.c3Char || 1; if (!d) return null;
      const opt = this.c3Options(ch), def = d.def[ch] || [String(ch).padStart(2, '0') + '/0001', String(ch).padStart(2, '0') + '/0001'];
      const sel = (k, id, col) => { const o = id && opt[k].find(x => x.id === id); if (!o) return null; const c = o.cols.find(x => x[0] === col) || o.cols[0]; return this.c3Entry(c[1], ch); };
      const b = sel('b', s.c3Body, s.c3BodyCol), h = sel('h', s.c3Hair, s.c3HairCol), a = sel('a', s.c3Acc, s.c3AccCol);
      return { bt: d.bt[ch] || 'ladies_m', body: b ? b[1] : def[1], bodyCol: b ? b[2] : '', face: h ? h[1] : def[0],
        accs: a ? [{ path: a[1], color: a[2], part: a[3] }] : [] };
    },
    /* 畫布：ref 每次重畫都會被叫，同一個元素就不動 */
    c3Mount(el) {
      if (!el) return;
      if (this._c3V) { this._c3V.move(el); return; }
      if (this._c3Mounting) return;
      this._c3Mounting = true;
      createViewer(el, st => this.setState({ c3Msg: st.text || '', c3Busy: !!st.busy, c3Err: !!st.err })).then(v => {
        this._c3Mounting = false;
        if (this.state.page !== 'cos3d') { v.dispose(); return; }
        this._c3V = v; v.setPose(this.state.c3Pose || 'down'); this._c3Last = ''; this.c3Apply();
      }).catch(e => { this._c3Mounting = false; this.setState({ c3Msg: '3D 檢視器開不起來（' + ((e && e.message) || '瀏覽器不支援 WebGL') + '）', c3Err: true }); });
    },
    /* 從服裝圖鑑按「3D 試穿」過來（c3Pend＝服裝編號）：選好那件、切到對應分頁 */
    c3Pending() {
      const s = this.state, id = s.c3Pend; if (!id || !s.c3) return;
      const ch = s.c3Char || 1, opt = this.c3Options(ch), patch = { c3Pend: 0 };
      for (const k of ['b', 'h', 'a']) {
        const o = opt[k].find(x => x.cos === id);
        if (o) { Object.assign(patch, { c3Tab: k, [{ b: 'c3Body', h: 'c3Hair', a: 'c3Acc' }[k]]: o.id }); break; }
      }
      this.setState(patch, () => this.c3Apply());
    },
    c3Dispose() { if (this._c3V) { this._c3V.dispose(); this._c3V = null; this._c3Last = ''; } },
    c3Apply() {
      const v = this._c3V, spec = this.c3Spec(this.state);
      if (!v || !spec) return;
      const k = JSON.stringify(spec); if (k === this._c3Last) return; this._c3Last = k;
      // 載失敗（斷線、逾時）後 _c3Last 還記著這一套，再點同一件被當成「沒變」直接跳過，只能先換別件再換回來：失敗就清掉，再點一次會重試
      v.show(spec).then(ok => { if (ok === false && this._c3Last === k) this._c3Last = ''; });
    },
    /* 存成圖片：檔名「角色-服裝-日期-倍率.png」，倍率與底色照「存成圖片」旁的兩個選單 */
    c3Shot(sheet) {
      const s = this.state, v = this._c3V; if (!v) return;
      const ch = s.c3Char || 1, opt = this.c3Options(ch), b = s.c3Body && opt.b.find(x => x.id === s.c3Body);
      const nm = this.charName(ch), who = nm && nm[0] !== '#' ? nm : (this.charShort(ch) || 'chara' + ch);
      const d = new Date(), ymd = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
      const sc = +s.c3Scale || 2;
      const file = [who, b ? b.name : '預設服裝', sheet ? '三視圖' : '', ymd].filter(Boolean).join('-').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 80) + '-' + sc + 'x';
      v[sheet ? 'sheet' : 'shot'](file, { scale: sc, bg: s.c3Bg === 'w' ? '#ffffff' : s.c3Bg === 'g' ? '#00b140' : '' }).then(r => this._toast(r ? '已存成 ' + r.w + '×' + r.h + ' PNG' : '模型還在載入，載完再存'));
    },
    c3Click(e) {
      const d = e.currentTarget.dataset, s = this.state, patch = {};
      if (d.ch) { const ch = +d.ch; Object.assign(patch, { c3Char: ch, c3Body: '', c3Hair: '', c3Acc: '', c3BodyCol: 0, c3HairCol: 0, c3AccCol: 0, c3N: 60 }); }
      else if (d.tab) Object.assign(patch, { c3Tab: d.tab, c3N: 60, c3Q: '' });
      else if (d.pick != null) {
        const k = { b: 'c3Body', h: 'c3Hair', a: 'c3Acc' }[s.c3Tab || 'b'];
        patch[k] = d.pick; patch[k + 'Col'] = 0;
      } else if (d.col != null) patch[{ b: 'c3BodyCol', h: 'c3HairCol', a: 'c3AccCol' }[s.c3Tab || 'b']] = +d.col;
      else if (d.act === 'reset') { this._c3V && this._c3V.reset(); return; }
      else if (d.act === 'sheet') { this.c3Shot(true); return; }
      else if (d.act === 'shot') { this.c3Shot(); return; }
      else if (d.act === 'more') patch.c3N = (s.c3N || 60) + 60;
      this.setState(patch, () => this.c3Apply());
    },
    c3Vals(s) {
      const ch = s.c3Char || 1, tab = s.c3Tab || 'b', d = s.c3;
      if (s.c3Pend && d && !this._c3PendT) this._c3PendT = setTimeout(() => { this._c3PendT = 0; this.c3Pending(); }, 0);   // 相關連結的 patch 在進頁之後才套
      const opt = this.c3Options(ch), list = opt[tab] || [];
      const cur = { b: s.c3Body, h: s.c3Hair, a: s.c3Acc }[tab] || '', curCol = { b: s.c3BodyCol, h: s.c3HairCol, a: s.c3AccCol }[tab] || 0;
      const q = (s.c3Q || '').trim().toLowerCase();
      const hit = q ? list.filter(o => o.name.toLowerCase().includes(q)) : list;
      const N = s.c3N || 60;
      const none = { id: '', name: tab === 'a' ? '不戴' : '預設', img: '', none: true };
      const pickRow = o => ({ id: o.id, name: o.name + (o.own ? '（專屬）' : ''), img: o.img, hasImg: !!o.img, none: !!o.none, on: o.id === cur,
        bd: o.id === cur ? 'var(--accent)' : 'var(--border)', bg: o.id === cur ? 'color-mix(in oklab,var(--accent) 12%,var(--card))' : 'var(--card)' });
      const rows = [pickRow(none)].concat(hit.slice(0, N).map(pickRow));
      const sel = cur && list.find(o => o.id === cur);
      const colors = sel && sel.cols.length > 1 ? sel.cols.map(c => ({ v: c[0], n: (d.colors[c[0]] || ('配色 ' + (c[0] + 1))).replace('原版顏色', '原色'),
        on: c[0] === curCol, bg: c[0] === curCol ? 'var(--accent-solid)' : 'var(--card-2)', fg: c[0] === curCol ? 'var(--on-accent)' : 'var(--text-2)' })) : [];
      const chosen = k => { const id = { b: s.c3Body, h: s.c3Hair, a: s.c3Acc }[k]; const o = id && opt[k].find(x => x.id === id); return o ? o.name : (k === 'a' ? '不戴' : '預設'); };
      return {
        c3Ready: !!d, c3Loading: !d, c3Ref: this._c3RefFn || (this._c3RefFn = el => this.c3Mount(el)),
        c3Chars: Array.from({ length: 26 }, (_, i) => i + 1).map(c => ({ v: c, n: this.charShort(c) || '#' + c, on: c === ch,
          bg: c === ch ? 'var(--accent-solid)' : 'var(--card)', fg: c === ch ? 'var(--on-accent)' : 'var(--text-2)', bd: c === ch ? 'var(--accent-solid)' : (this.CHARA_COLOR[c] || 'var(--border)') })),
        c3Tabs: [['b', '服裝'], ['h', '髮型'], ['a', '頭飾']].map(([v, n]) => ({ v, n: n + ' ' + opt[v].length, on: v === tab,
          bg: v === tab ? 'var(--accent-solid)' : 'var(--card-2)', fg: v === tab ? 'var(--on-accent)' : 'var(--text-2)' })),
        c3Rows: rows, c3More: hit.length > N, c3Colors: colors, c3HasColors: colors.length > 0,
        c3Now: '服裝：' + chosen('b') + '｜髮型：' + chosen('h') + '｜頭飾：' + chosen('a'),   // 寫明部位，「預設 · 預設 · 不戴」看不出哪個是哪個
        // 操作說明照輸入方式：觸控裝置沒有滾輪和右鍵
        c3Hint: (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) ? '單指拖曳旋轉，雙指縮放或平移。' : '拖曳旋轉，滾輪縮放，右鍵拖曳平移。',
        c3Empty: !list.length, c3Count: hit.length,
        c3Msg: s.c3Msg || '', c3HasMsg: !!s.c3Msg, c3MsgColor: s.c3Err ? 'var(--bad)' : 'var(--text-2)',
        c3Pose: s.c3Pose || 'down', c3PoseOpts: POSES.map(([v, n]) => ({ v, n })),
        onC3Pose: this._onC3Pose || (this._onC3Pose = e => { const p = e.target.value; this.setState({ c3Pose: p }); if (this._c3V) this._c3V.setPose(p); }),
        c3Q: s.c3Q || '',
        c3Scale: String(s.c3Scale || 2), c3Bg: s.c3Bg || '',
        c3ScaleOpts: [['1', '1x（畫面大小）'], ['2', '2x'], ['4', '4x']].map(([v, n]) => ({ v, n })),
        c3BgOpts: [['', '透明背景'], ['w', '白色背景'], ['g', '綠幕']].map(([v, n]) => ({ v, n })),
        onC3: this._onC3 || (this._onC3 = e => this.c3Click(e)),
        onC3Q: this._onC3Q || (this._onC3Q = e => this.setState({ c3Q: e.target.value, c3N: 60 })),
      };
    },
  };
}
