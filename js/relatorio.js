   // Importa a configuração centralizada
   import { auth, db } from "./firebase-config.js";

   // Importa as funções necessárias do Firebase SDK
   import { 
       onAuthStateChanged, 
       signOut 
   } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";

   import { 
       collection, 
       getDocs, 
       doc, 
       getDoc,
       query,
       where
   } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

   let dadosFull = [], filtrosAtivos = {}, colAtual = '', cS, cV;
   let userRole = "user";

   const CORES = { 
       'CARRETA': '#1b5e20', 'TRUCK': '#03a9f4', 'CARRO 3/4': '#7b1fa2', 'TOCO': '#fbc02d',
       'FINALIZADO': '#1b5e20', 'EM SEPARAÇÃO': '#e65100', 'CRIADO': '#0d47a1',
       'EM CARREGAMENTO': '#95e9ae', 'CARREGADO/EM VIAGEM': '#d123a3', 'CONFERÊNCIA FINALIZADA': '#4a148c'
   };

onAuthStateChanged(auth, async (user) => {
    if (user) {
        try {
            const userRef = doc(db, "usuarios", user.uid);
            const userSnap = await getDoc(userRef);
            
            if (userSnap.exists()) {
                const userData = userSnap.data();
                document.getElementById('userName').innerText = userData.nome;
                userRole = userData.nivel ? userData.nivel.toLowerCase() : "user";
                console.log("Papel do usuário identificado:", userRole);
            } else {
                document.getElementById('userName').innerText = user.email;
                userRole = "user";
            }
        } catch (error) {
            console.error("Erro ao buscar dados do usuário:", error);
            userRole = "user";
        }
        
        // AGORA SIM chama o carregar, com o userRole garantido
        carregar(); 
    } else { 
        window.location.href = "index.html"; 
    }
});

async function carregar() {
    let q;
    const expedicoesRef = collection(db, "expedicoes");

    // Força a limpeza visual antes de carregar
    console.log("Iniciando carga de dados para nível:", userRole);

    if (userRole === "admin") {
        // ADMIN: Sem filtros de data na query do Firebase
        q = query(expedicoesRef); 
        console.log("Query configurada: HISTÓRICO COMPLETO (Admin)");
    } else {
        // USER: Filtro de 5 dias
        const hoje = new Date();
        const cincoDiasAtras = new Date();
        cincoDiasAtras.setDate(hoje.getDate() - 5);
        const dataLimite = cincoDiasAtras.toISOString().split('T')[0];
        q = query(expedicoesRef, where("data", ">=", dataLimite));
        console.log("Query configurada: ÚLTIMOS 5 DIAS (User)");
    }

    try {
        const snap = await getDocs(q);
        dadosFull = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        console.log("Total de registros baixados:", dadosFull.length);

        // Define a data de hoje para o filtro visual inicial
        const agora = new Date();
        const offsetBR = -3; 
        const dataBR = new Date(agora.getTime() + (offsetBR * 3600000));
        const hojeStr = dataBR.toISOString().split('T')[0];

        // Só aplica o filtro automático de 'hoje' se for a primeira carga
        if (Object.keys(filtrosAtivos).length === 0) {
            filtrosAtivos = { 'data': [hojeStr] };
            const btnData = document.getElementById('f-data');
            if (btnData) btnData.classList.add('active');
        }

        processar(); 

    } catch (e) {
        console.error("Erro crítico ao carregar dados:", e);
    }
}

    function processar() {
        let filtrados = [...dadosFull];
        Object.keys(filtrosAtivos).forEach(c => {
            if(filtrosAtivos[c].length > 0) {
                filtrados = filtrados.filter(d => filtrosAtivos[c].includes(String(d[c])));
            }
        });
        exibir(filtrados);
    }

    function exibir(lista) {
        const corpo = document.getElementById('corpoTabela');
        if (!corpo) return; 

        corpo.innerHTML = "";

        lista.forEach(d => {
            // --- AJUSTE PARA ARRAY ---
            let equipeTexto = "";
        
            // Verifica se é um Array e transforma em texto separado por vírgula
            if (d.equipe_carregamento && Array.isArray(d.equipe_carregamento)) {
                equipeTexto = d.equipe_carregamento.join(", ");
            } else if (typeof d.equipe_carregamento === "string") {
                equipeTexto = d.equipe_carregamento;
            }

            // Agora que equipeTexto é garantidamente uma String (mesmo que vazia)
            const equipeEscapada = equipeTexto.replace(/'/g, "\\'");
            const equipeExibicao = equipeTexto.length > 25 ? equipeTexto.substring(0, 25) + "..." : equipeTexto;
            const classeTd = equipeTexto.length > 25 ? 'class="truncate"' : '';

            // Tratamento de Status e Tipo (Badges)
            const status = String(d.status || "");
            const tipo = String(d.tipo || "");
            const stClass = status.toUpperCase().replace(/ /g, "_").replace(/\//g, "_");
            const vMod = tipo.toUpperCase().includes('3/4') ? '34' : tipo.toUpperCase().replace(/ /g, "_");

            corpo.innerHTML += `<tr>
                <td>${d.data ? d.data.split('-').reverse().join('/') : '-'}</td>
                <td><strong>${d.codigo || ''}</strong></td>
                <td>${d.placa || ''}</td>
                <td>${d.destino || ''}</td>
                <td>${d.box || ''}</td>
                <td><span class="badge st-${stClass}">${status}</span></td>
                <td>${d.conferente || ''}</td>
                <td><span class="badge v-${vMod}">${tipo}</span></td>
                <td>${d.peso || '0'}</td>
                <td ${classeTd} onclick="abrirModalView('${equipeEscapada}')" title="${equipeTexto}">
                    ${equipeExibicao || '-'}
                </td>
            </tr>`;
        });

        // KPIs e Gráficos
        const cargasUnicas = new Set(lista.map(i => (i.placa || '') + "_" + (i.data || ''))).size;
        const kpiElement = document.getElementById('txtKpi');
        if (kpiElement) kpiElement.innerText = `CARROS: ${cargasUnicas} | EXPEDIÇÕES: ${lista.length}`;
    
        graficos(lista);
    }

    function graficos(lista) {
        const sM = {}, vM = {};
        const veiculosUnicos = new Set();
        lista.forEach(d => { 
            sM[d.status] = (sM[d.status] || 0) + 1; 
            const idVeiculo = d.placa.toUpperCase() + "_" + d.data;
            if(!veiculosUnicos.has(idVeiculo)) {
                veiculosUnicos.add(idVeiculo);
                const tipo = d.tipo.toUpperCase();
                vM[tipo] = (vM[tipo] || 0) + 1;
            }
        });
        if(cS) cS.destroy(); if(cV) cV.destroy();
        const cfg = {
            responsive: true, maintainAspectRatio: false,
            plugins: {
                legend: { position: 'right', labels: { boxWidth: 12, font:{size:10} }},
                datalabels: { color: '#fff', font: { weight: 'bold', size: 11 }, formatter: v => v }
            }
        };
        cS = new Chart(document.getElementById('chartStatus'), {
            type: 'pie', plugins: [ChartDataLabels],
            data: { labels: Object.keys(sM), datasets: [{ data: Object.values(sM), backgroundColor: Object.keys(sM).map(k => CORES[k] || '#999') }]},
            options: cfg
        });
        cV = new Chart(document.getElementById('chartVeiculos'), {
            type: 'doughnut', plugins: [ChartDataLabels],
            data: { labels: Object.keys(vM), datasets: [{ data: Object.values(vM), backgroundColor: Object.keys(vM).map(k => {
                if(k.includes('CARRETA')) return CORES['CARRETA'];
                if(k.includes('TRUCK')) return CORES['TRUCK'];
                if(k.includes('3/4')) return CORES['CARRO 3/4'];
                return CORES['TOCO'];
            }) }]},
            options: cfg
        });
    }

    window.marcarTodos = (status) => {
        const inputs = document.querySelectorAll('#mBody input[type="checkbox"]');
        inputs.forEach(i => i.checked = status);
    };

window.abrirFiltro = (col) => {
    colAtual = col;
    const b = document.getElementById('mBody'); 
    b.innerHTML = "";
    
    // Obtém valores únicos. Se for data, ordena da mais recente para a mais antiga
    let unicos = [...new Set(dadosFull.map(d => String(d[col] || "")))].sort((a, b) => {
        if (col === 'data') return b.localeCompare(a);
        return a.localeCompare(b);
    });

    if (unicos.length === 0) {
        b.innerHTML = "<p style='color:gray; padding:10px;'>Nenhum dado encontrado para filtrar.</p>";
    }

    unicos.forEach(v => {
        if (!v || v === "undefined") return;
        
        // Verifica se este valor está na lista de filtros ativos
        const isChecked = (filtrosAtivos[col] || []).includes(v) ? 'checked' : '';
        const labelExibicao = col === 'data' ? v.split('-').reverse().join('/') : v;
        
        b.innerHTML += `
            <label class="filter-item" style="display: block; padding: 5px; cursor: pointer;">
                <input type="checkbox" value="${v}" ${isChecked}> ${labelExibicao}
            </label>`;
    });
    
    document.getElementById('modalF').style.display = 'block';
};

    window.aplicarF = () => {
        filtrosAtivos[colAtual] = Array.from(document.querySelectorAll('#mBody input:checked')).map(i => i.value);
        document.getElementById(`f-${colAtual}`).classList.toggle('active', filtrosAtivos[colAtual].length > 0);
        fecharF(); processar();
    };

    window.fecharF = () => document.getElementById('modalF').style.display = 'none';
    window.buscaGlobal = () => {
        const input = document.getElementById("inputBusca").value.toUpperCase();
        const tr = document.getElementById("corpoTabela").getElementsByTagName("tr");
        for (let i = 0; i < tr.length; i++) tr[i].style.display = tr[i].innerText.toUpperCase().indexOf(input) > -1 ? "" : "none";
    };
    window.ordenar = (n) => {
        const table = document.getElementById("tabelaMaster");
        let rows, switching = true, i, x, y, should, dir = "asc", count = 0;
        while (switching) {
            switching = false; rows = table.rows;
            for (i = 1; i < (rows.length - 1); i++) {
                should = false;
                x = rows[i].getElementsByTagName("TD")[n]; y = rows[i+1].getElementsByTagName("TD")[n];
                if (dir == "asc" ? x.innerHTML.toLowerCase() > y.innerHTML.toLowerCase() : x.innerHTML.toLowerCase() < y.innerHTML.toLowerCase()) { should = true; break; }
            }
            if (should) { rows[i].parentNode.insertBefore(rows[i+1], rows[i]); switching = true; count++; }
            else if (count == 0 && dir == "asc") { dir = "desc"; switching = true; }
        }
    };

    window.abrirModalView = (texto) => {
        if (!texto || texto === "undefined") return; // Não abre se estiver vazio
        document.getElementById('viewBody').innerText = texto;
        document.getElementById('modalView').style.display = 'block';
    };

    window.fecharModalView = (event) => {
        // Fecha se clicar fora do conteúdo
        document.getElementById('modalView').style.display = 'none';
    };

    window.exportarExcel = () => {
        // Criamos uma cópia da tabela para manipular sem mexer na tela
        const originalTable = document.getElementById('tabelaMaster');
        const clone = originalTable.cloneNode(true);
    
        // Ajusta o cabeçalho para remover as setinhas ⇅
        clone.querySelectorAll('th').forEach(th => {
            th.innerText = th.innerText.replace('⇅', '').replace('FILTRAR', '').trim();
        });

        // CRUCIAL: Recupera o texto completo do atributo 'title' onde salvamos a equipe completa
        const rows = clone.querySelectorAll('tr');
        rows.forEach((row, index) => {
            if (index === 0) return; // Pula o cabeçalho
            const cells = row.cells;
            const celulaCarregamento = cells[9]; // Coluna 10 (índice 9)
        
            // No exibir(), salvamos o texto completo no atributo 'title'
            const textoCompleto = celulaCarregamento.getAttribute('title');
            if (textoCompleto) {
                celulaCarregamento.innerText = textoCompleto;
            }
        });

        const wb = XLSX.utils.table_to_book(clone, { sheet: "Expedição Simonetti" });
        XLSX.writeFile(wb, `Expedicao_Simonetti_${new Date().toLocaleDateString().replace(/\//g, '-')}.xlsx`);
    };

    window.exportarPDF = () => {
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF('l', 'mm', 'a4');
        const dataEmissao = new Date().toLocaleString('pt-BR');
    
        // Fundo do Cabeçalho (Vermelho Simonetti)
        doc.setFillColor(183, 28, 28);
        doc.rect(0, 0, 297, 35, 'F');
    
        // --- AJUSTE DO TÍTULO (MAIOR E MAIS GROSSO) ---
        doc.setTextColor(255, 255, 255);
        doc.setFont("helvetica", "bold"); // Garante que está em Negrito
        doc.setFontSize(26); // Aumentado de 20 para 26
        doc.text("RELATÓRIO DE EXPEDIÇÃO", 15, 20); // Ajustado posição Y para 20
    
        const kpiText = document.getElementById('txtKpi').innerText;
        doc.setFontSize(11);
        doc.setFont("helvetica", "normal");
        doc.text(`EMISSÃO: ${dataEmissao}  |  RESUMO: ${kpiText}`, 15, 30);

        doc.autoTable({
            html: '#tabelaMaster',
            startY: 40,
            theme: 'grid',
            styles: { 
                fontSize: 7, 
                cellPadding: 2, 
                valign: 'middle', 
                halign: 'center',
                overflow: 'linebreak'
            },
            headStyles: { 
                fillColor: [183, 28, 28], 
                textColor: 255, 
                fontStyle: 'bold',
                fontSize: 8 
            },
            // --- AJUSTE DAS LINHAS SALTEADAS (CORES ZEBRADAS) ---
            bodyStyles: { 
                fillColor: [255, 255, 255], // Cor da linha padrão (Branco)
                textColor: 50 
            },
            alternateRowStyles: { 
                fillColor: [245, 245, 245] // Cor da linha salteada (Cinza bem clarinho)
            },
            columnStyles: {
                9: { cellWidth: 55, halign: 'left' }
            },
            didParseCell: (data) => {
                if (data.section === 'head') {
                    data.cell.text = data.cell.text[0].split('⇅')[0].trim();
                }
                if (data.section === 'body' && data.column.index === 9) {
                    const el = data.cell.raw;
                    if (el && el.getAttribute('title')) {
                        data.cell.text = el.getAttribute('title');
                    }
                }
            }
        });

        doc.save(`Relatorio_Simonetti_${new Date().getTime()}.pdf`);
    };

    document.getElementById('btnSair').onclick = () => signOut(auth);
