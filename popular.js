"use strict";

// Keys always come from the public release list. A deleted upload, hidden part,
// draft, future release, post or made-up counter must not raise a channel's rank.
async function publicVideos(channel) {
  const visible = new Set(), excluded = new Set();
  for (let page=1; ; page++) {
    const url = "https://api.github.com/repos/"+channel.slug+"/releases?per_page=100&page="+page;
    const releases = await getJSON(url,16000000);
    if (!Array.isArray(releases)) throw Error("Unavailable releases");
    for (const release of releases) {
      if (release.draft || typeof release.tag_name!=="string") continue;
      const tag = release.tag_name.match(/^([^/]+)\/v1\/([a-z0-9_-]{1,100})\/(public|hidden)(?:\/part-(\d+)-of-(\d+))?$/);
      if (!tag || (tag[1]!=="mytube" && !channel.legacy.includes(release.id))) continue;
      const id=tag[2];
      const meta = release.body?.match(/<!--\s*[a-z]+tube:\s*(\{[\s\S]*?\})\s*-->/i);
      let info={};
      try { if (meta) info=JSON.parse(meta[1]) || {} } catch { continue }
      if (tag[3]!=="public" || info.hidden || Date.parse(info.scheduledAt)>Date.now()) {
        excluded.add(id);
        continue;
      }
      if (tag[4] && (Number(tag[4])!==1 || Number(tag[5])<1)) continue;
      const type = String(info.type||"video").toLowerCase();
      if ((type==="video" || type==="short") && release.assets?.some(asset=>
        asset.content_type?.startsWith("video/") || /\.(mp4|webm|mov|m4v|ogv|ogg)$/i.test(asset.name))) {
        visible.add(type+":"+id);
      }
    }
    if (releases.length<100) break;
  }
  return [...visible].filter(key=>!excluded.has(key.split(":")[1]));
}

async function popularChannels(slugs) {
  const counts = await videoLikes.totals() || {};
  const number = n=>Number.isSafeInteger(n) && n>0 ? n : 0;
  const candidates = slugs.map(slug=>{
    const totals=counts[videoLikes.channelKey(slug)] || {};
    return {slug,totals,max:Object.values(totals).reduce((sum,v)=>sum+number(v),0)};
  }).sort((a,b)=>b.max-a.max || a.slug.toLowerCase().localeCompare(b.slug.toLowerCase(),"en"));
  const best=[];
  let unavailable=0;
  // A raw total is an upper bound. Include candidates beyond the first directory
  // page, stopping once no remaining channel can enter the top three.
  while (candidates.length) {
    const next=candidates[0], last=best[2];
    if (last && (next.max<last.likes || (next.max===last.likes &&
        next.slug.toLowerCase().localeCompare(last.id,"en")>0))) break;
    const batch=candidates.splice(0,4);
    await Promise.all(batch.map(async ({slug,totals})=>{
      try {
        const channel = channels.get(slug.toLowerCase()) || await readChannel(slug,false);
        if (!channel) return;
        const videos = await publicVideos(channel);
        if (!videos.length) return;
        const likes=videos.reduce((sum,key)=>sum+number(totals[key]),0);
        best.push({...channel,likes,videoCount:videos.length});
      } catch { unavailable++ }
    }));
    best.sort((a,b)=>b.likes-a.likes || a.id.localeCompare(b.id,"en"));
    best.length=Math.min(best.length,3);
  }
  for (const c of best) {
    c.place=best.findIndex(r=>r.likes===c.likes)+1;
    c.tied=best.some(other=>other!==c && other.likes===c.likes);
  }
  return {best,unavailable};
}
