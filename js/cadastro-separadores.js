// js/cadastro-separadores.js
import { db, auth } from "./firebase-config.js";
import { 
    onAuthStateChanged 
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { 
    collection, 
    addDoc, 
    onSnapshot, 
    doc, 
    getDoc,
    updateDoc, 
    deleteDoc, 
    query, 
    where, 
    getDocs, 
    orderBy, 
    serverTimestamp 
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

const colRef = collection(db, "equipe_separadores");
let todosSeparadores = [];
let nomeUsuarioLogado = "desconhecido";

// --- CONTROLE DE ACESSO E CAPTURA DE NOME ---
onAuthStateChanged(auth, async (user) => {
    if (user) {
        // Busca o nome do usuário na coleção de usuários para o log ficar perfeito
        const userDoc = await getDoc(doc(db, "usuarios", user.uid));
        if (userDoc.exists()) {
            nomeUsuarioLogado = userDoc.data().nome || user.email;
        } else {
            nomeUsuarioLogado = user.email;
        }
    } else {
        window.location.href = "index.html";
    }
});

// --- FUNÇÃO PARA REGISTRAR HISTÓRICO ---
async function registrarLog(acao, detalhe) {
    try {
        await addDoc(collection(db, "historico"), {
            modulo: "SEPARADOR",
            usuario: nomeUsuarioLogado, // Salva o nome capturado no onAuthStateChanged
            acao: acao,
            detalhe: detalhe, // Nome do campo conforme seu print
            data: serverTimestamp()
        });
    } catch (e) { 
        console.error("Erro ao registrar log:", e); 
    }
}

// Máscara de CPF
document.getElementById('sep_cpf').addEventListener('input', function (e) {
    let value = e.target.value.replace(/\D/g, '');
    if (value.length > 11) value = value.slice(0, 11);
    value = value.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
    e.target.value = value;
});

// Carregar Dados em Tempo Real
function inicializar() {
    const q = query(colRef, orderBy("nome", "asc"));
    onSnapshot(q, (snap) => {
        todosSeparadores = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        renderizar(todosSeparadores);
    });
}

function renderizar(lista) {
    const corpo = document.getElementById('corpoTabela');
    if (!corpo) return;
    corpo.innerHTML = "";
    
    lista.forEach(s => {
        corpo.innerHTML += `
            <tr>
                <td>${s.nome}</td>
                <td>${s.cpf || '---'}</td>
                <td style="text-align: center;">
                    <button class="btn-acao" style="background:#fbc02d; color:#333;" onclick="prepararEdicao('${s.id}', '${s.nome}', '${s.cpf}')">EDITAR</button>
                    <button class="btn-acao" style="background:#b71c1c; color:white;" onclick="excluirSeparador('${s.id}', '${s.nome}')">EXCLUIR</button>
                </td>
            </tr>`;
    });
}

// Salvar / Atualizar
document.getElementById('btnSalvar').onclick = async () => {
    const nome = document.getElementById('sep_nome').value.toUpperCase().trim();
    const cpf = document.getElementById('sep_cpf').value.trim();
    const id = document.getElementById('editId').value;
    const btn = document.getElementById('btnSalvar');

    if (!nome) return alert("O nome é obrigatório!");
    if (cpf.length < 14) return alert("CPF incompleto!");

    btn.disabled = true;

    try {
        if (id) {
            // Atualizar
            await updateDoc(doc(db, "equipe_separadores", id), { nome, cpf });
            await registrarLog("EDIÇÃO", `Editou separador: ${nome} (CPF: ${cpf})`);
            alert("Cadastro atualizado!");
        } else {
            // Validar CPF Duplicado
            const q = query(colRef, where("cpf", "==", cpf));
            const querySnapshot = await getDocs(q);

            if (!querySnapshot.empty) {
                alert("ERRO: Este CPF já está cadastrado para outro separador!");
                btn.disabled = false;
                return;
            }

            await addDoc(colRef, {
                nome,
                cpf,
                dataCadastro: serverTimestamp()
            });
            await registrarLog("CADASTRO", `Cadastrou separador: ${nome} (CPF: ${cpf})`);
            alert("Separador cadastrado!");
        }
        limparFormulario();
    } catch (e) {
        console.error(e);
        alert("Erro ao salvar dados.");
    } finally {
        btn.disabled = false;
    }
};

window.prepararEdicao = (id, nome, cpf) => {
    document.getElementById('editId').value = id;
    document.getElementById('sep_nome').value = nome;
    document.getElementById('sep_cpf').value = cpf;
    document.getElementById('tituloForm').innerText = "✏️ Editar Separador";
    document.getElementById('btnCancelar').style.display = "inline-block";
    window.scrollTo({top: 0, behavior: 'smooth'});
};

window.excluirSeparador = async (id, nome) => {
    if (confirm(`Tem certeza que deseja remover ${nome}?`)) {
        try {
            await deleteDoc(doc(db, "equipe_separadores", id));
            await registrarLog("EXCLUSÃO", `Removeu separador: ${nome}`);
        } catch (e) {
            alert("Erro ao excluir.");
        }
    }
};

window.filtrarTabela = () => {
    const busca = document.getElementById('inputBusca').value.toUpperCase();
    const filtrados = todosSeparadores.filter(s => 
        s.nome.toUpperCase().includes(busca) || s.cpf.includes(busca)
    );
    renderizar(filtrados);
};

document.getElementById('btnCancelar').onclick = limparFormulario;

function limparFormulario() {
    document.getElementById('editId').value = "";
    document.getElementById('sep_nome').value = "";
    document.getElementById('sep_cpf').value = "";
    document.getElementById('tituloForm').innerText = "➕ Cadastrar Novo Separador";
    document.getElementById('btnCancelar').style.display = "none";
}

inicializar();
