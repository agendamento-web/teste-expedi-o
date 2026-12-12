import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { 
    collection, doc, getDoc, getDocs, updateDoc, query, where, 
    addDoc, serverTimestamp, orderBy, onSnapshot 
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

let usuarioDados = null;
let listaProdutosDB = [];
let cargaSelecionadaId = null;

onAuthStateChanged(auth, async (user) => {
    if (user) {
        const userDoc = await getDoc(doc(db, "usuarios", user.uid));
        usuarioDados = userDoc.exists() ? userDoc.data() : { nome: user.email, nivel: 'user' };
        document.getElementById('userName').innerText = usuarioDados.nome;
        await carregarListaProdutos();
        carregarCargasPendentes();
    } else {
        window.location.href = "index.html";
    }
});
// FUNÇÃO DE HISTÓRICO PADRONIZADA
async function registrarHistorico(acao, detalhe) {
    try {
        await addDoc(collection(db, "historico"), {
            usuario: usuarioDados?.nome || "Sistema",
            acao: acao,
            detalhe: detalhe,
            data: serverTimestamp(),
            modulo: "Recebimento Central" // Identificador deste módulo
        });
    } catch (e) { console.error("Erro log:", e); }
}

async function carregarListaProdutos() {
    try {
        const snap = await getDocs(collection(db, "produtos_lista"));
        listaProdutosDB = snap.docs.map(d => d.data());
    } catch (e) {
        console.error("Erro ao carregar produtos:", e);
    }
}

function carregarCargasPendentes() {
    // Ajuste na Query para ordenar por Data (asc), Código (asc) e Placa (asc)
    const q = query(
        collection(db, "expedicoes"), 
        where("status", "==", "CARREGADO/EM VIAGEM"),
        orderBy("data", "asc"), 
        orderBy("codigo", "asc"),
        orderBy("placa", "asc")
    );

    onSnapshot(q, (snap) => {
        const container = document.getElementById('listaCargas');
        if (!container) return;
        container.innerHTML = "";
        let temCarga = false;
        
        snap.forEach(d => {
            const data = d.data();
            // Mantém a sua lógica de filtro por permissão de central
            if (usuarioDados.nivel === 'admin' || (usuarioDados.central && usuarioDados.central.includes(data.destino))) {
                temCarga = true;
                container.innerHTML += `
                    <div class="item-carga">
                        <div style="display:flex; justify-content:space-between; margin-bottom:8px;">
                            <span class="badge-data">📅 ${data.data}</span>
                            <strong style="color:var(--primary)">Exp: ${data.codigo || data.expedicao}</strong>
                        </div>
                        <p class="info-p"><strong>🚛 Placa:</strong> ${data.placa}</p>
                        <p class="info-p"><strong>📍 Destino:</strong> ${data.destino}</p>
                        <button class="btn-confirmar" onclick="abrirModal('${d.id}', '${data.data}', '${data.codigo || data.expedicao}', '${data.placa}', '${data.tipo || data.tipoVeiculo || '---'}')">
                            CONFERIR
                        </button>
                    </div>`;
            }
        });
        if (!temCarga) container.innerHTML = "<p style='text-align:center; width:100%; color:#999;'>Sem cargas em trânsito.</p>";
    });
}

window.abrirModal = (id, data, exp, placa, veiculo) => {
    cargaSelecionadaId = id;
    document.getElementById('listaItensAvaria').innerHTML = "";
    const dataFormatadaModal = data.split('-').reverse().join('/');
    document.getElementById('detalheCarga').innerHTML = `
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
            <span><strong>📅 DATA:</strong> ${dataFormatadaModal}</span>
            <span><strong>📦 EXP:</strong> ${exp}</span>
            <span><strong>🚛 PLACA:</strong> ${placa}</span>
            <span><strong>🚚 VEÍCULO:</strong> ${veiculo}</span>
        </div>`;
    document.getElementById('modalConferencia').style.display = 'flex';
    document.getElementById('selectAvaria').value = 'nao';
    toggleCamposAvaria();
};

window.toggleCamposAvaria = () => {
    const val = document.getElementById('selectAvaria').value;
    document.getElementById('containerAvarias').style.display = (val === 'sim') ? 'block' : 'none';
    if (val === 'sim' && document.getElementById('listaItensAvaria').children.length === 0) adicionarItemAvaria();
};

window.adicionarItemAvaria = () => {
    const idUnico = Date.now();

    const itemHtml = `
        <div class="item-avaria-card" id="item_${idUnico}">
            <span class="remove-item" onclick="document.getElementById('item_${idUnico}').remove()">X REMOVER</span>
            <input type="hidden" class="p-custo" id="custo_${idUnico}">

            <div style="position:relative">
                <input type="text" class="p-busca" id="busca_${idUnico}" placeholder="Digite Código ou Descrição" oninput="filtrarProdutoAvaria('${idUnico}', this.value)" onkeydown="navegarListaAvaria(event, '${idUnico}')" autocomplete="off" required>
                <div id="sugestoes_${idUnico}" class="lista-sugestoes"></div>
            </div>

            <input type="text" class="p-cod" id="cod_${idUnico}" placeholder="Código" readonly style="background:#e9ecef; font-weight:bold; color:#333; margin-top:8px;">
            <input type="text" class="p-nome" id="nome_${idUnico}" placeholder="Descrição do Produto" readonly style="background:#f5f5f5;">
            <input type="text" class="p-grade" id="grade_${idUnico}" placeholder="Grade" readonly style="background:#e9ecef; font-weight:bold; color:#333;">
            <input type="text" class="p-forn" id="forn_${idUnico}" placeholder="Fornecedor" readonly style="background:#f5f5f5; font-size:11px;">

            <div style="display: flex; gap: 8px; margin-top:8px;">
                <input type="number" class="p-qtd" placeholder="Qtd" style="flex: 1;" required>
                <select class="p-motivo" style="flex: 2;" required>
                    <option value="">Motivo...</option>
                    <optgroup label="DIVERGÊNCIAS">
                        <option value="Danificado">Danificado</option>
                        <option value="Amassado">Amassado</option>
                        <option value="Quebrado">Quebrado</option>
                        <option value="Molhado">Molhado</option>
                        <option value="Falta">Falta</option>
                        <option value="Sobra">Sobra</option>
                        <option value="Defeito de Fábrica">Defeito de Fábrica</option>
                    </optgroup>
                </select>
            </div>
            <textarea class="p-obs" placeholder="Observações..." style="margin-top:8px;"></textarea>
        </div>`;
    document.getElementById('listaItensAvaria').insertAdjacentHTML('beforeend', itemHtml);
};

window.filtrarProdutoAvaria = (idLinha, termo) => {
    const divLista = document.getElementById(`sugestoes_${idLinha}`);
    if (termo.length < 2) {
        divLista.style.display = 'none';
        return;
    }

    const termoBusca = termo.toLowerCase();
    const filtrados = listaProdutosDB.filter(p =>
        String(p.codigo).toLowerCase().includes(termoBusca) ||
        p.descricao.toLowerCase().includes(termoBusca) ||
        (p.grade && p.grade.toLowerCase().includes(termoBusca))
    ).slice(0, 15);

    if (filtrados.length === 0) {
        divLista.style.display = 'none';
        return;
    }

    divLista.innerHTML = filtrados.map((p, index) => `
        <div onclick="selecionarProdutoAvaria('${idLinha}', '${p.codigo}', '${p.grade}')" data-index="${index}">
            <b>${p.codigo}</b> | ${p.grade || 'S/ GRADE'} - ${p.descricao}
        </div>
    `).join('');
    divLista.style.display = 'block';
};

window.selecionarProdutoAvaria = (idLinha, codigo, grade) => {
    const prod = listaProdutosDB.find(p => String(p.codigo) === String(codigo) && String(p.grade) === String(grade));
    if (!prod) return;

    document.getElementById(`busca_${idLinha}`).value = `${prod.codigo} | ${prod.descricao}`;
    document.getElementById(`cod_${idLinha}`).value = prod.codigo;
    document.getElementById(`nome_${idLinha}`).value = prod.descricao;
    document.getElementById(`grade_${idLinha}`).value = prod.grade || "S/ GRADE";
    document.getElementById(`forn_${idLinha}`).value = prod.fornecedor || "NÃO VINCULADO";
    document.getElementById(`custo_${idLinha}`).value = prod.custoUnitario || 0;
    document.getElementById(`sugestoes_${idLinha}`).style.display = 'none';

    // Joga foco pra quantidade
    document.querySelector(`#item_${idLinha}.p-qtd`).focus();
};

window.navegarListaAvaria = (event, idLinha) => {
    const divLista = document.getElementById(`sugestoes_${idLinha}`);
    const itens = divLista.querySelectorAll('div');
    if (itens.length === 0) return;

    let indexAtivo = Array.from(itens).findIndex(i => i.classList.contains('ativo'));

    if (event.key === 'ArrowDown') {
        event.preventDefault();
        indexAtivo = indexAtivo < itens.length - 1? indexAtivo + 1 : 0;
    } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        indexAtivo = indexAtivo > 0? indexAtivo - 1 : itens.length - 1;
    } else if (event.key === 'Enter' && indexAtivo >= 0) {
        event.preventDefault();
        itens[indexAtivo].click();
        return;
    } else if (event.key === 'Escape') {
        divLista.style.display = 'none';
        return;
    } else {
        return;
    }

    itens.forEach(i => i.classList.remove('ativo'));
    itens[indexAtivo].classList.add('ativo');
    itens[indexAtivo].scrollIntoView({ block: 'nearest' });
};

// Fecha lista ao clicar fora
document.addEventListener('click', (e) => {
    if (!e.target.matches('[id^="busca_"]')) {
        document.querySelectorAll('.lista-sugestoes').forEach(d => d.style.display = 'none');
    }
});

document.getElementById('btnFinalizar').onclick = async () => {
    const valAvaria = document.getElementById('selectAvaria').value;
    const loading = document.getElementById('loadingModal');
    
    try {
        let resumoAvarias = ""; 

        if (valAvaria === 'sim') {
            const cards = document.querySelectorAll('.item-avaria-card');
            
            // --- VALIDAÇÃO DE CAMPOS E QUANTIDADE ---
            if (cards.length === 0) {
                return alert("Adicione pelo menos um produto ou marque 'Não' em divergências.");
            }

            for (let card of cards) {
                const codProd = card.querySelector('.p-cod').value.trim();
                const nomeProd = card.querySelector('.p-nome').value.trim();
                const qtdVal = parseInt(card.querySelector('.p-qtd').value, 10);
                const motProd = card.querySelector('.p-motivo').value.trim();

                // Garante que todos os campos estejam preenchidos e a quantidade seja estritamente > 0
                if (!codProd || !nomeProd || isNaN(qtdVal) || qtdVal <= 0 || !motProd) {
                    card.style.border = "2px solid red"; // Destaca o item com problema
                    alert("Preencha todos os campos obrigatórios e informe uma quantidade maior que zero!");
                    return; // Interrompe a execução
                } else {
                    card.style.border = "none";
                }
            }
            // --- FIM DA VALIDAÇÃO ---

            // Exibe o loading apenas após passar em todas as validações
            loading.style.display = 'flex';

            for (let card of cards) {
                const codProd = card.querySelector('.p-cod').value;
                const qtdProd = parseInt(card.querySelector('.p-qtd').value, 10);
                const motProd = card.querySelector('.p-motivo').value;
                const gradeProd = card.querySelector('.p-grade').value; // Captura a grade do input

                await addDoc(collection(db, "avarias"), {
                    expedicaoId: cargaSelecionadaId,
                    codigoProduto: codProd,
                    nomeProduto: card.querySelector('.p-nome').value.toUpperCase(),
                    grade: gradeProd || "S/ GRADE", // Grava o campo grade no Firestore
                    fornecedor: card.querySelector('.p-forn').value,
                    quantidade: qtdProd,
                    motivo: motProd,
                    descricao: card.querySelector('.p-obs').value.toUpperCase(),
                    custoUnitario: parseFloat(card.querySelector('.p-custo').value) || 0,
                    usuario: usuarioDados.nome,
                    central: usuarioDados.central,
                    dataRegistro: serverTimestamp()
                });

                resumoAvarias += `[Prod: ${codProd} Grade: ${gradeProd} Qtd: ${qtdProd} Mot: ${motProd}] `;
            }
        } else {
            loading.style.display = 'flex';
        }

        // Atualiza status da expedição
        await updateDoc(doc(db, "expedicoes", cargaSelecionadaId), {
            status: "FINALIZADO",
            dataRecebimento: serverTimestamp(),
            recebidoPor: usuarioDados.nome,
            teveOcorrencia: (valAvaria === 'sim')
        });

        // Registro no Histórico
        const infoTexto = document.getElementById('detalheCarga').innerText;
        const expCod = infoTexto.includes("EXP:") ? infoTexto.split("EXP:")[1].split("\n")[0].trim() : "N/A";
        const logMsg = valAvaria === 'sim' ? `Baixa COM DIVERGÊNCIA: ${resumoAvarias}` : `Baixa SEM DIVERGÊNCIA.`;
        
        await registrarHistorico("Baixa de Carga", `Exp ${expCod}: ${logMsg}`);
        
        alert("Baixa finalizada!");
        document.getElementById('modalConferencia').style.display = 'none';
        carregarHistorico();

    } catch (e) { 
        console.error("Erro ao salvar:", e);
        alert("Erro ao salvar baixa."); 
    } finally {
        loading.style.display = 'none';
    }
};

async function carregarHistorico() {
    const container = document.getElementById('listaHistorico');
    const dInVal = document.getElementById('dataInicio').value;
    const dFimVal = document.getElementById('dataFim').value;
    if(!dInVal || !dFimVal || !container) return;
    container.innerHTML = "<p>Buscando...</p>";
    const q = query(collection(db, "expedicoes"), where("status", "==", "FINALIZADO"), where("dataRecebimento", ">=", new Date(dInVal + "T00:00:00")), where("dataRecebimento", "<=", new Date(dFimVal + "T23:59:59")), orderBy("dataRecebimento", "desc"));
    const snap = await getDocs(q);
    container.innerHTML = "";
    snap.forEach(d => {
        const data = d.data();
        if (usuarioDados.nivel === 'admin' || (usuarioDados.central && usuarioDados.central.includes(data.destino))) {
            container.innerHTML += `
                <div class="item-carga finalizado">
                    <p class="info-p"><strong>Exp: ${data.codigo || data.expedicao}</strong></p>
                    <p class="info-p" style="font-size:11px;">Recebido: ${data.dataRecebimento?.toDate().toLocaleString('pt-BR')}</p>
                    ${data.teveOcorrencia ? `<button class="btn-imprimir" onclick="imprimirResumo('${d.id}')">⚠️ DIVERGÊNCIA</button>` : ''}
                </div>`;
        }
    });
}

window.imprimirResumo = async (id) => {
    const q = query(collection(db, "avarias"), where("expedicaoId", "==", id));
    const snap = await getDocs(q);
    let htmlItens = "";
    snap.forEach(doc => {
        const a = doc.data();
        htmlItens += `<tr><td>${a.codigoProduto}</td><td>${a.nomeProduto}</td><td>${a.quantidade}</td><td>${a.motivo}</td><td>${a.descricao}</td></tr>`;
    });
    const win = window.open('', 'PRINT');
    win.document.write(`<html><head><style>table{width:100%;border-collapse:collapse;font-family:sans-serif;} th,td{border:1px solid #ccc;padding:6px;font-size:10px;}</style></head><body><h3>DIVERGÊNCIAS</h3><table><thead><tr><th>CÓD</th><th>PRODUTO</th><th>QTD</th><th>MOTIVO</th><th>OBS</th></tr></thead><tbody>${htmlItens}</tbody></table></body></html>`);
    win.document.close(); win.print();
};

document.getElementById('btnFiltrarHistorico').onclick = carregarHistorico;
document.getElementById('btnCancelar').onclick = () => document.getElementById('modalConferencia').style.display = 'none';
document.getElementById('btnAddItem').onclick = adicionarItemAvaria;
document.getElementById('btnSair').onclick = () => signOut(auth);
