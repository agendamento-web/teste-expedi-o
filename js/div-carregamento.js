import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { collection, getDocs } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

let dadosOriginais = [];

onAuthStateChanged(auth, (user) => {
    if (!user) window.location.href = "index.html";
});

document.getElementById('btnFiltrar').onclick = carregarDados;
document.getElementById('btnSair').onclick = () => signOut(auth);

async function carregarDados() {
    const dIni = document.getElementById('dataInicio').value;
    const dFim = document.getElementById('dataFim').value;

    if (!dIni || !dFim) { alert("Selecione o período."); return; }

    const tbody = document.getElementById('corpoTabela');
    tbody.innerHTML = "<tr><td colspan='8' style='text-align:center;'>Buscando dados...</td></tr>";

    try {
        const [snapOcorr, snapExp] = await Promise.all([
            getDocs(collection(db, "ocorrencia_de_carregamento")),
            getDocs(collection(db, "expedicoes"))
        ]);

        const mapaExp = {};
        snapExp.forEach(d => { mapaExp[d.id] = d.data(); if(d.data().codigo) mapaExp[d.data().codigo] = d.data(); });

        dadosOriginais = [];

        snapOcorr.forEach(docOcorr => {
            const ocorr = docOcorr.data();
            
            // Tratamento de data (Timestamp ou String)
            let dataRaw = "";
            if (ocorr.data?.seconds) dataRaw = new Date(ocorr.data.seconds * 1000).toISOString().split('T')[0];
            else if (typeof ocorr.data === 'string') dataRaw = ocorr.data.split(' ')[0];

            if (dataRaw >= dIni && dataRaw <= dFim) {
                // Prioriza os dados salvos na ocorrência, se não houver, busca na expedição
                const expFallback = mapaExp[ocorr.expCod] || mapaExp[ocorr.expID] || {};
                
                const destino = ocorr.destino || expFallback.destino || "N/A";
                const responsavel = ocorr.usuarioNome || ocorr.usuario || "N/A";
                const codExp = ocorr.expCod || expFallback.codigo || ocorr.expID || "N/A";

                if (Array.isArray(ocorr.itens)) {
                    ocorr.itens.forEach(item => {
                        dadosOriginais.push({
                            data: dataRaw,
                            expedicao: codExp,
                            destino: destino,
                            produto: item.descricao || "N/A",
                            qtd: parseInt(item.quantidade) || 0,
                            motivo: item.motivo || "N/A",
                            obs: item.obs || "N/A",
                            separadores: Array.isArray(item.separadores) ? item.separadores.join(', ') : "N/A",
                            responsavel: responsavel
                        });
                    });
                }
            }
        });

        renderizarTabela(dadosOriginais);

    } catch (error) {
        console.error(error);
        tbody.innerHTML = "<tr><td colspan='9' style='color:red; text-align:center;'>Erro ao carregar.</td></tr>";
    }
}

function renderizarTabela(dados) {
    const tbody = document.getElementById('corpoTabela');
    if (dados.length === 0) {
        tbody.innerHTML = "<tr><td colspan='9' style='text-align:center;'>Nenhum dado encontrado.</td></tr>";
        return;
    }

    tbody.innerHTML = dados.map(d => `
        <tr>
            <td>${d.data.split('-').reverse().join('/')}</td>
            <td><strong>${d.expedicao}</strong></td>
            <td>${d.destino}</td>
            <td>${d.produto}</td>
            <td><span class="badge-qtd">${d.qtd}</span></td>
            <td><span class="badge-motivo">${d.motivo}</span></td>
            <td><span class="badge-obs">${d.obs}</span></td>
            <td>${d.separadores}</td>
            <td>${d.responsavel}</td>
        </tr>
    `).join('');
}

// Lógica de Ordenação
let ordemAsc = true;
window.ordenar = (colunaIndex) => {
    const chaves = ['data', 'expedicao', 'destino', 'produto', 'qtd', 'motivo', 'obs', 'separadores', 'responsavel'];
    const chave = chaves[colunaIndex];
    
    dadosOriginais.sort((a, b) => {
        let vA = a[chave];
        let vB = b[chave];
        if (typeof vA === 'string') vA = vA.toLowerCase();
        if (typeof vB === 'string') vB = vB.toLowerCase();

        if (vA < vB) return ordemAsc ? -1 : 1;
        if (vA > vB) return ordemAsc ? 1 : -1;
        return 0;
    });

    ordemAsc = !ordemAsc;
    renderizarTabela(dadosOriginais);
};

// Exportação Excel
window.exportarExcel = () => {
    if (dadosOriginais.length === 0) {
        alert("Não há dados para exportar.");
        return;
    }

    // Criamos o mapeamento com nomes de colunas limpos e profissionais
    const dadosParaExcel = dadosOriginais.map(item => ({
        "DATA": item.data.split('-').reverse().join('/'),
        "EXPEDIÇÃO": item.expedicao,
        "DESTINO": item.destino,
        "PRODUTO": item.produto,
        "QTD": item.qtd,
        "MOTIVO": item.motivo,
        "OBSERVAÇÃO": item.obs || "",
        "SEPARADORES": item.separadores,
        "RESPONSÁVEL": item.responsavel
    }));

    const ws = XLSX.utils.json_to_sheet(dadosParaExcel);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Divergencias");
    
    const dataArquivo = new Date().toLocaleDateString().replace(/\//g, '-');
    XLSX.writeFile(wb, `Divergencias_Carregamento_${dataArquivo}.xlsx`);
};

// Exportação PDF
window.exportarPDF = () => {
    if (dadosOriginais.length === 0) {
        alert("Não há dados para exportar.");
        return;
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF('l', 'mm', 'a4');
    const dataEmissao = new Date().toLocaleString('pt-BR');

    // Cabeçalho do PDF
    doc.setFontSize(18);
    doc.setTextColor(183, 28, 28);
    doc.text("Relatório de Divergências de Carregamento", 14, 15);
    
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(`Emissão: ${dataEmissao}`, 14, 22);

    // Definimos os títulos das colunas manualmente (sem as setas do HTML)
    const colunas = [
        "DATA", "EXPEDIÇÃO", "DESTINO", "PRODUTO", "QTD", "MOTIVO", "OBSERVAÇÃO", "SEPARADORES", "RESPONSÁVEL"
    ];

    // Mapeamos os dados do array para o formato que o PDF entende
    const linhas = dadosOriginais.map(item => [
        item.data.split('-').reverse().join('/'),
        item.expedicao,
        item.destino,
        item.produto,
        item.qtd,
        item.motivo,
        item.obs || "",
        item.separadores,
        item.responsavel
    ]);

    doc.autoTable({
        head: [colunas],
        body: linhas,
        startY: 25,
        theme: 'grid',
        styles: { fontSize: 8, cellPadding: 2 },
        headStyles: { 
            fillColor: [183, 28, 28], 
            textColor: [255, 255, 255], 
            fontStyle: 'bold',
            halign: 'center' 
        },
        columnStyles: {
            4: { halign: 'center' }, // Centraliza a coluna QTD
        }
    });

    const dataArquivo = new Date().toLocaleDateString().replace(/\//g, '-');
    doc.save(`Divergencias_Carregamento_${dataArquivo}.pdf`);
};
