import { db, auth } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { 
    collection, addDoc, getDoc, getDocs, doc, query, where, orderBy, serverTimestamp, updateDoc, deleteDoc 
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

let userDados = null;
let produtosCache = [];
let listaGlobalRegistros = [];
let editandoId = null;

// Lista de motivos que EXIGEM observação
const MOTIVOS_COM_OBS = ["AVARIADO", "DEFEITO FUNCIONAL", "TROCA AUTORIZADA ASTEC"];

// --- NO TOPO DO ARQUIVO (Helper para Data Brasil) ---
const obterDataBR = () => {
    const agora = new Date();
    const offset = agora.getTimezoneOffset() * 60000;
    const dataLocal = new Date(agora.getTime() - offset);
    return dataLocal.toISOString().split('T')[0];
};

onAuthStateChanged(auth, async (user) => {
    if (user) {
        const userDoc = await getDoc(doc(db, "usuarios", user.uid));
        userDados = { id: user.uid, ...userDoc.data() };
        document.getElementById('userName').innerText = userDados.nome.split(' ')[0].toUpperCase();
        
        await carregarProdutos();
        popularCentrais();
        limparFormulario();
        
        // Ajuste: Data do Brasil para filtros e registro
        const hoje = obterDataBR();
        document.getElementById('filtroInicio').value = hoje; // Inicia com data de hoje
        document.getElementById('filtroFim').value = hoje;
        document.getElementById('regData').value = hoje;
        
        carregarRegistros();
    } else { window.location.href = "index.html"; }
});

async function carregarProdutos() {
    const snap = await getDocs(collection(db, "produtos_lista"));
    produtosCache = [];
    snap.forEach(d => {
        const data = d.data();
        produtosCache.push({ 
            id: d.id, ...data, 
            buscaUnica: `${data.codigo} | ${data.grade}` 
        });
    });
}

function popularCentrais() {
    const select = document.getElementById('regCentral');
    
    // 1. Garantimos que 'centrais' seja sempre um Array. 
    // Se userDados.central for string, vira array. Se for nulo, vira ["MATRIZ"].
    let centrais = userDados.central || ["MATRIZ"];
    
    if (!Array.isArray(centrais)) {
        centrais = [centrais]; 
    }

    // 2. Agora o .map() nunca vai falhar
    select.innerHTML = centrais.map(c => `<option value="${c}">${c}</option>`).join('');
    
    // 3. Se o usuário só tiver uma central, ela já fica selecionada por padrão.
    if (centrais.length === 1) {
        select.value = centrais[0];
    }
}

window.adicionarLinhaItem = (dados = null) => {
    const id = Date.now() + Math.random().toString(36).substr(2, 5);
    const row = `
        <div class="item-row" id="row_${id}">
            <button class="btn-remove" onclick="document.getElementById('row_${id}').remove()">✖</button>
            <div class="grid-destino">
                <div class="form-group">
                    <label>Código / Nome do Cliente</label>
                    <input type="text" id="cli_${id}" value="${dados?.cliente || ''}" oninput="travarDestino('${id}', 'cli')">
                </div>
                <div class="form-group">
                    <label>Loja / Mostruário</label>
                    <input type="text" id="loj_${id}" value="${dados?.loja || ''}" oninput="travarDestino('${id}', 'loj')">
                </div>
            </div>
            <div class="grid-produto">
                <div class="form-group" style="position:relative">
                    <label>Buscar Produto</label>
                    <input type="text" id="busca_${id}" oninput="filtrarProduto('${id}', this.value)" onkeydown="navegarLista(event, '${id}')" placeholder="Digite Cód, Cor ou Descrição" autocomplete="off">
                    <div id="sugestoes_${id}" class="lista-sugestoes"></div>
                </div>
                <div class="form-group">
                    <label>Cód</label>
                    <input type="text" id="cod_${id}" value="${dados?.codigo || ''}" disabled>
                </div>
                <div class="form-group">
                    <label>Descrição Completa</label>
                    <input type="text" id="desc_${id}" value="${dados?.descricao || ''}" disabled>
                </div>
                <div class="form-group">
                    <label>Motivo</label>
                    <select class="motivo-sel" id="motivo_${id}" onchange="toggleObs('${id}', this.value)">
                        <option value="">Selecione...</option>
                        <option value="AVARIADO" ${dados?.motivo === 'AVARIADO' ? 'selected' : ''}>AVARIADO</option>
                        <option value="DEFEITO FUNCIONAL" ${dados?.motivo === 'DEFEITO FUNCIONAL' ? 'selected' : ''}>DEFEITO FUNCIONAL</option>
                        <option value="TROCA AUTORIZADA ASTEC" ${dados?.motivo === 'TROCA AUTORIZADA ASTEC' ? 'selected' : ''}>TROCA AUTORIZADA ASTEC</option>
                        <option value="JUDICIAL/PROCON" ${dados?.motivo === 'JUDICIAL/PROCON' ? 'selected' : ''}>JUDICIAL/PROCON</option>
                        <option value="TROCA AUTORIZADA PELA FABRICA" ${dados?.motivo === 'TROCA AUTORIZADA PELA FABRICA' ? 'selected' : ''}>TROCA AUTORIZADA PELA FABRICA</option>
                    </select>
                </div>
                <div class="form-group">
                    <label>Qtd</label>
                    <input type="text" value="1" disabled style="text-align:center; background:#eee; font-weight:bold;">
                </div>
            </div>

            <div class="form-group" id="local_container_${id}" style="margin-top:10px; display: ${dados?.motivo === 'AVARIADO' ? 'block' : 'none'};">
                <label style="color:red; font-weight:bold;">LOCAL DA AVARIA (OBRIGATÓRIO)</label>
                <select id="local_${id}" style="border: 1px solid red;">
                    <option value="">Selecione o Local...</option>
                    <option value="Separação" ${dados?.localAvaria === 'Separação' ? 'selected' : ''}>1 - Separação</option>
                    <option value="Carregamento" ${dados?.localAvaria === 'Carregamento' ? 'selected' : ''}>2 - Carregamento</option>
                    <option value="Recebimento Transbordo" ${dados?.localAvaria === 'Recebimento Transbordo' ? 'selected' : ''}>3 - Recebimento Transbordo</option>
                    <option value="Transferência loja" ${dados?.localAvaria === 'Transferência loja' ? 'selected' : ''}>4 - Transferência loja</option>
                    <option value="Movimentação interna" ${dados?.localAvaria === 'Movimentação interna' ? 'selected' : ''}>5 - Movimentação interna</option>
                    <option value="Externo" ${dados?.localAvaria === 'Externo' ? 'selected' : ''}>6 - Externo</option>
                </select>
            </div>

            <div id="obs_container_${id}" style="margin-top:10px; display: ${MOTIVOS_COM_OBS.includes(dados?.motivo) ? 'block' : 'none'};">
                <label style="color:red">Observação Obrigatória</label>
                <textarea id="obs_${id}" placeholder="Detalhe o motivo..." style="width:100%; box-sizing:border-box; height:60px;">${dados?.observacao || ''}</textarea>
            </div>

            <input type="hidden" id="grade_${id}" value="${dados?.grade || ''}">
            <input type="hidden" id="forn_${id}" value="${dados?.fornecedor || ''}">
            <input type="hidden" id="custo_${id}" value="${dados?.custoUnitario || 0}">
        </div>
    `;
    document.getElementById('areaItens').insertAdjacentHTML('beforeend', row);
};

window.travarDestino = (id, tipo) => {
    const cli = document.getElementById(`cli_${id}`);
    const loj = document.getElementById(`loj_${id}`);
    if (tipo === 'cli') loj.disabled = cli.value.trim() !== "";
    if (tipo === 'loj') cli.disabled = loj.value.trim() !== "";
};

window.toggleObs = (id, valor) => {
    const containerObs = document.getElementById(`obs_container_${id}`);
    const containerLocal = document.getElementById(`local_container_${id}`);
    
    if (containerObs) {
        containerObs.style.display = MOTIVOS_COM_OBS.includes(valor) ? "block" : "none";
    }
    
    if (containerLocal) {
        containerLocal.style.display = (valor === "AVARIADO") ? "block" : "none";
    }
};

window.filtrarProduto = (idLinha, termo) => {
    const divLista = document.getElementById(`sugestoes_${idLinha}`);
    if (termo.length < 1) {
        divLista.style.display = 'none';
        return;
    }

    const termoBusca = termo.toLowerCase();
    const filtrados = produtosCache.filter(p =>
        String(p.codigo).toLowerCase().includes(termoBusca) ||
        p.descricao.toLowerCase().includes(termoBusca) ||
        p.grade.toLowerCase().includes(termoBusca)
    ).slice(0, 15);

    if (filtrados.length === 0) {
        divLista.style.display = 'none';
        return;
    }

    divLista.innerHTML = filtrados.map((p, index) => `
        <div onclick="selecionarProduto('${idLinha}', '${p.id}')" data-index="${index}">
            <b>${p.codigo}</b> | ${p.grade} - ${p.descricao}
        </div>
    `).join('');
    divLista.style.display = 'block';
};

window.selecionarProduto = (idLinha, idProduto) => {
    const prod = produtosCache.find(p => p.id === idProduto);
    if (!prod) return;

    const campos = {
        busca: `busca_${idLinha}`,
        cod: `cod_${idLinha}`,
        desc: `desc_${idLinha}`,
        grade: `grade_${idLinha}`,
        forn: `forn_${idLinha}`,
        custo: `custo_${idLinha}`
    };

    // Preenche apenas se o elemento existir para evitar o erro de 'null'
    if (document.getElementById(campos.busca)) document.getElementById(campos.busca).value = `${prod.codigo} | ${prod.grade}`;
    if (document.getElementById(campos.cod)) document.getElementById(campos.cod).value = prod.codigo;
    if (document.getElementById(campos.desc)) document.getElementById(campos.desc).value = prod.descricao;
    if (document.getElementById(campos.grade)) document.getElementById(campos.grade).value = prod.grade;
    if (document.getElementById(campos.forn)) document.getElementById(campos.forn).value = prod.fornecedor;
    if (document.getElementById(campos.custo)) document.getElementById(campos.custo).value = prod.custoUnitario || 0;

    document.getElementById(`sugestoes_${idLinha}`).style.display = 'none';
};

// Bônus: navegar com seta pra cima/baixo + Enter
window.navegarLista = (event, idLinha) => {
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

document.getElementById('btnSalvar').onclick = () => salvarRegistro(false);

async function salvarRegistro(isUpdate) {
    const itens = [];
    let erro = false;

    const dataReg = document.getElementById('regData').value;
    const transfReg = document.getElementById('regTransf').value;

    if (!dataReg || !transfReg) {
        alert("Informe DATA e Nº TRANSFERÊNCIA.");
        return; 
    }

    document.querySelectorAll('.item-row').forEach(row => {
        if (erro) return;

        const id = row.id.split('_')[1];
        const cod = document.getElementById(`cod_${id}`).value;
        const cli = document.getElementById(`cli_${id}`).value.trim();
        const loj = document.getElementById(`loj_${id}`).value.trim();
        const motivo = document.getElementById(`motivo_${id}`).value;
        const obs = document.getElementById(`obs_${id}`).value.trim();
        const localAvaria = document.getElementById(`local_${id}`).value;
        const custoUnitario = parseFloat(document.getElementById(`custo_${id}`).value) || 0;

        if (!cod) return;
        if (!cli && !loj) { alert("Informe Cliente OU Loja."); erro = true; return; }
        if (!motivo) { alert("Selecione o motivo."); erro = true; return; }
        
        // Validação do Local se for Avaria
        if (motivo === "AVARIADO" && !localAvaria) {
            alert("O campo LOCAL é obrigatório para o motivo AVARIADO.");
            erro = true; return;
        }

        if (MOTIVOS_COM_OBS.includes(motivo) && obs.length < 5) {
            alert(`A observação é obrigatória para o motivo: ${motivo}`);
            erro = true; return;
        }

        itens.push({
            cliente: cli, 
            loja: loj, 
            codigo: cod,
            descricao: document.getElementById(`desc_${id}`).value,
            grade: document.getElementById(`grade_${id}`).value,
            fornecedor: document.getElementById(`forn_${id}`).value,
            motivo: motivo, 
            localAvaria: motivo === "AVARIADO" ? localAvaria : "",
            custoUnitario: custoUnitario,
            observacao: MOTIVOS_COM_OBS.includes(motivo) ? obs : "", 
            quantidade: 1
        });
    });

    if (erro || itens.length === 0) {
        if (itens.length === 0) alert("Adicione pelo menos um produto válido.");
        return;
    }

    const data = {
        colaborador: userDados.nome,
        uid: userDados.id,
        dataRegistro: dataReg,
        central: document.getElementById('regCentral').value,
        transferencia: transfReg,
        itens: itens,
        status: "AGUARDANDO-CONFIRMAÇÃO",
        ultimaAlteracao: serverTimestamp()
    };

    try {
        if (isUpdate && editandoId) {
            await updateDoc(doc(db, "registros_ocorrencias", editandoId), data);
            alert("Registro atualizado!");
        } else {
            data.dataCriacao = serverTimestamp();
            await addDoc(collection(db, "registros_ocorrencias"), data);
            alert("Registro salvo!");
        }
        limparFormulario();
        carregarRegistros();
    } catch (e) { 
        console.error(e);
        alert("Erro ao salvar."); 
    }
}

function limparFormulario() {
    editandoId = null;
    document.getElementById('areaItens').innerHTML = "";
    document.getElementById('regTransf').value = "";
    document.getElementById('containerBotoes').innerHTML = `<button class="btn-save" id="btnSalvar">SALVAR</button>`;
    document.getElementById('btnSalvar').onclick = () => salvarRegistro(false);
    adicionarLinhaItem();
}

async function carregarRegistros() {
    // 1. Captura os elementos do DOM
    const filtroInicio = document.getElementById('filtroInicio');
    const filtroFim = document.getElementById('filtroFim');
    const campoBuscaRapida = document.getElementById('buscaRapida');
    const campoCentral = document.getElementById('regCentral');

    // 2. Extrai os valores (com proteção caso o elemento não exista no HTML)
    const inicio = filtroInicio ? filtroInicio.value : "";
    const fim = filtroFim ? filtroFim.value : "";
    const termoBusca = campoBuscaRapida ? campoBuscaRapida.value.toLowerCase() : ""; // DEFINIÇÃO AQUI
    const centralUsuario = campoCentral ? campoCentral.value : "";
    
    let q;
    if (userDados.nivel === 'admin') {
        q = query(collection(db, "registros_ocorrencias"), orderBy("dataCriacao", "desc"));
    } else {
        q = query(
            collection(db, "registros_ocorrencias"), 
            where("central", "==", centralUsuario), 
            orderBy("dataCriacao", "desc")
        );
    }

    const snap = await getDocs(q);
    const tbody = document.getElementById('listaRegistros');
    tbody.innerHTML = "";
    listaGlobalRegistros = [];

    snap.forEach(d => {
        const r = { id: d.id, ...d.data() };
        
        // --- FILTROS DE DATA ---
        if (inicio && r.dataRegistro < inicio) return;
        if (fim && r.dataRegistro > fim) return;

        // --- FILTRO DE TEXTO (A variável termoBusca agora existe no escopo) ---
        if (termoBusca) {
            const nomeColab = (r.colaborador || "").toLowerCase();
            const numTransf = String(r.transferencia || "").toLowerCase();
            if (!nomeColab.includes(termoBusca) && !numTransf.includes(termoBusca)) {
                return; 
            }
        }
        
        listaGlobalRegistros.push(r);
        
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><input type="checkbox" class="checkItem" value="${r.id}"></td>
            <td>${r.dataRegistro.split('-').reverse().join('/')}</td>
            <td>${r.transferencia || '---'}</td>
            <td>${(r.colaborador || "S/N").split(' ')[0]}</td>
            <td><a href="#" onclick="verItens('${r.id}')" style="color:blue; font-weight:bold;">${r.itens.length} Item(s)</a></td>
            <td><span class="badge-${r.status.toLowerCase()}">${r.status}</span></td>
            <td>
                ${r.status === 'AGUARDANDO-CONFIRMAÇÃO' ? `
                    <button onclick="confirmarReg('${r.id}')" title="Confirmar">✅</button>
                    <button onclick="editarReg('${r.id}')" title="Editar">✏️</button>
                    <button onclick="excluirReg('${r.id}')" title="Excluir">🗑️</button>
                ` : '---'}
            </td>
        `;
        tbody.appendChild(tr);
    });
}

window.editarReg = (id) => {
    const reg = listaGlobalRegistros.find(x => x.id === id);
    editandoId = id;
    document.getElementById('regData').value = reg.dataRegistro;
    document.getElementById('regTransf').value = reg.transferencia;
    document.getElementById('areaItens').innerHTML = "";
    reg.itens.forEach(i => adicionarLinhaItem(i));
    
    document.getElementById('containerBotoes').innerHTML = `
        <div style="display:flex; justify-content:space-between;">
            <button class="btn-cancel" onclick="location.reload()">CANCELAR</button>
            <button class="btn-update" id="btnUpdate">ATUALIZAR REGISTRO</button>
        </div>
    `;
    document.getElementById('btnUpdate').onclick = () => salvarRegistro(true);
    window.scrollTo(0,0);
};

window.confirmarReg = async (id) => {
    if(confirm("Deseja FINALIZAR?")) {
        await updateDoc(doc(db, "registros_ocorrencias", id), { status: "FINALIZADO" });
        carregarRegistros();
    }
};

window.verItens = (id) => {
    const reg = listaGlobalRegistros.find(x => x.id === id);
    const html = reg.itens.map(i => `
        <div style="border-bottom: 1px solid #eee; padding: 10px 0;">
            <b>${i.codigo}</b> - ${i.descricao}<br>
            <small><b>Grade:</b> ${i.grade || 'N/A'}</small><br>
            <small>Identificação: ${i.cliente || i.loja} | Motivo: ${i.motivo}</small>
            ${i.observacao ? `<br><small><i>Obs: ${i.observacao}</i></small>` : ''}
        </div>
    `).join('');
    document.getElementById('conteudoModal').innerHTML = html;
    document.getElementById('modalItens').style.display = 'flex';
};

window.excluirReg = async (id) => {
    if(confirm("Excluir definitivamente?")) {
        await deleteDoc(doc(db, "registros_ocorrencias", id));
        carregarRegistros();
    }
};

window.marcarTodos = (status) => {
    document.querySelectorAll('.checkItem').forEach(c => c.checked = status);
};

window.exportarRelatorio = (tipo) => {
    const selecionadosIds = Array.from(document.querySelectorAll('.checkItem:checked')).map(c => c.value);
    if(selecionadosIds.length === 0) return alert("Selecione pelo menos um registro.");
    
    const registrosParaExportar = listaGlobalRegistros.filter(r => selecionadosIds.includes(r.id));

    if(tipo === 'excel') {
        const dadosExport = [];
        registrosParaExportar.forEach(r => {
            r.itens.forEach(i => {
                dadosExport.push({
                    Data: r.dataRegistro, Transf: r.transferencia, Colaborador: r.colaborador,
                    Codigo: i.codigo, Produto: i.descricao, Referencia: i.cliente || i.loja, Motivo: i.motivo, Obs: i.observacao
                });
            });
        });
        const ws = XLSX.utils.json_to_sheet(dadosExport);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Trocas");
        XLSX.writeFile(wb, `Relatorio_Simonetti_${Date.now()}.xlsx`);
    } else {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF('p', 'mm', 'a4');
    let yPos = 10;

    registrosParaExportar.forEach((reg) => {
        reg.itens.forEach((item) => {
            
            const alturaLinha = 8;
            const colTit = 12;
            const colDados = 45;
            const larguraObs = 150;

            // 1. Calcula altura da observação antes de desenhar
            doc.setFontSize(8);
            doc.setFont("helvetica", "normal");
            const obsFinal = `${item.motivo}${item.observacao ? ' - ' + item.observacao : ''}`;
            const linhasObs = doc.splitTextToSize(obsFinal, larguraObs);
            const alturaObs = linhasObs.length * 3.5;
            const alturaMotivo = Math.max(8, alturaObs + 2);
            const alturaTotal = 56 + alturaMotivo; // 7 linhas de 8mm + motivo

            // Quebra página se não couber
            if (yPos + alturaTotal > 280) { 
                doc.addPage();
                yPos = 10;
            }

            // 2. Desenha o retângulo com altura dinâmica
            doc.setDrawColor(0);
            doc.setLineWidth(0.3);
            doc.rect(10, yPos, 190, alturaTotal); 

            // 3. Linha vertical separadora
            doc.line(42, yPos, 42, yPos + alturaTotal);

            // 4. Desenha linhas horizontais fixas até o motivo
            for (let i = 1; i < 7; i++) {
                doc.line(10, yPos + (i * alturaLinha), 200, yPos + (i * alturaLinha));
            }
            // Linha final do motivo
            doc.line(10, yPos + 56 + alturaMotivo, 200, yPos + 56 + alturaMotivo);

            doc.setFontSize(8);
            
            // 1. ORIGEM
            doc.setFont("helvetica", "bold");
            doc.text("ORIGEM", colTit, yPos + 5.5);
            doc.text(reg.central || "MATRIZ", colDados, yPos + 5.5);

            // 2. DESTINO
            doc.text("DESTINO", colTit, yPos + 13.5);
            doc.text("600", colDados, yPos + 13.5);

            // 3. DATA
            doc.text("DATA", colTit, yPos + 21.5);
            doc.text(reg.dataRegistro.split('-').reverse().join('/'), colDados, yPos + 21.5);

            // 4. IDENTIFICAÇÃO
            doc.text("IDENTIFICAÇÃO", colTit, yPos + 29.5);
            const identificacao = item.loja ? `LJ: ${item.loja}` : `CLIENTE: ${item.cliente}`;
            doc.text(identificacao, colDados, yPos + 29.5);

            // 5. PRODUTO
            doc.text("PRODUTO", colTit, yPos + 37.5);
            doc.setFont("helvetica", "normal");
            const descCompleta = `${item.codigo} - ${item.descricao} (${item.grade})`;
            doc.text(descCompleta, colDados, yPos + 37.5);

            // 6. TRANSFERÊNCIA
            doc.setFont("helvetica", "bold");
            doc.text("TRANSFERÊNCIA", colTit, yPos + 45.5);
            doc.text(String(reg.transferencia), colDados, yPos + 45.5);

            // 7. MOTIVO - Centralização Vertical Refinada
           doc.setFont("helvetica", "bold");

           // Calculamos o centro real do campo (yPos + 56 é onde o campo começa)
           const centroYCampoMotivo = yPos + 56 + (alturaMotivo / 2);

           // Título "MOTIVO" (ajuste de +1 para alinhar visualmente à base da fonte)
           doc.text("MOTIVO", colTit, centroYCampoMotivo + 1); 

           doc.setFont("helvetica", "normal");

           // Centraliza o bloco de texto (observações) dentro da altura disponível
           const alturaTextoObs = linhasObs.length * 3.5;
           const yInicioObs = centroYCampoMotivo - (alturaTextoObs / 2) + 2.5;

           doc.text(linhasObs, colDados, yInicioObs);

           yPos += alturaTotal + 9;
        });
    });

    doc.save(`Etiquetas_Simonetti_${Date.now()}.pdf`);
}
};
document.getElementById('buscaRapida').addEventListener('input', carregarRegistros);
document.getElementById('btnFiltrar').onclick = carregarRegistros;
document.getElementById('btnSair').onclick = () => signOut(auth).then(() => window.location.href = "index.html");
