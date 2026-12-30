"use strict";
// Use Firebase Hosting's same-origin runtime configuration. No shared account
// or browser storage here. Each creator supplies only its own refresh token.
async function request(url, options = {}) {
  const result = await fetch(url, {credentials:"omit", signal:AbortSignal.timeout(12000), ...options});
  if (!result.ok) throw Error("Sign-in unavailable");
  return result.json();
}

window.addEventListener("message", async event => {
  if (parent === window || event.source !== parent || event.data?.type !== "mytube-session-v1") return;
  const port = event.ports[0];
  if (!port) return;
  try {
    const refresh = event.data.refresh;
    if (typeof refresh !== "string" || refresh.length > 8192) throw Error("Invalid request");
    const config = await request("/__/firebase/init.json");
    if (config.projectId !== "tmt-nexus-likes" || !config.apiKey) throw Error("Invalid project");
    const endpoint = refresh ? "https://securetoken.googleapis.com/v1/token" :
      "https://identitytoolkit.googleapis.com/v1/accounts:signUp";
    const body = refresh ? new URLSearchParams({grant_type:"refresh_token",refresh_token:refresh}) :
      JSON.stringify({returnSecureToken:true});
    const result = await request(endpoint+"?key="+encodeURIComponent(config.apiKey), {
      method:"POST", body, headers:refresh ? {} : {"Content-Type":"application/json"}
    });
    port.postMessage({
      uid:result.localId || result.user_id, token:result.idToken || result.id_token,
      refresh:result.refreshToken || result.refresh_token,
      expires:Date.now() + 1000 * Number(result.expiresIn || result.expires_in)
    });
  } catch {
    port.postMessage(null);
  } finally {
    port.close();
  }
});
