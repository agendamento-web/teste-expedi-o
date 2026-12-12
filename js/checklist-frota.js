import { db, auth, collection, addDoc, serverTimestamp } from "./firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { doc, getDoc, getDocs, query, where, updateDoc, deleteDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { $, esc, cabecalho, buscaSelect } from "./frota-comum.js";

// Itens e quantidades padrão: para mudar, edite aqui
const ITENS = { "Cordas": 15, "Tapume": 4, "Gaiola": 1, "Cobertor": 3 };
const NOMES = Object.keys(ITENS);
const STATUS = { pendente: "Aguardando central", conferido: "Aguardando retorno", finalizado: "Finalizado" };
const hoje = () => new Date().toLocaleDateString("sv-SE");
const br = (d) => d.split("-").reverse().join("/");
const col = () => collection(db, "checklists_veiculos");
const placasDe = (v) => v.placa + (v.carreta ? " + " + v.carreta : "");
const campos = (p, texto, valor) => NOMES.map((n, i) =>
    `<label>${texto(n)} <input id="${p}${i}" type="number" min="0" step="1" inputmode="numeric" value="${valor(n)}" required></label>`).join("");
const ler = (p) => Object.fromEntries(NOMES.map((n, i) => [n, Number($(p + i).value)]));
const quantos = (v, etapa, n) => v[etapa]?.[n] ?? "-";
let usuario, centrais = [], equipe = false, pendentes = [], atual, resultados = [];
const veiculos = {};

$("enviados").innerHTML = campos("e", n => n, n => ITENS[n]);
["pendente", "placa", "carreta", "destino", "fPlaca"].forEach(id => buscaSelect($(id)));

// A central só consulta os próprios destinos
const consulta = (...filtros) => getDocs(query(col(), ...filtros, ...(equipe ? [] : [where("destino", "in", centrais)])));

function mostrar(v) {
    atual = v;
    $("form").reset();
    const volta = v.status === "conferido";
    $("info").innerHTML = `<strong>${esc(placasDe(v))}</strong> (${esc(v.tipo)}) para ${esc(v.destino)}, enviada em ${br(v.dia)}<br>Etapa: ${volta ? "conferência final em Pinheiros" : "conferência na central"}`;
    $("itens").innerHTML = campos("r", n => `${n}: enviado ${Number(v.enviado[n])}${volta ? `, chegou na central ${Number(v.recebido[n])}. Quanto voltou?` : ". Quanto chegou?"}`, () => "");
    $("btnSalvar").textContent = volta ? "Finalizar registro" : "Confirmar recebimento";
}

async function carregarPendentes() {
    const snap = await consulta(equipe ? where("status", "in", ["pendente", "conferido"]) : where("status", "==", "pendente"));
    // Retornos a finalizar primeiro; dentro de cada etapa, a mais antiga
    pendentes = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) =>
        a.status.localeCompare(b.status) || (a.criadoEm?.seconds || 0) - (b.criadoEm?.seconds || 0));
    const tem = pendentes.length > 0;
    $("secPendente").hidden = !tem;
    $("semPendente").hidden = tem;
    $("secHistorico").hidden = tem && !equipe;
    if (!tem) return;
    $("tituloPendente").textContent = `Pendências (${pendentes.length})`;
    $("pendente").innerHTML = pendentes.map((v, i) =>
        `<option value="${i}">${esc(placasDe(v))} - ${esc(v.destino)} - ${br(v.dia)} - ${STATUS[v.status]}</option>`).join("");
    mostrar(pendentes[0]);
}

async function buscar() {
    const de = $("fData").value, ate = $("fAte").value || de, placa = $("fPlaca").value;
    resultados = [];
    if (!de && !placa) { $("lista").textContent = "Escolha um período ou uma placa."; return; }
    $("lista").textContent = "Carregando...";
    try {
        const snaps = await Promise.all(de
            ? [consulta(where("dia", ">=", de), where("dia", "<=", ate))]
            : [consulta(where("placa", "==", placa)), consulta(where("carreta", "==", placa))]);
        resultados = snaps.flatMap(s => s.docs).map(d => d.data())
            .filter(c => !placa || c.placa === placa || c.carreta === placa)
            .sort((a, b) => (b.criadoEm?.seconds || 0) - (a.criadoEm?.seconds || 0));
        $("lista").innerHTML = resultados.map(c => {
            const difere = NOMES.some(n => ["recebido", "retorno"].some(e => c[e] && c[e][n] !== c.enviado[n]));
            return `<article class="${difere ? "problema" : ""}">
                <strong>${esc(placasDe(c))}</strong> para ${esc(c.destino)}<br>${br(c.dia)}, ${STATUS[c.status]}${difere ? " (há diferença)" : ""}
                ${NOMES.map(n => `<div>${n}: enviado ${esc(quantos(c, "enviado", n))}, na central ${esc(quantos(c, "recebido", n))}, retorno ${esc(quantos(c, "retorno", n))}</div>`).join("")}
                ${c.obs ? `<div>Central: ${esc(c.obs)}</div>` : ""}${c.obsFinal ? `<div>Final: ${esc(c.obsFinal)}</div>` : ""}
            </article>`;
        }).join("") || "Nenhum registro encontrado.";
    } catch (e) {
        console.error(e);
        $("lista").textContent = "Erro ao buscar. Se for o primeiro uso, veja no console (F12) o link para criar o índice.";
    }
}

const linhas = () => resultados.map(c => ({
    "Data": br(c.dia), "Status": STATUS[c.status], "Placa": c.placa, "Carreta": c.carreta || "",
    "Proprietário": c.proprietario || "", "Destino": c.destino
}));
const obsDe = (c) => [c.obs, c.obsFinal].filter(Boolean).join(" / ");

$("btnExcel").onclick = () => {
    if (!resultados.length) return alert("Faça uma busca com resultados primeiro.");
    const dados = linhas().map((l, i) => {
        const c = resultados[i];
        NOMES.forEach(n => [["enviado", "enviado"], ["recebido", "central"], ["retorno", "retorno"]]
            .forEach(([etapa, nome]) => l[`${n} ${nome}`] = c[etapa]?.[n] ?? ""));
        return { ...l, "Observações": obsDe(c) };
    });
    const livro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(livro, XLSX.utils.json_to_sheet(dados), "Frota");
    XLSX.writeFile(livro, `frota-${hoje()}.xlsx`);
};

$("btnPdf").onclick = () => {
    if (!resultados.length) return alert("Faça uma busca com resultados primeiro.");
    const pdf = new jspdf.jsPDF({ orientation: "landscape" });
    pdf.text("Móveis Simonetti - Controle de Frota", 14, 14);
    pdf.setFontSize(9);
    pdf.text("Quantidades: enviado / central / retorno", 14, 20);
    const base = linhas();
    pdf.autoTable({
        startY: 24, styles: { fontSize: 8 }, headStyles: { fillColor: [211, 47, 47] },
        head: [[...Object.keys(base[0]), ...NOMES, "Observações"]],
        body: base.map((l, i) => [...Object.values(l),
            ...NOMES.map(n => ["enviado", "recebido", "retorno"].map(e => quantos(resultados[i], e, n)).join(" / ")),
            obsDe(resultados[i])])
    });
    pdf.save(`frota-${hoje()}.pdf`);
};

onAuthStateChanged(auth, async (user) => {
    if (!user) { location.href = "index.html"; return; }
    try {
        const dados = (await getDoc(doc(db, "usuarios", user.uid))).data() || {};
        if (!["admin", "colaborador", "usuario"].includes(dados.nivel)) { location.href = "menu.html"; return; }
        cabecalho(dados);
        usuario = { uid: user.uid, ...dados };
        equipe = dados.nivel !== "usuario";
        centrais = [].concat(dados.central || []);
        if (!equipe && !centrais.length) return alert("Seu usuário não tem central vinculada. Fale com o administrador.");
        $("boxPendente").hidden = $("secNova").hidden = !equipe;
        $("btnExcluir").hidden = $("linkCadastro").hidden = dados.nivel !== "admin";

        (await getDocs(collection(db, "frota_veiculos"))).forEach(d => veiculos[d.id] = d.data());
        const opcoes = (filtro) => Object.keys(veiculos).filter(p => filtro(veiculos[p])).sort()
            .map(p => `<option value="${esc(p)}">${esc(p)} - ${esc(veiculos[p].tipo)} (${esc(veiculos[p].proprietario)})</option>`).join("");
        $("placa").innerHTML = `<option value="">Selecione</option>` + opcoes(v => v.tipo !== "CARRETA");
        $("carreta").innerHTML = `<option value="">Selecione</option>` + opcoes(v => v.tipo === "CARRETA");
        $("fPlaca").innerHTML = `<option value="">Todas</option>` + opcoes(() => true);
        if (equipe) {
            const destinos = (await getDocs(collection(db, "destinos"))).docs.map(d => d.data().nome).filter(Boolean).sort();
            $("destino").innerHTML = `<option value="">Selecione</option>` + destinos.map(n => `<option>${esc(n)}</option>`).join("");
        }
        $("fData").value = $("fAte").value = hoje();
        await carregarPendentes();
        buscar();
    } catch (e) {
        console.error(e);
        alert("Erro ao carregar a tela. Verifique a conexão e as regras do banco.");
    }
});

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

// A carreta só libera quando a placa é de um cavalo
$("placa").addEventListener("change", () => {
    const cavalo = veiculos[$("placa").value]?.tipo === "CAVALO";
    $("carreta").value = "";
    $("carreta").disabled = !cavalo;
    $("carreta").required = cavalo;
});

$("formNova").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("btnEnviar").disabled = true;
    const placa = $("placa").value, v = veiculos[placa];
    const ok = await gravar(() => addDoc(col(), {
        placa, tipo: v.tipo, proprietario: v.proprietario, carreta: $("carreta").value,
        destino: $("destino").value, enviado: ler("e"), status: "pendente", dia: hoje(),
        criadoPor: usuario.uid, criadoNome: usuario.nome || "", criadoEm: serverTimestamp()
    }), "Viagem enviada!");
    if (ok) { e.target.reset(); $("carreta").disabled = true; }
    $("btnEnviar").disabled = false;
});

$("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("btnSalvar").disabled = true;
    const volta = atual.status === "conferido", quem = { uid: usuario.uid, nome: usuario.nome || "" };
    const dados = volta
        ? { status: "finalizado", retorno: ler("r"), obsFinal: $("obs").value.trim(),
            finalizadoPor: quem.uid, finalizadoNome: quem.nome, finalizadoEm: serverTimestamp() }
        : { status: "conferido", recebido: ler("r"), obs: $("obs").value.trim(),
            conferidoPor: quem.uid, conferidoNome: quem.nome, conferidoEm: serverTimestamp() };
    await gravar(() => updateDoc(doc(db, "checklists_veiculos", atual.id), dados), volta ? "Registro finalizado!" : "Recebimento registrado!");
    $("btnSalvar").disabled = false;
});

$("pendente").addEventListener("change", (e) => mostrar(pendentes[e.target.value]));
$("btnBuscar").onclick = buscar;
$("btnExcluir").onclick = () => {
    if (confirm(`Excluir a viagem da placa ${atual.placa}?`))
        gravar(() => deleteDoc(doc(db, "checklists_veiculos", atual.id)), "Viagem excluída.");
};
