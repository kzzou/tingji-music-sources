"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.aggregateRuntime = void 0;
// This is emitted as source text; it must not depend on Metro's function.toString().
exports.aggregateRuntime = String.raw `(function(host, realGlobal, definitions, options) {
  'use strict';
  const platforms = ['kw', 'kg', 'tx', 'wy', 'mg'];
  const qualities = ['128k', '320k', 'flac', 'flac24bit'];
  const providers = [];
  const sharedGets = new Map();
  const now = () => Date.now();
  const deliveries = new Map();
  const recent = key => (deliveries.get(key) || []).filter(entry => now() - entry.at < 90000);
  const lastDelivery = (history, field, value) => {
    for (let i = history.length - 1; i >= 0; i--) if (history[i][field] === value) return i + 1;
    return 0;
  };
  const hostname = url => {
    // The mobile script engine does not always provide URL. Drop userinfo, port and signing parameters.
    const authority = /^https?:\/\/([^/?#\\]+)/i.exec(url);
    if (!authority) return '';
    return authority[1].slice(authority[1].lastIndexOf('@') + 1).replace(/:\d+$/, '').replace(/\.$/, '').toLowerCase();
  };
  const deliver = (key, choice) => {
    if (key) {
      const history = recent(key).slice(-7);
      history.push({ at:now(), host:choice.host, group:choice.group });
      deliveries.delete(key);
      deliveries.set(key, history);
      if (deliveries.size > 64) deliveries.delete(deliveries.keys().next().value);
    }
    return choice.url;
  };
  const safeError = value => String(value && value.message || value || 'failed').replace(/https?:\/\/[^\s"'<>]+/g, '[URL]').slice(0, 180);
  const normalize = (input, mode) => {
    const copy = JSON.parse(JSON.stringify(input));
    const music = copy.info && copy.info.musicInfo;
    if (!music || !music.meta || mode === 'modern') return copy;
    const meta = music.meta;
    const fields = {songmid:'songId', songId:'id', hash:'hash', albumName:'albumName', albumId:'albumId', img:'picUrl', types:'qualitys', _types:'_qualitys', strMediaMid:'strMediaMid', albumMid:'albumMid', copyrightId:'copyrightId', lrcUrl:'lrcUrl', mrcUrl:'mrcUrl', trcUrl:'trcUrl'};
    for (const key of Object.keys(fields)) {
      if (music[key] == null && Object.prototype.hasOwnProperty.call(meta, fields[key])) music[key] = meta[fields[key]];
    }
    if (mode === 'legacy') {
      delete music.id;
      delete music.meta;
    }
    return copy;
  };
  const finishContext = context => {
    if (!context.active) return;
    context.active = false;
    for (const cancel of Array.from(context.pending)) { try { cancel(); } catch (_) {} }
    for (const timer of context.timers) realGlobal.clearTimeout(timer);
    context.pending.clear();
    context.timers.clear();
  };
  const newContext = () => ({active:true, pending:new Set(), timers:new Set()});
  const sharedRequest = (url, requestOptions, callback) => {
    const method = String(requestOptions.method || 'GET').toUpperCase();
    let key = null;
    if ((method === 'GET' || method === 'HEAD') && !requestOptions.body && !requestOptions.form && !requestOptions.formData) {
      const headers = Object.keys(requestOptions.headers || {}).sort().map(k => [k.toLowerCase(), requestOptions.headers[k]]);
      key = JSON.stringify([url, method, headers, requestOptions.binary === true, requestOptions.timeout]);
    }
    let item = key && sharedGets.get(key);
    if (!item) {
      item = {callbacks:new Set(), done:false, cancel:null};
      if (key) sharedGets.set(key, item);
      item.callbacks.add(callback);
      const complete = (...args) => {
        item.done = true;
        if (key && sharedGets.get(key) === item) sharedGets.delete(key);
        const callbacks = Array.from(item.callbacks);
        item.callbacks.clear();
        for (const fn of callbacks) { try { fn(...args); } catch (_) {} }
      };
      try { item.cancel = host.request(url, requestOptions, complete); }
      catch (error) { complete(error, null, null); }
    } else item.callbacks.add(callback);
    return () => {
      item.callbacks.delete(callback);
      if (!item.done && item.callbacks.size === 0) {
        if (key && sharedGets.get(key) === item) sharedGets.delete(key);
        if (typeof item.cancel === 'function') item.cancel();
      }
    };
  };
  const register = definition => {
    const provider = {definition, handler:null, api:null, capabilities:null, busy:false, health:{}, context:null, boot:newContext()};
    let resolveReady;
    provider.ready = new Promise(resolve => { resolveReady = resolve; });
    let initialized = false;
    const bootTimer = realGlobal.setTimeout(() => {
      if (initialized) return;
      initialized = true;
      finishContext(provider.boot);
      resolveReady();
    }, options.initTimeoutMs);
    const wrappedTimer = (callback, delay, ...args) => {
      const context = provider.context || provider.boot;
      if (!context.active) return -1;
      const timer = realGlobal.setTimeout(() => {
        context.timers.delete(timer);
        if (context.active) callback(...args);
      }, Math.max(0, Number(delay) || 0));
      context.timers.add(timer);
      return timer;
    };
    const wrappedClear = timer => {
      provider.boot.timers.delete(timer);
      if (provider.context) provider.context.timers.delete(timer);
      realGlobal.clearTimeout(timer);
    };
    const localLx = Object.assign({}, host, {
      currentScriptInfo:Object.assign({}, definition.metadata, {rawScript:definition.rawCode}),
      on(event, handler) {
        if (event === host.EVENT_NAMES.request && typeof handler === 'function') provider.handler = handler;
        return Promise.resolve();
      },
      send(event, data) {
        if (event === host.EVENT_NAMES.inited && !initialized) {
          initialized = true;
          realGlobal.clearTimeout(bootTimer);
          if (data && data.status === false) {
            finishContext(provider.boot);
            resolveReady();
            return Promise.resolve();
          }
          const capabilities = {};
          for (const platform of platforms) {
            const entry = data && data.sources && data.sources[platform];
            if (!entry || entry.type !== 'music' || !Array.isArray(entry.actions) || !entry.actions.includes('musicUrl') || !Array.isArray(entry.qualitys)) continue;
            const supported = qualities.filter(q => entry.qualitys.includes(q) && definition.verifiedCapabilities && Array.isArray(definition.verifiedCapabilities[platform]) && definition.verifiedCapabilities[platform].includes(q));
            if (supported.length) capabilities[platform] = {type:'music', actions:['musicUrl'], qualitys:supported};
          }
          provider.capabilities = capabilities;
          resolveReady();
        }
        // Child updates remain represented by provenance; only the aggregate sends native init.
        return Promise.resolve();
      },
      request(url, requestOptions, callback) {
        const context = provider.context || provider.boot;
        if (!context.active) { callback(new Error('request expired'), null, null); return () => {}; }
        let cancel;
        let abort;
        let completed = false;
        const done = (error, response, body) => {
          completed = true;
          if (abort) context.pending.delete(abort);
          if (context.active) callback(error, response, body);
        };
        cancel = sharedRequest(url, requestOptions || {}, done);
        abort = () => {
          if (!completed) { completed = true; cancel(); callback(new Error('request canceled'), null, null); }
          context.pending.delete(abort);
        };
        if (!completed) context.pending.add(abort);
        return abort;
      },
    });
    provider.api = localLx;
    const scope = Object.create(realGlobal);
    Object.defineProperties(scope, {
      lx:{value:localLx}, globalThis:{value:scope}, window:{value:scope}, self:{value:scope},
      setTimeout:{value:wrappedTimer}, clearTimeout:{value:wrappedClear},
    });
    try { definition.factory.call(scope, scope, localLx, scope, scope, wrappedTimer, wrappedClear); }
    catch (error) {
      initialized = true;
      realGlobal.clearTimeout(bootTimer);
      finishContext(provider.boot);
      provider.capabilities = null;
      resolveReady();
    }
    return provider;
  };
  for (const definition of definitions) providers.push(register(definition));
  // Match the mobile guard's conservative bitrate floor. A partial response's
  // Content-Length is only a segment, and playlists have no song-sized body.
  const undersized = (status, headers, interval) => {
    const parts = String(interval || '').split(':');
    if (parts.length > 3 || parts.some((s, i) => !/^\d+$/.test(s) || (i && Number(s) >= 60))) return false;
    const seconds = parts.reduce((sum, s) => sum * 60 + Number(s), 0);
    if (!Number.isSafeInteger(seconds) || seconds < 90) return false;
    if (headers['transfer-encoding'] || !/^(identity)?$/i.test(headers['content-encoding'] || '')) return false;
    const length = headers['content-length'], range = headers['content-range'];
    if (length != null && !/^\d+$/.test(length)) return false;
    let total;
    if (status === 200 && range == null) total = Number(length);
    if (status === 206) {
      const span = /^bytes (\d+)-(\d+)\/(\d+)$/i.exec(range || '');
      if (!span) return false;
      const first = Number(span[1]), last = Number(span[2]);
      total = Number(span[3]);
      if (first > last || last >= total || (length != null && Number(length) !== last - first + 1)) return false;
    }
    return Number.isSafeInteger(total) && total > 0 && total < Math.max(160 * 1024, Math.floor(seconds * 8192 * 0.55));
  };
  const verify = (url, timeout, interval) => new Promise((resolve, reject) => {
    if (typeof url !== 'string' || url.length > 2048 || !/^https?:\/\/[^\s]+$/i.test(url)) return reject(new Error('invalid media URL'));
    let settled = false;
    let cancel;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      realGlobal.clearTimeout(timer);
      if (error) reject(error); else resolve(value);
    };
    const timer = realGlobal.setTimeout(() => {
      if (typeof cancel === 'function') cancel();
      finish(null, 'unknown');
    }, timeout);
    try {
      cancel = host.request(url, {method:'HEAD', timeout}, (error, response) => {
        if (error || !response) return finish(null, 'unknown');
        const status = response.statusCode;
        if (status === 403 || status === 405 || status === 501) return finish(null, 'unknown');
        if (status < 200 || status >= 300) return finish(new Error('media HTTP ' + status));
        const raw = response.headers || {}, headers = Object.create(null);
        for (const key of Object.keys(raw)) headers[key.toLowerCase()] = String(raw[key]).trim();
        const type = (headers['content-type'] || '').toLowerCase();
        const dash = /\.mpd(?:$|[?#])/i.test(url) || /dash\+xml/.test(type);
        const playlist = dash || /\.m3u8(?:$|[?#])/i.test(url) || /mpegurl/.test(type);
        if (/json|text\/html|javascript|^image\//.test(type) || (!dash && /^(application|text)\/xml/.test(type))) return finish(new Error('non-audio response'));
        if (!playlist && undersized(status, headers, interval)) return finish(new Error('incomplete audio'));
        finish(null, /audio\/|video\/mp4|octet-stream|mpegurl|application\/ogg|dash\+xml/.test(type) ? 'valid' : 'unknown');
      });
    } catch (_) { finish(null, 'unknown'); }
  });
  const attempt = (provider, input, timeout) => {
    const context = newContext();
    provider.context = context;
    provider.busy = true;
    let release;
    provider.running = new Promise(resolve => { release = resolve; });
    const work = Promise.resolve().then(() => provider.handler.call(provider.api, normalize(input, provider.definition.mode)));
    work.then(() => { provider.busy = false; }, () => { provider.busy = false; });
    let timer;
    const limited = new Promise((resolve, reject) => {
      timer = realGlobal.setTimeout(() => reject(new Error('source timeout')), timeout);
      work.then(resolve, reject);
    });
    return limited.finally(() => {
      realGlobal.clearTimeout(timer);
      finishContext(context);
      provider.running = null;
      release();
      if (provider.busy) {
        // A stalled promise may never settle. Never give an expired handler
        // access to a new song's callbacks; replace its entire scope instead.
        realGlobal.setTimeout(() => {
          if (!provider.busy || provider.context !== context) return;
          const index = providers.indexOf(provider);
          if (index < 0) return;
          finishContext(provider.boot);
          const fresh = register(provider.definition);
          fresh.health = provider.health;
          providers[index] = fresh;
        }, options.cooldownMs);
      }
    });
  };
  const route = async (input, deadline) => {
    if (input.action !== 'musicUrl') throw new Error('unsupported action');
    const platform = input.source;
    const quality = input.info && input.info.type;
    const music = input.info && input.info.musicInfo;
    const song = String(music && (music.meta && music.meta.songId || music.songmid || music.id) || 'unknown');
    const key = song !== 'unknown' && song.length <= 512 ? JSON.stringify([platform, song, quality]) : null;
    const candidates = providers.filter(p => p.handler && p.capabilities && p.capabilities[platform] && p.capabilities[platform].qualitys.includes(quality));
    const priority = provider => {
      const ranks = provider.definition.platformPriorities;
      return ranks && typeof ranks[platform] === 'number' ? ranks[platform] : provider.definition.priority;
    };
    candidates.sort((a, b) => priority(a) - priority(b));
    const fallbacks = [];
    const errors = [];
    const groups = new Set();
    const failedHosts = new Set();
    for (;;) {
      const remaining = deadline - now();
      if (remaining < 100) break;
      // A timed-out handler which has not settled still owns its API context.
      const eligible = candidates.filter(p => !groups.has(p.definition.group) && (!p.busy || p.running));
      const available = eligible.filter(p => !p.busy && !p.running);
      const history = recent(key);
      available.sort((a, b) => {
        const cooling = p => p.health[platform] && p.health[platform].until > now() ? 1 : 0;
        const repeatedHost = p => {
          const host = p.definition.platformHosts && p.definition.platformHosts[platform];
          return host && (failedHosts.has(host) || lastDelivery(history, 'host', host)) ? 1 : 0;
        };
        return cooling(a) - cooling(b) || lastDelivery(history, 'group', a.definition.group) - lastDelivery(history, 'group', b.definition.group)
          || repeatedHost(a) - repeatedHost(b) || priority(a) - priority(b);
      });
      const provider = available[0];
      if (!provider) {
        const running = eligible.filter(p => p.running).map(p => p.running);
        if (!running.length) break;
        let timer;
        await Promise.race([...running, new Promise(resolve => { timer = realGlobal.setTimeout(resolve, remaining); })]);
        realGlobal.clearTimeout(timer);
        continue;
      }
      // Reserve a fair share of the deadline for up to three other groups.
      const groupCount = new Set(available.map(p => p.definition.group)).size;
      const slice = Math.floor(remaining / Math.min(4, groupCount));
      const attemptDeadline = now() + slice;
      groups.add(provider.definition.group);
      const health = provider.health[platform] || (provider.health[platform] = {songs:new Set(), until:0});
      let resolvedHost;
      try {
        const url = await attempt(provider, input, Math.min(options.timeoutMs, slice));
        resolvedHost = typeof url === 'string' ? hostname(url) : '';
        const verdict = await verify(url, Math.max(1, Math.min(1800, attemptDeadline - now())), music && music.interval);
        const choice = { url, host:resolvedHost, group:provider.definition.group, valid:verdict === 'valid' };
        if (choice.valid) {
          health.songs.clear();
          health.until = 0;
          // Another simultaneous request may have delivered this hostname while HEAD was in flight.
          if (!lastDelivery(recent(key), 'host', choice.host)) return deliver(key, choice);
        }
        fallbacks.push(choice);
      } catch (error) {
        if (resolvedHost) failedHosts.add(resolvedHost);
        health.songs.add(song);
        if (health.songs.size >= 2) { health.until = now() + options.cooldownMs; health.songs.clear(); }
        errors.push(provider.definition.metadata.name + ': ' + safeError(error));
      }
    }
    if (fallbacks.length) {
      const history = recent(key);
      fallbacks.sort((a, b) => lastDelivery(history, 'host', a.host) - lastDelivery(history, 'host', b.host)
        || Number(b.valid) - Number(a.valid) || lastDelivery(history, 'group', a.group) - lastDelivery(history, 'group', b.group));
      return deliver(key, fallbacks[0]);
    }
    throw new Error(errors.length ? errors.join('\n').slice(0, 900) : 'no available source for platform/quality');
  };
  const waiters = [];
  let activeRoutes = 0;
  host.on(host.EVENT_NAMES.request, async input => {
    const deadline = now() + options.totalTimeoutMs;
    if (activeRoutes < 2) activeRoutes++;
    else await new Promise(resolve => waiters.push(resolve));
    try { return await route(input, deadline); }
    finally {
      if (waiters.length) waiters.shift()();
      else activeRoutes--;
    }
  });
  Promise.all(providers.map(p => p.ready)).then(() => {
    const sources = {};
    for (const platform of platforms) {
      const supported = qualities.filter(q => providers.some(p => p.handler && p.capabilities && p.capabilities[platform] && p.capabilities[platform].qualitys.includes(q)));
      if (supported.length) sources[platform] = {type:'music', actions:['musicUrl'], qualitys:supported};
    }
    return host.send(host.EVENT_NAMES.inited, {sources});
  }).catch(() => {});
})(globalThis.lx, globalThis, __TINGJI_DEFINITIONS__, __TINGJI_OPTIONS__);`;
