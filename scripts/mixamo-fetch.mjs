// Download Mixamo clips (FBX Binary, Without Skin, 30 fps) into assets-source/mixamo/.
// Usage: MIXAMO_TOKEN_FILE=<file with the access_token> node scripts/mixamo-fetch.mjs [name ...]
// The token is localStorage.access_token on mixamo.com while logged in (it expires after ~1 day).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

// name -> Mixamo search query (first Motion hit wins); inPlace ticks "In Place" when the clip has it.
const CLIPS = {
  give: { q: 'Taking Item' }, // Mixamo has no "Giving": the hero takes the keys
  defeated: { q: 'Defeated' },
  sit_cough: { q: 'Sitting Disapproval' },
  sad: { q: 'Sad Idle' },
  carry_walk: { q: 'Carrying', inPlace: true },
  dig: { q: 'Digging' },
  cuffed_walk: { q: 'Sad Walk', inPlace: true }, // no handcuff clip: hands go behind by IK
  argue: { q: 'Arguing' },
  point: { q: 'Pointing' },
  pistol_idle: { q: 'Pistol Idle' },
  pistol_walk: { q: 'Pistol Walk', inPlace: true },
  shoot: { q: 'Shooting' },
  stab: { q: 'Stabbing' },
  crouch_walk: { q: 'Crouch Walk', inPlace: true },
};

const OUT = 'assets-source/mixamo';
const token = readFileSync(process.env.MIXAMO_TOKEN_FILE, 'utf8').trim();
const H = { Authorization: `Bearer ${token}`, 'X-Api-Key': 'mixamo2', 'Content-Type': 'application/json', Accept: 'application/json' };
const api = async (path, init = {}) => {
  const r = await fetch(`https://www.mixamo.com/api/v1${path}`, { ...init, headers: H });
  if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
  return r.json();
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const charId = (await api('/characters/primary')).primary_character_id;
const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(CLIPS);
for (const name of names) {
  const file = `${OUT}/${name}.fbx`;
  if (existsSync(file)) { console.log(`[mixamo] ${name}: exists, skipped`); continue; }
  const { q, inPlace } = CLIPS[name];
  const hits = (await api(`/products?page=1&limit=10&type=Motion&query=${encodeURIComponent(q)}`)).results;
  const hit = hits.find((h) => h.name.toLowerCase() === q.toLowerCase()) ?? hits[0];
  if (!hit) { console.log(`[mixamo] ${name}: no match for "${q}"`); continue; }
  const prod = await api(`/products/${hit.id}?similar=0&character_id=${charId}`);
  const gms = prod.details.gms_hash;
  // Mixamo wants the params as "value,value"; In Place is the "inplace" flag on gms_hash.
  const params = gms.params.map((p) => p[1]).join(',');
  const body = {
    character_id: charId, product_name: prod.name, type: 'Motion',
    preferences: { format: 'fbx7_2019', skin: 'false', fps: '30', reducekf: '0' },
    gms_hash: [{ ...gms, params, inplace: inPlace ? true : gms.inplace }],
  };
  await api('/animations/export', { method: 'POST', body: JSON.stringify(body) });
  let res;
  for (let i = 0; i < 60; i++) {
    await sleep(2000);
    res = await api(`/characters/${charId}/monitor`);
    if (res.status !== 'processing') break;
  }
  if (res.status !== 'completed') { console.log(`[mixamo] ${name}: export ${res.status}`, res.message ?? ''); continue; }
  const fbx = Buffer.from(await (await fetch(res.job_result)).arrayBuffer());
  writeFileSync(file, fbx);
  console.log(`[mixamo] ${name}: "${prod.name}" -> ${file} (${(fbx.length / 1024).toFixed(0)} KB)`);
}
