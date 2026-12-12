import { auth } from "./firebase-config.js";
import { signOut } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";

export const $ = (id) => document.getElementById(id);
export const esc = (t) => String(t ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

export function cabecalho(dados) {
    $("userName").textContent = (dados.nome || "Usuário").split(" ")[0].toUpperCase();
    $("btnSair").onclick = () => { if (confirm("Deseja sair?")) signOut(auth).then(() => location.href = "index.html"); };
}

// Lista suspensa com campo de busca; o <select> original continua guardando o valor
export function buscaSelect(select) {
    const caixa = document.createElement("div");
    caixa.className = "combo";
    caixa.innerHTML = `<button type="button" class="combo-btn"></button>
        <div class="combo-painel" hidden><input type="search" placeholder="Buscar..." aria-label="Buscar na lista"><ul></ul></div>`;
    select.before(caixa);
    caixa.append(select);
    const [botao, painel] = caixa.children, [busca, lista] = painel.children;
    const atualizar = () => {
        botao.textContent = select.selectedOptions[0]?.text || "Selecione";
        botao.disabled = select.disabled;
    };
    const filtrar = () => {
        const limpo = (t) => t.toLowerCase().replace(/[^a-z0-9à-ú]/g, "");
        lista.innerHTML = [...select.options].map((o, i) => limpo(o.text).includes(limpo(busca.value))
            ? `<li><button type="button" data-i="${i}">${esc(o.text)}</button></li>` : "").join("") || "<li>Nada encontrado</li>";
    };
    botao.onclick = () => { painel.hidden = !painel.hidden; busca.value = ""; filtrar(); if (!painel.hidden) busca.focus(); };
    busca.oninput = filtrar;
    busca.onkeydown = (e) => {
        if (e.key === "Enter") { e.preventDefault(); lista.querySelector("button")?.click(); }
        if (e.key === "Escape") painel.hidden = true;
    };
    lista.onclick = (e) => {
        e.preventDefault();
        if (e.target.dataset.i === undefined) return;
        select.selectedIndex = e.target.dataset.i;
        painel.hidden = true;
        select.dispatchEvent(new Event("change", { bubbles: true }));
    };
    document.addEventListener("click", (e) => { if (!e.composedPath().includes(caixa)) painel.hidden = true; });
    select.addEventListener("change", atualizar);
    select.form?.addEventListener("reset", () => setTimeout(atualizar));
    new MutationObserver(atualizar).observe(select, { childList: true, attributes: true });
    atualizar();
}
