// Run after npm run build. No live relays, state files or accounts.
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import assert from 'node:assert/strict';

const server = createServer(c => c.resume());
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const dir = fs.mkdtempSync(join(tmpdir(), 'wot-refresh-'));
fs.mkdirSync(dir + '/wot');
const roots = ['a'.repeat(64)];
const hops = Object.fromEntries(['a','b','c','d'].map((k,n) => [k.repeat(64),Math.min(n,2)]));
const fixture = { roots,hops,maxHops:2,builtAt:Math.floor(Date.now()/1000) };
fs.writeFileSync(dir + '/wot-graph.json', JSON.stringify(fixture));
const config = { followRelays:[`ws://127.0.0.1:${server.address().port}`],referenceAccounts:roots,manualAllow:[],blocked:[],maxHops:2 };
function write() {
  fs.writeFileSync(dir + '/new', JSON.stringify(config));
  fs.renameSync(dir + '/new', dir + '/config.json');
}
write();
const proc = spawn(process.execPath, ['dist/index.js'], {env:{PATH:process.env.PATH,WOT_STATE_DIR:dir},stdio:['ignore','pipe','inherit']});
const exit = once(proc, 'exit');
const timer = setTimeout(() => proc.kill(), 38000);
try {
  const counts = [];
  for await (const line of createInterface({input:proc.stdout})) {
    const row = JSON.parse(line);
    if (row.msg !== 'tier files written') continue;
    counts.push([row.tier1,row.tier2]);
    if (counts.length === 1) { config.blocked = ['b'.repeat(64)]; write(); }
    if (counts.length === 2) { config.referenceAccounts = ['e'.repeat(64)]; write(); }
    if (counts.length === 4) proc.kill();
  }
  assert.equal((await exit)[0], 0);
  assert.deepEqual(counts, [[2,2],[1,2],[0,0],[1,0]]);
  assert.deepEqual(JSON.parse(fs.readFileSync(dir + '/wot-graph.json')).roots,config.referenceAccounts);
  console.log('PASS worker reload, delayed old generation dropped, new graph published');
} finally {
  proc.kill();clearTimeout(timer);server.close();fs.rmSync(dir,{recursive:true,force:true});
}
