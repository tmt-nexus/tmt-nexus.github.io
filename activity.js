"use strict";
// Viewer activity lives in first-party storage. Never send a creator another
// channel's records, and never accept identifiers inferred from an iframe URL.
const viewerLibrary = (() => {
  const prefix = "mytube:library:1:";
  const valid = /^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_.-]{1,100}$/i;
  const manifestCache = new Map();
  const sender = window.opener;
  let host, hosted, connected, queue = Promise.resolve();

  function warn(message) {
    const notice = document.querySelector("#libraryStatus");
    if (notice) { notice.hidden = false; notice.textContent = message }
  }

  async function manifest(slug) {
    if (typeof slug!=="string" || !valid.test(slug) || /\/\.{1,2}$/.test(slug)) throw Error("Invalid repository");
    const key = slug.toLowerCase();
    if (manifestCache.has(key)) return manifestCache.get(key);
    const response = await fetch(`https://raw.githubusercontent.com/${slug}/HEAD/mytube.json`,
      {credentials:"omit",signal:AbortSignal.timeout(12000)});
    if (!response.ok || Number(response.headers.get("Content-Length"))>65536) throw Error("Profile unavailable");
    const profile = await response.json();
    const site = new URL(profile.site);
    if (profile.platform!=="MyTube" || profile.version!==1 ||
        (profile.owner+"/"+profile.repo).toLowerCase()!==key ||
        typeof profile.title!=="string" || profile.title.length>70 ||
        site.protocol!=="https:" || site.origin===location.origin || site.username || site.password ||
        site.search || site.hash) throw Error("Invalid channel");
    const channel = {slug:profile.owner+"/"+profile.repo, title:profile.title, site:site.href,listed:profile.listed===true};
    manifestCache.set(key,channel);
    return channel;
  }

  function read(key) {
    try { return JSON.parse(localStorage.getItem(prefix+key)) }
    catch { return null }
  }

  function store(key,value) {
    try { localStorage.setItem(prefix+key,JSON.stringify(value)); return true }
    catch { warn("Your browser could not save activity. Check storage permissions or available space."); return false }
  }

  function channels() {
    try {
      return Object.keys(localStorage).filter(k=>k.startsWith(prefix) && valid.test(k.slice(prefix.length)))
        .map(k=>read(k.slice(prefix.length))).filter(c=>Array.isArray(c?.rows));
    } catch { warn("Storage is unavailable on this browser."); return [] }
  }

  function thumbnail(url,slug) {
    try {
      const photo = new URL(url);
      if (photo.protocol==="https:" && !photo.username && !photo.password &&
          ["github.com","raw.githubusercontent.com"].includes(photo.hostname) &&
          photo.pathname.toLowerCase().startsWith("/"+slug.toLowerCase()+"/")) return photo.href;
    } catch {}
    return "";
  }

  const videoKey = row=>row.type+":"+row.id;
  function timestamp(value) {
    return Number.isSafeInteger(value) && value>0 && value<=Date.now()+60000 ? value : 0;
  }
  const seconds = n=>Number.isFinite(n) && n>=0 ? n : 0;

  function merge(channel,data) {
    const slug = channel.slug.toLowerCase();
    const prev = read(slug);
    const cleared = Math.max(read("cleared") || 0,prev?.cleared || 0,timestamp(data.cleared));
    const rows = new Map((prev?.rows || []).map(r=>[videoKey(r),r]));
    for (const row of data.rows) {
      if (!["video","short"].includes(row?.type) || typeof row.id!=="string" ||
          !row.id || row.id.length>250 || typeof row.title!=="string") continue;
      const key = videoKey(row);
      const old = rows.get(key) || {};
      const like = timestamp(Math.abs(row.liked)) * Math.sign(row.liked || 0);
      if (channel.listed && like) {
        if (data.sharedLikes) videoLikes.accept(slug,row,like,row.proof);
        // Older players send live button changes through the existing library bridge.
        else if (!data.full && Math.abs(like)>Math.abs(old.liked||0) && Math.abs(like)>Date.now()-60000) {
          videoLikes.vote(slug,row,like);
        }
      }
      const watched = timestamp(row.watched);
      const latest = watched>=(old.watched || 0) ? row : old;
      rows.set(key,{
        type:row.type,id:row.id,title:row.title.slice(0,300),
        thumbnail:thumbnail(row.thumbnail,slug),
        duration:seconds(latest.duration),time:seconds(latest.time),
        watched:Math.max(old.watched || 0,watched),
        liked:Math.abs(like)>Math.abs(old.liked || 0) ? like : old.liked || 0
      });
    }
    for (const [key,row] of rows) {
      if (row.watched<=cleared) { row.watched=0; row.time=0 }
      if (!row.liked && !row.watched) rows.delete(key);
    }
    const record = {...channel,cleared,rows:[...rows.values()]};
    if (store(slug,record)) window.dispatchEvent(new Event("librarychange"));
    return record;
  }

  function restore() {
    if (!connected || connected.source.closed) return;
    const {channel,source,origin} = connected;
    const group = read(channel.slug.toLowerCase());
    if (!group) return;
    source.postMessage({kind:"mytube:restore",slug:connected.slug,cleared:group.cleared,
      rows:group.rows.map(({id,type,liked,watched,time,duration})=>({id,type,liked,watched,time,duration,
        proof:liked>0 ? videoLikes.proof(channel.slug,{id,type}) : null}))},origin);
  }

  function clearHistory() {
    const cleared = Date.now();
    if (!store("cleared",cleared)) return;
    for (const group of channels()) {
      group.cleared = cleared;
      group.rows = group.rows.filter(row=>row.liked).map(row=>({...row,watched:0,time:0}));
      store(group.slug.toLowerCase(),group);
    }
    restore();
  }

  function unlike(slug,item) {
    const key = slug.toLowerCase();
    const group = read(key);
    const row = group?.rows.find(r=>videoKey(r)===videoKey(item));
    if (!row) return;
    row.liked = -Date.now();
    if (group.listed || videoLikes.proof(slug,row)) videoLikes.vote(slug,row,row.liked);
    store(key,group);
    restore();
  }

  function receive(event) {
    const {source,origin,data} = event;
    if (!source || !data || origin==="null" || typeof data.kind!=="string") return;
    if (typeof data.slug!=="string") return;
    const inFrame = !!host && source===host.contentWindow;
    if (!inFrame && source!==sender) return;
    if (inFrame && (origin!==new URL(hosted.site).origin ||
        data.slug.toLowerCase()!==hosted.slug.toLowerCase())) return;
    if (data.kind==="mytube:ready" && inFrame) {
      source.postMessage({kind:"mytube:connect"},origin);
      return;
    }
    if (data.kind==="mytube:open" && inFrame && ["directory","liked","history"].includes(data.view)) {
      queue.then(()=>location.assign(data.view==="directory" ? "/" : "/library/?view="+data.view));
      return;
    }
    if (data.kind!=="mytube:activity" || !Array.isArray(data.rows)) return;
    queue = queue.then(async()=>{
      const channel = await manifest(data.slug);
      const pages = "https://"+channel.slug.split("/")[0].toLowerCase()+".github.io";
      if (origin!==new URL(channel.site).origin && origin!==pages) return;
      connected = {channel,source,origin,slug:data.slug};
      merge(channel,data);
      if (data.full) restore();
    }).catch(()=>warn("Couldn’t sync this channel. Check its published MyTube profile and try again."));
  }

  window.addEventListener("message",receive);
  window.addEventListener("votepending",()=>warn("Your like is saved here. Nexus will retry syncing when online."));
  window.addEventListener("storage",event=>{
    if (event.key && !event.key.startsWith(prefix)) return;
    restore();
    window.dispatchEvent(new Event("librarychange"));
  });
  if (sender) {
    // This handshake carries no activity or identity. Replies go only to the
    // profile's verified origin after validating its public repository.
    sender.postMessage({kind:"mytube:connect"},"*");
    window.opener = null;
  }
  return {manifest,channels,clearHistory,unlike,
    attach(frame,channel) { host = frame; hosted = channel }
  };
})();
