import { db, auth } from "./firebase-config.js";
import { 
    onAuthStateChanged, 
    signOut 
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { 
    doc, 
    getDoc, 
    collection, 
    addDoc, 
    updateDoc, 
    onSnapshot,
    deleteDoc, 
    query, 
    where,
    getDocs,
    orderBy, 
    serverTimestamp 
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

let editandoId = null;

// --- CONTROLE DE ACESSO ---
onAuthStateChanged(auth, async (user) => {
    if (user) {
        const userDoc = await getDoc(doc(db, "usuarios", user.uid));
        if (userDoc.exists()) {
            const userData = userDoc.data();
            document.getElementById('userName').innerText = userData.nome.split(' ')[0].toUpperCase();
            
            if (userData.nivel !== 'admin') {
                alert("Acesso restrito a administradores.");
                window.location.href = "menu.html";
            }
        }
    } else { 
        window.location.href = "index.html"; 
    }
});

// --- MÁSCARA DE PLACA ---
const inputPlaca = document.getElementById('placa');
if (inputPlaca) {
    inputPlaca.addEventListener('input', (e) => {
        let v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
        if (v.length > 3) v = v.substring(0, 3) + "-" + v.substring(3);
        e.target.value = v.substring(0, 8);
    });
}

// --- FUNÇÃO PARA REGISTRAR HISTÓRICO ---
async function registrarLog(acao, detalhe) {
    try {
        await addDoc(collection(db, "historico"), {
            modulo: "FROTA",
            usuario: auth.currentUser ? auth.currentUser.email : "desconhecido",
            acao: acao,
            detalhe: detalhe,
            data: serverTimestamp()
        });
    } catch (e) { console.error("Erro ao registrar log:", e); }
}

// --- SALVAR OU ATUALIZAR ---
document.getElementById('formVeiculo').addEventListener('submit', async (e) => {
    e.preventDefault();
    const placaValue = document.getElementById('placa').value.toUpperCase();
    const tipoValue = document.getElementById('tipoVeiculo').value;
    const btn = document.getElementById('btnSalvar');

    if (!placaValue || !tipoValue) return alert("Preencha todos os campos!");

    btn.disabled = true;
    btn.innerText = "PROCESSANDO...";

    try {
        if (editandoId) {
            // Edição
            await updateDoc(doc(db, "cad_veiculos", editandoId), {
                placa: placaValue,
                tipo: tipoValue
            });
            await registrarLog("EDIÇÃO VEÍCULO", `Editou veículo para Placa: ${placaValue} | Tipo: ${tipoValue}`);
            alert("Veículo atualizado!");
            window.cancelarEdicao();
        } else {
            // VERIFICAÇÃO DE PLACA DUPLICADA (Mesmo que o tipo seja diferente)
            const q = query(collection(db, "cad_veiculos"), where("placa", "==", placaValue));
            const querySnapshot = await getDocs(q);

            if (!querySnapshot.empty) {
                alert(`ERRO: A placa ${placaValue} já está cadastrada no sistema!`);
                btn.disabled = false;
                btn.innerText = "CADASTRAR VEÍCULO";
                return;
            }

            // Cadastro Novo
            await addDoc(collection(db, "cad_veiculos"), {
                placa: placaValue,
                tipo: tipoValue,
                criadoEm: serverTimestamp()
            });
            await registrarLog("CADASTRO VEÍCULO", `Cadastrou Placa: ${placaValue} | Tipo: ${tipoValue}`);
            alert("Veículo cadastrado!");
        }
        e.target.reset();
    } catch (error) {
        console.error("Erro ao salvar:", error);
        alert("Erro ao salvar dados.");
    } finally {
        btn.disabled = false;
        btn.innerText = editandoId ? "ATUALIZAR VEÍCULO" : "CADASTRAR VEÍCULO";
    }
});

// --- LISTAR EM TEMPO REAL (ORDEM: TIPO DE VEÍCULO) ---
onSnapshot(collection(db, "cad_veiculos"), (snapshot) => {
    const corpo = document.getElementById('corpoTabela');
    if (!corpo) return;

    let listaVeiculos = [];
    snapshot.forEach((docSnap) => {
        listaVeiculos.push({ id: docSnap.id, ...docSnap.data() });
    });

    // Ordenação personalizada por Tipo de Veículo
    listaVeiculos.sort((a, b) => (a.tipo || "").localeCompare(b.tipo || ""));

    corpo.innerHTML = "";
    listaVeiculos.forEach((v) => {
        corpo.innerHTML += `
            <tr>
                <td><strong>${v.placa}</strong></td>
                <td><span style="background:#eee; padding:4px 8px; border-radius:4px; font-size:12px;">${v.tipo}</span></td>
                <td style="text-align: right;">
                    <button class="btn-edit" onclick="prepararEdicao('${v.id}', '${v.placa}', '${v.tipo}')">EDITAR</button>
                    <button class="btn-delete" onclick="excluirVeiculo('${v.id}', '${v.placa}')">EXCLUIR</button>
                </td>
            </tr>
        `;
    });
});

// --- FUNÇÕES GLOBAIS ---
window.prepararEdicao = (id, placa, tipo) => {
    editandoId = id;
    document.getElementById('placa').value = placa;
    document.getElementById('tipoVeiculo').value = tipo;
    document.getElementById('btnSalvar').innerText = "ATUALIZAR VEÍCULO";
    document.getElementById('btnSalvar').style.background = "#2e7d32";
    document.getElementById('btnCancelar').style.display = "block";
    document.getElementById('tituloForm').innerText = "EDITANDO VEÍCULO";
    window.scrollTo({ top: 0, behavior: 'smooth' });
};

window.cancelarEdicao = () => {
    editandoId = null;
    document.getElementById('formVeiculo').reset();
    document.getElementById('btnSalvar').innerText = "CADASTRAR VEÍCULO";
    document.getElementById('btnSalvar').style.background = "#d32f2f";
    document.getElementById('btnCancelar').style.display = "none";
    document.getElementById('tituloForm').innerText = "CADASTRAR VEÍCULO";
};

window.excluirVeiculo = async (id, placa) => {
    if (confirm(`Deseja excluir definitivamente o veículo ${placa}?`)) {
        try {
            await deleteDoc(doc(db, "cad_veiculos", id));
            await registrarLog("EXCLUSÃO VEÍCULO", `Removeu a placa ${placa}`);
        } catch (e) {
            alert("Erro ao excluir veículo.");
        }
    }
};

document.getElementById('btnSair').onclick = () => signOut(auth);
