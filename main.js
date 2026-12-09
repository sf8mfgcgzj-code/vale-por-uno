import { createClient } from "@supabase/supabase-js";
import { Html5Qrcode } from "html5-qrcode";
import QRCode from "qrcode";
import "./style.css";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY;
const app = document.querySelector("#app");
let supabase, session, profile, scanner;

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function shell(content){app.innerHTML=`<header><div class="heart">❤️</div><div class="brand">Vale por un...</div><p class="subtitle">Pequeños vales, grandes momentos</p></header>${content}<footer>Hecho con cariño ❤️</footer>`;}
function msg(text, type="notice"){return `<div class="notice ${type}">${esc(text)}</div>`;}
function stopScanner(){if(scanner){scanner.stop().catch(()=>{});scanner.clear();scanner=null;}}
async function init(){
  if("serviceWorker" in navigator) await navigator.serviceWorker.register("/sw.js").catch(()=>{});
  if(!SUPABASE_URL || !SUPABASE_ANON_KEY){shell(`<section class="panel">${msg("Falta configurar Supabase. Sigue la guía SETUP.md incluida en el proyecto.","error")}</section>`);return;}
  supabase=createClient(SUPABASE_URL,SUPABASE_ANON_KEY);
  const {data:{session:s}}=await supabase.auth.getSession(); session=s;
  supabase.auth.onAuthStateChange((_event,s)=>{session=s;loadApp();});
  loadApp();
}
async function loadApp(){
  stopScanner();
  if(!session){login();return;}
  const {data,error}=await supabase.from("profiles").select("role,display_name").eq("id",session.user.id).single();
  if(error){shell(`<section class="panel">${msg("No se pudo cargar tu perfil: "+error.message,"error")}<button id="logout">Cerrar sesión</button></section>`);document.querySelector("#logout").onclick=logout;return;}
  profile=data;
  if(profile.role==="admin") adminHome(); else girlfriendHome();
}
function login(){
  shell(`<section class="panel"><h1>Un detalle para vosotros ❤️</h1><p class="muted">Entra con tu correo y contraseña.</p><form id="login"><label>Correo electrónico</label><input name="email" type="email" required autocomplete="username"><label>Contraseña</label><input name="password" type="password" required autocomplete="current-password"><button>Entrar</button></form><div id="feedback"></div></section>`);
  document.querySelector("#login").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);const {error}=await supabase.auth.signInWithPassword({email:f.get("email"),password:f.get("password")});if(error)document.querySelector("#feedback").innerHTML=msg(error.message,"error");};
}
async function logout(){stopScanner();await supabase.auth.signOut();}
function girlfriendHome(){
  shell(`<section class="panel" style="text-align:center;padding:30px 22px"><div class="heart">💌</div><h1>Bienvenida, Tucu ❤️</h1><p>Cuando quieras disfrutar de uno de tus vales, escanea aquí el código que tienes en papel.</p><button id="scan">ESCANEAR MI VALE</button><div id="scanner-wrap" class="hidden"><div id="reader"></div><p class="muted">Coloca el QR dentro del recuadro.</p><button class="secondary" id="cancel-scan">Cancelar</button></div><div id="feedback"></div></section><button class="secondary" id="logout">Cerrar sesión</button>`);
  document.querySelector("#logout").onclick=logout;
  document.querySelector("#scan").onclick=startScanner;
}
async function startScanner(){
  const wrap=document.querySelector("#scanner-wrap");wrap.classList.remove("hidden");
  document.querySelector("#scan").disabled=true;
  scanner=new Html5Qrcode("reader");
  try{await scanner.start({facingMode:"environment"},{fps:10,qrbox:{width:240,height:240}},async decoded=>{
    await stopScanner();wrap.classList.add("hidden");document.querySelector("#scan").disabled=false;await confirmRedeem(decoded);
  },()=>{});}catch(e){document.querySelector("#feedback").innerHTML=msg("No se pudo abrir la cámara. Comprueba los permisos y que estás usando HTTPS.","error");document.querySelector("#scan").disabled=false;}
  document.querySelector("#cancel-scan").onclick=()=>{stopScanner();wrap.classList.add("hidden");document.querySelector("#scan").disabled=false;};
}
async function confirmRedeem(token){
  const feedback=document.querySelector("#feedback");
  if(!/^[a-f0-9-]{20,}$/i.test(token)){feedback.innerHTML=msg("Este código QR no parece ser válido.","error");return;}
  feedback.innerHTML=`<div class="notice">¿Quieres canjear este vale? ❤️<button id="yes">Sí, canjear</button><button class="secondary" id="no">Ahora no</button></div>`;
  document.querySelector("#no").onclick=()=>feedback.innerHTML="";
  document.querySelector("#yes").onclick=async()=>{
    feedback.innerHTML=msg("Canjeando tu vale…");
    const {data,error}=await supabase.functions.invoke("redeem-voucher",{body:{token}});
    if(error || !data?.success){feedback.innerHTML=msg(data?.message || error?.message || "No se ha podido canjear el vale.","error");return;}
    feedback.innerHTML=`<div class="notice success"><h2>¡Vale canjeado! ❤️</h2><p><strong>${esc(data.title)}</strong></p><p>¡Que disfrutéis muchísimo de vuestro momento!</p></div>`;
  };
}
async function adminHome(){
  shell(`<section class="panel"><h1>Panel privado ❤️</h1><p class="muted">Gestiona tus vales y consulta los canjes.</p><div class="tabs"><button id="tab-create">Crear vale</button><button class="secondary" id="tab-list">Mis vales</button><button class="secondary" id="tab-history">Historial</button></div><div id="admin-content"></div></section><button class="secondary" id="enable-push">Activar notificaciones en este iPhone</button><div id="push-feedback"></div><button class="secondary" id="logout">Cerrar sesión</button>`);
  document.querySelector("#logout").onclick=logout;
  document.querySelector("#tab-create").onclick=()=>{setTab("create");};
  document.querySelector("#tab-list").onclick=()=>{setTab("list");};
  document.querySelector("#tab-history").onclick=()=>{setTab("history");};
  document.querySelector("#enable-push").onclick=subscribePush;
  setTab("create");
}
function setTab(tab){
  for(const id of ["tab-create","tab-list","tab-history"])document.querySelector("#"+id).classList.toggle("secondary",id!==({create:"tab-create",list:"tab-list",history:"tab-history"}[tab]));
  const c=document.querySelector("#admin-content");
  if(tab==="create"){c.innerHTML=`<h2>Crear un nuevo vale</h2><form id="create"><label>Nombre del vale</label><input name="title" placeholder="Una cena especial..." required maxlength="100"><label>Descripción (opcional)</label><textarea name="description" rows="3" placeholder="Una pequeña pista de lo que incluye..."></textarea><button>Crear vale y generar QR</button></form><div id="created"></div>`;document.querySelector("#create").onsubmit=createVoucher;}
  if(tab==="list")loadVouchers();
  if(tab==="history")loadHistory();
}
async function createVoucher(e){
  e.preventDefault();const f=new FormData(e.target),title=f.get("title").trim(),description=f.get("description").trim();
  const token=crypto.randomUUID();
  const {data,error}=await supabase.from("vouchers").insert({title,description,token,created_by:session.user.id}).select().single();
  const out=document.querySelector("#created");
  if(error){out.innerHTML=msg(error.message,"error");return;}
  const canvas=document.createElement("canvas");await QRCode.toCanvas(canvas,token,{width:240,margin:2});
  const image=canvas.toDataURL("image/png");
  out.innerHTML=`<div class="voucher"><strong>${esc(title)}</strong><p>${esc(description)}</p><img class="qr" src="${image}" alt="Código QR del vale"><button id="download-qr">Descargar QR para imprimir</button><p class="muted">Guarda o imprime este QR y entrégaselo físicamente a Tucu. No compartas el código.</p></div>`;
  document.querySelector("#download-qr").onclick=()=>{const a=document.createElement("a");a.href=image;a.download="vale-"+title.toLowerCase().replace(/[^a-z0-9]+/g,"-")+".png";a.click();};
  e.target.reset();
}
async function loadVouchers(){
  const c=document.querySelector("#admin-content");c.innerHTML=msg("Cargando vales…");
  const {data,error}=await supabase.from("vouchers").select("id,title,description,created_at,redemptions(redeemed_at)").order("created_at",{ascending:false});
  if(error){c.innerHTML=msg(error.message,"error");return;}
  c.innerHTML="<h2>Todos tus vales</h2>"+(data.length?data.map(v=>`<div class="voucher"><strong>${esc(v.title)}</strong><p>${esc(v.description)}</p><span class="muted">${v.redemptions?.length?"Canjeado":"Disponible"}</span></div>`).join(""):msg("Todavía no has creado ningún vale."));
}
async function loadHistory(){
  const c=document.querySelector("#admin-content");c.innerHTML=msg("Cargando historial…");
  const {data,error}=await supabase.from("redemptions").select("redeemed_at,vouchers(title)").order("redeemed_at",{ascending:false});
  if(error){c.innerHTML=msg(error.message,"error");return;}
  c.innerHTML="<h2>Historial de canjes</h2>"+(data.length?data.map(r=>`<div class="voucher"><strong>${esc(r.vouchers?.title||"Vale")}</strong><p class="muted">${new Date(r.redeemed_at).toLocaleString("es-ES")}</p></div>`).join(""):msg("Aún no se ha canjeado ningún vale."));
}
function urlB64ToUint8Array(base64String){const padding="=".repeat((4-base64String.length%4)%4);const base64=(base64String+padding).replace(/-/g,"+").replace(/_/g,"/");const raw=atob(base64);return Uint8Array.from([...raw].map(c=>c.charCodeAt(0)));}
async function subscribePush(){
  const out=document.querySelector("#push-feedback");
  if(!("serviceWorker" in navigator)||!("PushManager" in window)||!VAPID_PUBLIC_KEY){out.innerHTML=msg("Las notificaciones requieren HTTPS, una clave VAPID y un iPhone compatible. Consulta SETUP.md.","error");return;}
  try{
    const permission=await Notification.requestPermission();if(permission!=="granted"){out.innerHTML=msg("No se han permitido las notificaciones.","error");return;}
    const reg=await navigator.serviceWorker.ready;
    const sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:urlB64ToUint8Array(VAPID_PUBLIC_KEY)});
    const {error}=await supabase.from("push_subscriptions").upsert({user_id:session.user.id,subscription:sub.toJSON()},{onConflict:"user_id"});
    out.innerHTML=error?msg(error.message,"error"):msg("¡Notificaciones activadas en este iPhone! ❤️","success");
  }catch(e){out.innerHTML=msg(e.message,"error");}
}
init();