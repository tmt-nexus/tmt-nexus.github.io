"use strict";
const $ = selector => document.querySelector(selector);
const raw = "https://raw.githubusercontent.com/";
const indexURL = raw + "tmt-nexus/tmt-nexus.github.io/HEAD/channels.json";
const validSlug = /^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_.-]{1,100}$/i;
const art = new Map();
const channels = new Map();
function validRepo(value) {
  return typeof value==="string" && validSlug.test(value) && !/\/\.{1,2}$/.test(value);
}
const lookup = new URLSearchParams(location.search).get("channel");
let requested = validRepo(lookup) ? lookup : "";
// Query recent public repositories as well as the last successful full scan.
// A rate limit or delayed GitHub search index must not hide the saved list.
async function discover() {
  const recent = getJSON("https://api.github.com/search/repositories?q=topic:mytube-channel+is:public+archived:false+fork:true&sort=updated&order=desc&per_page=100",2000000,4500)
    .then(result=>result.items.filter(r=>!r.private && !r.archived && r.topics?.includes("mytube-channel")).map(r=>r.full_name))
    .catch(()=>null);
  const snapshot = getJSON(indexURL,200000,5500).catch(()=>getJSON("./channels.json",200000)).catch(()=>null);
  const [fresh,stored] = await Promise.all([recent,snapshot]);
  fallback = !Array.isArray(stored) && !Array.isArray(fresh);
  const unique = new Map();
  for (const slug of [requested,...(fresh||[]),...(Array.isArray(stored)?stored:[])]) {
    if (validRepo(slug) && !unique.has(slug.toLowerCase())) unique.set(slug.toLowerCase(),slug);
  }
  return [...unique.values()];
}
let filter = new URLSearchParams(location.search).get("view")==="popular" ? "popular" : "all";
let pending = [], loading = false, failures = 0, fallback = false;
let popular = [], checking = false, popularNotice = "", directoryNotice = "", generation = 0;
let saved = new Set();
try {
  saved = new Set(JSON.parse(localStorage.getItem("mytube:saved-channels") || "[]"));
  document.documentElement.classList.toggle("light",localStorage.getItem("mytube:nexus-theme")==="light");
} catch {}

async function getJSON(url, limit, timeout=12000) {
  const response = await fetch(url, {cache:"no-cache", signal:AbortSignal.timeout(timeout)});
  if (!response.ok || Number(response.headers.get("content-length")) > limit) throw Error("Unavailable");
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let text = "", bytes = 0;
  while (true) {
    const {done,value} = await reader.read();
    if (done) return JSON.parse(text + decoder.decode());
    bytes += value.length;
    if (bytes > limit) {
      await reader.cancel();
      throw Error("Oversized file");
    }
    text += decoder.decode(value,{stream:true});
  }
}

async function readChannel(slug,store=true) {
  const base = raw + slug + "/HEAD/";
  const refresh = requested.toLowerCase()===slug.toLowerCase() ? "?check="+Date.now() : "";
  const profile = await getJSON(base+"mytube.json"+refresh,65536);
  const {platform,version,listed,owner,repo,name,title,description,site} = profile;
  if (platform !== "MyTube" || version !== 1 || listed !== true ||
      typeof owner !== "string" || typeof repo !== "string" ||
      (owner+"/"+repo).toLowerCase() !== slug.toLowerCase() ||
      ![name,title,description,site].every(v=>typeof v==="string") ||
      !name.trim() || !title.trim() || title.length>70 || name.length>70 || description.length>300) return;
  let link;
  try { link = new URL(site) } catch { return }
  if (link.protocol !== "https:" || link.username || link.password || link.search || link.hash) return;
  const id = slug.toLowerCase();
  const channel = {id,base,slug,owner,title,description,link,
    legacy:Array.isArray(profile.legacyReleases)?profile.legacyReleases:[],
    search:[slug,name,title,description,"@"+owner,link.hostname].join(" ").toLowerCase()};
  if (store) channels.set(id,channel);
  return channel;
}

function pictures(card,channel) {
  const {base,id,owner} = channel;
  if (!art.has(id)) art.set(id,getJSON(base+"docs/channel-art.json",8500000)
    .then(data=>data?.version===1 ? data.images : {}).catch(()=>({})));
  art.get(id).then(images=>{
    const avatar = id === "firecatcher404/videos" ? base+"assets/channel.png" :
      "https://github.com/"+owner+".png?size=192";
    for (const [key,selector,url] of [["banner",".cover img",base+"assets/banner.png"],["avatar",".avatar",avatar]]) {
      const picture = images?.[key], img = card.querySelector(selector);
      const position = n => Number.isFinite(n) ? Math.max(0,Math.min(n,100)) : 50;
      img.onerror = () => { img.hidden = true };
      if (typeof picture?.src==="string" && /^data:image\/webp;base64,[A-Za-z0-9+/]+=*$/.test(picture.src)) {
        img.style.objectPosition = `${position(picture.x)}% ${position(picture.y)}%`;
        img.src = picture.src;
      } else img.src = url;
    }
  });
}
const observer = new IntersectionObserver(entries=>{
  for (const entry of entries) if (entry.isIntersecting) {
    observer.unobserve(entry.target);
    const channel = channels.get(entry.target.dataset.id) || popular.find(c=>c.id===entry.target.dataset.id);
    if (channel) pictures(entry.target,channel);
  }
},{rootMargin:"260px"});

function cardFor(channel) {
  const {title,link,slug,owner,id,description} = channel;
  const card = $("#card").content.firstElementChild.cloneNode(true);
  card.dataset.id = id;
  if (channel.place) {
    const score = card.querySelector(".score");
    score.hidden = false;
    score.dataset.place = channel.place;
    score.querySelector("strong").textContent = (channel.tied ? "Tied " : "")+"#"+channel.place;
    score.querySelector("b").textContent = channel.likes.toLocaleString()+(channel.likes===1?" like":" likes");
    score.title = "Across "+channel.videoCount+" public upload"+(channel.videoCount===1?"":"s");
  }
  for (const linkElement of card.querySelectorAll(".cover,h2 a,.visit")) linkElement.href = "library/?channel="+encodeURIComponent(slug);
  card.querySelector("h2 a").textContent = title;
  card.querySelector(".repo").href = "https://github.com/"+slug;
  card.querySelector(".repo").textContent = "@"+owner;
  card.querySelector(".domain").href = link.href;
  card.querySelector(".domain").title = "Open the original site";
  card.querySelector(".domain").textContent = link.hostname;
  card.querySelector("p").textContent = description;
  const button = card.querySelector("button");
  function update() {
    button.title = saved.has(id) ? "Remove from saved" : "Save channel";
    button.setAttribute("aria-label",button.title+" · "+title);
    button.setAttribute("aria-pressed",saved.has(id));
  }
  update();
  button.onclick = () => {
    if (saved.has(id)) saved.delete(id);
    else saved.add(id);
    try { localStorage.setItem("mytube:saved-channels",JSON.stringify([...saved])) }
    catch { $("#notice").textContent = "Saving is only available for this visit." }
    if (filter==="saved") render();
    else update();
  };
  observer.observe(card);
  return card;
}

function render() {
  const query = $("#query").value.trim().toLowerCase();
  const top = filter==="popular";
  const list = (top ? popular : [...channels.values()]).filter(c=>(filter!=="saved" || saved.has(c.id)) && c.search.includes(query));
  const order = $("#sort").value;
  if (!top && order!=="recent") list.sort((a,b)=>(order==="alpha"?1:-1)*a.title.localeCompare(b.title));
  else if (!top) list.sort((a,b)=>ranking.get(a.slug)-ranking.get(b.slug));
  $("h1").textContent = top ? "Popular channels" : "Discover channels";
  $("#channels").classList.toggle("popular",top);
  $("#popularInfo").hidden = !top;
  $(".order").hidden = top;
  $("#refresh").disabled = loading || (top && checking);
  $("#more").hidden = top || loading || !pending.length;
  for (const item of document.querySelectorAll("[data-filter]")) item.setAttribute("aria-pressed",item.dataset.filter===filter);
  $("#notice").textContent = loading ? "Loading channels…" : top ? (checking ? "Counting likes…" : popularNotice) : directoryNotice;
  observer.disconnect();
  $("#channels").replaceChildren(...list.map(cardFor));
  $("#count").textContent = `${list.length} channel${list.length===1?"":"s"}`;
  $("#empty").hidden = loading || !!list.length || (top && (checking || !!popularNotice));
  $("#empty").textContent = query ? "No matching channels." : filter==="saved" ?
    "Bookmark a channel to save it on this device." : top ? "Channels with public videos will appear here." :
    failures ? "Couldn’t load channels. Try Refresh." : "No channels are listed yet.";
}

let ranking = new Map();
async function showPopular() {
  const run = ++generation;
  checking = true;
  popularNotice = "";
  render();
  try {
    const results = await popularChannels([...ranking.keys()]);
    if (run!==generation) return;
    popular = results.best;
    if (results.unavailable || fallback) popularNotice = "Some channels could not be verified. Refresh to retry.";
  } catch {
    if (run!==generation) return;
    popularNotice = popular.length ? "Showing the last ranking. Refresh to retry." : "Likes are temporarily unavailable. Refresh to retry.";
  }
  if (run===generation) {
    checking = false;
    render();
  }
}
async function load(refresh) {
  if (loading) return;
  loading = true;
  generation++;
  checking = false;
  render();
  $("#refresh").disabled = true;
  $("#more").hidden = $("#empty").hidden = true;
  $("#notice").textContent = "Loading channels…";
  if (refresh) {
    art.clear();
    failures = 0;
    fallback = false;
    pending = await discover();
    channels.clear();
    ranking = new Map(pending.map((slug,i)=>[slug,i]));
  }
  const batch = pending.splice(0,24);
  async function next() {
    while (batch.length) {
      try { await readChannel(batch.shift()) } catch { failures++ }
    }
  }
  await Promise.all(Array.from({length:6},next));
  loading = false;
  $("#refresh").disabled = false;
  directoryNotice = requested && !channels.has(requested.toLowerCase()) ?
    "Could not verify "+requested+". Check the repository name, enable listing in Channel setup, then publish again." :
    fallback || failures ? "Some channels may be unavailable. Try Refresh in a moment." :
    pending.length ? "Search and sorting apply to loaded channels." : "";
  if (filter==="popular") await showPopular();
  else render();
}
for (const button of document.querySelectorAll("[data-filter]")) button.onclick = () => {
  filter = button.dataset.filter;
  $("#query").value = "";
  history.replaceState(null,"",filter==="popular" ? "?view=popular" : location.pathname);
  if (filter==="popular" && !loading) showPopular();
  else render();
};
window.addEventListener("pageshow",event=>{
  if (event.persisted && filter==="popular" && !loading) showPopular();
});
document.addEventListener("visibilitychange",()=>{
  if (!document.hidden && filter==="popular" && !loading && !checking) showPopular();
});
$("#query").oninput = render;
$("#query").onkeydown = event=>{
  if (event.key!=="Enter" || loading) return;
  const slug = event.target.value.trim().replace(/^https:\/\/github\.com\//i,"").replace(/\/$/,"");
  if (!validRepo(slug)) return;
  requested = slug;
  event.target.value = slug;
  filter = "all";
  history.replaceState(null,"","?channel="+encodeURIComponent(slug));
  for (const item of document.querySelectorAll("[data-filter]")) item.setAttribute("aria-pressed",item.dataset.filter===filter);
  load(true);
};
$("#sort").onchange = render;
$("#refresh").onclick = ()=>load(true);
$("#more").onclick = ()=>load(false);
$("#create").onclick = $("#help").onclick = ()=>$("dialog").showModal();
$("#theme").onclick = () => {
  const light = document.documentElement.classList.toggle("light");
  try { localStorage.setItem("mytube:nexus-theme",light?"light":"dark") } catch {}
};
document.addEventListener("keydown",e=>{
  if (e.key==="/" && e.target!==$("#query") && !e.ctrlKey && !e.metaKey && !$("dialog").open) {
    e.preventDefault();
    $("#query").focus();
  }
});
load(true);
