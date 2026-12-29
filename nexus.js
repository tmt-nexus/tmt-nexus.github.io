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
let filter = "all", pending = [], loading = false, failures = 0, fallback = false;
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

async function readChannel(slug) {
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
  channels.set(id,{id,base,slug,owner,title,description,link,
    search:[slug,name,title,description,"@"+owner,link.hostname].join(" ").toLowerCase()});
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
    const channel = channels.get(entry.target.dataset.id);
    if (channel) pictures(entry.target,channel);
  }
},{rootMargin:"260px"});

function cardFor(channel) {
  const {title,link,slug,owner,id,description} = channel;
  const card = $("#card").content.firstElementChild.cloneNode(true);
  card.dataset.id = id;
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
  const list = [...channels.values()].filter(c=>(filter==="all" || saved.has(c.id)) && c.search.includes(query));
  const order = $("#sort").value;
  if (order!=="recent") list.sort((a,b)=>(order==="alpha"?1:-1)*a.title.localeCompare(b.title));
  else list.sort((a,b)=>ranking.get(a.slug)-ranking.get(b.slug));
  observer.disconnect();
  $("#channels").replaceChildren(...list.map(cardFor));
  $("#count").textContent = `${list.length} channel${list.length===1?"":"s"}`;
  $("#empty").hidden = loading || !!list.length;
  $("#empty").textContent = query ? "No matching channels." : filter==="saved" ?
    "Bookmark a channel to save it on this device." : failures ? "Couldn’t load channels. Try Refresh." : "No channels are listed yet.";
}

let ranking = new Map();
async function load(refresh) {
  if (loading) return;
  loading = true;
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
  $("#notice").textContent = requested && !channels.has(requested.toLowerCase()) ?
    "Could not verify "+requested+". Check the repository name, enable listing in Channel setup, then publish again." :
    fallback || failures ? "Some channels may be unavailable. Try Refresh in a moment." :
    pending.length ? "Search and sorting apply to loaded channels." : "";
  $("#more").hidden = !pending.length;
  render();
}
for (const button of document.querySelectorAll("[data-filter]")) button.onclick = () => {
  filter = button.dataset.filter;
  for (const item of document.querySelectorAll("[data-filter]")) item.setAttribute("aria-pressed",item===button);
  render();
};
$("#query").oninput = render;
$("#query").onkeydown = event=>{
  if (event.key!=="Enter" || loading) return;
  const slug = event.target.value.trim().replace(/^https:\/\/github\.com\//i,"").replace(/\/$/,"");
  if (!validRepo(slug)) return;
  requested = slug;
  event.target.value = slug;
  filter = "all";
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
