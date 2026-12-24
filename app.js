// CN Kids · Voluntários — webapp (HTML + JS puro, sem etapa de build)
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getAuth, connectAuthEmulator, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut,
  signInWithEmailAndPassword, createUserWithEmailAndPassword, sendEmailVerification,
  sendPasswordResetEmail,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  getFirestore, connectFirestoreEmulator, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc, collection,
  query, where, orderBy, limit, writeBatch, runTransaction, serverTimestamp, arrayUnion,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js?v=12";
import { CULTOS, TRILHA as TRILHA_PADRAO, PERFIS } from "./config.js?v=12";

const fb = initializeApp(firebaseConfig);
const auth = getAuth(fb);
const db = getFirestore(fb);
// Só para testes no computador: abra http://localhost:PORTA/?emu para usar o banco de teste local.
if (["localhost", "127.0.0.1"].includes(location.hostname) && new URLSearchParams(location.search).has("emu")) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
}

const RANK = { voluntario: 0, coordenador: 1, admin: 2, superadmin: 3 };
const MESES = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const S = { trilha: null, trilhaEdit: null, user: null, me: null, loginModo: "entrar", eventosAba: "cnkids", importRows: null, importHeader: null };
const $app = document.getElementById("app");
const acoes = {};
const forms = {};
// Etapas da trilha: vêm do banco (editadas pelo super administrador); se ainda não houver, usa as do config.js.
const TRILHA = () => S.trilha || TRILHA_PADRAO;
async function carregarTrilha() {
  try { const t = await getDoc(doc(db, "conteudo", "trilha")); S.trilha = t.exists() && Array.isArray(t.data().etapas) ? t.data().etapas : null; }
  catch (e) { console.error(e); S.trilha = null; }
}

// ---------- utilidades ----------
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const emailId = (e) => String(e || "").trim().toLowerCase();
const rank = () => RANK[S.me?.perfil] ?? 0;
const isCoord = () => rank() >= 1;
const isAdmin = () => rank() >= 3; // importar planilha e mudar perfis: só super administrador(a)
const pad = (n) => String(n).padStart(2, "0");
const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const mmdd = (iso) => (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.slice(5) : "");
const proximosMmdd = (n) => { const out = []; const d = new Date(); for (let i = 0; i < n; i++) { const x = new Date(d); x.setDate(d.getDate() + i); out.push(`${pad(x.getMonth() + 1)}-${pad(x.getDate())}`); } return out; };
const primeiroNome = (n) => (String(n || "").trim().split(/\s+/)[0] || "").replace(/[,;.]+$/, "");
const soDigitos = (s) => String(s || "").replace(/\D/g, "");
function fmtQuando(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  return `${DIAS[d.getDay()]} ${pad(d.getDate())}/${pad(d.getMonth() + 1)} · ${d.getHours()}h${d.getMinutes() ? pad(d.getMinutes()) : ""}`;
}
function fmtData(iso) { if (!iso) return ""; const [y, m, d] = iso.split("-"); return `${d}/${m}/${y}`; }
function toast(msg) { const t = document.getElementById("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 3200); }
function erroMsg(e) {
  const c = e?.code || "";
  const m = {
    "auth/invalid-credential": "E-mail ou senha incorretos.",
    "auth/wrong-password": "E-mail ou senha incorretos.",
    "auth/user-not-found": "Não encontramos esse e-mail. Crie sua senha primeiro.",
    "auth/email-already-in-use": "Esse e-mail já tem senha. Use \"Entrar\".",
    "auth/weak-password": "A senha precisa ter pelo menos 6 caracteres.",
    "auth/invalid-email": "E-mail inválido.",
    "auth/popup-closed-by-user": "Login cancelado.",
    "auth/too-many-requests": "Muitas tentativas. Espere alguns minutos.",
    "permission-denied": "Você não tem permissão para isso.",
  };
  console.error(e);
  if (e?.userMsg) return e.userMsg;
  return m[c] || "Algo deu errado. Tente de novo.";
}
const icon = {
  feed: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>',
  oracao: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/></svg>',
  casa: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
  cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
  livro: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/></svg>',
  pessoa: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
  painel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>',
  check: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>',
  google: '<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>',
};

function nav(atual) {
  const itens = [["inicio", "Início", icon.casa], ["feed", "Feed", icon.feed], ["eventos", "Eventos", icon.cal], ["oracao", "Oração", icon.oracao], ["perfil", "Perfil", icon.pessoa]];
  if (isCoord()) itens.push(["coord", "Coordenação", icon.painel]);
  return `<nav class="nav" aria-label="Menu"><div class="inner">${itens.map(([r, l, i]) =>
    `<a href="#${r}" ${atual === r ? 'aria-current="page"' : ""}>${i}${l}${r === "coord" ? badgeCandidaturas() : ""}</a>`).join("")}</div></nav>`;
}
function show(html) { $app.innerHTML = html; window.scrollTo(0, 0); }
function carregando() { show(`<div class="center-screen"><img src="logo.png" alt="CN Kids" class="logo-big"><p class="muted">Carregando…</p></div>`); }

// ---------- aniversário: mensagem, versículo e banner ----------
const ANIV_PADRAO = {
  mensagem: "Hoje o CN Kids celebra a sua vida! Obrigado por servir com tanto amor às nossas crianças. Que Deus abençoe o seu novo ano.",
  versiculos: [
    { texto: "O Senhor te abençoe e te guarde; o Senhor faça resplandecer o rosto sobre ti e tenha misericórdia de ti; o Senhor sobre ti levante o rosto e te dê a paz.", ref: "Números 6:24-26" },
    { texto: "Este é o dia que o Senhor fez; regozijemo-nos e alegremo-nos nele.", ref: "Salmos 118:24" },
    { texto: "Eu te louvo porque me fizeste de modo especial e admirável.", ref: "Salmos 139:14" },
    { texto: "Que ele te conceda o desejo do teu coração e leve a efeito todos os teus planos.", ref: "Salmos 20:4" },
    { texto: "Ensina-nos a contar os nossos dias para que o nosso coração alcance sabedoria.", ref: "Salmos 90:12" },
    { texto: "Aquele que começou boa obra em vocês vai completá-la até o dia de Cristo Jesus.", ref: "Filipenses 1:6" },
    { texto: "As misericórdias do Senhor renovam-se cada manhã. Grande é a tua fidelidade.", ref: "Lamentações 3:22-23" },
    { texto: "Tu me farás conhecer a vereda da vida, a alegria plena da tua presença, eterno prazer à tua direita.", ref: "Salmos 16:11" },
    { texto: "Aqueles que esperam no Senhor renovam as suas forças. Voam alto como águias; correm e não ficam exaustos, andam e não se cansam.", ref: "Isaías 40:31" },
    { texto: "Confie no Senhor de todo o seu coração e não se apoie em seu próprio entendimento.", ref: "Provérbios 3:5" },
    { texto: "O Senhor, o seu Deus, está em seu meio, poderoso para salvar. Ele se regozijará em você com brados de alegria.", ref: "Sofonias 3:17" },
    { texto: "Não nos cansemos de fazer o bem, pois no tempo próprio colheremos, se não desanimarmos.", ref: "Gálatas 6:9" },
    { texto: "Tudo o que fizerem, façam de todo o coração, como para o Senhor.", ref: "Colossenses 3:23" },
    { texto: "Deixem vir a mim as crianças, não as impeçam; pois o Reino dos céus pertence aos que são semelhantes a elas.", ref: "Mateus 19:14" },
  ],
};
async function configAniversario() {
  try { const d = await getDoc(doc(db, "conteudo", "aniversario")); if (d.exists()) return { ...ANIV_PADRAO, ...d.data() }; } catch (e) { console.error(e); }
  return ANIV_PADRAO;
}
// Versículo automático: escolhido pelo e-mail + ano, então fica o mesmo o dia todo e muda a cada ano.
function versiculoAuto(lista, email) {
  if (!lista?.length) return { texto: "", ref: "" };
  const chave = email + new Date().getFullYear();
  let h = 0; for (const c of chave) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return lista[h % lista.length];
}
async function mensagemAniversario(email, nome, cfg) {
  cfg = cfg || await configAniversario();
  let pers = null;
  try { const p = await getDoc(doc(db, "mensagensAniversario", email)); if (p.exists()) pers = p.data(); } catch (e) { console.error(e); }
  const auto = versiculoAuto(cfg.versiculos, email);
  const temVers = pers && pers.versiculo;
  return {
    nome: primeiroNome(nome), nomeCompleto: nome,
    mensagem: (pers && pers.mensagem) || cfg.mensagem,
    versiculo: temVers ? pers.versiculo : auto.texto,
    ref: temVers ? (pers.referencia || "") : auto.ref,
    personalizada: !!pers,
  };
}
function textoWhatsApp(m) {
  return `Feliz aniversário, ${m.nome}! 🎉\n\n${m.mensagem}${m.versiculo ? `\n\n"${m.versiculo}"${m.ref ? ` (${m.ref})` : ""}` : ""}\n\nCom carinho, equipe CN Kids 💙`;
}
function quebrarLinhas(ctx, texto, largura) {
  const out = []; let linha = "";
  for (const p of String(texto).split(/\s+/)) {
    const t = linha ? linha + " " + p : p;
    if (ctx.measureText(t).width > largura && linha) { out.push(linha); linha = p; } else linha = t;
  }
  if (linha) out.push(linha);
  return out;
}
const logoImg = new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = "logo.png"; });
async function gerarBanner(m) {
  const W = 1080, H = 1350;
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const c = cv.getContext("2d");
  try { await Promise.all(["800 90px Nunito", "600 40px Nunito", "italic 600 40px Nunito"].map((f) => document.fonts.load(f))); } catch (e) {}
  c.fillStyle = "#FFFCF6"; c.fillRect(0, 0, W, H);
  // confete nas cores do logo
  const cores = ["#357BAA", "#F2C55C", "#DE6280", "#AECB64", "#5892B8", "#EC9A45"];
  let seed = 7; const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < 70; i++) {
    const zona = i % 3; // faixa de cima, faixa de baixo ou laterais (longe do texto)
    const x = zona === 2 ? (rnd() < 0.5 ? rnd() * 60 : W - rnd() * 60) : rnd() * W;
    const y = zona === 0 ? rnd() * 100 : zona === 1 ? H - rnd() * 130 : 100 + rnd() * (H - 230), r = 8 + rnd() * 16;
    c.fillStyle = cores[i % cores.length]; c.globalAlpha = 0.85;
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  }
  c.globalAlpha = 1;
  const logo = await logoImg;
  if (logo) { const lw = 420, lh = lw * logo.height / logo.width; c.drawImage(logo, (W - lw) / 2, 120, lw, lh); }
  c.textAlign = "center";
  c.fillStyle = "#B83F5E"; c.font = "800 64px Nunito, sans-serif"; c.fillText("Feliz aniversário,", W / 2, 400);
  c.fillStyle = "#2C6C99";
  let tam = 110; c.font = `800 ${tam}px Nunito, sans-serif`;
  while (c.measureText(m.nome + "!").width > W - 140 && tam > 50) { tam -= 6; c.font = `800 ${tam}px Nunito, sans-serif`; }
  c.fillText(m.nome + "!", W / 2, 400 + tam + 10);
  let y = 400 + tam + 90;
  c.fillStyle = "#1E293B"; c.font = "600 40px Nunito, sans-serif";
  for (const l of quebrarLinhas(c, m.mensagem, W - 200).slice(0, 5)) { c.fillText(l, W / 2, y); y += 54; }
  if (m.versiculo) {
    y += 30;
    const linhas = (() => { c.font = "italic 600 38px Nunito, sans-serif"; return quebrarLinhas(c, `“${m.versiculo}”`, W - 260).slice(0, 7); })();
    const boxH = 50 + linhas.length * 52 + (m.ref ? 64 : 0) + 20;
    c.fillStyle = "#FDF3DC"; const bx = 90, bw = W - 180;
    c.beginPath(); c.roundRect ? c.roundRect(bx, y, bw, boxH, 32) : c.rect(bx, y, bw, boxH); c.fill();
    c.fillStyle = "#5C3D00"; c.font = "italic 600 38px Nunito, sans-serif";
    let yy = y + 64; for (const l of linhas) { c.fillText(l, W / 2, yy); yy += 52; }
    if (m.ref) { c.font = "800 34px Nunito, sans-serif"; c.fillStyle = "#7A5200"; c.fillText(m.ref, W / 2, yy + 22); }
    y += boxH;
  }
  c.fillStyle = "#5B6472"; c.font = "700 34px Nunito, sans-serif"; c.fillText("Com carinho, equipe CN Kids", W / 2, Math.min(H - 150, y + 80));
  return await new Promise((ok) => cv.toBlob(ok, "image/png"));
}
// Gera a imagem e mostra numa janela com "Compartilhar" e "Baixar"
// (o compartilhamento precisa de um toque direto, por isso é um segundo botão).
async function compartilharBanner(m) {
  const blob = await gerarBanner(m);
  const nomeArq = `aniversario-${(m.nome || "cnkids").toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-")}.png`;
  S.banner = { file: new File([blob], nomeArq, { type: "image/png" }), texto: textoWhatsApp(m) };
  const url = URL.createObjectURL(blob);
  const podeComp = navigator.canShare && navigator.canShare({ files: [S.banner.file] });
  document.getElementById("bannerModal")?.remove();
  document.body.insertAdjacentHTML("beforeend", `<div id="bannerModal" role="dialog" aria-modal="true" aria-label="Banner de aniversário" style="position:fixed;inset:0;background:rgba(30,41,59,.7);z-index:20;display:flex;align-items:center;justify-content:center;padding:16px">
    <div class="card" style="max-width:420px;width:100%;max-height:100%;overflow:auto">
      <img src="${url}" alt="Banner de aniversário de ${esc(m.nome)}" style="width:100%;border-radius:12px">
      ${podeComp ? '<button class="btn" data-act="shareBanner">Compartilhar (WhatsApp…)</button>' : ""}
      <a class="btn ${podeComp ? "sec" : ""}" href="${url}" download="${esc(nomeArq)}">Baixar imagem</a>
      <button class="btn sec" data-act="fecharBanner">Fechar</button>
    </div></div>`);
}
acoes.shareBanner = async () => {
  try { await navigator.share({ files: [S.banner.file], text: S.banner.texto }); }
  catch (e) { if (e.name !== "AbortError") toast("Não deu para compartilhar. Use \"Baixar imagem\"."); }
};
acoes.fecharBanner = () => document.getElementById("bannerModal")?.remove();
function cardBanner(m, proprio) {
  return `<div class="card" style="background:#fff;border:3px solid #F2C55C;position:relative;overflow:hidden">
    <div aria-hidden="true" style="position:absolute;inset:0 0 auto 0;height:10px;background:linear-gradient(90deg,#357BAA 0 16%,#F2C55C 16% 33%,#DE6280 33% 50%,#AECB64 50% 66%,#5892B8 66% 83%,#EC9A45 83%)"></div>
    <span class="label-top" style="color:var(--rosa);margin-top:6px">${proprio ? "HOJE É O SEU DIA!" : "ANIVERSÁRIO"}</span>
    <h2 style="font-size:24px;color:var(--azul)">Feliz aniversário, ${esc(m.nome)}!</h2>
    <p>${esc(m.mensagem)}</p>
    ${m.versiculo ? `<div class="card amarelo" style="padding:12px 14px"><p style="font-style:italic">“${esc(m.versiculo)}”</p>${m.ref ? `<p class="small" style="font-weight:800;color:var(--amarelo-texto)">${esc(m.ref)}</p>` : ""}</div>` : ""}
    <button class="btn ${proprio ? "" : "sec"}" data-act="banner" data-email="${esc(m.email)}" data-nome="${esc(m.nomeCompleto)}">Baixar banner para compartilhar</button>
  </div>`;
}
acoes.banner = async (d) => { await compartilharBanner({ ...(await mensagemAniversario(d.email, d.nome)), email: d.email }); };
acoes.anivWhats = async (d) => {
  const w = window.open("", "_blank"); // abre já no toque, para o navegador não bloquear
  const m = await mensagemAniversario(d.email, d.nome);
  const url = "https://wa.me/?text=" + encodeURIComponent(textoWhatsApp(m));
  if (w) w.location.href = url; else location.href = url;
};

// ---------- ações (cliques e formulários) ----------
document.addEventListener("click", async (ev) => {
  const el = ev.target.closest("[data-act]");
  if (!el) return;
  const fn = acoes[el.dataset.act];
  if (!fn) return;
  ev.preventDefault();
  if (el.disabled) return;
  el.disabled = true;
  try { await fn(el.dataset, el); } catch (e) { toast(erroMsg(e)); } finally { if (document.contains(el)) el.disabled = false; }
});
document.addEventListener("submit", async (ev) => {
  const f = ev.target;
  const fn = forms[f.dataset.form];
  if (!fn) return;
  ev.preventDefault();
  const btn = f.querySelector('[type="submit"]');
  if (btn) btn.disabled = true;
  const box = f.querySelector(".erro");
  if (box) box.textContent = "";
  const vals = {};
  for (const [k, val] of new FormData(f)) vals[k] = k in vals ? [].concat(vals[k], val) : val;
  try { await fn(vals, f); }
  catch (e) { if (box) box.textContent = erroMsg(e); else toast(erroMsg(e)); }
  finally { if (btn && document.contains(btn)) btn.disabled = false; }
});
document.addEventListener("change", (ev) => { if (ev.target.id === "csv") lerCsv(ev.target.files[0]); });
window.addEventListener("hashchange", () => rota());

// ---------- login ----------
function telaLogin() {
  const m = S.loginModo;
  const titulo = m === "criar" ? "Criar senha" : m === "esqueci" ? "Recuperar senha" : "Entrar";
  show(`<div class="center-screen" style="justify-content:flex-start;padding-top:48px">
    <img src="logo.png" alt="CN Kids" class="logo-big">
    <h1>Voluntários</h1>
    <p class="muted">Entre com o mesmo e-mail que você usou no cadastro do ministério.</p>
    <button class="btn sec full" data-act="google" style="max-width:380px">${icon.google}Entrar com Google</button>
    <div class="row" style="width:100%;max-width:380px"><hr><span class="muted small">ou</span><hr></div>
    <form data-form="login" class="stack" style="width:100%;max-width:380px;text-align:left">
      <h2>${titulo}</h2>
      <div class="field"><label for="le">E-mail</label><input id="le" name="email" type="email" autocomplete="email" required></div>
      ${m !== "esqueci" ? `<div class="field"><label for="ls">Senha</label><input id="ls" name="senha" type="password" minlength="6" autocomplete="${m === "criar" ? "new-password" : "current-password"}" required></div>` : ""}
      <p class="erro"></p>
      <button class="btn full" type="submit">${m === "criar" ? "Criar senha e entrar" : m === "esqueci" ? "Enviar link por e-mail" : "Entrar"}</button>
    </form>
    <div class="stack" style="gap:0">
      ${m !== "entrar" ? '<button class="linkbtn" data-act="modo" data-m="entrar">Já tenho senha</button>' : ""}
      ${m !== "criar" ? '<button class="linkbtn" data-act="modo" data-m="criar">Primeiro acesso: criar senha</button>' : ""}
      ${m !== "esqueci" ? '<button class="linkbtn" data-act="modo" data-m="esqueci">Esqueci minha senha</button>' : ""}
    </div>
  </div>`);
}
acoes.modo = (d) => { S.loginModo = d.m; telaLogin(); };
acoes.google = async () => { await signInWithPopup(auth, new GoogleAuthProvider()); };
forms.login = async (v) => {
  const email = emailId(v.email);
  if (S.loginModo === "esqueci") { await sendPasswordResetEmail(auth, email); toast("Enviamos um link para seu e-mail."); S.loginModo = "entrar"; telaLogin(); return; }
  if (S.loginModo === "criar") { const c = await createUserWithEmailAndPassword(auth, email, v.senha); await sendEmailVerification(c.user); return; }
  await signInWithEmailAndPassword(auth, email, v.senha);
};
function telaVerificar() {
  show(`<div class="center-screen">
    <img src="logo.png" alt="CN Kids" class="logo-big">
    <h1>Confirme seu e-mail</h1>
    <p>Enviamos um link para <b>${esc(S.user.email)}</b>. Abra o e-mail (veja também o spam), clique no link e depois volte aqui.</p>
    <button class="btn" data-act="jaConfirmei">Já confirmei</button>
    <button class="linkbtn" data-act="reenviar">Reenviar e-mail</button>
    <button class="linkbtn" data-act="sair">Usar outro e-mail</button>
  </div>`);
}
acoes.jaConfirmei = async () => { await S.user.reload(); if (auth.currentUser.emailVerified) { await auth.currentUser.getIdToken(true); await iniciar(auth.currentUser); } else toast("Ainda não confirmado. Clique no link do e-mail."); };
acoes.reenviar = async () => { await sendEmailVerification(S.user); toast("E-mail reenviado."); };
acoes.sair = async () => { S.loginModo = "entrar"; history.replaceState(null, "", location.pathname + location.search); await signOut(auth); };

onAuthStateChanged(auth, (u) => iniciar(u));

async function iniciar(u) {
  S.user = u; S.me = null; S.souCoordenador = false; S.candPend = []; S.editCoord = undefined; S.addEquipe = null; cacheDir.clear();
  if (!u) { telaLogin(); return; }
  if (!u.emailVerified) { telaVerificar(); return; }
  carregando();
  try {
    const snap = await getDoc(doc(db, "voluntarios", emailId(u.email)));
    S.me = snap.exists() ? { id: snap.id, ...snap.data() } : null;
    await carregarTrilha();
    if (S.me?.status === "ativo" && S.me.dadosConfirmados) {
      sincronizarDiretorio().catch((e) => console.error(e));
      atualizarCandidaturas();
    }
  } catch (e) { show(`<div class="center-screen"><p class="erro">${esc(erroMsg(e))}</p><button class="btn" data-act="sair">Sair</button></div>`); return; }
  rota();
}

// ---------- roteamento ----------
// Se uma tela mais lenta terminar depois de uma mais nova, desenha de novo a tela atual.
let rotaSeq = 0, rotaFeita = 0;
async function rota() {
  const meu = ++rotaSeq;
  try { await rotaTela(); }
  finally {
    if (meu < rotaFeita) rota();
    else rotaFeita = meu;
  }
}
async function rotaTela() {
  if (!S.user || !S.user.emailVerified) return;
  const r = (location.hash || "#inicio").slice(1);
  if (!S.me) return telaCadastro();
  if (S.me.status === "inativo") return show(`<div class="center-screen"><img src="logo.png" alt="CN Kids" class="logo-big"><h1>Acesso desativado</h1><p>Fale com a coordenação de voluntários do CN Kids.</p><button class="btn sec" data-act="sair">Sair</button></div>`);
  if (S.me.status === "pendente") return r === "trilha" ? telaTrilha() : r === "coordenacoes" ? await telaCoordenacoes() : telaPendente();
  if (!S.me.dadosConfirmados) return telaConfirmar();
  carregando();
  try {
    if (r === "eventos") return await telaEventos();
    if (r === "trilha") return telaTrilha();
    if (r === "perfil") return await telaPerfil();
    if (r === "biblioteca") return await telaBiblioteca();
    if (r === "coordenacoes") return await telaCoordenacoes();
    if (r.startsWith("equipe/")) return await telaEquipe(decodeURIComponent(r.slice(7)));
    if (r === "oracao") return await telaOracao();
    if (r === "feed") return await telaFeed();
    if (r === "coord-checkins" && isCoord()) return await telaCheckins();
    if (r === "coord" && isCoord()) return await telaCoord();
    if (r === "coord-pessoas" && isAdmin()) return await telaPessoas();
    if (r === "coord-importar" && isAdmin()) return telaImportar();
    if (r === "coord-trilha" && isAdmin()) return telaEditarTrilha();
    if (r === "coord-aniversario" && isAdmin()) return await telaConfigAniv();
    if (r.startsWith("coord-aniv/") && isCoord()) return await telaPersonalizarAniv(decodeURIComponent(r.slice(11)));
    return await telaInicio();
  } catch (e) { show(`<div class="page"><p class="erro">${esc(erroMsg(e))}</p></div>${nav(r)}`); }
}

// ---------- formulário de dados (cadastro, confirmação e perfil) ----------
function camposDados(v = {}) {
  return `
    <div class="field"><label for="fn">Nome completo</label><input id="fn" name="nome" required value="${esc(v.nome)}" autocomplete="name"></div>
    <div class="grid2">
      <div class="field"><label for="fd">Nascimento</label><input id="fd" name="nascimento" type="date" required value="${esc(v.nascimento)}"></div>
      <div class="field"><label for="fw">WhatsApp com DDD</label><input id="fw" name="whatsapp" type="tel" inputmode="numeric" data-mask="tel" required pattern="\\(\\d{2}\\) \\d{4,5}-\\d{4}" title="Use o formato (11) 98888-7777" value="${esc(mascaraTel(v.whatsapp))}" placeholder="(11) 98888-7777" autocomplete="tel"></div>
    </div>
    <label class="row" style="font-weight:600;min-height:44px;gap:12px"><input type="checkbox" name="mostrarWhatsapp" value="1" ${v.mostrarWhatsapp ? "checked" : ""} style="width:22px;height:22px;flex-shrink:0"> Mostrar meu WhatsApp para os outros voluntários na lista das equipes</label>
    ${S.souCoordenador ? '<p class="small muted">Como você coordena uma equipe, seu WhatsApp aparece mesmo com a opção desmarcada.</p>' : ""}
    <div class="field"><label for="fi">Instagram</label><input id="fi" name="instagram" value="${esc(v.instagram)}" placeholder="@seuperfil" autocapitalize="none" autocomplete="off"></div>
    <div class="card azul" style="gap:8px">
      <div class="field"><label for="fdi">Discipulador(a)</label><input id="fdi" name="discipulador" value="${esc(v.discipulador)}" placeholder="Nome do seu discipulador(a)" ${v.semDiscipulador ? "disabled" : ""}></div>
      <div class="field"><label for="fdt">Telefone do discipulador(a) com DDD</label><input id="fdt" name="discipuladorTelefone" type="tel" inputmode="numeric" data-mask="tel" pattern="\\(\\d{2}\\) \\d{4,5}-\\d{4}" title="Use o formato (11) 98888-7777" value="${esc(mascaraTel(v.discipuladorTelefone))}" placeholder="(11) 98888-7777" ${v.semDiscipulador ? "disabled" : ""}></div>
      <label class="row" style="font-weight:600;min-height:44px;gap:12px"><input type="checkbox" name="semDiscipulador" value="1" data-sem-disc ${v.semDiscipulador ? "checked" : ""} style="width:22px;height:22px;flex-shrink:0"> Ainda não tenho discipulador(a)</label>
    </div>
    <fieldset class="field" style="border:none;padding:0;margin:0"><legend style="font-size:14px;font-weight:700;margin-bottom:6px">Cursou ou está cursando a Escola das Nações?</legend>
      <div class="row" style="gap:24px">
        <label class="row" style="font-weight:600;min-height:44px;gap:10px"><input type="radio" name="escolaNacoes" value="sim" required ${v.escolaNacoes === "sim" ? "checked" : ""} style="width:22px;height:22px"> Sim</label>
        <label class="row" style="font-weight:600;min-height:44px;gap:10px"><input type="radio" name="escolaNacoes" value="nao" ${v.escolaNacoes === "nao" ? "checked" : ""} style="width:22px;height:22px"> Não</label>
      </div>
    </fieldset>
    <fieldset class="field" style="border:none;padding:0;margin:0"><legend style="font-size:14px;font-weight:700;margin-bottom:6px">Dias e cultos em que posso servir</legend>
      <div class="stack" style="gap:2px">${[...new Set([...CULTOS, ...listaCultos(v.coordenacao)])].map((c, i) =>
        `<label class="row" style="font-weight:600;min-height:44px;gap:12px"><input type="checkbox" name="coordenacao" value="${esc(c)}" ${listaCultos(v.coordenacao).includes(c) ? "checked" : ""} style="width:22px;height:22px;flex-shrink:0"> ${esc(c)}</label>`).join("")}</div>
    </fieldset>`;
}
const dadosDe = (v) => {
  const semDisc = !!v.semDiscipulador;
  if (!semDisc && !String(v.discipulador || "").trim()) throw Object.assign(new Error(), { userMsg: "Informe seu discipulador(a) ou marque \"Ainda não tenho discipulador(a)\"." });
  return {
    nome: String(v.nome || "").trim(), nascimento: v.nascimento || "", whatsapp: mascaraTel(v.whatsapp), mostrarWhatsapp: !!v.mostrarWhatsapp, coordenacao: listaCultos(v.coordenacao),
    instagram: normInsta(v.instagram),
    semDiscipulador: semDisc,
    discipulador: semDisc ? "" : String(v.discipulador || "").trim(),
    discipuladorTelefone: semDisc ? "" : mascaraTel(v.discipuladorTelefone),
    escolaNacoes: v.escolaNacoes === "sim" ? "sim" : v.escolaNacoes === "nao" ? "nao" : "",
  };
};
// Telefone no formato (11) 98888-7777 ou (11) 3888-7777. Tira o 55 do Brasil se vier junto.
function mascaraTel(x) {
  let d = soDigitos(x);
  if (d.length > 11 && d.startsWith("55")) d = d.slice(2);
  d = d.slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}
function normInsta(x) { const t = String(x || "").trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/\/.*$/, "").replace(/^@+/, ""); return t ? "@" + t : ""; }
function fmtCadastro(p) {
  const ts = p.criadoEm?.toDate ? p.criadoEm.toDate() : null;
  if (p.cadastroForms) return p.cadastroForms + " (Forms)";
  if (!ts) return "";
  return `${pad(ts.getDate())}/${pad(ts.getMonth() + 1)}/${ts.getFullYear()} ${pad(ts.getHours())}:${pad(ts.getMinutes())}`;
}
document.addEventListener("input", (ev) => {
  const el = ev.target;
  if (el.dataset?.mask === "tel") { const end = el.selectionStart === el.value.length; el.value = mascaraTel(el.value); if (end) el.setSelectionRange(el.value.length, el.value.length); }
});
document.addEventListener("change", (ev) => {
  if (!ev.target.matches?.("[data-sem-disc]")) return;
  const f = ev.target.form;
  ["discipulador", "discipuladorTelefone"].forEach((n) => { f.elements[n].disabled = ev.target.checked; if (ev.target.checked) f.elements[n].value = ""; });
});
function detalhesPessoa(p) {
  const l = [];
  if (fmtCadastro(p)) l.push("Cadastro: " + fmtCadastro(p));
  if (p.whatsapp) l.push("WhatsApp: " + p.whatsapp);
  if (p.instagram) l.push("Instagram: " + p.instagram);
  if (p.semDiscipulador) l.push("Ainda não tem discipulador(a)");
  else if (p.discipulador) l.push("Discipulador(a): " + p.discipulador + (p.discipuladorTelefone ? " · " + p.discipuladorTelefone : ""));
  if (p.escolaNacoes) l.push("Escola das Nações: " + (p.escolaNacoes === "sim" ? "sim" : "não"));
  if (listaCultos(p.coordenacao).length) l.push("Pode servir: " + textoCultos(p.coordenacao));
  return l.map((x) => `<span class="small muted">${esc(x)}</span>`).join("");
}
// "coordenacao" guarda a lista de dias/cultos em que a pessoa pode servir (nome mantido por compatibilidade).
function listaCultos(x) {
  if (Array.isArray(x)) return x.filter(Boolean);
  const t = String(x || "").trim();
  if (!t) return [];
  if (CULTOS.includes(t)) return [t];
  // Google Forms junta várias respostas de caixa de seleção com ", "
  return t.split(/\s*[,;]\s*(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ])/).map((p) => p.trim()).filter(Boolean);
}
const textoCultos = (x) => listaCultos(x).join(" · ");

async function salvarAniversario(email, nome, nascimento) {
  const md = mmdd(nascimento);
  if (md) await setDoc(doc(db, "aniversarios", email), { nome, mmdd: md });
}

// ---------- cadastro de novo voluntário ----------
async function telaCadastro() {
  carregando();
  let slots = [];
  try { slots = await horariosLivres(); } catch (e) { console.error(e); }
  show(`<div class="page" style="padding-bottom:40px">
    <div class="row between"><img src="logo.png" alt="CN Kids" class="logo-small"><button class="linkbtn" data-act="sair">Sair</button></div>
    <h1>Quero ser voluntário</h1>
    <p class="muted">Não encontramos <b>${esc(S.user.email)}</b> no cadastro do ministério. Se você já é voluntário, saia e entre com o e-mail que usou no formulário. Se é novo, preencha abaixo.</p>
    <form data-form="cadastro" class="stack">
      ${camposDados({ nome: S.user.displayName || "" })}
      <div class="card"><h2>Agende sua entrevista</h2>
        ${slots.length ? `<p class="small muted">Horários livres na agenda dos líderes</p><div class="slots">${slots.map((s) =>
          `<button type="button" class="slot" aria-pressed="false" data-act="slot" data-id="${esc(s.id)}">${esc(s.label)}</button>`).join("")}</div>
          <input type="hidden" name="slot" id="slotSel">`
        : '<p class="small muted">Ainda não há horários disponíveis. A coordenação vai entrar em contato pelo WhatsApp.</p>'}
      </div>
      <p class="erro"></p>
      <button class="btn full" type="submit">Enviar cadastro</button>
    </form>
  </div>`);
}
acoes.slot = (d, el) => {
  document.querySelectorAll(".slot").forEach((b) => b.setAttribute("aria-pressed", "false"));
  el.setAttribute("aria-pressed", "true");
  document.getElementById("slotSel").value = d.id;
};
async function horariosLivres() {
  const snap = await getDocs(query(collection(db, "horarios"), where("quando", ">=", hojeISO()), orderBy("quando"), limit(60)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((h) => !h.reservadoPor).slice(0, 12);
}
async function reservarHorario(slotId) {
  const email = emailId(S.user.email);
  await runTransaction(db, async (tx) => {
    const ref = doc(db, "horarios", slotId);
    const h = await tx.get(ref);
    if (!h.exists() || h.data().reservadoPor) throw Object.assign(new Error("ocupado"), { code: "slot-ocupado" });
    tx.update(ref, { reservadoPor: email, reservadoNome: S.me.nome });
    tx.update(doc(db, "voluntarios", email), { entrevista: { id: slotId, label: h.data().label } });
  });
  S.me.entrevista = { id: slotId };
}
forms.cadastro = async (v) => {
  const email = emailId(S.user.email);
  const dados = dadosDe(v);
  const novo = { ...dados, email, perfil: "voluntario", status: "pendente", origem: "app", trilha: [], entrevista: null, dadosConfirmados: true, uid: S.user.uid, criadoEm: serverTimestamp() };
  await setDoc(doc(db, "voluntarios", email), novo);
  S.me = { id: email, ...novo };
  await salvarAniversario(email, dados.nome, dados.nascimento);
  if (v.slot) {
    try { await reservarHorario(v.slot); }
    catch (e) { toast(e.code === "slot-ocupado" ? "Esse horário acabou de ser ocupado. Escolha outro na próxima tela." : erroMsg(e)); }
  }
  const snap = await getDoc(doc(db, "voluntarios", email));
  S.me = { id: email, ...snap.data() };
  rota();
};

// ---------- aguardando aprovação ----------
async function telaPendente() {
  const e = S.me.entrevista;
  let slots = [];
  if (!e) { try { slots = await horariosLivres(); } catch (x) { console.error(x); } }
  show(`<div class="page">
    <div class="row between"><img src="logo.png" alt="CN Kids" class="logo-small"><button class="linkbtn" data-act="sair">Sair</button></div>
    <h1>Cadastro recebido, ${esc(primeiroNome(S.me.nome))}!</h1>
    <span class="pill">Aguardando aprovação da coordenação</span>
    ${e ? `<div class="card azul"><span class="label-top" style="color:var(--azul-escuro)">SUA ENTREVISTA</span><h2>${esc(e.label)}</h2><p class="small">Se precisar remarcar, fale com a coordenação pelo WhatsApp.</p></div>`
      : `<div class="card"><h2>Agende sua entrevista</h2>${slots.length ? `<div class="slots">${slots.map((s) =>
          `<button type="button" class="slot" data-act="reservar" data-id="${esc(s.id)}">${esc(s.label)}</button>`).join("")}</div>`
        : '<p class="small muted">Ainda não há horários livres. A coordenação vai falar com você pelo WhatsApp.</p>'}</div>`}
    <a class="card verde" href="#trilha" style="color:var(--texto)"><h2>Comece sua trilha de onboarding</h2><p class="small">Enquanto espera, conheça o ministério.</p></a>
  </div>`);
}
acoes.reservar = async (d) => {
  try { await reservarHorario(d.id); toast("Entrevista agendada!"); }
  catch (e) { toast(e.code === "slot-ocupado" ? "Esse horário acabou de ser ocupado." : erroMsg(e)); }
  const snap = await getDoc(doc(db, "voluntarios", S.me.id)); S.me = { id: S.me.id, ...snap.data() }; rota();
};

// ---------- primeiro acesso de quem veio da planilha ----------
function telaConfirmar() {
  show(`<div class="page" style="padding-bottom:40px">
    <img src="logo.png" alt="CN Kids" class="logo-small" style="align-self:flex-start">
    <h1>Bem-vindo(a) ao app!</h1>
    <p class="muted">Encontramos seu cadastro. Confira seus dados e corrija o que estiver desatualizado.</p>
    <form data-form="confirmar" class="stack">${camposDados(S.me)}<p class="erro"></p><button class="btn full" type="submit">Confirmar meus dados</button></form>
  </div>`);
}
forms.confirmar = async (v) => {
  const dados = dadosDe(v);
  await updateDoc(doc(db, "voluntarios", S.me.id), { ...dados, dadosConfirmados: true, uid: S.user.uid });
  await salvarAniversario(S.me.id, dados.nome, dados.nascimento);
  Object.assign(S.me, dados, { dadosConfirmados: true });
  sincronizarDiretorio().catch((e) => console.error(e));
  location.hash = "#inicio"; rota();
};

// ---------- início ----------
async function telaInicio() {
  const [anivSnap, devSnap, evs, mats, meusCheckins] = await Promise.all([
    getDocs(query(collection(db, "aniversarios"), where("mmdd", "==", proximosMmdd(1)[0]))),
    getDoc(doc(db, "conteudo", "devocional")),
    proximosEventos(2),
    materiaisDoMes(mesAtual()),
    meusCheckinsHoje(),
    atualizarCandidaturas(),
  ]);
  const souEu = anivSnap.docs.some((d) => d.id === S.me.id);
  const aniv = anivSnap.docs.filter((d) => d.id !== S.me.id).map((d) => d.data().nome).filter(Boolean);
  const dev = devSnap.exists() ? devSnap.data() : null;
  const feitas = (S.me.trilha || []).filter((id) => TRILHA().some((t) => t.id === id)).length;
  const prox = TRILHA().find((t) => !(S.me.trilha || []).includes(t.id));
  const msg = `Feliz aniversário${aniv.length === 1 ? ", " + primeiroNome(aniv[0]) : ""}! 🎉 Que Deus abençoe sua vida e seu serviço no CN Kids. Com carinho, equipe CN Kids.`;
  const minhaMsg = souEu ? { ...(await mensagemAniversario(S.me.id, S.me.nome)), email: S.me.id } : null;
  show(`<div class="page">
    <div class="row between">
      <div class="stack" style="gap:2px"><div class="row" style="gap:8px"><img src="logo.png" alt="CN Kids" class="logo-small"><span class="small muted" style="font-weight:800;letter-spacing:.06em">VOLUNTÁRIOS</span></div>
      <h1>Olá, ${esc(primeiroNome(S.me.nome))}!</h1></div>
    </div>
    ${cardCandidaturas()}
    ${minhaMsg ? cardBanner(minhaMsg, true) : ""}
    ${aniv.length ? `<div class="card rosa"><h2 style="color:#fff">Aniversariantes de hoje</h2><p>${esc(aniv.join(", "))}</p>
      <a class="btn branco" style="align-self:flex-start" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(msg)}">Enviar parabéns no WhatsApp</a></div>` : ""}
    ${dev ? `<div class="card amarelo"><span class="label-top" style="color:var(--amarelo-texto)">DEVOCIONAL DO DIA</span><h2>${esc(dev.titulo)}</h2>
      ${dev.referencia ? `<p class="small" style="font-weight:700">${esc(dev.referencia)}</p>` : ""}<p style="white-space:pre-line">${esc(dev.texto)}</p></div>` : ""}
    ${cardCheckin(meusCheckins)}
    ${cardMaterialMes(mats)}
    <div class="stack"><div class="row between"><h2>Próximos eventos</h2><a href="#eventos" class="small">Ver todos</a></div>
      ${evs.length ? evs.map(cardEventoMini).join("") : '<p class="muted small">Nenhum evento marcado.</p>'}</div>
    <a class="card verde" href="#trilha" style="color:var(--texto)">
      <div class="row between"><h2>Sua trilha de onboarding</h2><b style="color:var(--verde-texto)">${feitas} de ${TRILHA().length}</b></div>
      <div class="progress"><div style="width:${Math.round((feitas / Math.max(1, TRILHA().length)) * 100)}%"></div></div>
      <p class="small">${prox ? "Próxima etapa: " + esc(prox.titulo) : "Trilha concluída!"}</p></a>
    <a class="card" href="#coordenacoes" style="color:var(--texto)"><h2>Nossas coordenações</h2><p class="small muted">Veja quem serve em cada equipe e candidate-se.</p></a>
  </div>${nav("inicio")}`);
}
function dataBox(iso) { const d = new Date(iso); return `<div class="date"><b>${pad(d.getDate())}</b><span>${MESES[d.getMonth()]}</span></div>`; }
function cardEventoMini(e) {
  return `<a href="#eventos" class="card" style="flex-direction:row;align-items:center;gap:14px;color:var(--texto)">${dataBox(e.inicio)}
    <div class="stack" style="gap:2px"><b>${esc(e.titulo)}</b><span class="small muted">${esc(fmtQuando(e.inicio))}${e.local ? " · " + esc(e.local) : ""}</span></div></a>`;
}
async function proximosEventos(n, tipo) {
  // Filtra o tipo no app para não precisar de índice composto no Firestore.
  const snap = await getDocs(query(collection(db, "eventos"), where("inicio", ">=", hojeISO()), orderBy("inicio"), limit(100)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((e) => !tipo || e.tipo === tipo).slice(0, n);
}

// ---------- check-in de presença ----------
const DIA_SEMANA = { domingo: 0, segunda: 1, "terça": 2, terca: 2, quarta: 3, quinta: 4, sexta: 5, "sábado": 6, sabado: 6 };
function diaDoCulto(c) { const p = String(c).trim().split(/[\s-]/)[0].toLowerCase(); return p in DIA_SEMANA ? DIA_SEMANA[p] : -1; }
const cultosDeHoje = () => { const d = new Date().getDay(); return CULTOS.filter((c) => diaDoCulto(c) === d); };
const slug = (t) => String(t).toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
async function meusCheckinsHoje() {
  if (!cultosDeHoje().length) return [];
  const snap = await getDocs(query(collection(db, "checkins"), where("email", "==", S.me.id), where("data", "==", hojeISO())));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
function cardCheckin(feitos) {
  const hoje = cultosDeHoje();
  if (!hoje.length) return "";
  const meus = listaCultos(S.me.coordenacao);
  const ordem = [...hoje].sort((a, b) => (meus.includes(b) ? 1 : 0) - (meus.includes(a) ? 1 : 0));
  return `<div class="card verde"><span class="label-top" style="color:var(--verde-texto)">CHECK-IN DE HOJE</span>
    <p class="small">Chegou para servir? Marque sua presença no culto.</p>
    ${ordem.map((c) => {
      const f = feitos.find((x) => x.culto === c);
      const hora = f?.em?.toDate ? `${pad(f.em.toDate().getHours())}:${pad(f.em.toDate().getMinutes())}` : "";
      return f ? `<div class="row between" style="background:#fff;border-radius:12px;padding:8px 12px"><span><b>${esc(c)}</b><br><span class="small" style="color:var(--verde-texto);font-weight:800">Presença marcada${hora ? " às " + hora : ""}</span></span>
          <button class="linkbtn small" data-act="desfazerCheckin" data-id="${esc(f.id)}">Desfazer</button></div>`
        : `<button class="btn ${meus.includes(c) ? "" : "sec"}" data-act="checkin" data-culto="${esc(c)}">Fazer check-in · ${esc(c.replace(/^[^-]+-\s*/, ""))}</button>`;
    }).join("")}</div>`;
}
acoes.checkin = async (d) => {
  const id = `${hojeISO()}__${slug(d.culto)}__${S.me.id}`;
  await setDoc(doc(db, "checkins", id), { email: S.me.id, nome: S.me.nome, culto: d.culto, data: hojeISO(), em: serverTimestamp() });
  toast("Presença marcada. Bom culto!"); rota();
};
acoes.desfazerCheckin = async (d) => { if (!confirm("Desfazer o check-in?")) return; await deleteDoc(doc(db, "checkins", d.id)); rota(); };

async function telaCheckins() {
  const data = S.checkinData || hojeISO();
  const snap = await getDocs(query(collection(db, "checkins"), where("data", "==", data)));
  const lista = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const cultos = [...new Set([...CULTOS.filter((c) => lista.some((x) => x.culto === c)), ...lista.map((x) => x.culto)])];
  const hora = (x) => x.em?.toDate ? `${pad(x.em.toDate().getHours())}:${pad(x.em.toDate().getMinutes())}` : "";
  show(`<div class="page">
    <a href="#coord" class="small">← Coordenação</a>
    <h1>Check-ins de presença</h1>
    <form data-form="checkinData" class="row" style="align-items:flex-end">
      <div class="field" style="flex:1"><label for="cd">Dia</label><input id="cd" name="data" type="date" value="${data}" required></div>
      <button class="btn small" type="submit">Ver</button>
    </form>
    <p class="small muted">${lista.length} check-in${lista.length === 1 ? "" : "s"} em ${esc(fmtData(data))}</p>
    ${cultos.length ? cultos.map((c) => {
      const p = lista.filter((x) => x.culto === c).sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"));
      return `<div class="card" style="gap:0"><h2 style="margin-bottom:6px">${esc(c)} <span class="pill azul" style="vertical-align:middle">${p.length}</span></h2>
        ${p.map((x) => `<div class="person"><div class="info"><b>${esc(x.nome)}</b><span class="small muted">${esc(hora(x))}</span></div>
          <button class="linkbtn small" style="color:var(--erro)" data-act="desfazerCheckin" data-id="${esc(x.id)}" aria-label="Remover check-in de ${esc(x.nome)}">Remover</button></div>`).join("")}</div>`;
    }).join("") : '<p class="muted">Nenhum check-in nesse dia.</p>'}
    <div class="card"><h2>Baixar planilha</h2><p class="small muted">Todos os check-ins de um mês, para abrir no Excel ou no Google Planilhas.</p>
      <form data-form="checkinCsv" class="row" style="align-items:flex-end">
        <div class="field" style="flex:1"><label for="cm2">Mês</label><input id="cm2" name="mes" type="month" value="${data.slice(0, 7)}" required></div>
        <button class="btn small" type="submit">Baixar</button>
      </form></div>
  </div>${nav("coord")}`);
}
forms.checkinData = (v) => { S.checkinData = v.data; rota(); };
forms.checkinCsv = async (v) => {
  const snap = await getDocs(query(collection(db, "checkins"), where("data", ">=", v.mes + "-01"), where("data", "<=", v.mes + "-31"), orderBy("data")));
  const linhas = [["Data", "Culto", "Nome", "E-mail", "Hora"]];
  snap.docs.map((d) => d.data()).sort((a, b) => (a.data + a.culto + a.nome).localeCompare(b.data + b.culto + b.nome, "pt-BR")).forEach((x) => {
    const h = x.em?.toDate ? `${pad(x.em.toDate().getHours())}:${pad(x.em.toDate().getMinutes())}` : "";
    linhas.push([fmtData(x.data), x.culto, x.nome, x.email, h]);
  });
  const csv = "\uFEFF" + linhas.map((l) => l.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(";")).join("\r\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = `checkins-${v.mes}.csv`; document.body.appendChild(a); a.click(); a.remove();
  toast(`${linhas.length - 1} check-ins exportados.`);
};

// ---------- feed de fotos e vídeos ----------
// Fotos são reduzidas no celular e guardadas no próprio banco (plano gratuito, sem Storage).
// Vídeos entram por link do YouTube ou do Google Drive.
async function reduzirFoto(file, maxLado = 1000, alvoBytes = 170000) {
  const img = await new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = erro; i.src = URL.createObjectURL(file); });
  const esc_ = Math.min(1, maxLado / Math.max(img.width, img.height));
  const cv = document.createElement("canvas"); cv.width = Math.round(img.width * esc_); cv.height = Math.round(img.height * esc_);
  cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
  let q = 0.8, url = cv.toDataURL("image/jpeg", q);
  while (url.length * 0.75 > alvoBytes && q > 0.35) { q -= 0.1; url = cv.toDataURL("image/jpeg", q); }
  return url;
}
function youtubeId(link) {
  const m = String(link).match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/i);
  return m ? m[1] : "";
}
async function telaFeed() {
  S.feedLimite = S.feedLimite || 6;
  const snap = await getDocs(query(collection(db, "posts"), orderBy("criadoEm", "desc"), limit(S.feedLimite + 1)));
  const posts = snap.docs.slice(0, S.feedLimite).map((d) => ({ id: d.id, ...d.data() }));
  const curt = await Promise.all(posts.map(async (p) => (await getDocs(collection(db, "posts", p.id, "curtidas"))).docs.map((d) => d.id)));
  const quando = (t) => { const d = t?.toDate ? t.toDate() : new Date(); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
  show(`<div class="page">
    <h1>Feed</h1>
    ${isCoord() ? `<details class="card"><summary style="cursor:pointer;font-weight:800">Nova postagem</summary>
      <form data-form="post" class="stack" style="margin-top:10px">
        <div class="field"><label for="pt">Texto</label><textarea id="pt" name="texto" maxlength="1500" placeholder="Ex.: Culto de domingo, 10h baby"></textarea></div>
        <div class="field"><label for="pf">Fotos (até 4)</label><input id="pf" name="fotos" type="file" accept="image/*" multiple></div>
        <div class="field"><label for="pv2">Link de vídeo (YouTube ou Google Drive, opcional)</label><input id="pv2" name="video" type="url" placeholder="https://youtube.com/…"></div>
        <p class="small muted">Antes de postar fotos de crianças, confira se a família autorizou o uso de imagem.</p>
        <p class="erro"></p><button class="btn" type="submit">Publicar</button>
      </form></details>` : ""}
    ${posts.map((p, i) => {
      const yt = youtubeId(p.video);
      const euCurti = curt[i].includes(S.me.id);
      return `<div class="card" style="padding:14px">
        <div class="row between"><div class="stack" style="gap:0"><b>${esc(p.autorNome)}</b><span class="small muted">${quando(p.criadoEm)}</span></div>
          ${isCoord() ? `<button class="linkbtn small" style="color:var(--erro)" data-act="apagarPost" data-id="${esc(p.id)}">Apagar</button>` : ""}</div>
        ${p.texto ? `<p style="white-space:pre-line">${esc(p.texto)}</p>` : ""}
        ${(p.fotos || []).length ? `<div style="display:grid;grid-template-columns:repeat(${p.fotos.length === 1 ? 1 : 2},minmax(0,1fr));gap:4px">${p.fotos.map((f, j) =>
          `<img src="${esc(f)}" alt="Foto ${j + 1} da postagem" loading="lazy" style="width:100%;${p.fotos.length === 1 ? "" : "aspect-ratio:1/1;"}object-fit:cover;border-radius:10px">`).join("")}</div>` : ""}
        ${yt ? `<div style="position:relative;padding-top:56.25%;border-radius:12px;overflow:hidden"><iframe src="https://www.youtube-nocookie.com/embed/${yt}" title="Vídeo" style="position:absolute;inset:0;width:100%;height:100%;border:0" allow="encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>`
          : p.video ? `<a class="btn sec" href="${esc(p.video)}" target="_blank" rel="noopener">Assistir ao vídeo</a>` : ""}
        <div class="row"><button class="slot" style="min-height:40px;padding:0 12px" aria-pressed="${euCurti}" data-act="curtir" data-id="${esc(p.id)}" data-v="${euCurti ? 1 : 0}" aria-label="Curtir${curt[i].length ? ", " + curt[i].length : ""}">❤️ ${curt[i].length || ""}</button></div>
      </div>`;
    }).join("")}
    ${!posts.length ? '<p class="muted">Nenhuma postagem ainda.</p>' : ""}
    ${snap.size > S.feedLimite ? '<button class="btn sec" data-act="feedMais">Ver mais</button>' : ""}
  </div>${nav("feed")}`);
}
acoes.feedMais = () => { S.feedLimite += 6; rota(); };
acoes.curtir = async (d) => {
  const ref = doc(db, "posts", d.id, "curtidas", S.me.id);
  if (d.v === "1") await deleteDoc(ref); else await setDoc(ref, { em: serverTimestamp() });
  rota();
};
acoes.apagarPost = async (d) => { if (!confirm("Apagar esta postagem?")) return; await deleteDoc(doc(db, "posts", d.id)); toast("Postagem apagada."); rota(); };
forms.post = async (v, f) => {
  const arquivos = [...f.querySelector("#pf").files].slice(0, 4);
  const video = String(v.video || "").trim();
  if (video && !/^https:\/\//i.test(video)) throw Object.assign(new Error(), { userMsg: "O link do vídeo precisa começar com https://" });
  if (!arquivos.length && !video && !String(v.texto || "").trim()) throw Object.assign(new Error(), { userMsg: "Escreva algo, escolha fotos ou coloque um link de vídeo." });
  toast(arquivos.length ? "Preparando as fotos…" : "Publicando…");
  const fotos = [];
  for (const a of arquivos) fotos.push(await reduzirFoto(a, 1000, arquivos.length > 2 ? 150000 : 200000));
  await addDoc(collection(db, "posts"), { autorEmail: S.me.id, autorNome: S.me.nome, texto: String(v.texto || "").trim(), fotos, video, criadoEm: serverTimestamp() });
  S.feedLimite = 6; toast("Postagem publicada!"); rota();
};

// ---------- pedidos de oração ----------
const REACOES = [["🙏", "Orei por você"], ["❤️", "Carinho"], ["🙌", "Glória a Deus"], ["🤗", "Abraço"]];
async function telaOracao() {
  const [pub, meus, todosCoord] = await Promise.all([
    getDocs(query(collection(db, "oracoes"), where("publico", "==", true))),
    getDocs(query(collection(db, "oracoes"), where("autorEmail", "==", S.me.id))),
    isCoord() ? getDocs(collection(db, "oracoes")) : Promise.resolve(null),
  ]);
  const mapa = new Map();
  for (const sn of [pub, meus, todosCoord].filter(Boolean)) sn.docs.forEach((d) => mapa.set(d.id, { id: d.id, ...d.data() }));
  const limite = Date.now() - 120 * 864e5; // últimos 4 meses
  const lista = [...mapa.values()].filter((o) => !o.criadoEm?.toMillis || o.criadoEm.toMillis() > limite)
    .sort((a, b) => (b.criadoEm?.toMillis?.() ?? Date.now()) - (a.criadoEm?.toMillis?.() ?? Date.now()));
  const extra = await Promise.all(lista.map(async (o) => {
    const [r, c] = await Promise.all([getDocs(collection(db, "oracoes", o.id, "reacoes")), getDocs(collection(db, "oracoes", o.id, "comentarios"))]);
    const reacoes = r.docs.map((d) => ({ email: d.id, ...d.data() }));
    const coments = c.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => !x.oculto || isCoord())
      .sort((a, b) => (a.em?.toMillis?.() ?? 0) - (b.em?.toMillis?.() ?? 0));
    return { reacoes, coments };
  }));
  const quando = (t) => { const d = t?.toDate ? t.toDate() : new Date(); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  show(`<div class="page">
    <h1>Pedidos de oração</h1>
    <details class="card" ${lista.length ? "" : "open"}><summary style="cursor:pointer;font-weight:800">Fazer um pedido de oração</summary>
      <form data-form="oracao" class="stack" style="margin-top:10px">
        <div class="field"><label for="ot">Seu pedido</label><textarea id="ot" name="texto" required maxlength="1000"></textarea></div>
        <fieldset class="field" style="border:none;padding:0;margin:0"><legend style="font-size:14px;font-weight:700;margin-bottom:4px">Quem pode ver</legend>
          <label class="row" style="font-weight:600;min-height:44px;gap:10px"><input type="radio" name="visibilidade" value="todos" checked style="width:22px;height:22px"> Todos os voluntários</label>
          <label class="row" style="font-weight:600;min-height:44px;gap:10px"><input type="radio" name="visibilidade" value="coordenacao" style="width:22px;height:22px"> Só a coordenação</label></fieldset>
        <p class="erro"></p><button class="btn" type="submit">Publicar pedido</button>
      </form></details>
    ${lista.map((o, i) => {
      const { reacoes, coments } = extra[i];
      const minha = reacoes.find((r) => r.email === S.me.id)?.emoji;
      const meu = o.autorEmail === S.me.id;
      return `<div class="card" ${o.oculto ? 'style="opacity:.6"' : ""}>
        <div class="row between"><div class="stack" style="gap:0"><b>${esc(o.autorNome)}</b><span class="small muted">${quando(o.criadoEm)}</span></div>
          <div class="row" style="gap:4px">${o.visibilidade === "coordenacao" ? '<span class="pill azul">Só coordenação</span>' : ""}${o.respondida ? '<span class="pill verde">Oração respondida</span>' : ""}${o.oculto ? '<span class="pill">Oculto</span>' : ""}</div></div>
        <p style="white-space:pre-line">${esc(o.texto)}</p>
        <div class="row" style="flex-wrap:wrap;gap:6px">${REACOES.map(([e, l]) => {
          const n = reacoes.filter((r) => r.emoji === e).length;
          return `<button class="slot" style="min-height:40px;padding:0 10px;font-size:15px" aria-pressed="${minha === e}" aria-label="${l}${n ? ", " + n : ""}" title="${l}" data-act="reagir" data-id="${esc(o.id)}" data-e="${e}" data-minha="${minha === e ? 1 : 0}">${e}${n ? " " + n : ""}</button>`;
        }).join("")}</div>
        <details><summary class="small" style="cursor:pointer;font-weight:700">Comentários (${coments.length})</summary>
          <div class="stack" style="gap:6px;margin-top:6px">${coments.map((c) => `<div style="background:var(--fundo);border-radius:10px;padding:8px 10px${c.oculto ? ";opacity:.6" : ""}"><b class="small">${esc(c.autorNome)}</b>
            <p class="small" style="white-space:pre-line">${esc(c.texto)}</p>
            ${c.autorEmail === S.me.id || isCoord() ? `<button class="linkbtn small" style="padding:0;min-height:28px;color:var(--erro)" data-act="apagarComent" data-o="${esc(o.id)}" data-id="${esc(c.id)}">Apagar</button>` : ""}</div>`).join("")}
            <form data-form="comentario" data-id="${esc(o.id)}" class="row" style="align-items:flex-end"><div class="field" style="flex:1"><label for="c_${esc(o.id)}" class="small">Escreva um comentário</label><input id="c_${esc(o.id)}" name="texto" required maxlength="500"></div><button class="btn small" type="submit">Enviar</button></form>
          </div></details>
        <div class="row" style="flex-wrap:wrap;gap:4px 14px">
          ${meu ? `<button class="linkbtn small" data-act="respondida" data-id="${esc(o.id)}" data-v="${o.respondida ? 0 : 1}">${o.respondida ? "Desmarcar respondida" : "Marcar como respondida"}</button>` : ""}
          ${isCoord() && !meu ? `<button class="linkbtn small" data-act="ocultarOracao" data-id="${esc(o.id)}" data-v="${o.oculto ? 0 : 1}" data-vis="${esc(o.visibilidade)}">${o.oculto ? "Mostrar de novo" : "Ocultar"}</button>` : ""}
          ${meu || isCoord() ? `<button class="linkbtn small" style="color:var(--erro)" data-act="apagarOracao" data-id="${esc(o.id)}">Apagar</button>` : ""}
        </div>
      </div>`;
    }).join("")}
    ${!lista.length ? '<p class="muted">Nenhum pedido ainda. Seja o primeiro a compartilhar.</p>' : ""}
  </div>${nav("oracao")}`);
}
forms.oracao = async (v) => {
  const vis = v.visibilidade === "coordenacao" ? "coordenacao" : "todos";
  await addDoc(collection(db, "oracoes"), { autorEmail: S.me.id, autorNome: S.me.nome, texto: v.texto.trim(), visibilidade: vis, publico: vis === "todos", oculto: false, respondida: false, criadoEm: serverTimestamp() });
  toast("Pedido publicado. Estamos orando com você!"); rota();
};
acoes.reagir = async (d) => {
  const ref = doc(db, "oracoes", d.id, "reacoes", S.me.id);
  if (d.minha === "1") await deleteDoc(ref); else await setDoc(ref, { emoji: d.e, nome: S.me.nome });
  rota();
};
forms.comentario = async (v, f) => {
  await addDoc(collection(db, "oracoes", f.dataset.id, "comentarios"), { autorEmail: S.me.id, autorNome: S.me.nome, texto: v.texto.trim(), em: serverTimestamp() });
  rota();
};
acoes.apagarComent = async (d) => { if (!confirm("Apagar este comentário?")) return; await deleteDoc(doc(db, "oracoes", d.o, "comentarios", d.id)); rota(); };
acoes.respondida = async (d) => { await updateDoc(doc(db, "oracoes", d.id), { respondida: d.v === "1" }); rota(); };
acoes.ocultarOracao = async (d) => {
  const oculto = d.v === "1";
  await updateDoc(doc(db, "oracoes", d.id), { oculto, publico: !oculto && d.vis === "todos" }); rota();
};
acoes.apagarOracao = async (d) => { if (!confirm("Apagar este pedido de oração?")) return; await deleteDoc(doc(db, "oracoes", d.id)); toast("Pedido apagado."); rota(); };

// ---------- diretório: o que os outros voluntários podem ver (nome, foto e, com permissão, WhatsApp) ----------
// O cadastro completo continua visível só para a própria pessoa e a coordenação.
const erroUsuario = (msg) => Object.assign(new Error(msg), { userMsg: msg });
const cacheDir = new Map(); // e-mail -> { nome, foto, whatsapp } já lido nesta sessão
async function lerDiretorio(emails) {
  await Promise.all([...new Set(emails)].filter((e) => !cacheDir.has(e)).map(async (e) => {
    try { const d = await getDoc(doc(db, "diretorio", e)); cacheDir.set(e, d.exists() ? d.data() : {}); }
    catch (x) { console.error(x); }
  }));
}
async function coordenacoesQueCuida(email) {
  const s = await getDocs(query(collection(db, "coordenacoes"), where("coordenadoresEmails", "array-contains", email)));
  return s.docs.map((d) => ({ id: d.id, ...d.data() }));
}
// Mantém o próprio registro do diretório igual ao perfil. Quem coordena uma equipe sempre mostra o WhatsApp.
async function sincronizarDiretorio(novaFoto) {
  const ref = doc(db, "diretorio", S.me.id);
  const [snap, cuida] = await Promise.all([getDoc(ref), isCoord() ? coordenacoesQueCuida(S.me.id) : []]);
  S.souCoordenador = cuida.length > 0;
  const atual = snap.exists() ? snap.data() : {};
  const novo = {
    nome: S.me.nome, foto: novaFoto ?? atual.foto ?? "",
    whatsapp: S.me.mostrarWhatsapp || S.souCoordenador ? S.me.whatsapp || "" : "",
  };
  if (!snap.exists() || Object.keys(novo).some((k) => novo[k] !== atual[k])) await setDoc(ref, novo);
  cacheDir.set(S.me.id, novo);
}
function avatar(email, nome, tam = 48) {
  const foto = cacheDir.get(email)?.foto;
  if (foto) return `<img class="avatar" src="${esc(foto)}" alt="" style="width:${tam}px;height:${tam}px">`;
  const p = String(nome || "?").trim().split(/\s+/);
  const ini = (p[0][0] || "?") + (p.length > 1 ? p[p.length - 1][0] : "");
  return `<span class="avatar" aria-hidden="true" style="width:${tam}px;height:${tam}px;font-size:${Math.round(tam * 0.36)}px">${esc(ini.toUpperCase())}</span>`;
}
function linhaPessoa(email, nome, sub = "", extra = "") {
  const d = cacheDir.get(email) || {};
  const n = d.nome || nome;
  return `<div class="person">${avatar(email, n)}<div class="info"><b style="white-space:normal">${esc(n)}</b>${sub ? `<span class="small muted">${sub}</span>` : ""}${extra}</div>
    ${d.whatsapp && email !== S.me.id ? `<a class="btn small sec" href="https://wa.me/55${esc(soDigitos(d.whatsapp))}" target="_blank" rel="noopener" aria-label="Chamar ${esc(n)} no WhatsApp">WhatsApp</a>` : ""}</div>`;
}
// Recorta a foto num quadrado central pequeno, para caber no banco gratuito.
async function fotoPerfil(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, erro) => {
      const i = new Image(); i.onload = () => ok(i); i.src = url;
      i.onerror = () => erro(erroUsuario("Não conseguimos abrir essa foto. Tente outra, em JPG ou PNG."));
    });
    const L = 256, lado = Math.min(img.width, img.height);
    const cv = document.createElement("canvas"); cv.width = L; cv.height = L;
    const c = cv.getContext("2d"); c.imageSmoothingQuality = "high"; c.fillStyle = "#fff"; c.fillRect(0, 0, L, L);
    c.drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, L, L);
    let q = 0.85, out = cv.toDataURL("image/jpeg", q);
    while (out.length > 40000 && q > 0.35) { q -= 0.1; out = cv.toDataURL("image/jpeg", q); }
    return out;
  } finally { URL.revokeObjectURL(url); }
}
document.addEventListener("change", async (ev) => {
  if (ev.target.id !== "fotoPerfil" || !ev.target.files[0]) return;
  try {
    toast("Preparando a foto…");
    await sincronizarDiretorio(await fotoPerfil(ev.target.files[0]));
    toast("Foto salva.");
    const box = document.getElementById("boxFoto"); if (box) box.outerHTML = blocoFoto();
  } catch (e) { toast(erroMsg(e)); }
});
acoes.removerFoto = async () => {
  if (!confirm("Remover sua foto?")) return;
  await sincronizarDiretorio(""); document.getElementById("boxFoto").outerHTML = blocoFoto(); toast("Foto removida.");
};
function blocoFoto() {
  const tem = !!cacheDir.get(S.me.id)?.foto;
  return `<div class="row" id="boxFoto" style="gap:16px">${avatar(S.me.id, S.me.nome, 88)}
    <div class="stack" style="gap:4px;align-items:flex-start"><label class="btn small sec" for="fotoPerfil">${tem ? "Trocar foto" : "Escolher foto"}</label>
      <input id="fotoPerfil" type="file" accept="image/jpeg,image/png,image/webp" class="so-leitor">
      ${tem ? '<button type="button" class="linkbtn small" style="padding:4px 0" data-act="removerFoto">Remover foto</button>' : '<span class="small muted">Aparece nas equipes em que você serve.</span>'}</div></div>`;
}

// ---------- coordenações e equipes ----------
// coordenacoes/{id}: apresentação + coordenadores [{email, nome, desde}] (só o super administrador vincula).
// coordenacoes/{id}/equipe/{e-mail}: status pendente | ativo | recusado | cancelado | saiu,
//   "desde"/"ate" (AAAA-MM-DD) e "historico" com as passagens anteriores (base dos relatórios).
const cuidaDe = (c) => isAdmin() || (isCoord() && (c.coordenadoresEmails || []).includes(S.me.id));
const refVinculo = (cid, email) => doc(db, "coordenacoes", cid, "equipe", email);
const porNome = (a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR");
async function listarCoordenacoes() {
  const snap = await getDocs(collection(db, "coordenacoes"));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.ordem ?? 99) - (b.ordem ?? 99) || porNome(a, b));
}
async function meuVinculo(cid) { const d = await getDoc(refVinculo(cid, S.me.id)); return d.exists() ? d.data() : null; }
async function voluntariosAtivos() {
  const s = await getDocs(query(collection(db, "voluntarios"), where("status", "==", "ativo")));
  return s.docs.map((d) => ({ id: d.id, ...d.data() })).sort(porNome);
}
// Lista com busca e caixas de seleção. "marcados" são os e-mails já escolhidos.
function seletorPessoas(pessoas, nome, marcados = []) {
  return `<div class="stack" data-seletor>
    <input type="search" data-filtro placeholder="Buscar pelo nome" aria-label="Buscar pelo nome">
    <div class="lista-sel">${pessoas.map((p) => `<label class="row" data-n="${esc(semAcento(p.nome))}"><input type="checkbox" name="${nome}" value="${esc(p.id)}" ${marcados.includes(p.id) ? "checked" : ""}> <span>${esc(p.nome)}</span></label>`).join("") || '<p class="small muted">Ninguém para mostrar.</p>'}</div></div>`;
}
const semAcento = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
document.addEventListener("input", (ev) => {
  if (!ev.target.matches?.("[data-filtro]")) return;
  const q = semAcento(ev.target.value.trim());
  ev.target.closest("[data-seletor]").querySelectorAll("[data-n]").forEach((l) => { l.style.display = l.dataset.n.includes(q) ? "" : "none"; });
});

function blocoMinhaSituacao(c, v) {
  if ((c.coordenadoresEmails || []).includes(S.me.id)) return '<span class="pill azul">Você coordena esta equipe</span>';
  if (v?.status === "ativo") return `<span class="pill verde">Você serve aqui${v.desde ? " desde " + esc(fmtData(v.desde)) : ""}</span>`;
  if (v?.status === "pendente") return `<div class="row between"><span class="pill">Candidatura enviada</span><button class="linkbtn small" data-act="cancelarCandidatura" data-id="${esc(c.id)}">Cancelar</button></div>${botoesAvisar(c)}`;
  return `${v?.status === "recusado" ? '<p class="small muted">Sua candidatura não foi aceita desta vez. Converse com a coordenação da equipe.</p>' : ""}
    <button class="btn small" data-act="candidatar" data-id="${esc(c.id)}">Quero servir aqui</button>`;
}
acoes.candidatar = async (d) => {
  await setDoc(refVinculo(d.id, S.me.id), { nome: S.me.nome, status: "pendente", pedidoEm: serverTimestamp() }, { merge: true });
  toast("Candidatura enviada! A coordenação da equipe vai avaliar.");
  // abre a página da equipe, onde o botão para avisar no WhatsApp fica logo no topo
  const destino = "#equipe/" + encodeURIComponent(d.id);
  if (location.hash === destino) rota(); else location.hash = destino;
};
acoes.cancelarCandidatura = async (d) => {
  if (!confirm("Cancelar sua candidatura?")) return;
  await updateDoc(refVinculo(d.id, S.me.id), { status: "cancelado" }); toast("Candidatura cancelada."); rota();
};

async function telaCoordenacoes() {
  const lista = await listarCoordenacoes();
  const ativo = S.me.status === "ativo";
  const ed = S.editCoord; // id em edição, "novo" ou undefined
  const [vinculos, pessoas] = await Promise.all([
    ativo ? Promise.all(lista.map((c) => meuVinculo(c.id))) : [],
    ed && isAdmin() ? voluntariosAtivos() : null,
    ativo ? lerDiretorio(lista.flatMap((c) => c.coordenadoresEmails || [])) : null,
  ]);
  const form = (c = {}) => `<form data-form="coordenacao" data-id="${esc(c.id || "")}" class="stack card azul">
    <div class="field"><label for="cn">Nome da coordenação</label><input id="cn" name="nome" required maxlength="80" value="${esc(c.nome)}" placeholder="Ex.: Berçário"></div>
    ${pessoas ? `<fieldset class="field" style="border:none;padding:0;margin:0"><legend style="font-size:14px;font-weight:700;margin-bottom:6px">Quem coordena (pode ser mais de uma pessoa)</legend>${seletorPessoas(
      [...pessoas].sort((a, b) => (c.coordenadoresEmails || []).includes(b.id) - (c.coordenadoresEmails || []).includes(a.id)), "coordenadores", c.coordenadoresEmails)}</fieldset>` : ""}
    ${(c.coordenadores || []).length && !pessoas ? "" : `<div class="field"><label for="cl">${pessoas ? "Ou escreva o nome, se a pessoa ainda não está no app" : "Quem lidera"}</label><input id="cl" name="lider" maxlength="120" value="${esc(c.lider)}"></div>`}
    <div class="field"><label for="cd2">Sobre a coordenação</label><textarea id="cd2" name="descricao" maxlength="1000">${esc(c.descricao)}</textarea></div>
    <div class="grid2"><div class="field"><label for="cw">WhatsApp da equipe (opcional)</label><input id="cw" name="whatsapp" type="tel" inputmode="numeric" data-mask="tel" value="${esc(c.whatsapp)}" placeholder="(11) 98888-7777"></div>
    <div class="field"><label for="co">Ordem na lista</label><input id="co" name="ordem" type="number" min="1" max="99" value="${esc(c.ordem ?? lista.length + 1)}"></div></div>
    <div class="field"><label for="cf">Link de uma imagem de capa (opcional)</label><input id="cf" name="foto" type="url" value="${esc(c.foto)}" placeholder="https://…"></div>
    <p class="erro"></p>
    <div class="row" style="flex-wrap:wrap"><button class="btn small" type="submit">Salvar</button><button type="button" class="btn small sec" data-act="editCoord" data-id="">Cancelar</button>
    ${c.id && isAdmin() ? `<button type="button" class="btn small perigo" data-act="apagarCoord" data-id="${esc(c.id)}">Apagar</button>` : ""}</div>
  </form>`;
  show(`<div class="page">
    <a href="#${ativo ? "inicio" : "trilha"}" class="small">← Voltar</a>
    <h1>Nossas coordenações</h1>
    <p class="muted">${ativo ? "Veja quem serve em cada equipe e candidate-se àquelas com que você se identifica." : "Conheça quem cuida de cada área do CN Kids."}</p>
    ${lista.map((c, i) => ed === c.id ? form(c) : `<div class="card">
      ${c.foto ? `<img src="${esc(c.foto)}" alt="" style="width:100%;max-height:200px;object-fit:cover;border-radius:12px" referrerpolicy="no-referrer" onerror="this.remove()">` : ""}
      <h2>${esc(c.nome)}</h2>
      ${blocoLideranca(c)}
      ${c.descricao ? `<p class="small" style="white-space:pre-line">${esc(c.descricao)}</p>` : ""}
      ${ativo ? blocoMinhaSituacao(c, vinculos[i]) : ""}
      <div class="row" style="flex-wrap:wrap">
        ${ativo ? `<a class="btn small sec" href="#equipe/${encodeURIComponent(c.id)}">${cuidaDe(c) ? "Gerenciar equipe" : "Ver equipe"}</a>` : ""}
        ${botaoWhatsEquipe(c)}
        ${isCoord() ? `<button class="btn small sec" data-act="editCoord" data-id="${esc(c.id)}">Editar</button>` : ""}
      </div></div>`).join("")}
    ${!lista.length ? '<p class="muted">As coordenações ainda não foram cadastradas.</p>' : ""}
    ${isCoord() ? (ed === "novo" ? form() : '<button class="btn sec" data-act="editCoord" data-id="novo">+ Adicionar coordenação</button>') : ""}
  </div>${ativo ? nav("inicio") : ""}`);
}
// Coordenações antigas, ainda sem coordenador vinculado, continuam mostrando o nome escrito.
function blocoLideranca(c) {
  const l = c.coordenadores || [];
  if (!l.length) return c.lider ? `<p class="small"><b>Liderança:</b> ${esc(c.lider)}</p>` : "";
  return `<div>${l.map((p) => linhaPessoa(p.email, p.nome, "Coordenação")).join("")}</div>`;
}
function botaoWhatsEquipe(c) {
  const n = soDigitos(c.whatsapp);
  if (!n || (c.coordenadoresEmails || []).some((e) => soDigitos(cacheDir.get(e)?.whatsapp) === n)) return ""; // já aparece ao lado do coordenador
  return `<a class="btn small sec" href="https://wa.me/55${esc(n)}" target="_blank" rel="noopener">WhatsApp da equipe</a>`;
}
acoes.editCoord = (d) => { S.editCoord = d.id || undefined; rota(); };
acoes.apagarCoord = async (d) => {
  if (!confirm("Apagar esta coordenação? A lista de quem serve nela e o histórico também serão apagados.")) return;
  const eq = await getDocs(collection(db, "coordenacoes", d.id, "equipe"));
  const c = await getDoc(doc(db, "coordenacoes", d.id));
  for (const v of eq.docs) await deleteDoc(v.ref);
  await deleteDoc(doc(db, "coordenacoes", d.id));
  for (const e of c.data()?.coordenadoresEmails || []) await esconderWhatsapp(e);
  S.editCoord = undefined; toast("Coordenação apagada."); rota();
};
// Quem deixa de coordenar volta a mostrar o WhatsApp só se tiver escolhido isso no perfil.
async function esconderWhatsapp(email) {
  if ((await coordenacoesQueCuida(email)).length) return;
  const [v, dir] = await Promise.all([getDoc(doc(db, "voluntarios", email)), getDoc(doc(db, "diretorio", email))]);
  if (dir.exists() && dir.data().whatsapp && !(v.data()?.status === "ativo" && v.data()?.mostrarWhatsapp)) await updateDoc(dir.ref, { whatsapp: "" });
  cacheDir.delete(email);
}
forms.coordenacao = async (v, f) => {
  const foto = String(v.foto || "").trim();
  if (foto && !/^https:\/\//i.test(foto)) throw erroUsuario("O link da imagem precisa começar com https://");
  const dados = { nome: v.nome.trim(), descricao: (v.descricao || "").trim(), whatsapp: mascaraTel(v.whatsapp), ordem: +v.ordem || 99, foto };
  if ("lider" in v) dados.lider = v.lider.trim();
  const ref = f.dataset.id ? doc(db, "coordenacoes", f.dataset.id) : doc(collection(db, "coordenacoes"));
  const b = writeBatch(db);
  let removidos = [], novos = [];
  if (isAdmin()) {
    const emails = [].concat(v.coordenadores || []);
    const antes = f.dataset.id ? (await getDoc(ref)).data()?.coordenadores || [] : [];
    removidos = antes.filter((a) => !emails.includes(a.email)).map((a) => a.email);
    const entram = emails.filter((e) => !antes.some((a) => a.email === e));
    novos = await Promise.all(entram.map(async (e) => { const d = await getDoc(doc(db, "voluntarios", e)); return { ...d.data(), id: e }; }));
    const promover = novos.filter((p) => p.perfil === "voluntario");
    if (promover.length && !confirm(`${promover.map((p) => p.nome).join(", ")}: para cuidar da equipe, o perfil de acesso passa a ser Coordenador(a), que vê os dados dos voluntários e aprova cadastros. Confirmar?`)) return;
    promover.forEach((p) => b.update(doc(db, "voluntarios", p.id), { perfil: "coordenador" }));
    dados.coordenadores = [...antes.filter((a) => emails.includes(a.email)), ...novos.map((p) => ({ email: p.id, nome: p.nome, desde: hojeISO() }))];
    dados.coordenadoresEmails = dados.coordenadores.map((c) => c.email);
    for (const p of novos) {
      // quem coordena também faz parte da equipe e mostra o WhatsApp
      b.set(doc(db, "diretorio", p.id), { nome: p.nome, whatsapp: p.whatsapp || "" }, { merge: true });
      const vin = f.dataset.id ? await getDoc(refVinculo(ref.id, p.id)) : null;
      if (vin?.data()?.status !== "ativo") b.set(refVinculo(ref.id, p.id), entradaNaEquipe(p.nome, hojeISO()), { merge: true });
    }
  }
  if (f.dataset.id) b.update(ref, dados); else b.set(ref, dados);
  await b.commit();
  novos.forEach((p) => cacheDir.delete(p.id));
  for (const e of removidos) await esconderWhatsapp(e);
  S.editCoord = undefined; toast("Coordenação salva."); rota();
};

const entradaNaEquipe = (nome, desde) => ({ nome, status: "ativo", desde, ate: null, por: S.me.id, decididoEm: serverTimestamp() });
const saidaDaEquipe = (v) => ({ status: "saiu", ate: hojeISO(), por: S.me.id, decididoEm: serverTimestamp(), historico: arrayUnion({ desde: v.desde || "", ate: hojeISO() }) });
async function telaEquipe(cid) {
  const cs = await getDoc(doc(db, "coordenacoes", cid));
  if (!cs.exists()) { location.hash = "#coordenacoes"; return; }
  const c = { id: cid, ...cs.data() };
  const gere = cuidaDe(c);
  const col = collection(db, "coordenacoes", cid, "equipe");
  // Voluntários só podem consultar quem está ativo; candidaturas e saídas ficam com a coordenação da equipe.
  const [snap, meu] = await Promise.all([getDocs(gere ? col : query(col, where("status", "==", "ativo"))), meuVinculo(cid)]);
  const todos = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort(porNome);
  const lideres = c.coordenadores || [];
  const ativos = todos.filter((v) => v.status === "ativo" && !lideres.some((l) => l.email === v.id));
  const pend = todos.filter((v) => v.status === "pendente");
  const adicionando = gere && S.addEquipe === cid;
  const [candidatos] = await Promise.all([
    adicionando ? voluntariosAtivos() : null,
    lerDiretorio([...lideres.map((l) => l.email), ...ativos.map((v) => v.id), ...pend.map((v) => v.id)]),
    Promise.all(pend.map(comCadastro)),
  ]);
  const jaTem = new Set([...ativos.map((v) => v.id), ...lideres.map((l) => l.email)]);
  show(`<div class="page">
    <a href="#coordenacoes" class="small">← Coordenações</a>
    <h1>${esc(c.nome)}</h1>
    ${blocoMinhaSituacao(c, meu)}
    ${botaoWhatsEquipe(c)}
    ${blocoLideranca(c) ? `<div class="card" style="gap:4px"><h2>Coordenação</h2>${lideres.length ? lideres.map((l) => linhaPessoa(l.email, l.nome)).join("") : `<p>${esc(c.lider)}</p>`}</div>` : ""}
    ${gere && pend.length ? `<div class="card amarelo" style="gap:4px"><h2>Candidaturas</h2>${pend.map((v) => linhaCandidatura(c, v)).join("")}</div>` : ""}
    <div class="card" style="gap:4px"><h2>Quem serve aqui (${ativos.length})</h2>
      ${ativos.map((v) => linhaPessoa(v.id, v.nome, gere ? "" : v.desde ? "Desde " + esc(fmtData(v.desde)) : "", gere ? `
        <span class="row small" style="flex-wrap:wrap;gap:4px 12px"><label style="font-weight:600" class="row">Desde <input type="date" data-desde="${esc(v.id)}" data-c="${esc(cid)}" value="${esc(v.desde)}" max="${hojeISO()}" style="width:auto;padding:4px 8px;font-size:14px"></label>
        <button class="linkbtn small" style="color:var(--erro);padding:4px 0" data-act="removerDaEquipe" data-c="${esc(cid)}" data-id="${esc(v.id)}" data-nome="${esc(v.nome)}">Remover</button></span>` : "")).join("")
        || `<p class="small muted">${gere ? "Ninguém ainda. Adicione quem já serve nesta equipe." : "Ninguém por aqui ainda."}</p>`}
    </div>
    ${gere ? (adicionando ? `<form class="card azul" data-form="addEquipe" data-id="${esc(cid)}"><h2>Adicionar pessoas</h2>
        <p class="small muted">Marque quem já serve nesta equipe. Você pode escolher várias pessoas de uma vez.</p>
        ${seletorPessoas(candidatos.filter((p) => !jaTem.has(p.id)), "pessoas")}
        <div class="field"><label for="dsd">Serve desde</label><input id="dsd" name="desde" type="date" required max="${hojeISO()}" value="${hojeISO()}"></div>
        <p class="erro"></p><div class="row"><button class="btn small" type="submit">Adicionar</button><button type="button" class="btn small sec" data-act="abrirAddEquipe" data-id="">Cancelar</button></div></form>`
      : `<button class="btn sec" data-act="abrirAddEquipe" data-id="${esc(cid)}">+ Adicionar pessoas</button>`) : ""}
  </div>${nav(gere && S.me.perfil !== "voluntario" ? "coord" : "inicio")}`);
}
async function comCadastro(v) {
  try { const d = await getDoc(doc(db, "voluntarios", v.id)); if (d.exists()) v.cad = d.data(); } catch (e) { console.error(e); }
}
function linhaCandidatura(c, v) {
  const p = v.cad || {};
  return `<div class="person" style="flex-wrap:wrap">${avatar(v.id, v.nome)}<div class="info" style="flex:1 1 calc(100% - 60px)"><b style="white-space:normal">${esc(v.nome)}</b>
      <span class="small muted">${esc(c.nome)}</span>
      ${p.whatsapp ? `<a class="small" href="https://wa.me/55${esc(soDigitos(p.whatsapp))}" target="_blank" rel="noopener">${esc(p.whatsapp)}</a>` : ""}
      ${v.cad ? `<details><summary class="small" style="cursor:pointer;font-weight:700;padding:4px 0">Ver dados</summary><div class="stack" style="gap:2px">${detalhesPessoa(p)}</div></details>` : ""}</div>
    <div class="row" style="gap:4px"><button class="btn small" data-act="decidir" data-v="ativo" data-c="${esc(c.id)}" data-id="${esc(v.id)}">Aprovar</button>
    <button class="btn small perigo" data-act="decidir" data-v="recusado" data-c="${esc(c.id)}" data-id="${esc(v.id)}">Recusar</button></div></div>`;
}
acoes.decidir = async (d) => {
  if (d.v === "recusado" && !confirm("Recusar esta candidatura?")) return;
  const ref = refVinculo(d.c, d.id);
  await runTransaction(db, async (tx) => {
    const v = await tx.get(ref);
    if (v.data()?.status !== "pendente") throw erroUsuario("Essa candidatura já foi respondida ou cancelada.");
    tx.update(ref, d.v === "ativo" ? entradaNaEquipe(v.data().nome, hojeISO()) : { status: "recusado", por: S.me.id, decididoEm: serverTimestamp() });
  });
  toast(d.v === "ativo" ? "Candidatura aprovada." : "Candidatura recusada."); await atualizarCandidaturas(); rota();
};
acoes.abrirAddEquipe = (d) => { S.addEquipe = d.id || null; rota(); };
acoes.removerDaEquipe = async (d) => {
  if (!confirm(`Remover ${d.nome} desta equipe? O período em que serviu fica guardado.`)) return;
  const ref = refVinculo(d.c, d.id);
  await runTransaction(db, async (tx) => { const v = await tx.get(ref); if (v.data()?.status === "ativo") tx.update(ref, saidaDaEquipe(v.data())); });
  toast("Pessoa removida da equipe."); rota();
};
forms.addEquipe = async (v, f) => {
  const emails = [].concat(v.pessoas || []);
  if (!emails.length) throw erroUsuario("Marque pelo menos uma pessoa.");
  const nomes = Object.fromEntries((await voluntariosAtivos()).map((p) => [p.id, p.nome]));
  // Lotes pequenos: as regras do banco conferem o cadastro de cada pessoa, e há um limite por lote.
  for (let i = 0; i < emails.length; i += 8) {
    const b = writeBatch(db);
    emails.slice(i, i + 8).filter((e) => nomes[e]).forEach((e) => b.set(refVinculo(f.dataset.id, e), entradaNaEquipe(nomes[e], v.desde), { merge: true }));
    await b.commit();
  }
  S.addEquipe = null; toast(emails.length === 1 ? "Pessoa adicionada." : `${emails.length} pessoas adicionadas.`); await atualizarCandidaturas(); rota();
};
document.addEventListener("change", async (ev) => {
  const el = ev.target;
  if (!el.dataset?.desde || !el.value) return;
  try { await updateDoc(refVinculo(el.dataset.c, el.dataset.desde), { desde: el.value }); toast("Data atualizada."); }
  catch (e) { toast(erroMsg(e)); }
});
// Aviso de candidaturas: número na aba Coordenação e cartão no Início.
const badgeCandidaturas = () => { const n = (S.candPend || []).length; return `<span class="badge" id="badgeCand" ${n ? "" : "hidden"} aria-label="${n} ${n === 1 ? "candidatura" : "candidaturas"} aguardando resposta">${n > 99 ? "99+" : n}</span>`; };
async function candidaturasPendentes(coords) {
  const lista = (await Promise.all(coords.map(async (c) => (await getDocs(query(collection(db, "coordenacoes", c.id, "equipe"), where("status", "==", "pendente")))).docs.map((d) => ({ c, v: { id: d.id, ...d.data() } }))))).flat();
  S.candPend = lista.map((x) => x.c.nome);
  const b = document.getElementById("badgeCand"); if (b) b.outerHTML = badgeCandidaturas();
  return lista;
}
async function atualizarCandidaturas() {
  if (!isCoord()) return;
  try { await candidaturasPendentes((await listarCoordenacoes()).filter(cuidaDe)); } catch (e) { console.error(e); }
}
function cardCandidaturas() {
  const n = (S.candPend || []).length;
  if (!isCoord() || !n) return "";
  return `<a class="card amarelo" href="#coord" style="color:var(--texto)"><h2>${n === 1 ? "1 candidatura aguardando" : `${n} candidaturas aguardando`}</h2>
    <p class="small">${esc([...new Set(S.candPend)].join(", "))}. Toque para responder.</p></a>`;
}
// Depois de se candidatar, a pessoa pode avisar quem coordena com a mensagem já escrita.
function botoesAvisar(c) {
  const contatos = (c.coordenadores || []).map((l) => ({ nome: cacheDir.get(l.email)?.nome || l.nome, tel: soDigitos(cacheDir.get(l.email)?.whatsapp) })).filter((x) => x.tel);
  if (!contatos.length && soDigitos(c.whatsapp)) contatos.push({ nome: "", tel: soDigitos(c.whatsapp) });
  return contatos.map((x) => {
    const txt = `Olá${x.nome ? ", " + primeiroNome(x.nome) : ""}! Aqui é ${S.me.nome}. Acabei de me candidatar pelo app para servir na equipe ${c.nome}. Você pode ver minha candidatura aqui: ${location.origin}${location.pathname}#coord`;
    return `<a class="btn small" href="https://wa.me/55${esc(x.tel)}?text=${encodeURIComponent(txt)}" target="_blank" rel="noopener">Avisar ${x.nome ? esc(primeiroNome(x.nome)) : "a equipe"} no WhatsApp</a>`;
  }).join("");
}
// Painel da coordenação: equipes de quem está logado e candidaturas esperando resposta.
async function cardEquipes() {
  const minhas = (await listarCoordenacoes()).filter(cuidaDe);
  const pend = await candidaturasPendentes(minhas);
  await Promise.all([lerDiretorio(pend.map((x) => x.v.id)), ...pend.map((x) => comCadastro(x.v))]);
  return `<div class="card"><h2>Equipes</h2>
    ${pend.length ? `<p class="small"><b>Candidaturas aguardando resposta: ${pend.length}</b></p>${pend.map((x) => linhaCandidatura(x.c, x.v)).join("")}` : minhas.length ? '<p class="small muted">Nenhuma candidatura aguardando resposta.</p>' : ""}
    ${minhas.map((c) => `<a class="btn small sec" href="#equipe/${encodeURIComponent(c.id)}">${esc(c.nome)}</a>`).join("")
      || `<p class="small muted">${isAdmin() ? 'Nenhuma coordenação cadastrada. <a href="#coordenacoes">Cadastrar</a>' : "Você ainda não está vinculado(a) a uma coordenação. Peça a um super administrador(a)."}</p>`}
  </div>`;
}
// Ao desativar alguém ou tirar o perfil de coordenador, encerra os vínculos com as equipes.
async function deixarDeCoordenar(email) {
  for (const c of await coordenacoesQueCuida(email)) {
    await updateDoc(doc(db, "coordenacoes", c.id), { coordenadores: c.coordenadores.filter((x) => x.email !== email), coordenadoresEmails: c.coordenadoresEmails.filter((e) => e !== email) });
  }
  await esconderWhatsapp(email);
}
async function sairDasEquipes(email) {
  for (const c of await listarCoordenacoes()) {
    const v = await getDoc(refVinculo(c.id, email));
    if (v.data()?.status === "ativo") await updateDoc(v.ref, saidaDaEquipe(v.data()));
    else if (v.data()?.status === "pendente") await updateDoc(v.ref, { status: "recusado", por: S.me.id, decididoEm: serverTimestamp() });
  }
}

// ---------- material do mês e biblioteca ----------
const NOMES_MES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const mesAtual = () => hojeISO().slice(0, 7);
const nomeMes = (ym) => { const [y, m] = String(ym).split("-"); return `${NOMES_MES[+m - 1] || ""} de ${y}`; };
async function materiaisDoMes(ym) {
  const snap = await getDocs(query(collection(db, "materiais"), where("mes", "==", ym)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.titulo).localeCompare(String(b.titulo), "pt-BR"));
}
function itemMaterial(m, podeApagar) {
  return `<div class="person"><div class="info"><b style="white-space:normal">${esc(m.titulo)}</b>${m.descricao ? `<span class="small muted" style="white-space:pre-line">${esc(m.descricao)}</span>` : ""}</div>
    <div class="stack" style="gap:4px;align-items:flex-end"><a class="btn small" href="${esc(m.link)}" target="_blank" rel="noopener">Abrir</a>
    ${podeApagar ? `<button class="linkbtn small" style="color:var(--erro);padding:0;min-height:32px" data-act="apagarMaterial" data-id="${esc(m.id)}">Apagar</button>` : ""}</div></div>`;
}
function cardMaterialMes(mats) {
  if (!mats.length && !isCoord()) return `<a class="card azul" href="#biblioteca" style="color:var(--texto)"><h2>Biblioteca de materiais</h2><p class="small">Materiais de ministração dos meses anteriores.</p></a>`;
  return `<div class="card azul"><span class="label-top" style="color:var(--azul-escuro)">MATERIAL DE MINISTRAÇÃO · ${esc(nomeMes(mesAtual()).toUpperCase())}</span>
    ${mats.length ? `<div class="card" style="padding:4px 14px;gap:0">${mats.map((m) => itemMaterial(m, false)).join("")}</div>` : '<p class="small">Nenhum material publicado para este mês ainda.</p>'}
    <div class="row between"><a href="#biblioteca" class="small">Ver biblioteca</a>${isCoord() ? '<a href="#biblioteca" class="small">+ Publicar material</a>' : ""}</div></div>`;
}
async function telaBiblioteca() {
  const snap = await getDocs(query(collection(db, "materiais"), orderBy("mes", "desc")));
  const todos = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const meses = [...new Set(todos.map((m) => m.mes))];
  show(`<div class="page">
    <a href="#inicio" class="small">← Início</a>
    <h1>Biblioteca</h1>
    <p class="muted">Materiais de ministração, organizados por mês.</p>
    ${isCoord() ? `<details class="card" ${todos.length ? "" : "open"}><summary style="cursor:pointer;font-weight:800">Publicar material</summary>
      <form data-form="material" class="stack" style="margin-top:10px">
        <div class="field"><label for="mt">Título</label><input id="mt" name="titulo" required maxlength="120" placeholder="Ex.: Lição 1 · A criação"></div>
        <div class="grid2"><div class="field"><label for="mm">Mês</label><input id="mm" name="mes" type="month" required value="${mesAtual()}"></div>
        <div class="field"><label for="ml">Link</label><input id="ml" name="link" type="url" required placeholder="https://drive.google.com/…"></div></div>
        <div class="field"><label for="md">Descrição (opcional)</label><textarea id="md" name="descricao" maxlength="500" style="min-height:70px"></textarea></div>
        <p class="small muted">No Google Drive, deixe o arquivo como "Qualquer pessoa com o link".</p>
        <p class="erro"></p><button class="btn" type="submit">Publicar</button>
      </form></details>` : ""}
    ${meses.length ? meses.map((ym) => `<div class="card" style="gap:0"><h2 style="margin-bottom:6px">${esc(nomeMes(ym))}${ym === mesAtual() ? ' <span class="pill verde" style="vertical-align:middle">mês atual</span>' : ""}</h2>
      ${todos.filter((m) => m.mes === ym).map((m) => itemMaterial(m, isCoord())).join("")}</div>`).join("")
      : '<p class="muted">Nenhum material publicado ainda.</p>'}
  </div>${nav("inicio")}`);
}
forms.material = async (v) => {
  const link = String(v.link || "").trim();
  if (!/^https:\/\//i.test(link)) throw Object.assign(new Error(), { userMsg: "O link precisa começar com https://" });
  if (!/^\d{4}-\d{2}$/.test(v.mes)) throw Object.assign(new Error(), { userMsg: "Escolha o mês." });
  await addDoc(collection(db, "materiais"), { titulo: v.titulo.trim(), mes: v.mes, link, descricao: (v.descricao || "").trim(), criadoPor: S.me.id, criadoEm: serverTimestamp() });
  toast("Material publicado."); rota();
};
acoes.apagarMaterial = async (d) => { if (!confirm("Apagar este material da biblioteca?")) return; await deleteDoc(doc(db, "materiais", d.id)); toast("Material apagado."); rota(); };

// ---------- eventos ----------
async function telaEventos() {
  const aba = S.eventosAba;
  const evs = await proximosEventos(30, aba);
  const email = S.me.id;
  const pres = await Promise.all(evs.map(async (e) => {
    if (!e.comPresenca) return null;
    const s = await getDocs(collection(db, "eventos", e.id, "presencas"));
    const p = { total: s.size, vou: s.docs.some((d) => d.id === email), nomes: s.docs.map((d) => d.data().nome), respostas: {}, minhas: {} };
    if (e.perguntas?.length) {
      try {
        if (isCoord()) (await getDocs(collection(db, "eventos", e.id, "respostas"))).docs.forEach((d) => { p.respostas[d.id] = d.data(); });
        else if (p.vou) { const r = await getDoc(doc(db, "eventos", e.id, "respostas", email)); if (r.exists()) p.respostas[email] = r.data(); }
      } catch (x) { console.error(x); }
      p.minhas = p.respostas[email]?.respostas || {};
    }
    return p;
  }));
  S.eventosCache = Object.fromEntries(evs.map((e, i) => [e.id, { e, p: pres[i] }]));
  show(`<div class="page">
    <h1>Eventos</h1>
    <div class="tabs"><button data-act="aba" data-a="cnkids" aria-pressed="${aba === "cnkids"}">CN Kids</button><button data-act="aba" data-a="igreja" aria-pressed="${aba === "igreja"}">Igreja</button></div>
    ${evs.length ? evs.map((e, i) => cardEvento(e, pres[i])).join("") : '<p class="muted">Nenhum evento marcado.</p>'}
    ${isCoord() ? `<details class="card"><summary style="cursor:pointer;font-weight:800">Novo evento</summary>
      <form data-form="evento" class="stack" style="margin-top:10px">
        <div class="field"><label for="et">Título</label><input id="et" name="titulo" required></div>
        <div class="grid2"><div class="field"><label for="ei">Data e hora</label><input id="ei" name="inicio" type="datetime-local" required></div>
        <div class="field"><label for="el">Local</label><input id="el" name="local"></div></div>
        <div class="field"><label for="ed">Descrição</label><textarea id="ed" name="descricao"></textarea></div>
        <div class="field"><label for="ety">Calendário</label><select id="ety" name="tipo"><option value="cnkids" ${aba === "cnkids" ? "selected" : ""}>CN Kids</option><option value="igreja" ${aba === "igreja" ? "selected" : ""}>Igreja</option></select></div>
        <label class="row" style="font-weight:600"><input type="checkbox" name="comPresenca" checked style="width:auto"> Voluntários confirmam presença</label>
        <div class="field"><label for="eq">Perguntas da inscrição (opcional, uma por linha)</label>
          <textarea id="eq" name="perguntas" style="min-height:110px" placeholder="*Tamanho da camiseta | P; M; G; GG&#10;Tem alguma restrição alimentar?&#10;Vai levar acompanhante? | Sim; Não"></textarea>
          <span class="small muted">Comece com * para obrigatória. Para opções, use | e separe com ; (ex.: Vai de carro? | Sim; Não).</span></div>
        <p class="erro"></p><button class="btn" type="submit">Publicar evento</button>
      </form></details>` : ""}
  </div>${nav("eventos")}`);
}
function cardEvento(e, p) {
  const perg = e.perguntas || [];
  const abrindo = S.inscrevendo === e.id;
  let acao = "";
  if (p) {
    acao = `<div class="row between"><span class="small muted">${p.total} confirmado${p.total === 1 ? "" : "s"}</span>
      ${p.vou ? `<button class="btn small sec" data-act="presenca" data-id="${esc(e.id)}" data-vou="1">Presença confirmada</button>`
        : perg.length ? (abrindo ? "" : `<button class="btn small" data-act="abrirInscricao" data-id="${esc(e.id)}">Inscrever-se</button>`)
        : `<button class="btn small" data-act="presenca" data-id="${esc(e.id)}" data-vou="0">Confirmar presença</button>`}</div>
      ${p.vou && perg.length && !abrindo ? `<button class="linkbtn small" style="align-self:flex-start;padding:4px 0" data-act="abrirInscricao" data-id="${esc(e.id)}">Ver ou editar minhas respostas</button>` : ""}
      ${abrindo ? formInscricao(e, p.minhas) : ""}
      ${isCoord() && p.total ? `<details><summary class="small" style="cursor:pointer;font-weight:700">Ver inscritos (${p.total})</summary>
        ${perg.length ? `<div class="table-wrap" style="margin-top:8px"><table><tr><th>Nome</th>${perg.map((q) => `<th>${esc(q.texto)}</th>`).join("")}</tr>
          ${Object.entries(p.respostas).map(([em, r]) => `<tr><td>${esc(r.nome || em)}</td>${perg.map((q) => `<td>${esc(r.respostas?.[q.id] || "")}</td>`).join("")}</tr>`).join("")}</table></div>
          <button class="btn small sec" style="margin-top:8px" data-act="csvEvento" data-id="${esc(e.id)}">Baixar planilha</button>`
        : `<p class="small">${esc(p.nomes.join(", "))}</p>`}</details>` : ""}`;
  }
  return `<div class="card">
    <div class="row" style="gap:14px">${dataBox(e.inicio)}<div class="stack" style="gap:2px"><b>${esc(e.titulo)}</b><span class="small muted">${esc(fmtQuando(e.inicio))}${e.local ? " · " + esc(e.local) : ""}</span></div></div>
    ${e.descricao ? `<p class="small" style="white-space:pre-line">${esc(e.descricao)}</p>` : ""}
    ${acao}
    ${isCoord() ? `<button class="linkbtn small" style="align-self:flex-start;color:var(--erro)" data-act="apagarEvento" data-id="${esc(e.id)}">Apagar evento</button>` : ""}
  </div>`;
}
function formInscricao(e, minhas) {
  return `<form data-form="inscricao" data-id="${esc(e.id)}" class="stack card azul" style="gap:12px">
    <b>Inscrição</b>
    ${e.perguntas.map((q, i) => q.opcoes?.length
      ? `<fieldset class="field" style="border:none;padding:0;margin:0"><legend style="font-size:14px;font-weight:700;margin-bottom:4px">${esc(q.texto)}${q.obrigatoria ? " *" : ""}</legend>
          <div class="row" style="flex-wrap:wrap;gap:4px 16px">${q.opcoes.map((o) => `<label class="row" style="font-weight:600;min-height:44px;gap:8px"><input type="radio" name="q_${esc(q.id)}" value="${esc(o)}" ${q.obrigatoria ? "required" : ""} ${minhas[q.id] === o ? "checked" : ""} style="width:22px;height:22px"> ${esc(o)}</label>`).join("")}</div></fieldset>`
      : `<div class="field"><label for="q${i}">${esc(q.texto)}${q.obrigatoria ? " *" : ""}</label><input id="q${i}" name="q_${esc(q.id)}" maxlength="300" ${q.obrigatoria ? "required" : ""} value="${esc(minhas[q.id])}"></div>`).join("")}
    <p class="erro"></p>
    <div class="row"><button class="btn small" type="submit">Confirmar inscrição</button><button type="button" class="btn small sec" data-act="fecharInscricao">Cancelar</button></div>
  </form>`;
}
function lerPerguntas(txt) {
  return String(txt || "").split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 15).map((l, i) => {
    const obrigatoria = l.startsWith("*"); if (obrigatoria) l = l.slice(1).trim();
    const [texto, ops] = l.split("|");
    const opcoes = ops ? ops.split(";").map((o) => o.trim()).filter(Boolean) : [];
    return { id: "p" + (i + 1), texto: texto.trim(), obrigatoria, opcoes };
  }).filter((q) => q.texto);
}
acoes.aba = (d) => { S.eventosAba = d.a; S.inscrevendo = null; rota(); };
acoes.abrirInscricao = (d) => { S.inscrevendo = d.id; rota(); };
acoes.fecharInscricao = () => { S.inscrevendo = null; rota(); };
acoes.presenca = async (d) => {
  const ref = doc(db, "eventos", d.id, "presencas", S.me.id);
  if (d.vou === "1") {
    if (!confirm("Cancelar sua presença neste evento?")) return;
    await deleteDoc(ref);
    await deleteDoc(doc(db, "eventos", d.id, "respostas", S.me.id)).catch(() => {});
  } else await setDoc(ref, { nome: S.me.nome, em: serverTimestamp() });
  rota();
};
forms.inscricao = async (v, f) => {
  const id = f.dataset.id;
  const e = S.eventosCache[id].e;
  const respostas = {};
  for (const q of e.perguntas) respostas[q.id] = String(v["q_" + q.id] || "").trim();
  const b = writeBatch(db);
  b.set(doc(db, "eventos", id, "presencas", S.me.id), { nome: S.me.nome, em: serverTimestamp() });
  b.set(doc(db, "eventos", id, "respostas", S.me.id), { nome: S.me.nome, respostas, em: serverTimestamp() });
  await b.commit();
  S.inscrevendo = null; toast("Inscrição confirmada!"); rota();
};
acoes.csvEvento = (d) => {
  const { e, p } = S.eventosCache[d.id];
  const linhas = [["Nome", "E-mail", ...e.perguntas.map((q) => q.texto)],
    ...Object.entries(p.respostas).map(([em, r]) => [r.nome, em, ...e.perguntas.map((q) => r.respostas?.[q.id] || "")])];
  const csv = "﻿" + linhas.map((l) => l.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(";")).join("\r\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = `inscricoes-${slug(e.titulo)}.csv`; document.body.appendChild(a); a.click(); a.remove();
};
acoes.apagarEvento = async (d) => { if (!confirm("Apagar este evento?")) return; await deleteDoc(doc(db, "eventos", d.id)); toast("Evento apagado."); rota(); };
forms.evento = async (v) => {
  await addDoc(collection(db, "eventos"), { titulo: v.titulo.trim(), inicio: v.inicio, local: (v.local || "").trim(), descricao: (v.descricao || "").trim(), tipo: v.tipo, comPresenca: !!v.comPresenca, perguntas: v.comPresenca ? lerPerguntas(v.perguntas) : [], criadoPor: S.me.id });
  S.eventosAba = v.tipo; toast("Evento publicado."); rota();
};

// ---------- trilha ----------
function telaTrilha() {
  const feitas = new Set(S.me.trilha || []);
  const atual = TRILHA().find((t) => !feitas.has(t.id));
  const n = TRILHA().filter((t) => feitas.has(t.id)).length;
  show(`<div class="page">
    ${S.me.status === "pendente" ? '<a href="#inicio" class="small">← Voltar</a>' : ""}
    <h1>Trilha de onboarding</h1>
    <a href="#coordenacoes" class="small">Conheça as coordenações do CN Kids →</a>
    <p class="muted">${TRILHA().length} passos para você chegar pronto ao seu primeiro dia de serviço.</p>
    <div class="row"><div class="progress" style="background:var(--linha)"><div style="width:${Math.round((n / Math.max(1, TRILHA().length)) * 100)}%"></div></div><b style="color:var(--verde-texto)">${n} de ${TRILHA().length}</b></div>
    ${TRILHA().map((t, i) => {
      const feito = feitas.has(t.id); const eAtual = atual && atual.id === t.id;
      return `<div class="step ${feito ? "feito" : eAtual ? "atual" : ""}">
        <div class="dot">${feito ? icon.check : i + 1}</div>
        <div class="stack" style="gap:4px;flex:1"><b>${esc(t.titulo)}</b><p class="small muted">${esc(t.texto)}</p>
          ${t.link ? `<a class="small" href="${esc(t.link)}" target="_blank" rel="noopener">Abrir material</a>` : ""}
          <button class="linkbtn small" style="align-self:flex-start;padding:6px 0" data-act="etapa" data-id="${esc(t.id)}">${feito ? "Desmarcar" : "Marcar como concluída"}</button></div>
      </div>`;
    }).join("")}
  </div>${S.me.status === "pendente" ? "" : nav("trilha")}`);
}
acoes.etapa = async (d) => {
  const set = new Set(S.me.trilha || []);
  set.has(d.id) ? set.delete(d.id) : set.add(d.id);
  const trilha = [...set];
  await updateDoc(doc(db, "voluntarios", S.me.id), { trilha });
  S.me.trilha = trilha; telaTrilha();
};

// ---------- perfil ----------
async function telaPerfil() {
  try { await sincronizarDiretorio(); } catch (e) { console.error(e); }
  show(`<div class="page">
    <h1>Meu perfil</h1>
    <div class="row" style="flex-wrap:wrap"><a class="btn small sec" href="#trilha">Minha trilha de onboarding</a><a class="btn small sec" href="#biblioteca">Biblioteca</a><a class="btn small sec" href="#coordenacoes">Coordenações</a></div>
    ${blocoFoto()}
    <span class="pill azul">${esc(PERFIS[S.me.perfil] || S.me.perfil)}</span>
    <p class="small muted">${esc(S.me.id)}</p>
    <form data-form="perfil" class="stack">${camposDados(S.me)}<p class="erro"></p><button class="btn" type="submit">Salvar</button></form>
    <hr><button class="btn sec" data-act="sair">Sair do app</button>
  </div>${nav("perfil")}`);
}
forms.perfil = async (v) => {
  const dados = dadosDe(v);
  await updateDoc(doc(db, "voluntarios", S.me.id), dados);
  await salvarAniversario(S.me.id, dados.nome, dados.nascimento);
  Object.assign(S.me, dados);
  await sincronizarDiretorio(); toast("Dados salvos.");
};

// ---------- coordenação ----------
async function telaCoord() {
  const semana = proximosMmdd(7);
  const [pendSnap, anivSnap, horSnap, devSnap, equipesHtml] = await Promise.all([
    getDocs(query(collection(db, "voluntarios"), where("status", "==", "pendente"))),
    getDocs(query(collection(db, "aniversarios"), where("mmdd", "in", semana))),
    getDocs(query(collection(db, "horarios"), where("quando", ">=", hojeISO()), orderBy("quando"))),
    getDoc(doc(db, "conteudo", "devocional")),
    cardEquipes(),
  ]);
  const pend = pendSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const aniv = anivSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => semana.indexOf(a.mmdd) - semana.indexOf(b.mmdd));
  await Promise.all(aniv.map(async (a) => { try { a.pers = (await getDoc(doc(db, "mensagensAniversario", a.id))).exists(); } catch (e) { a.pers = false; } }));
  const hor = horSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const dev = devSnap.exists() ? devSnap.data() : {};
  const hoje = semana[0];
  show(`<div class="page">
    <h1>Coordenação</h1>
    <span class="pill">${esc(PERFIS[S.me.perfil])}</span>
    <div class="grid3">
      <div class="tile"><b>${pend.length}</b><span>aguardando aprovação</span></div>
      <div class="tile"><b>${hor.filter((h) => h.reservadoPor).length}</b><span>entrevistas marcadas</span></div>
      <div class="tile"><b>${aniv.length}</b><span>aniversários na semana</span></div>
    </div>

    <div class="card"><h2>Aguardando aprovação</h2>
      ${pend.length ? pend.map((p) => `<div class="person"><div class="info"><b>${esc(p.nome)}</b>
        <span class="small muted">Entrevista: ${esc(p.entrevista?.label || "não marcada")}</span>
        ${detalhesPessoa(p)}
        <span class="small"><a href="https://wa.me/55${esc(soDigitos(p.whatsapp))}" target="_blank" rel="noopener">${esc(p.whatsapp)}</a></span></div>
        <div class="stack" style="gap:4px"><button class="btn small" data-act="aprovar" data-id="${esc(p.id)}">Aprovar</button>
        <button class="btn small perigo" data-act="recusar" data-id="${esc(p.id)}">Recusar</button></div></div>`).join("")
        : '<p class="small muted">Ninguém aguardando.</p>'}
    </div>

    ${equipesHtml}

    <div class="card"><h2>Aniversariantes da semana</h2>
      ${aniv.length ? aniv.map((a) => {
        const [m, d] = a.mmdd.split("-");
        return `<div class="person" style="flex-wrap:wrap"><div class="info" style="min-width:140px"><b>${esc(a.nome)}</b><span class="small muted">${a.mmdd === hoje ? "Hoje" : `${d}/${m}`}${a.pers ? " · mensagem personalizada" : ""}</span></div>
          <div class="row" style="gap:4px;flex-wrap:wrap">
            <button class="btn small ${a.mmdd === hoje ? "" : "sec"}" data-act="anivWhats" data-email="${esc(a.id)}" data-nome="${esc(a.nome)}">WhatsApp</button>
            <button class="btn small sec" data-act="banner" data-email="${esc(a.id)}" data-nome="${esc(a.nome)}">Banner</button>
            <a class="btn small sec" href="#coord-aniv/${encodeURIComponent(a.id)}">Personalizar</a>
          </div></div>`;
      }).join("") : '<p class="small muted">Nenhum nesta semana.</p>'}
    </div>

    <a class="btn sec" href="#coord-checkins">Check-ins de presença</a>

    <div class="card"><h2>Horários de entrevista</h2>
      ${hor.length ? hor.map((h) => `<div class="person"><div class="info"><b>${esc(h.label)}</b><span class="small muted">${h.reservadoPor ? "Reservado: " + esc(h.reservadoNome || h.reservadoPor) : "Livre"}</span></div>
        <button class="btn small perigo" data-act="apagarHorario" data-id="${esc(h.id)}">Remover</button></div>`).join("") : '<p class="small muted">Nenhum horário cadastrado.</p>'}
      <form data-form="horario" class="row" style="align-items:flex-end">
        <div class="field" style="flex:1"><label for="hq">Novo horário</label><input id="hq" name="quando" type="datetime-local" required></div>
        <button class="btn small" type="submit">Adicionar</button>
      </form>
    </div>

    <details class="card"><summary style="cursor:pointer;font-weight:800">Devocional do dia</summary>
      <form data-form="devocional" class="stack" style="margin-top:10px">
        <div class="field"><label for="dt">Título</label><input id="dt" name="titulo" required value="${esc(dev.titulo)}"></div>
        <div class="field"><label for="dr">Versículo / referência</label><input id="dr" name="referencia" value="${esc(dev.referencia)}"></div>
        <div class="field"><label for="dx">Texto</label><textarea id="dx" name="texto" required>${esc(dev.texto)}</textarea></div>
        <p class="erro"></p><button class="btn" type="submit">Publicar devocional</button>
      </form></details>

    ${isAdmin() ? `<div class="card"><h2>Administração</h2>
      <a class="btn sec" href="#coord-pessoas">Voluntários e perfis de acesso</a>
      <a class="btn sec" href="#coord-trilha">Editar trilha de onboarding</a>
      <a class="btn sec" href="#coord-aniversario">Mensagem e versículos de aniversário</a>
      <a class="btn sec" href="#coord-importar">Importar planilha do Google Forms</a></div>` : ""}
  </div>${nav("coord")}`);
}
acoes.aprovar = async (d) => { await updateDoc(doc(db, "voluntarios", d.id), { status: "ativo", dadosConfirmados: true }); toast("Voluntário aprovado."); rota(); };
acoes.recusar = async (d) => {
  if (!confirm("Recusar este cadastro? A pessoa perde o acesso ao app.")) return;
  await updateDoc(doc(db, "voluntarios", d.id), { status: "inativo" });
  await deleteDoc(doc(db, "aniversarios", d.id)).catch(() => {});
  toast("Cadastro recusado."); rota();
};
acoes.apagarHorario = async (d) => {
  const h = await getDoc(doc(db, "horarios", d.id));
  if (h.exists() && h.data().reservadoPor && !confirm("Este horário está reservado. Remover mesmo assim? Avise a pessoa.")) return;
  if (h.exists() && h.data().reservadoPor) await updateDoc(doc(db, "voluntarios", h.data().reservadoPor), { entrevista: null }).catch(() => {});
  await deleteDoc(doc(db, "horarios", d.id)); rota();
};
forms.horario = async (v) => {
  await addDoc(collection(db, "horarios"), { quando: v.quando, label: fmtQuando(v.quando), reservadoPor: null, reservadoNome: "" });
  toast("Horário adicionado."); rota();
};
forms.devocional = async (v) => {
  await setDoc(doc(db, "conteudo", "devocional"), { titulo: v.titulo.trim(), referencia: (v.referencia || "").trim(), texto: v.texto.trim(), atualizadoEm: serverTimestamp(), por: S.me.id });
  toast("Devocional publicado.");
};

// ---------- administração: pessoas e perfis ----------
async function telaPessoas() {
  const snap = await getDocs(collection(db, "voluntarios"));
  const todos = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"));
  const podeDar = (p) => RANK[p] <= rank() && (p !== "superadmin" || S.me.perfil === "superadmin");
  show(`<div class="page">
    <a href="#coord" class="small">← Coordenação</a>
    <h1>Voluntários</h1>
    <p class="small muted">${todos.length} cadastrados · ${todos.filter((t) => t.status === "ativo").length} ativos</p>
    <div class="field"><label for="busca">Buscar</label><input id="busca" placeholder="Nome, e-mail ou culto (ex.: Sozo)" oninput="document.querySelectorAll('[data-pessoa]').forEach(el=>el.style.display=el.dataset.pessoa.includes(this.value.toLowerCase())?'':'none')"></div>
    <div class="card" style="gap:0">
      ${todos.map((p) => `<div class="person" data-pessoa="${esc((p.nome + " " + p.id + " " + textoCultos(p.coordenacao)).toLowerCase())}" style="flex-wrap:wrap">
        <div class="info" style="min-width:180px"><b>${esc(p.nome)}</b><span class="small muted">${esc(p.id)}</span>
          <span class="small muted">${p.status === "ativo" ? (p.dadosConfirmados ? "Ativo" : "Ativo · ainda não acessou") : p.status === "pendente" ? "Pendente" : "Inativo"}${p.nascimento ? " · " + esc(fmtData(p.nascimento)) : ""}</span>
          <details><summary class="small" style="cursor:pointer;font-weight:700;padding:4px 0">Ver dados</summary><div class="stack" style="gap:2px">${detalhesPessoa(p)}</div></details></div>
        <select aria-label="Perfil de ${esc(p.nome)}" data-perfil="${esc(p.id)}" style="width:auto" ${p.id === S.me.id || !podeDar(p.perfil) ? "disabled" : ""}>
          ${Object.entries({ ...PERFIS, ...(PERFIS[p.perfil] ? {} : { [p.perfil]: p.perfil }) }).filter(([k]) => podeDar(k) || k === p.perfil).map(([k, l]) => `<option value="${k}" ${k === p.perfil ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>
        ${p.id !== S.me.id && podeDar(p.perfil) ? `<button class="btn small ${p.status === "inativo" ? "" : "perigo"}" data-act="status" data-id="${esc(p.id)}" data-s="${p.status === "inativo" ? "ativo" : "inativo"}">${p.status === "inativo" ? "Reativar" : "Desativar"}</button>` : ""}
      </div>`).join("")}
    </div>
  </div>${nav("coord")}`);
  document.querySelectorAll("[data-perfil]").forEach((sel) => sel.addEventListener("change", async () => {
    try {
      const email = sel.dataset.perfil;
      const cuida = sel.value === "voluntario" ? await coordenacoesQueCuida(email) : [];
      if (cuida.length && !confirm(`Esta pessoa coordena: ${cuida.map((c) => c.nome).join(", ")}. Ela deixa de ser coordenadora dessas equipes. Confirmar?`)) return rota();
      if (cuida.length) await deixarDeCoordenar(email);
      await updateDoc(doc(db, "voluntarios", email), { perfil: sel.value }); toast("Perfil atualizado.");
    }
    catch (e) { toast(erroMsg(e)); rota(); }
  }));
}
acoes.status = async (d) => {
  if (d.s === "inativo" && !confirm("Desativar o acesso desta pessoa? Ela também sai das equipes em que serve.")) return;
  await updateDoc(doc(db, "voluntarios", d.id), { status: d.s });
  if (d.s === "inativo") { await sairDasEquipes(d.id); await deixarDeCoordenar(d.id); }
  rota();
};

// ---------- aniversário: personalizar para uma pessoa (coordenação) ----------
async function telaPersonalizarAniv(email) {
  const [a, p, cfg] = await Promise.all([getDoc(doc(db, "aniversarios", email)), getDoc(doc(db, "mensagensAniversario", email)), configAniversario()]);
  const nome = a.exists() ? a.data().nome : email;
  const v = p.exists() ? p.data() : {};
  const auto = versiculoAuto(cfg.versiculos, email);
  show(`<div class="page">
    <a href="#coord" class="small">← Coordenação</a>
    <h1>Aniversário de ${esc(primeiroNome(nome))}</h1>
    <p class="small muted">Deixe em branco para usar a mensagem padrão e o versículo automático. O que você preencher aqui vale só para ${esc(primeiroNome(nome))}.</p>
    <form data-form="personalizarAniv" class="stack" data-email="${esc(email)}">
      <div class="field"><label for="pm">Mensagem</label><textarea id="pm" name="mensagem" maxlength="400" placeholder="${esc(cfg.mensagem)}">${esc(v.mensagem)}</textarea></div>
      <div class="field"><label for="pv">Versículo</label><textarea id="pv" name="versiculo" maxlength="400" style="min-height:80px" placeholder="${esc(auto.texto)}">${esc(v.versiculo)}</textarea></div>
      <div class="field"><label for="pr">Referência</label><input id="pr" name="referencia" maxlength="60" placeholder="${esc(auto.ref)}" value="${esc(v.referencia)}"></div>
      <p class="erro"></p>
      <button class="btn" type="submit">Salvar</button>
      ${p.exists() ? '<button type="button" class="btn sec" data-act="limparAniv" data-email="' + esc(email) + '">Voltar ao automático</button>' : ""}
      <button type="button" class="btn sec" data-act="banner" data-email="${esc(email)}" data-nome="${esc(nome)}">Ver banner</button>
    </form>
  </div>${nav("coord")}`);
}
forms.personalizarAniv = async (v, f) => {
  const dados = { mensagem: (v.mensagem || "").trim(), versiculo: (v.versiculo || "").trim(), referencia: (v.referencia || "").trim(), por: S.me.id, em: serverTimestamp() };
  if (!dados.mensagem && !dados.versiculo) await deleteDoc(doc(db, "mensagensAniversario", f.dataset.email));
  else await setDoc(doc(db, "mensagensAniversario", f.dataset.email), dados);
  toast("Mensagem salva."); location.hash = "#coord";
};
acoes.limparAniv = async (d) => { await deleteDoc(doc(db, "mensagensAniversario", d.email)); toast("Voltou ao automático."); location.hash = "#coord"; };

// ---------- aniversário: mensagem padrão e lista de versículos (super administrador) ----------
async function telaConfigAniv() {
  const cfg = await configAniversario();
  show(`<div class="page">
    <a href="#coord" class="small">← Coordenação</a>
    <h1>Mensagem de aniversário</h1>
    <p class="small muted">No dia do aniversário, o voluntário vê um banner com esta mensagem e um versículo sorteado da lista abaixo (o mesmo o dia todo). A coordenação pode personalizar para alguém específico em "Aniversariantes da semana".</p>
    <form data-form="configAniv" class="stack">
      <div class="field"><label for="cm">Mensagem padrão</label><textarea id="cm" name="mensagem" required maxlength="400">${esc(cfg.mensagem)}</textarea></div>
      <div class="field"><label for="cv">Versículos (um por linha, no formato: texto | referência)</label>
        <textarea id="cv" name="versiculos" required style="min-height:260px">${esc(cfg.versiculos.map((x) => `${x.texto} | ${x.ref}`).join("\n"))}</textarea></div>
      <p class="erro"></p>
      <button class="btn" type="submit">Salvar</button>
      <button type="button" class="btn sec" data-act="banner" data-email="${esc(S.me.id)}" data-nome="${esc(S.me.nome)}">Ver exemplo de banner</button>
    </form>
  </div>${nav("coord")}`);
}
forms.configAniv = async (v) => {
  const versiculos = String(v.versiculos || "").split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const i = l.lastIndexOf("|");
    return i > 0 ? { texto: l.slice(0, i).trim(), ref: l.slice(i + 1).trim() } : { texto: l, ref: "" };
  });
  if (!versiculos.length) throw Object.assign(new Error(), { userMsg: "Coloque pelo menos um versículo." });
  await setDoc(doc(db, "conteudo", "aniversario"), { mensagem: v.mensagem.trim(), versiculos, atualizadoEm: serverTimestamp(), por: S.me.id });
  toast("Mensagem de aniversário salva.");
};

// ---------- administração: editar a trilha ----------
function telaEditarTrilha() {
  if (!S.trilhaEdit) S.trilhaEdit = TRILHA().map((t) => ({ ...t }));
  const L = S.trilhaEdit;
  show(`<div class="page">
    <a href="#coord" class="small" data-act="sairEditor">← Coordenação</a>
    <h1>Editar trilha</h1>
    <p class="small muted">Altere, reordene ou remova etapas. Em "Link", cole o endereço de um PDF ou vídeo (Google Drive, YouTube…). No Drive, deixe o arquivo como "Qualquer pessoa com o link". As mudanças só valem depois de <b>Salvar trilha</b>.</p>
    <form data-form="salvarTrilha" class="stack" id="trilhaForm">
      ${L.map((t, i) => `<div class="card" data-etapa="${esc(t.id)}">
        <div class="row between"><b style="color:var(--azul)">Etapa ${i + 1}</b>
          <div class="row" style="gap:4px">
            <button type="button" class="btn small sec" data-act="moverEtapa" data-i="${i}" data-d="-1" aria-label="Subir etapa ${i + 1}" ${i === 0 ? "disabled" : ""}>↑</button>
            <button type="button" class="btn small sec" data-act="moverEtapa" data-i="${i}" data-d="1" aria-label="Descer etapa ${i + 1}" ${i === L.length - 1 ? "disabled" : ""}>↓</button>
            <button type="button" class="btn small perigo" data-act="removerEtapa" data-i="${i}" aria-label="Remover etapa ${i + 1}">Remover</button>
          </div></div>
        <div class="field"><label for="tt${i}">Título</label><input id="tt${i}" data-k="titulo" required maxlength="80" value="${esc(t.titulo)}"></div>
        <div class="field"><label for="tx${i}">Descrição</label><textarea id="tx${i}" data-k="texto" maxlength="500" style="min-height:80px">${esc(t.texto)}</textarea></div>
        <div class="field"><label for="tl${i}">Link (opcional)</label><input id="tl${i}" data-k="link" type="url" placeholder="https://…" value="${esc(t.link)}"></div>
      </div>`).join("")}
      <button type="button" class="btn sec" data-act="novaEtapa">+ Adicionar etapa</button>
      <p class="erro"></p>
      <button class="btn" type="submit">Salvar trilha</button>
      ${S.trilha ? '<button type="button" class="linkbtn" data-act="restaurarTrilha">Voltar para a trilha original</button>' : ""}
    </form>
  </div>${nav("coord")}`);
}
function lerEditorTrilha() {
  S.trilhaEdit = [...document.querySelectorAll("[data-etapa]")].map((el) => {
    const g = (k) => el.querySelector(`[data-k="${k}"]`).value.trim();
    return { id: el.dataset.etapa, titulo: g("titulo"), texto: g("texto"), link: g("link") };
  });
}
acoes.moverEtapa = (d) => { lerEditorTrilha(); const i = +d.i, j = i + +d.d; const L = S.trilhaEdit; [L[i], L[j]] = [L[j], L[i]]; telaEditarTrilha(); };
acoes.removerEtapa = (d) => { lerEditorTrilha(); if (!confirm(`Remover a etapa "${S.trilhaEdit[+d.i].titulo || +d.i + 1}"?`)) return; S.trilhaEdit.splice(+d.i, 1); telaEditarTrilha(); };
acoes.novaEtapa = () => { lerEditorTrilha(); S.trilhaEdit.push({ id: "e" + Date.now().toString(36), titulo: "", texto: "", link: "" }); telaEditarTrilha(); document.querySelector("[data-etapa]:last-of-type input")?.focus(); };
acoes.sairEditor = () => { S.trilhaEdit = null; location.hash = "#coord"; };
acoes.restaurarTrilha = async () => {
  if (!confirm("Voltar para a trilha original? As etapas editadas serão substituídas.")) return;
  await deleteDoc(doc(db, "conteudo", "trilha")); S.trilha = null; S.trilhaEdit = null; toast("Trilha original restaurada."); telaEditarTrilha();
};
forms.salvarTrilha = async () => {
  lerEditorTrilha();
  const etapas = S.trilhaEdit;
  if (!etapas.length) throw Object.assign(new Error(), { userMsg: "A trilha precisa ter pelo menos uma etapa." });
  const ruim = etapas.find((t) => t.link && !/^https:\/\//i.test(t.link));
  if (ruim) throw Object.assign(new Error(), { userMsg: `O link da etapa "${ruim.titulo}" precisa começar com https://` });
  await setDoc(doc(db, "conteudo", "trilha"), { etapas, atualizadoEm: serverTimestamp(), por: S.me.id });
  S.trilha = etapas; S.trilhaEdit = null; toast("Trilha salva!"); telaEditarTrilha();
};

// ---------- administração: importar planilha ----------
const CAMPOS = [
  ["email", "E-mail (obrigatório)", /e-?mail/i],
  ["nome", "Nome", /^(?!.*discipul).*nome/i],
  ["nascimento", "Data de nascimento", /nasc|anivers/i],
  ["whatsapp", "WhatsApp / telefone", /^(?!.*discipul).*(whats|telefone|celular|fone)/i],
  ["cadastroForms", "Data e hora do cadastro (carimbo do Forms)", /carimbo|timestamp|data\/hora/i],
  ["instagram", "Instagram", /insta/i],
  ["discipulador", "Discipulador(a)", /^(?!.*(tel|fone|whats)).*discipul/i],
  ["discipuladorTelefone", "Telefone do discipulador(a)", /discipul.*(tel|fone|whats)|(tel|fone|whats).*discipul/i],
  ["escolaNacoes", "Escola das Nações (sim/não)", /escola/i],
  ["coordenacao", "Dias e cultos em que pode servir", /culto|dia|servir|disponib|coorden|área|area/i],
];
function telaImportar() {
  const h = S.importHeader, rows = S.importRows;
  const guess = (re) => (h ? h.findIndex((x) => re.test(x)) : -1);
  show(`<div class="page">
    <a href="#coord" class="small">← Coordenação</a>
    <h1>Importar planilha</h1>
    <p class="small">No Google Planilhas, abra a planilha de respostas do formulário e vá em <b>Arquivo › Fazer download › Valores separados por vírgula (.csv)</b>. Depois escolha o arquivo aqui.</p>
    <div class="field"><label for="csv">Arquivo .csv</label><input id="csv" type="file" accept=".csv,text/csv"></div>
    ${h ? `<div class="card"><h2>Qual coluna é qual?</h2><p class="small muted">${rows.length} linhas encontradas.</p>
      <form data-form="importar" class="stack">
        ${CAMPOS.map(([k, l, re]) => `<div class="field"><label for="m_${k}">${l}</label><select id="m_${k}" name="${k}"><option value="-1">(não importar)</option>${
          h.map((c, i) => `<option value="${i}" ${guess(re) === i ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></div>`).join("")}
        <label class="row" style="font-weight:600"><input type="checkbox" name="atualizar" style="width:auto"> Atualizar quem já está no app (sobrescreve os dados vindos da planilha)</label>
        <div class="table-wrap"><table><tr>${h.map((c) => `<th>${esc(c)}</th>`).join("")}</tr>${rows.slice(0, 3).map((r) => `<tr>${h.map((_, i) => `<td>${esc(r[i])}</td>`).join("")}</tr>`).join("")}</table></div>
        <p class="erro"></p><button class="btn" type="submit">Importar voluntários</button>
      </form></div>` : ""}
  </div>${nav("coord")}`);
}
function parseCsv(txt) {
  const out = []; let row = [], cur = "", q = false;
  txt = txt.replace(/^﻿/, "");
  const sep = (txt.split("\n")[0].match(/;/g) || []).length > (txt.split("\n")[0].match(/,/g) || []).length ? ";" : ",";
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i];
    if (q) { if (c === '"') { if (txt[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === sep) { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && txt[i + 1] === "\n") i++; row.push(cur); out.push(row); row = []; cur = ""; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); out.push(row); }
  return out.filter((r) => r.some((x) => x.trim()));
}
function lerCsv(file) {
  if (!file) return;
  const fr = new FileReader();
  fr.onload = () => { const all = parseCsv(fr.result); S.importHeader = all[0] || []; S.importRows = all.slice(1); telaImportar(); };
  fr.readAsText(file, "utf-8");
}
function normData(s) {
  s = String(s || "").trim();
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (m) { let y = +m[3]; if (y < 100) y += y > 30 ? 1900 : 2000; return `${y}-${pad(m[2])}-${pad(m[1])}`; }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : "";
}
forms.importar = async (v) => {
  const col = (k) => +v[k];
  if (col("email") < 0) throw Object.assign(new Error(), { userMsg: "Escolha a coluna de e-mail." });
  const existentes = new Set((await getDocs(collection(db, "voluntarios"))).docs.map((d) => d.id));
  const vistos = new Set(); let novos = 0, atualizados = 0, pulados = 0, invalidos = 0;
  const ops = [];
  for (const r of S.importRows) {
    const get = (k) => (col(k) >= 0 ? String(r[col(k)] || "").trim() : "");
    const email = emailId(get("email"));
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { invalidos++; continue; }
    if (vistos.has(email)) { pulados++; continue; }
    vistos.add(email);
    const disc = get("discipulador");
    const semDisc = /ainda n[ãa]o|n[ãa]o tenho|^n[ãa]o$/i.test(disc);
    const esc_ = get("escolaNacoes").toLowerCase();
    const dados = {
      nome: get("nome"), nascimento: normData(get("nascimento")), whatsapp: mascaraTel(get("whatsapp")), coordenacao: listaCultos(get("coordenacao")),
      instagram: normInsta(get("instagram")), semDiscipulador: semDisc, discipulador: semDisc ? "" : disc,
      discipuladorTelefone: semDisc ? "" : mascaraTel(get("discipuladorTelefone")),
      escolaNacoes: /^s/.test(esc_) ? "sim" : /^n/.test(esc_) ? "nao" : "",
      cadastroForms: get("cadastroForms").replace(/:\d{2}$/, ""),
    };
    if (existentes.has(email)) {
      if (!v.atualizar) { pulados++; continue; }
      ops.push(["upd", email, dados]); atualizados++;
    } else {
      ops.push(["new", email, { ...dados, email, perfil: "voluntario", status: "ativo", origem: "planilha", trilha: [], entrevista: null, dadosConfirmados: false, criadoEm: serverTimestamp() }]); novos++;
    }
  }
  // A própria linha de quem está importando não pode mudar "cadastroForms" (regra de segurança).
  for (const op of ops) if (op[0] === "upd" && op[1] === S.me.id) delete op[2].cadastroForms;
  const aplicar = (b, [tipo, email, d]) => {
    if (tipo === "new") b.set(doc(db, "voluntarios", email), d); else b.update(doc(db, "voluntarios", email), d);
    const md = mmdd(d.nascimento);
    if (md) b.set(doc(db, "aniversarios", email), { nome: d.nome, mmdd: md });
  };
  const falhas = [];
  for (let i = 0; i < ops.length; i += 100) {
    const lote = ops.slice(i, i + 100);
    const b = writeBatch(db);
    lote.forEach((op) => aplicar(b, op));
    try { await b.commit(); }
    catch (e) {
      // Se o lote falhar, tenta uma pessoa por vez para salvar o máximo possível.
      console.error(e);
      for (const op of lote) {
        const b1 = writeBatch(db); aplicar(b1, op);
        try { await b1.commit(); } catch (e1) { console.error(op[1], e1); falhas.push(op[1]); }
      }
    }
  }
  if (falhas.length) { novos -= ops.filter((o) => o[0] === "new" && falhas.includes(o[1])).length; atualizados -= ops.filter((o) => o[0] === "upd" && falhas.includes(o[1])).length; }
  S.importHeader = null; S.importRows = null;
  show(`<div class="page"><h1>Importação concluída</h1>
    <div class="card"><p><b>${novos}</b> voluntários novos</p><p><b>${atualizados}</b> atualizados</p><p><b>${pulados}</b> já existiam ou repetidos (pulados)</p><p><b>${invalidos}</b> linhas sem e-mail válido</p>
      ${falhas.length ? `<p class="erro">${falhas.length} não puderam ser gravados: ${esc(falhas.join(", "))}</p>` : ""}</div>
    <p class="small">Agora avise nos grupos de WhatsApp: cada voluntário entra com o mesmo e-mail do formulário, pelo Google ou criando uma senha.</p>
    <a class="btn" href="#coord-pessoas">Ver voluntários</a></div>${nav("coord")}`);
};

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
