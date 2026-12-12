import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { collection, getDocs, query, where, doc, getDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

let todosOsDados = [];
let mapaFornecedores = {};
let ordemCrescente = true;

onAuthStateChanged(auth, async user => {
    if(user) { 
        const userSnap = await getDoc(doc(db, "usuarios", user.uid));
        document.getElementById('userName').innerText = "👤 " + (userSnap.exists() ? userSnap.data().nome : "Usuário");
        await carregarMapaFornecedores();
        // Não preenchemos datas automaticamente para obedecer ao botão buscar
    } else { 
        window.location.href = "index.html"; 
    }
});

document.getElementById('btnLogout').onclick = () => signOut(auth);

async function carregarMapaFornecedores() {
    const snap = await getDocs(collection(db, "produtos_lista"));
    snap.forEach(d => { mapaFornecedores[d.data().codigo] = d.data().fornecedor || "N/I"; });
}

window.filtrarPorPeriodo = async () => {
    const dIni = document.getElementById('dataInicio').value;
    const dFim = document.getElementById('dataFim').value;

    if(!dIni || !dFim) {
        alert("Escolha a data inicial e final!");
        return;
    }

    const corpo = document.getElementById('corpoTabela');
    corpo.innerHTML = '<tr><td colspan="7" style="text-align:center;">Buscando dados...</td></tr>';

    try {
        const [avSnap, expSnap, ocoSnap] = await Promise.all([
            getDocs(collection(db, "avarias")),
            getDocs(query(collection(db, "expedicoes"), 
                where("status", "==", "FINALIZADO"), 
                where("data", ">=", dIni), 
                where("data", "<=", dFim))),
            getDocs(collection(db, "ocorrencia_de_carregamento"))
        ]);

        let mapaAvarias = {};
        avSnap.forEach(docA => {
            const av = docA.data();
            if (!mapaAvarias[av.expedicaoId]) mapaAvarias[av.expedicaoId] = [];
            mapaAvarias[av.expedicaoId].push(av);
        });

        let mapaOcoLocal = {};
        ocoSnap.forEach(docO => {
            const oco = docO.data();
            mapaOcoLocal[oco.expID || oco.expCod] = true;
        });

        todosOsDados = [];
        let veiculosReais = new Set();
        let totalDivergencias = 0;

        expSnap.forEach(docExp => {
            const exp = docExp.data();
            const avarias = mapaAvarias[docExp.id] || null;
            const temOcoLocal = mapaOcoLocal[exp.codigo] || mapaOcoLocal[docExp.id];

            if(avarias || temOcoLocal) totalDivergencias++;
            
            // CONTAGEM DISTINTA: Placa + Data = 1 Veículo Real
            if(exp.placa) veiculosReais.add(exp.placa + "_" + exp.data);

            todosOsDados.push({
                data: exp.data ? exp.data.split('-').reverse().join('/') : '-',
                codigo: exp.codigo || 'N/A',
                destino: exp.destino || '-',
                placa: exp.placa || '-',
                equipe: (exp.equipe_carregamento || []).join(', '),
                avarias: avarias,
                temOcoLocal: temOcoLocal,
                situacaoStr: (avarias || temOcoLocal) ? "DIVERGÊNCIA" : "OK"
            });
        });

        document.getElementById('totalExp').innerText = todosOsDados.length;
        document.getElementById('totalCarros').innerText = veiculosReais.size;
        document.getElementById('totalAvarias').innerText = totalDivergencias;

        renderizarTabela(todosOsDados);
    } catch (e) { 
        console.error(e); 
        corpo.innerHTML = '<tr><td colspan="7" style="color:red;">Erro ao carregar dados.</td></tr>';
    }
};

function renderizarTabela(lista) {
    const corpo = document.getElementById('corpoTabela');
    corpo.innerHTML = "";
    lista.forEach((item, index) => {
        let statusHtml = "";
        let btnOcorrencia = "";

        if (item.avarias) {
            statusHtml = `<span class="status-badge bg-avaria">⚠️ DIVERGÊNCIA</span>`;
            btnOcorrencia = `<button class="btn-ver-avaria" onclick="verDetalhes(${index})">VER (${item.avarias.length})</button>`;
        } else if (item.temOcoLocal) {
            statusHtml = `<span class="status-badge" style="background:#e65100">⚠️ DIV. LOCAL</span>`;
            btnOcorrencia = `<small style="color:#e65100; font-weight:bold;">Ocor. Carregamento</small>`;
        } else {
            statusHtml = `<span class="status-badge bg-ok">✅ OK</span>`;
            btnOcorrencia = `<small style="color:#999">Sem ocorrência</small>`;
        }
        
        corpo.innerHTML += `
            <tr>
                <td>${item.data}</td>
                <td><b>${item.codigo}</b></td>
                <td>${item.destino}</td>
                <td>${item.placa}</td>
                <td><small>${item.equipe}</small></td>
                <td>${btnOcorrencia}</td>
                <td>${statusHtml}</td>
            </tr>`;
    });
}

window.verDetalhes = (index) => {
    const item = todosOsDados[index];
    const body = document.getElementById('modalBody');
    let html = `<div style="font-size:12px; margin-bottom:10px;"><b>Expedição:</b> ${item.codigo}</div>`;

    if(item.avarias) {
        item.avarias.forEach(a => {
            const forn = mapaFornecedores[a.codigoProduto] || "N/I";
            html += `<div style="padding:10px; border:1px solid #eee; border-radius:5px; margin-bottom:8px; background:#fafafa;">
                        <b style="color:red;">[${a.codigoProduto}] ${a.nomeProduto}</b><br>
                        <small><b>FORN:</b> ${forn} | <b>QTD:</b> ${a.quantidade} | <b>MOTIVO:</b> ${a.motivo}</small><br>
                        <p style="font-size:11px; margin:5px 0; color:#555;"><b>OBS:</b> ${a.descricao || 'Nenhuma'}</p>
                     </div>`;
        });
    }
    body.innerHTML = html;
    document.getElementById('modalAvaria').style.display = 'flex';
};

window.fecharModal = () => document.getElementById('modalAvaria').style.display = 'none';

window.ordenar = (campo) => {
    ordemCrescente = !ordemCrescente;
    todosOsDados.sort((a, b) => {
        let vA = String(a[campo]).toLowerCase();
        let vB = String(b[campo]).toLowerCase();
        return ordemCrescente ? vA.localeCompare(vB) : vB.localeCompare(vA);
    });
    renderizarTabela(todosOsDados);
};

window.exportarPDF = () => {
    const { jsPDF } = window.jspdf;
    // 'l' para paisagem (landscape) para caber melhor todas as colunas
    const doc = new jsPDF('l', 'mm', 'a4');
    
    const dIni = document.getElementById('dataInicio').value.split('-').reverse().join('/');
    const dFim = document.getElementById('dataFim').value.split('-').reverse().join('/');

    // --- CONFIGURAÇÃO VISUAL ---
    const corPrimaria = [211, 47, 47]; // Vermelho Simonetti
    const corTextoHeader = [255, 255, 255];

    // Cabeçalho do PDF
    doc.setFillColor(...corPrimaria);
    doc.rect(0, 0, 297, 25, 'F');
    
    doc.setTextColor(...corTextoHeader);
    doc.setFontSize(16);
    doc.setFont("helvetica", "bold");
    doc.text("RELATÓRIO DE QUALIDADE E DIVERGÊNCIAS", 15, 12);
    
    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.text(`Período: ${dIni} até ${dFim}`, 15, 18);
    doc.text(`Gerado em: ${new Date().toLocaleString()}`, 240, 18);

    // --- PROCESSAMENTO DOS DADOS ---
    const colunas = [
        { header: 'DATA', dataKey: 'data' },
        { header: 'EXP', dataKey: 'codigo' },
        { header: 'DESTINO', dataKey: 'destino' },
        { header: 'PLACA', dataKey: 'placa' },
        { header: 'EQUIPE', dataKey: 'equipe' },
        { header: 'DETALHES DA OCORRÊNCIA', dataKey: 'detalhes' },
        { header: 'SITUAÇÃO', dataKey: 'situacao' }
    ];

    const linhas = todosOsDados.map(item => {
        let detalheTexto = "Sem irregularidades.";
        
        if (item.avarias) {
            // Formata cada avaria em uma nova linha dentro da célula
            detalheTexto = item.avarias.map(a => 
                `• [${a.codigoProduto}] ${a.nomeProduto}\n  Motivo: ${a.motivo}${a.descricao ? ' - Obs: ' + a.descricao : ''}`
            ).join('\n\n');
        } else if (item.temOcoLocal) {
            detalheTexto = "⚠️ Divergência identificada no carregamento local.";
        }

        return {
            data: item.data,
            codigo: item.codigo,
            destino: item.destino,
            placa: item.placa,
            equipe: item.equipe,
            detalhes: detalheTexto,
            situacao: item.situacaoStr
        };
    });

    // --- GERAÇÃO DA TABELA ---
    doc.autoTable({
        columns: colunas,
        body: linhas,
        startY: 30,
        margin: { left: 15, right: 15 },
        styles: {
            fontSize: 8,
            cellPadding: 3,
            valign: 'middle',
            overflow: 'linebreak',
            font: "helvetica"
        },
        headStyles: {
            fillColor: corPrimaria,
            textColor: corTextoHeader,
            fontSize: 9,
            fontStyle: 'bold',
            halign: 'center'
        },
        columnStyles: {
            data: { halign: 'center', cellWidth: 20 },
            codigo: { fontStyle: 'bold', halign: 'center', cellWidth: 18 },
            placa: { halign: 'center', cellWidth: 20 },
            equipe: { cellWidth: 40 },
            detalhes: { cellWidth: 'auto' },
            situacao: { halign: 'center', fontStyle: 'bold', cellWidth: 32 }
        },
        alternateRowStyles: {
            fillColor: [245, 245, 245]
        },
        // Lógica para colorir a célula de situação
        didParseCell: function(data) {
            if (data.section === 'body' && data.column.dataKey === 'situacao') {
                if (data.cell.raw === 'DIVERGÊNCIA') {
                    data.cell.styles.textColor = [200, 0, 0];
                } else {
                    data.cell.styles.textColor = [0, 128, 0];
                }
            }
        }
    });

    // Rodapé com paginação
    const totalPages = doc.internal.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFontSize(8);
        doc.setTextColor(100);
        doc.text(`Página ${i} de ${totalPages}`, 15, 200); // Posição A4 Paisagem
    }

    doc.save(`Relatorio_Qualidade_Simonetti_${dIni.replace(/\//g, '-')}.pdf`);
};

document.querySelectorAll('.filter-input').forEach(input => {
    input.addEventListener('keyup', () => {
        const filtros = {};
        document.querySelectorAll('.filter-input').forEach(i => { if (i.value) filtros[i.dataset.col] = i.value.toLowerCase(); });
        const filtrados = todosOsDados.filter(item => {
            return Object.keys(filtros).every(col => String(item[col]).toLowerCase().includes(filtros[col]));
        });
        renderizarTabela(filtrados);
    });
});
