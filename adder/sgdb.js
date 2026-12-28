'use strict';
// SteamGridDB: game search, artwork lists, and image downloads.
//
// Important: the API key goes ONLY to the API host. The image CDN rejects requests that carry it
// (401 bad_auth_token), so images are downloaded without it.
const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const { norm } = require('./names');

const API = 'https://www.steamgriddb.com/api/v2';
const KEY_PAGE = 'https://www.steamgriddb.com/profile/preferences/api';
const IMAGE_HOSTS = new Set(['cdn2.steamgriddb.com', 'cdn.steamgriddb.com', 'cdn3.steamgriddb.com', 'store-images.s-microsoft.com']);   // the last one: apps from Microsoft's store (see service.js)
const IMG = 'image/png,image/jpeg';
const KINDS = {
  cover: { endpoint: 'grids', label: 'Cover', params: { dimensions: '600x900', mimes: IMG }, fallback: { dimensions: '660x930,342x482', mimes: IMG } },
  hero: { endpoint: 'heroes', label: 'Background', params: { mimes: IMG } },
  logo: { endpoint: 'logos', label: 'Logo', params: { mimes: 'image/png' } },
  wide: { endpoint: 'grids', label: 'Banner', params: { dimensions: '920x430,460x215', mimes: IMG } },
  icon: { endpoint: 'icons', label: 'Icon', params: { mimes: 'image/png,image/vnd.microsoft.icon' } },
};
const COMMON = { types: 'static', nsfw: 'false', humor: 'false' };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let userAgent = 'Lodestar';
const setUserAgent = (ua) => { userAgent = ua; };

/** kind: auth | network | ratelimit | server | http | format */
class SGDBError extends Error {
  constructor(message, kind = 'server', status = null) { super(message); this.kind = kind; this.status = status; }
}

const hostOf = (url) => { try { return new URL(url).hostname; } catch { return ''; } };
const year = (ts) => { const n = Number(ts); return ts && Number.isFinite(n) ? new Date(n * 1000).getUTCFullYear() : null; };

class SteamGridDB {
  /** fetchImpl lets tests stand in for the network. */
  constructor(apiKey, { fetchImpl, retryScale = 1 } = {}) {
    this.key = String(apiKey || '').trim();
    this.fetch = fetchImpl || ((...a) => fetch(...a));
    this.scale = retryScale;   // tests shrink the waits between retries
    this.cache = new Map();    // request -> Promise of its data (failures are forgotten)
  }

  get(p, params) {
    const qs = params ? '?' + new URLSearchParams(Object.entries(params).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))).toString() : '';
    const url = API + p + qs;
    let hit = this.cache.get(url);
    if (!hit) {
      hit = this.request(url);
      this.cache.set(url, hit);
      hit.catch(() => { if (this.cache.get(url) === hit) this.cache.delete(url); });
    }
    return hit;
  }

  async request(url) {
    let last = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      let r;
      try {
        r = await this.fetch(url, { headers: { 'User-Agent': userAgent, Authorization: `Bearer ${this.key}`, Accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
      } catch {
        last = new SGDBError("Couldn't reach SteamGridDB. Check your internet connection.", 'network');
        if (attempt < 2) { await sleep(500 * 2 ** attempt * this.scale); continue; }
        throw last;
      }
      const status = r.status;
      if (status === 401 || status === 403) throw new SGDBError("SteamGridDB didn't accept your API key.", 'auth', status);
      if (status === 404) return [];
      if (status === 429) {
        const wait = String(r.headers.get('retry-after') || '');
        const delay = /^\d+(\.\d+)?$/.test(wait) ? Number(wait) * 1000 : 1500 * 2 ** attempt;
        last = new SGDBError('SteamGridDB is busy right now. Try again in a minute.', 'ratelimit', status);
        await sleep(Math.min(delay, 12000) * this.scale);
        continue;
      }
      if (status >= 500) {
        last = new SGDBError(`SteamGridDB is having trouble right now (error ${status}). Try again in a bit.`, 'server', status);
        await sleep(600 * 2 ** attempt * this.scale);
        continue;
      }
      if (!r.ok) throw new SGDBError(`SteamGridDB returned error ${status}.`, 'http', status);
      let body;
      try { body = await r.json(); } catch { throw new SGDBError("SteamGridDB sent a reply I couldn't read.", 'server', status); }
      if (body && typeof body === 'object' && !Array.isArray(body) && body.success === false) {
        throw new SGDBError('SteamGridDB: ' + ((Array.isArray(body.errors) && body.errors.length ? body.errors : ['error']).map(String).join('; ')), 'http', status);
      }
      const data = body && typeof body === 'object' && !Array.isArray(body) ? body.data : null;
      return data ?? [];
    }
    throw last || new SGDBError("SteamGridDB didn't answer.", 'server');
  }

  /** Throws SGDBError (kind 'auth') for a bad key. */
  async validate() { await this.get('/search/autocomplete/' + encodeURIComponent('steam')); }

  async search(term) {
    term = String(term || '').split(/\s+/).filter(Boolean).join(' ');
    if (!norm(term).length) return [];
    const data = await this.get('/search/autocomplete/' + encodeURIComponent(term));
    const out = [];
    for (const r of Array.isArray(data) ? data : []) {
      if (r && typeof r === 'object' && r.id != null && r.name && Number.isFinite(Number(r.id))) {
        out.push({ id: Math.trunc(Number(r.id)), name: String(r.name).trim(), year: year(r.release_date), verified: !!r.verified });
      }
    }
    return out;
  }

  /** Artwork options for one kind, best first. Empty list = SteamGridDB has none. */
  async art(kind, gameId) {
    const spec = KINDS[kind];
    const p = `/${spec.endpoint}/game/${Math.trunc(Number(gameId))}`;
    let items = await this.get(p, { ...COMMON, ...spec.params });
    if ((!Array.isArray(items) || !items.length) && spec.fallback) items = await this.get(p, { ...COMMON, ...spec.fallback });
    const out = [];
    for (const it of Array.isArray(items) ? items : []) {
      if (!it || typeof it !== 'object' || !it.url || !IMAGE_HOSTS.has(hostOf(it.url))) continue;
      out.push({ id: it.id ?? null, url: it.url, thumb: it.thumb || it.url, width: it.width ?? null, height: it.height ?? null, mime: it.mime ?? null, style: it.style ?? null });
    }
    return out;
  }
}

/** File extension for image bytes Steam can display, else null. */
function sniffImage(buf) {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return '.png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg';
  if (buf.length >= 4 && buf[0] === 0 && buf[1] === 0 && buf[2] === 1 && buf[3] === 0) return '.ico';
  return null;
}

/** Downloads images once (deduplicated, a few at a time) into a local cache folder. */
class ImageCache {
  constructor(folder, { fetchImpl, parallel = 8, retryScale = 1 } = {}) {
    this.folder = folder;
    this.fetch = fetchImpl || ((...a) => fetch(...a));
    this.parallel = parallel;
    this.scale = retryScale;
    this.jobs = new Map();   // url -> Promise<path>
    this.active = 0;
    this.waiting = [];
  }

  /** Promise of the local file for an image URL. A failed download is tried again on the next call. */
  get(url) {
    let job = this.jobs.get(url);
    if (!job || job.failed) {
      job = this.slot(() => this.download(url));
      job.failed = false;
      job.catch(() => { job.failed = true; });
      this.jobs.set(url, job);
    }
    return job;
  }

  async slot(fn) {
    if (this.active >= this.parallel) await new Promise((r) => this.waiting.push(r));
    this.active++;
    try { return await fn(); } finally { this.active--; const next = this.waiting.shift(); if (next) next(); }
  }

  stem(url) { return crypto.createHash('sha1').update(url, 'utf8').digest('hex').slice(0, 24); }

  async download(url) {
    let u;
    try { u = new URL(url); } catch { u = null; }
    if (!u || u.protocol !== 'https:' || !IMAGE_HOSTS.has(u.hostname)) throw new SGDBError("That image isn't from a place I know, so I skipped it.", 'http');
    const stem = this.stem(url);
    for (const ext of ['.png', '.jpg', '.ico']) {
      const cached = path.join(this.folder, stem + ext);
      try { if ((await fsp.stat(cached)).size > 0) return cached; } catch { /* not cached */ }
    }
    let last = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      let r;
      try {
        r = await this.fetch(url, { headers: { 'User-Agent': userAgent }, signal: AbortSignal.timeout(90000) });   // deliberately NO Authorization header
      } catch {
        last = new SGDBError("Couldn't download the image (connection problem).", 'network');
        await sleep(500 * 2 ** attempt * this.scale);
        continue;
      }
      if (r.status === 200) {
        let data;
        try { data = Buffer.from(await r.arrayBuffer()); } catch {
          last = new SGDBError("Couldn't download the image (connection problem).", 'network');
          await sleep(500 * 2 ** attempt * this.scale);
          continue;
        }
        const ext = sniffImage(data);
        if (!ext) throw new SGDBError("The image is in a format Steam can't show.", 'format');
        await fsp.mkdir(this.folder, { recursive: true });
        const dest = path.join(this.folder, stem + ext);
        const tmp = `${dest}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.part`;
        await fsp.writeFile(tmp, data);
        await fsp.rename(tmp, dest);
        return dest;
      }
      if ([408, 425, 429, 500, 502, 503, 504].includes(r.status)) {
        last = new SGDBError(`The image server is busy (error ${r.status}).`, 'server', r.status);
        await sleep(800 * 2 ** attempt * this.scale);
        continue;
      }
      throw new SGDBError(`The image server refused the download (error ${r.status}).`, 'http', r.status);
    }
    throw last || new SGDBError("Couldn't download the image.", 'network');
  }

  /** Delete images older than maxAgeDays (and leftovers from interrupted downloads). */
  async prune(maxAgeDays = 10) {
    const cutoff = Date.now() - maxAgeDays * 864e5;
    let names = [];
    try { names = await fsp.readdir(this.folder); } catch { return; }
    for (const n of names) {
      const p = path.join(this.folder, n);
      try { const st = await fsp.stat(p); if (st.mtimeMs < cutoff || n.endsWith('.part')) await fsp.unlink(p); } catch { /* in use or gone */ }
    }
  }
}

module.exports = { SteamGridDB, ImageCache, SGDBError, sniffImage, KINDS, KEY_PAGE, IMAGE_HOSTS, setUserAgent, API };
