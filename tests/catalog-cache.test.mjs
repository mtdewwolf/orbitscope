import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { gzipSync, gunzipSync } from 'node:zlib'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { catalogStore, verifyUpdate } from '../scripts/catalog-cache.ts'
import { remoteTrack, telemetryUrl } from '../src/universe/flight.ts'

const satellite = JSON.parse(gunzipSync(readFileSync('public/catalog.gz'))).find(x => x.NORAD_CAT_ID === 25544)
const csv = [Object.keys(satellite).join(','), Object.values(satellite).join(',')].join('\n')
const active = 'catalog.gz'
const debris = 'debris.gz'
function fixture(t) {
  const base = mkdtempSync(join(tmpdir(), 'orbitscope-'))
  t.after(()=>rmSync(base,{recursive:true,force:true}))
  const dir = join(base,'cache')
  writeFileSync(join(base,active),gzipSync(JSON.stringify([satellite])))
  const fresh = gzipSync('[]')
  fresh.writeUInt32LE(Math.floor(Date.now()/1000),4)
  writeFileSync(join(base,debris),fresh)
  t.mock.method(console,'warn',()=>{})
  return {dir, store:()=>catalogStore(dir,base)}
}

test('HTTP error stops both feeds across restarts until successful manual recovery',async t=>{
  const {dir,store}=fixture(t)
  let code=403
  const fetch=t.mock.method(globalThis,'fetch',async()=>new Response(code===200?csv:'<h1>Access paused</h1>',{status:code}))
  const server=store()
  assert.equal((await server.get(active)).state,'paused')
  assert.match(readFileSync(join(dir,'refresh-paused'),'utf8'),/403.*Access paused/)
  assert.equal((await store().get(debris)).state,'paused')
  assert.equal((await store().get(active)).state,'paused')
  assert.equal(fetch.mock.callCount(),1)
  await assert.rejects(server.resume(),/403/)
  assert.ok(existsSync(join(dir,'refresh-paused')))
  code=200
  await store().resume()
  assert.equal((await server.get(active)).state,'enabled')
  assert.equal(fetch.mock.callCount(),3)
  assert.ok(existsSync(join(dir,'last-pause')))
  await assert.rejects(store().resume(),/already enabled/)
})

test('parallel servers share the refresh lock and retry interval, including after a timeout',async t=>{
  const {dir,store}=fixture(t)
  const fetch=t.mock.method(globalThis,'fetch',async()=>{throw Error('timeout')})
  const a=store(), b=store()
  for (const item of await Promise.all([a.get(active),a.get(active),b.get(active)])) {
    assert.equal(item.state,'stale')
    assert.equal(JSON.parse(gunzipSync(item.data))[0].NORAD_CAT_ID,25544)
  }
  assert.equal((await store().get(active)).state,'stale')
  assert.equal(fetch.mock.callCount(),1)
  assert.ok(!existsSync(join(dir,'refresh-paused')))
})
test('catalog checks reject truncated, duplicate, older and unclassified updates',()=>{
  const other={...satellite,NORAD_CAT_ID:123}
  assert.throws(()=>verifyUpdate(active,[satellite],[satellite,other]),/incomplete/)
  assert.throws(()=>verifyUpdate(active,[satellite,satellite],[satellite]),/duplicate/)
  assert.throws(()=>verifyUpdate(active,[{...satellite,EPOCH:'2001-01-01'}],[satellite]),/older/)
  assert.throws(()=>verifyUpdate(debris,[satellite],[satellite]),/Missing/)
})

test('mission feed validates URLs and rejects regressing vehicle and booster samples',()=>{
  assert.equal(telemetryUrl('https://feed.example/{id}', 'abc/1'),'https://feed.example/abc%2F1')
  for(const url of ['http://feed.example/', 'https://user:pass@feed.example/', 'javascript:void(0)'])
    assert.throws(()=>telemetryUrl(url,'id'))
  const a={lat:5,lon:3,km:0,seconds:0},b={...a,seconds:15},c={...a,seconds:23}
  const flight=remoteTrack([a,b,c],'id')
  assert.equal(flight.model,false)
  assert.throws(()=>remoteTrack([a,b],'id',flight),/Older/)
  const separated=remoteTrack([a,b,c,{...b,booster:true}],'id',flight)
  assert.throws(()=>remoteTrack([a,b,c],'id',separated),/Older/)
})
