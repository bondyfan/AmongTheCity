const params = new URLSearchParams(location.hash.slice(1));
history.replaceState(null,'',location.pathname);
const port = params.get('port'), state = params.get('state'), challenge = params.get('challenge');
const label = document.getElementById('status'), allow = document.getElementById('allow');
const box = document.getElementById('google');
function fail() {
  allow.hidden = true;
  label.textContent = 'Přihlášení se nezdařilo. Spusť přihlášení znovu přímo ve hře.';
}
async function account(action, body, credential) {
  const headers = {'Content-Type':'application/json'};
  if (credential) headers.Authorization = 'Bearer ' + credential;
  const r = await fetch('/account/'+action, {method:'POST',headers,body:JSON.stringify(body),redirect:'error'});
  if (!r.ok) throw Error();
  return r.json();
}
function consent(user) {
  box.replaceChildren();
  if (!user.uid) return fail();
  label.textContent = user.character?.name ? 'Tvoje postava · '+user.character.name : 'Účet je ověřený.';
  allow.hidden = false;
  allow.onclick = async () => {
    allow.disabled = true;
    try {
      const {code} = await account('desktop',{uid:user.uid,challenge});
      if (!/^[a-f0-9]{64}\.[a-f0-9]{32}$/.test(code)) throw Error();
      location.replace('http://127.0.0.1:'+port+'/return?'+new URLSearchParams({state,code}));
    } catch { fail(); }
  };
}
async function start() {
  if (window.top!==window || !/^\d{4,5}$/.test(port) || Number(port)<1024 || Number(port)>65535 ||
      !/^[a-f0-9]{48}$/.test(state) || !/^[a-f0-9]{64}$/.test(challenge)) return fail();
  const user = await account('profile',{});
  if (user.uid) return consent(user);
  const r = await fetch('https://among-the-city-coop.digifycz.workers.dev/health');
  const {clientId} = await r.json();
  if (!clientId) return fail();
  const script = document.createElement('script');
  script.src='https://accounts.google.com/gsi/client';
  script.onerror=fail;
  script.onload=()=>{
    label.textContent='Přihlas se pomocí ověřeného účtu Gmail.';
    const id = globalThis.google.accounts.id;
    id.initialize({client_id:clientId,auto_select:false,ux_mode:'popup',callback:async ({credential})=>{
      try { await account('login',{},credential); consent(await account('profile',{})); } catch { fail(); }
    }});
    id.renderButton(box,{type:'standard',size:'large',locale:'cs'});
  };
  document.head.append(script);
}
start().catch(fail);
