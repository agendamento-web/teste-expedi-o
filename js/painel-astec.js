import { db, auth } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { 
    collection, getDoc, getDocs, doc, query, where, orderBy 
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

let userDados = null;
let listaCompleta = [];

onAuthStateChanged(auth, async (user) => {
    if (user) {
        const userDoc = await getDoc(doc(db, "usuarios", user.uid));
        const data = userDoc.data();
        
        // BLOQUEIO DE ACESSO: Somente admin ou astec
        if (!userDoc.exists() || (data.nivel !== 'admin' && data.nivel !== 'astec')) {
            alert("Acesso restrito ao setor ASTEC e Administradores.");
            window.location.href = "menu.html";
            return;
        }

        userDados = { id: user.uid, ...data };
        document.getElementById('userName').innerText = userDados.nome.split(' ')[0].toUpperCase();

        // Datas padrão (Mês atual)
        const hoje = new Date();
        const primeiroDia = new Date(hoje.getFullYear(), hoje.getMonth(), 1).toISOString().split('T')[0];
        const ultimoDia = hoje.toISOString().split('T')[0];
        
        document.getElementById('dataInicio').value = primeiroDia;
        document.getElementById('dataFim').value = ultimoDia;

        carregarDadosSetor();
    } else {
        window.location.href = "index.html";
    }
});

// Lógica do botão Sair
document.getElementById('btnSair').onclick = () => {
    if(confirm("Deseja sair do sistema?")) {
        signOut(auth).then(() => window.location.href = "index.html");
    }
};

async function carregarDadosSetor() {
    const inicio = document.getElementById('dataInicio').value;
    const fim = document.getElementById('dataFim').value;
    const transfBusca = document.getElementById('buscaTransf').value;

    const corpo = document.getElementById('corpoTabela');
    corpo.innerHTML = '<tr><td colspan="7" style="text-align:center">Buscando registros...</td></tr>';

    try {
        // Busca todos os registros (ASTEC vê tudo da coleção)
        const q = query(collection(db, "registros_ocorrencias"), orderBy("dataRegistro", "desc"));
        const snap = await getDocs(q);
        
        listaCompleta = [];
        corpo.innerHTML = "";

        snap.forEach(d => {
            const r = { id: d.id, ...d.data() };

            // Filtro por Data
            if (inicio && r.dataRegistro < inicio) return;
            if (fim && r.dataRegistro > fim) return;

            // Filtro por Número de Transferência (se preenchido)
            if (transfBusca && r.transferencia !== transfBusca) return;

            listaCompleta.push(r);
            
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${r.dataRegistro.split('-').reverse().join('/')}</td>
                <td><b>${r.transferencia || '---'}</b></td>
                <td>${r.central}</td>
                <td>${r.colaborador.split(' ')[0]}</td>
                <td>${r.itens.length} iten(s)</td>
                <td><span class="badge-status status-${r.status.toLowerCase()}">${r.status}</span></td>
                <td><button onclick="verDetalhesAstec('${r.id}')" style="cursor:pointer; background:none; border:none; font-size:18px;">👁️</button></td>
            `;
            corpo.appendChild(tr);
        });

        if (listaCompleta.length === 0) {
            corpo.innerHTML = '<tr><td colspan="7" style="text-align:center">Nenhum registro encontrado para este filtro.</td></tr>';
        }

    } catch (e) {
        console.error(e);
        corpo.innerHTML = '<tr><td colspan="7" style="text-align:center; color:red">Erro ao carregar dados.</td></tr>';
    }
}

window.verDetalhesAstec = (id) => {
    const reg = listaCompleta.find(x => x.id === id);
    if (!reg) return;

    let htmlItens = reg.itens.map(i => `
        <div style="background:#f9f9f9; padding:12px; border-radius:8px; margin-bottom:10px; border-left:4px solid var(--primary)">
            <div style="display:flex; justify-content:space-between; margin-bottom:5px;">
                <b>CÓD: ${i.codigo}</b>
                <span style="font-size:11px; color:#666;">GRADE: ${i.grade}</span>
            </div>
            <div style="font-size:13px; margin-bottom:5px;">${i.descricao}</div>
            <div style="font-size:12px;"><b>Cliente ou Loja:</b> ${i.cliente || i.loja}</div>
            <div style="font-size:12px; color:var(--primary); font-weight:bold;">MOTIVO: ${i.motivo}</div>
            ${i.observacao ? `<div style="background:#fff; padding:8px; border:1px dashed #ccc; margin-top:8px; font-size:11px;"><i>Obs: ${i.observacao}</i></div>` : ''}
        </div>
    `).join('');

    const infoGeral = `
        <div style="margin-bottom:15px; font-size:13px; display:grid; grid-template-columns: 1fr 1fr; gap:10px;">
            <div><b>Data:</b> ${reg.dataRegistro.split('-').reverse().join('/')}</div>
            <div><b>Transf:</b> ${reg.transferencia}</div>
            <div><b>Central:</b> ${reg.central}</div>
            <div><b>Colaborador:</b> ${reg.colaborador}</div>
        </div>
        <h4 style="margin: 15px 0 10px 0; color:#666">PRODUTOS NO REGISTRO:</h4>
    `;

    document.getElementById('conteudoDetalhe').innerHTML = infoGeral + htmlItens;
    document.getElementById('modalDetalhe').style.display = 'flex';
};

document.getElementById('btnFiltrar').onclick = carregarDadosSetor;
