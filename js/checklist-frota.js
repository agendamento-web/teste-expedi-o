import { db, auth, collection, addDoc, serverTimestamp } from "./firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { doc, getDoc, getDocs, query, where, updateDoc, deleteDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const hoje = () => new Date().toLocaleDateString("sv-SE"); // AAAA-MM-DD no horário local
const br = (d) => d.split("-").reverse().join("/");
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const col = () => collection(db, "checklists_veiculos");
let usuario, centrais = [], equipe = false, pendentes = [], atual = null;
const veiculos = {};

// Itens e quantidades padrão: para mudar, edite aqui
const ITENS = { "Cordas": 15, "Tapume": 4, "Gaiola": 1, "Cobertor": 3 };
const campos = (prefixo, texto, valor) => Object.keys(ITENS).map((nome, i) =>
    `<label>${texto(nome)} <input id="${prefixo}${i}" type="number" min="0" step="1" inputmode="numeric" value="${valor(nome)}" required></label>`).join("");
const ler = (prefixo) => Object.fromEntries(Object.keys(ITENS).map((nome, i) => [nome, Number($(prefixo + i).value)]));
const placasDe = (v) => esc(v.placa) + (v.carreta ? " + " + esc(v.carreta) : "");
$("enviados").innerHTML = campos("e", n => n, n => ITENS[n]);

// A central (nível "usuario") só consulta os próprios destinos
function consulta(...filtros) {
    if (!equipe) filtros.push(where("destino", "in", centrais));
    return getDocs(query(col(), ...filtros));
}

function mostrar(v) {
    atual = v;
    $("form").reset();
    $("info").innerHTML = `<strong>${placasDe(v)}</strong> (${esc(v.tipo)}) para ${esc(v.destino)}, enviada em ${br(v.dia)}`;
    $("itens").innerHTML = campos("r", n => `${n}: enviado ${Number(v.enviado[n])}. Quanto chegou?`, () => "");
}

// Sempre começa pela viagem pendente mais antiga
async function carregarPendentes() {
    const snap = await consulta(where("status", "==", "pendente"));
    pendentes = snap.docs.map(d => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (a.criadoEm?.seconds || 0) - (b.criadoEm?.seconds || 0));
    const tem = pendentes.length > 0;
    $("secPendente").hidden = !tem;
    $("semPendente").hidden = tem;
    $("secHistorico").hidden = tem && !equipe; // central só consulta depois de finalizar tudo
    if (!tem) return;
    $("tituloPendente").textContent = `Viagem pendente (${pendentes.length})`;
    $("pendente").innerHTML = pendentes.map((v, i) =>
        `<option value="${i}">${placasDe(v)} - ${esc(v.destino)} - ${br(v.dia)}</option>`).join("");
    mostrar(pendentes[0]);
}

onAuthStateChanged(auth, async (user) => {
    if (!user) { location.href = "index.html"; return; }
    try {
        const dados = (await getDoc(doc(db, "usuarios", user.uid))).data() || {};
        if (!["admin", "colaborador", "usuario"].includes(dados.nivel)) { location.href = "menu.html"; return; }
        usuario = { uid: user.uid, ...dados };
        equipe = dados.nivel !== "usuario";
        centrais = [].concat(dados.central || []);
        if (!equipe && !centrais.length) return alert("Seu usuário não tem central vinculada. Fale com o administrador.");
        $("boxPendente").hidden = !equipe;
        $("secNova").hidden = !equipe;
        $("btnExcluir").hidden = dados.nivel !== "admin";

        (await getDocs(collection(db, "frota_veiculos"))).forEach(d => veiculos[d.id] = d.data());
        const opcoes = (filtro) => Object.keys(veiculos).filter(p => filtro(veiculos[p])).sort()
            .map(p => `<option value="${esc(p)}">${esc(p)} - ${esc(veiculos[p].tipo)} (${esc(veiculos[p].proprietario)})</option>`).join("");
        $("placa").innerHTML = `<option value="">Selecione</option>` + opcoes(v => v.tipo !== "CARRETA");
        $("carreta").innerHTML = `<option value="">Selecione</option>` + opcoes(v => v.tipo === "CARRETA");
        $("fPlaca").innerHTML = `<option value="">Todas</option>` + opcoes(() => true);
        $("linkCadastro").hidden = dados.nivel !== "admin";
        if (equipe) {
            const destinos = (await getDocs(collection(db, "destinos"))).docs.map(d => d.data().nome).filter(Boolean).sort();
            $("destino").innerHTML = `<option value="">Selecione</option>` + destinos.map(n => `<option>${esc(n)}</option>`).join("");
        }
        $("fData").value = hoje();
        await carregarPendentes();
        buscar();
    } catch (e) {
        console.error(e);
        alert("Erro ao carregar a tela. Verifique a conexão e as regras do banco.");
    }
});

// Executa uma gravação, avisa o resultado e recarrega as pendências
async function gravar(acao, mensagem) {
    try {
        await acao();
        alert(mensagem);
        await carregarPendentes();
        buscar();
        return true;
    } catch (e) {
        console.error(e);
        alert("Não foi possível concluir. Recarregue a página e tente de novo.");
        return false;
    }
}

// Cavalo exige a carreta; truck e toco usam uma placa só
$("placa").onchange = () => {
    const cavalo = veiculos[$("placa").value]?.tipo === "CAVALO";
    $("boxCarreta").hidden = !cavalo;
    $("carreta").required = cavalo;
    $("carreta").value = "";
};

$("formNova").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("btnEnviar").disabled = true;
    const placa = $("placa").value, v = veiculos[placa];
    const ok = await gravar(() => addDoc(col(), {
        placa, tipo: v.tipo, proprietario: v.proprietario, carreta: $("carreta").value,
        destino: $("destino").value, enviado: ler("e"), status: "pendente", dia: hoje(),
        criadoPor: usuario.uid, criadoNome: usuario.nome || "", criadoEm: serverTimestamp()
    }), "Viagem enviada!");
    if (ok) { e.target.reset(); $("placa").onchange(); }
    $("btnEnviar").disabled = false;
});

$("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("btnSalvar").disabled = true;
    const recebido = ler("r");
    await gravar(() => updateDoc(doc(db, "checklists_veiculos", atual.id), {
        status: "finalizado", recebido,
        temDiferenca: Object.keys(ITENS).some(n => recebido[n] !== atual.enviado[n]),
        obs: $("obs").value.trim(),
        finalizadoPor: usuario.uid, finalizadoNome: usuario.nome || "", finalizadoEm: serverTimestamp()
    }), "Recebimento registrado!");
    $("btnSalvar").disabled = false;
});

$("pendente").onchange = (e) => mostrar(pendentes[e.target.value]);
$("btnExcluir").onclick = () => {
    if (confirm(`Excluir a viagem da placa ${atual.placa}?`))
        gravar(() => deleteDoc(doc(db, "checklists_veiculos", atual.id)), "Viagem excluída.");
};

// Busca só o necessário: por dia, ou pela placa quando a data está vazia
async function buscar() {
    const dia = $("fData").value, placa = $("fPlaca").value;
    if (!dia && !placa) { $("lista").textContent = "Escolha uma data ou uma placa."; return; }
    $("lista").textContent = "Carregando...";
    try {
        // Sem data, procura a placa tanto como veículo quanto como carreta
        const filtros = dia ? [where("dia", "==", dia)] : [where("placa", "==", placa), where("carreta", "==", placa)];
        const snaps = await Promise.all(filtros.map(f => consulta(f)));
        const lista = snaps.flatMap(s => s.docs).map(d => d.data())
            .filter(c => c.status === "finalizado" && (!placa || c.placa === placa || c.carreta === placa))
            .sort((a, b) => (b.criadoEm?.seconds || 0) - (a.criadoEm?.seconds || 0));
        $("lista").innerHTML = lista.map(c => `
          <article class="${c.temDiferenca ? "problema" : ""}">
            <strong>${placasDe(c)}</strong> para ${esc(c.destino)}<br>
            ${br(c.dia)}, recebido por ${esc(c.finalizadoNome)}
            ${Object.keys(c.enviado).map(n => {
                const dif = c.recebido[n] - c.enviado[n];
                return `<div>${esc(n)}: enviado ${Number(c.enviado[n])}, chegou ${Number(c.recebido[n])}${dif ? ` <strong>(${dif < 0 ? "faltou " + -dif : "sobrou " + dif})</strong>` : ""}</div>`;
            }).join("")}
            ${c.obs ? `<div>Obs.: ${esc(c.obs)}</div>` : ""}
          </article>`).join("") || "Nenhum checklist encontrado.";
    } catch (e) {
        console.error(e);
        $("lista").textContent = "Erro ao buscar. Tente novamente.";
    }
}
$("btnBuscar").onclick = buscar;
