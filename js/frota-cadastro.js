import { db, auth } from "./firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { doc, getDoc, getDocs, setDoc, deleteDoc, collection } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

async function carregar() {
    const donos = (await getDocs(collection(db, "frota_proprietarios"))).docs.map(d => d.data().nome).sort();
    $("dono").innerHTML = `<option value="">Selecione</option>` + donos.map(n => `<option>${esc(n)}</option>`).join("");
    const placas = (await getDocs(collection(db, "frota_veiculos"))).docs.map(d => ({ placa: d.id, ...d.data() }))
        .sort((a, b) => a.proprietario.localeCompare(b.proprietario) || a.placa.localeCompare(b.placa));
    $("lista").innerHTML = placas.map(v => `<article><strong>${esc(v.placa)}</strong> ${esc(v.tipo)}<br>${esc(v.proprietario)}
        <button type="button" data-placa="${esc(v.placa)}">Excluir</button></article>`).join("") || "Nenhuma placa cadastrada.";
}

async function executar(acao) {
    try { await acao(); await carregar(); }
    catch (e) { console.error(e); alert("Não foi possível concluir. Confira a conexão e as regras do banco."); }
}

onAuthStateChanged(auth, async (user) => {
    if (!user) { location.href = "index.html"; return; }
    const dados = (await getDoc(doc(db, "usuarios", user.uid))).data();
    if (dados?.nivel !== "admin") { location.href = "menu.html"; return; }
    executar(async () => {});
});

$("formDono").onsubmit = (e) => {
    e.preventDefault();
    const nome = $("nomeDono").value.trim().replace(/\s+/g, " ").replace(/\//g, "-").toUpperCase();
    if (!nome) return;
    executar(async () => { await setDoc(doc(db, "frota_proprietarios", nome), { nome }); e.target.reset(); });
};

$("placa").oninput = (e) => {
    const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 7);
    e.target.value = v.length > 3 ? v.slice(0, 3) + "-" + v.slice(3) : v;
};

$("formPlaca").onsubmit = (e) => {
    e.preventDefault();
    const placa = $("placa").value;
    if (placa.length !== 8) return alert("Placa incompleta.");
    executar(async () => {
        const ref = doc(db, "frota_veiculos", placa); // a placa é o ID, então não duplica
        if ((await getDoc(ref)).exists() && !confirm(`A placa ${placa} já existe. Atualizar?`)) return;
        await setDoc(ref, { proprietario: $("dono").value, tipo: $("tipo").value });
        e.target.reset();
    });
};

$("lista").onclick = (e) => {
    const placa = e.target.dataset.placa;
    if (placa && confirm(`Excluir a placa ${placa}?`)) executar(() => deleteDoc(doc(db, "frota_veiculos", placa)));
};
