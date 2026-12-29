"use strict";
const $ = selector=>document.querySelector(selector);
const params = new URLSearchParams(location.search);
const slug = params.get("channel");
const liked = params.get("view")==="liked";

try { document.documentElement.classList.toggle("light",localStorage.getItem("mytube:nexus-theme")==="light") } catch {}

async function visit() {
  document.body.classList.add("viewer");
  const channel = await viewerLibrary.manifest(slug);
  document.title = channel.title+" · The MyTube Nexus";
  const url = new URL(channel.site);
  const watch = new URLSearchParams(location.hash.slice(1));
  for (const key of ["video","short","t","play"]) if (watch.has(key)) url.searchParams.set(key,watch.get(key));
  const original = $("#original");
  original.href = url.href;
  original.textContent = url.hostname+" ↗";
  original.title = "Open original channel site";
  original.hidden = false;
  const frame = document.createElement("iframe");
  frame.title = channel.title;
  frame.allow = "autoplay; fullscreen; picture-in-picture; clipboard-write";
  frame.setAttribute("sandbox","allow-forms allow-popups allow-popups-to-escape-sandbox allow-scripts allow-same-origin allow-downloads allow-modals allow-presentation");
  frame.src = url.href;
  viewerLibrary.attach(frame,channel);
  document.body.append(frame);
}

function duration(t) {
  const parts = [Math.floor(t/60)%60,Math.floor(t%60)].map(n=>String(n).padStart(2,"0"));
  if (t>=3600) parts.unshift(Math.floor(t/3600));
  return parts.join(":");
}

function card({group,row}) {
  const article = $("#video").content.firstElementChild.cloneNode(true);
  const channel = "?channel="+encodeURIComponent(group.slug);
  const watch = new URLSearchParams({[row.type]:row.id,play:"1"});
  if (row.time>3 && row.time<row.duration-2) watch.set("t",Math.floor(row.time));
  article.querySelector(".watch").href = channel+"#"+watch;
  article.querySelector("h2").textContent = row.title;
  const creator = article.querySelector(".creator");
  creator.textContent = group.title;
  creator.href = channel;
  creator.title = group.slug;
  const img = article.querySelector("img");
  if (row.thumbnail) {
    img.hidden = false;
    img.onerror = ()=>img.hidden=true;
    img.src = row.thumbnail;
  }
  if (row.duration) {
    article.querySelector(".poster span").textContent = duration(row.duration);
    article.querySelector(".poster i").style.width = Math.min(100,row.time*100/row.duration)+"%";
  }
  const button = article.querySelector("button");
  button.hidden = !liked;
  button.setAttribute("aria-label","Unlike "+row.title);
  button.onclick = ()=>{
    viewerLibrary.unlike(group.slug,row);
    render();
  };
  return article;
}

function render() {
  const filter = $("#filter"), previous = filter.value;
  const query = $("#query").value.trim().toLowerCase();
  const groups = viewerLibrary.channels();
  const videos = [];
  filter.replaceChildren(new Option("All channels",""));
  for (const group of groups) {
    const rows = group.rows.filter(row=>liked ? row.liked>0 : row.watched>0);
    if (!rows.length) continue;
    filter.add(new Option(group.title+" · "+group.slug,group.slug));
    if (group.slug===previous) filter.value = previous;
    for (const row of rows) videos.push({group,row});
  }
  const visible = videos.filter(({group,row})=>(!filter.value || filter.value===group.slug) &&
    [group.title,group.slug,row.title].join(" ").toLowerCase().includes(query));
  const date = liked ? "liked" : "watched";
  visible.sort((a,b)=>b.row[date]-a.row[date]);
  $("#results").replaceChildren(...visible.map(card));
  $("#empty").hidden = !!visible.length;
  $("#empty").textContent = videos.length ? "No matching videos." : liked ?
    "Videos you like on MyTube will appear here." : "Videos you watch on MyTube will appear here.";
  $("#count").textContent = `${visible.length} video${visible.length===1?"":"s"}`;
  $("#clear").hidden = liked || !videos.length;
}

if (slug) {
  visit().catch(()=>{
    $("#libraryStatus").hidden = false;
    $("#libraryStatus").textContent = "This channel couldn’t be opened. Check its profile or return to the directory.";
  });
} else {
  $("main").hidden = false;
  $("h1").textContent = liked ? "Liked videos" : "History";
  document.title = $("h1").textContent+" · The MyTube Nexus";
  $(liked?"#liked":"#history").setAttribute("aria-current","page");
  $("#query").oninput = $("#filter").onchange = render;
  $("#clear").onclick = ()=>{
    if (confirm("Clear watch history and resume positions across all MyTube channels in this browser?")) {
      viewerLibrary.clearHistory();
      render();
    }
  };
  window.addEventListener("librarychange",render);
  window.addEventListener("pageshow",render);
  render();
}