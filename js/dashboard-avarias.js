import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { collection, getDocs, doc, getDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

if (window.ChartDataLabels) {
    Chart.register(ChartDataLabels);
}

let charts = {};
let todosDadosRaw = [];
let dadosFiltradosAtuais = [];
const CORES = ['#b71c1c', '#1565c0', '#2e7d32', '#f9a825', '#6a1b9a', '#ef6c00', '#00838f', '#455a64', '#c62828', '#283593'];

const formatarMoeda = (v) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v || 0);

onAuthStateChanged(auth, async (user) => {
    if (user) {
        const snap = await getDoc(doc(db, "usuarios", user.uid));
        document.getElementById('userName').innerText = "👤 " + (snap.exists() ? snap.data().nome : "Usuário");
    } else { 
        window.location.href = "index.html"; 
    }
});

document.getElementById('btnSair').onclick = () => signOut(auth);
document.getElementById('btnFiltrar').onclick = buscarDados;

async function buscarDados() {
    const dIni = document.getElementById('dataInicio').value;
    const dFim = document.getElementById('dataFim').value;
    if (!dIni || !dFim) return alert("Defina o período!");

    try {
        const [snapAvarias, snapExp, snapEquipe] = await Promise.all([
            getDocs(collection(db, "avarias")),
            getDocs(collection(db, "expedicoes")),
            getDocs(collection(db, "equipe"))
        ]);

        const mapaExp = {};
        snapExp.forEach(d => {
            mapaExp[d.id] = d.data();
        });

        const vinculosEquipe = {};
        snapEquipe.forEach(d => {
            const data = d.data();
            vinculosEquipe[data.nome] = data.vinculo || "OUTROS";
        });

        todosDadosRaw = [];
        let conferentesSet = new Set();
        let centraisSet = new Set();
        let equipePorTipo = { MEI: new Set(), TERCEIRO: new Set(), OUTROS: new Set() };

        snapAvarias.forEach(docAv => {
            const av = docAv.data();
            const exp = mapaExp[av.expedicaoId] || {};
            
            let dataRef = "";
            if (av.dataRegistro?.seconds) {
                dataRef = new Date(av.dataRegistro.seconds * 1000).toISOString().split('T')[0];
            }

            if (dataRef >= dIni && dataRef <= dFim) {
                // Formata o nome do produto incluindo a GRADE do banco de dados
                const gradeInfo = av.grade || av.variacao || av.tamanho || "";
                const nomeComGrade = gradeInfo ? `${av.nomeProduto || 'PRODUTO'} (${gradeInfo})` : (av.nomeProduto || 'PRODUTO');

                const item = {
                    ...av,
                    nomeProdutoComGrade: nomeComGrade,
                    numExpedicaoReal: exp.codigo || "N/I",
                    destino: exp.destino || "N/I",
                    conferente: exp.conferente || "N/I",
                    placa: exp.placa || "N/I",
                    dataExp: exp.data || dataRef || "N/I",
                    observacao: av.descricao || "",
                    equipe: exp.equipe_carregamento || [],
                    totalFinanceiro: parseFloat(av.custoUnitario || 0) * parseInt(av.quantidade || 0)
                };
                todosDadosRaw.push(item);
                
                if (item.conferente !== "N/I") conferentesSet.add(item.conferente);
                if (item.destino !== "N/I") centraisSet.add(item.destino);
                
                item.equipe.forEach(nome => {
                    const v = vinculosEquipe[nome] || "OUTROS";
                    if (equipePorTipo[v]) equipePorTipo[v].add(nome);
                    else equipePorTipo.OUTROS.add(nome);
                });
            }
        });

        renderizarFiltros(centraisSet, conferentesSet, equipePorTipo, vinculosEquipe);
        processarEPlotar(todosDadosRaw, vinculosEquipe);

    } catch (e) { 
        console.error(e); 
    }
}

function renderizarFiltros(centraisSet, confSet, eqpMap, vinculosEquipe) {
    const divCentrais = document.getElementById('listaCentrais');
    const divConf = document.getElementById('listaConferentes');
    const divEqpMei = document.getElementById('listaEquipeMei');
    const divEqpTerceiro = document.getElementById('listaEquipeTerceiro');
    
    const itemHtml = (nome, classe) => `
        <label class="checkbox-item">
            <input type="checkbox" class="${classe}" value="${nome}" checked onchange="window.filtrarAgora()"> ${nome}
        </label>`;

    if (divCentrais) divCentrais.innerHTML = Array.from(centraisSet).sort().map(n => itemHtml(n, 'check-cent')).join('');
    if (divConf) divConf.innerHTML = Array.from(confSet).sort().map(n => itemHtml(n, 'check-conf')).join('');
    
    // Divisão limpa em 2 colunas separadas para a Equipe
    if (divEqpMei) {
        const nomesMei = Array.from(eqpMap['MEI'] || []).sort();
        divEqpMei.innerHTML = nomesMei.map(n => itemHtml(n, 'check-eqp')).join('');
    }

    if (divEqpTerceiro) {
        const nomesTerceiro = Array.from(eqpMap['TERCEIRO'] || []).sort();
        divEqpTerceiro.innerHTML = nomesTerceiro.map(n => itemHtml(n, 'check-eqp')).join('');
    }

    // Garante que as caixas de "Marcar Todos" estejam marcadas ao carregar
    ['marcarTodosCent', 'marcarTodosConf', 'marcarTodosEqp'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.checked = true;
    });

    window.filtrarAgora = () => {
        const centSel = Array.from(document.querySelectorAll('.check-cent:checked')).map(cb => cb.value);
        const confSel = Array.from(document.querySelectorAll('.check-conf:checked')).map(cb => cb.value);
        const eqpSel = Array.from(document.querySelectorAll('.check-eqp:checked')).map(cb => cb.value);
        
        const filtrados = todosDadosRaw.filter(item => 
            centSel.includes(item.destino) &&
            confSel.includes(item.conferente) && 
            item.equipe.some(m => eqpSel.includes(m))
        );
        processarEPlotar(filtrados, vinculosEquipe);
    };
}

// Função global para Marcar/Desmarcar todos os itens de uma categoria
window.marcarTodos = (classe, status) => {
    const checkboxes = document.querySelectorAll(`.${classe}`);
    checkboxes.forEach(cb => cb.checked = status);
    window.filtrarAgora();
};

function processarEPlotar(lista, vinculosEquipe = {}) {
    dadosFiltradosAtuais = lista;
    const kpis = { custo: 0, cargas: new Set(), itens: 0 };
    const res = { destino: {}, prod: {}, conf: {}, eqpMei: {}, eqpTerceiro: {}, placa: {}, motivo: {} };
    const expVistas = new Set();

    lista.forEach(item => {
        kpis.custo += item.totalFinanceiro;
        kpis.cargas.add(item.expedicaoId);
        kpis.itens += parseInt(item.quantidade || 0);
        
        const mot = item.motivo || "NÃO INFORMADO";
        res.motivo[mot] = (res.motivo[mot] || 0) + parseInt(item.quantidade || 0);

        // Agrupa produtos considerando Descrição + Grade
        res.prod[item.nomeProdutoComGrade] = (res.prod[item.nomeProdutoComGrade] || 0) + parseInt(item.quantidade || 0);
        
        if (!res.destino[item.destino]) {
            res.destino[item.destino] = { custo: 0, qtdItens: 0 };
        }
        res.destino[item.destino].custo += item.totalFinanceiro;
        res.destino[item.destino].qtdItens += parseInt(item.quantidade || 0);

        if (!expVistas.has(item.expedicaoId)) {
            res.placa[item.placa] = (res.placa[item.placa] || 0) + 1;
            res.conf[item.conferente] = (res.conf[item.conferente] || 0) + 1;
            
            item.equipe.forEach(m => {
                const tipo = vinculosEquipe[m] || 'OUTROS';
                if (tipo === 'MEI') {
                    res.eqpMei[m] = (res.eqpMei[m] || 0) + 1;
                } else {
                    res.eqpTerceiro[m] = (res.eqpTerceiro[m] || 0) + 1;
                }
            });
            expVistas.add(item.expedicaoId);
        }
    });

    document.getElementById('kpiCusto').innerText = "R$ " + formatarMoeda(kpis.custo);
    document.getElementById('kpiCargas').innerText = kpis.cargas.size;
    document.getElementById('kpiItens').innerText = kpis.itens;

    const ordenarObj = (obj) => Object.fromEntries(Object.entries(obj).sort((a, b) => b[1] - a[1]));

    plotar(ordenarObj(res.motivo), 'chartMotivos', 'Motivos', 'pie', false, 'motivo', true);
    plotarDestino(res.destino, 'chartCentral');
    plotar(ordenarObj(res.eqpMei), 'chartCarregamentoMei', 'Ocorrências MEI', 'bar', false, 'equipe');
    plotar(ordenarObj(res.eqpTerceiro), 'chartCarregamentoTerceiro', 'Ocorrências Terceiro', 'bar', false, 'equipe');
    plotar(ordenarObj(res.conf), 'chartConferentes', 'Ocorrências', 'doughnut', false, 'conferente');
    plotar(ordenarObj(res.placa), 'chartPlaca', 'Viagens', 'bar', false, 'placa');

    const ranking = document.getElementById('listaProdutos');
    const produtosOrdenados = Object.entries(res.prod).sort((a,b) => b[1] - a[1]);
    
    ranking.innerHTML = produtosOrdenados.map(([n,q], i) => `
        <div class="item-ranking" style="background:${CORES[i % CORES.length]}; cursor:pointer;" onclick="window.abrirModalDetalhes('nomeProdutoComGrade', '${n.replace(/'/g, "\\'")}')">
            <span>${n}</span><span>${q} UN</span>
        </div>
    `).join('');
}

function plotar(dados, id, label, tipo, isMoeda, campoFiltro, exibePorcentagem = false) {
    const el = document.getElementById(id);
    if (!el) return;
    const ctx = el.getContext('2d');
    if (charts[id]) charts[id].destroy();
    
    const totalGeral = Object.values(dados).reduce((a, b) => a + b, 0);

    charts[id] = new Chart(ctx, {
        type: tipo,
        data: { 
            labels: Object.keys(dados), 
            datasets: [{ label, data: Object.values(dados), backgroundColor: CORES, borderWidth: 1 }] 
        },
        options: { 
            responsive: true, maintainAspectRatio: false,
            onClick: (e, elements) => {
                if (elements.length > 0 && campoFiltro) {
                    const idx = elements[0].index;
                    const val = charts[id].data.labels[idx];
                    abrirModalDetalhes(campoFiltro, val);
                }
            },
            plugins: { 
                legend: { 
                    display: tipo === 'pie' || tipo === 'doughnut', 
                    position: 'right', 
                    labels: { 
                        boxWidth: 12, 
                        font: { size: 10 },
                        generateLabels: (chart) => {
                            const data = chart.data;
                            if (data.labels.length && data.datasets.length) {
                                return data.labels.map((l, i) => {
                                    const val = data.datasets[0].data[i];
                                    const pct = totalGeral > 0 ? ((val / totalGeral) * 100).toFixed(1) : 0;
                                    return {
                                        text: `${l} (${pct}%)`,
                                        fillStyle: data.datasets[0].backgroundColor[i % CORES.length],
                                        hidden: false,
                                        index: i
                                    };
                                });
                            }
                            return [];
                        }
                    } 
                },
                datalabels: {
                    anchor: 'center',
                    align: 'center',
                    color: '#ffffff',
                    font: { weight: 'bold', size: 11 },
                    formatter: (value) => {
                        return value > 0 ? value : '';
                    }
                },
                tooltip: { 
                    callbacks: { 
                        label: (c) => {
                            if (exibePorcentagem) {
                                const pct = totalGeral > 0 ? ((c.raw / totalGeral) * 100).toFixed(1) : 0;
                                return `${c.label}: ${pct}% (${c.raw} UN)`;
                            }
                            return isMoeda ? "R$ " + formatarMoeda(c.raw) : `${c.raw} UN`;
                        } 
                    } 
                } 
            }
        }
    });
}

function plotarDestino(dadosDestino, id) {
    const el = document.getElementById(id);
    if (!el) return;
    const ctx = el.getContext('2d');
    if (charts[id]) charts[id].destroy();

    const entradasOrdenadas = Object.entries(dadosDestino).sort((a, b) => b[1].custo - a[1].custo);
    const labels = entradasOrdenadas.map(e => e[0]);
    const custos = entradasOrdenadas.map(e => e[1].custo);
    const quantidades = entradasOrdenadas.map(e => e[1].qtdItens);

    charts[id] = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Custo R$',
                data: custos,
                backgroundColor: CORES,
                borderWidth: 1
            }]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            onClick: (e, elements) => {
                if (elements.length > 0) {
                    const idx = elements[0].index;
                    abrirModalDetalhes('destino', labels[idx]);
                }
            },
            plugins: {
                legend: { display: false },
                datalabels: {
                    anchor: 'center',
                    align: 'center',
                    color: '#ffffff',
                    font: { weight: 'bold', size: 11 },
                    formatter: (value, context) => {
                        const qtd = quantidades[context.dataIndex];
                        return qtd > 0 ? qtd : '';
                    }
                },
                tooltip: {
                    callbacks: {
                        label: (c) => {
                            const dest = labels[c.dataIndex];
                            const qtd = dadosDestino[dest].qtdItens;
                            return `Custo: R$ ${formatarMoeda(c.raw)} | Itens Divergentes: ${qtd} UN`;
                        }
                    }
                }
            }
        }
    });
}

// Função auxiliar para converter datas YYYY-MM-DD ou ISO para DD/MM/AAAA
const formatarDataBR = (strData) => {
    if (!strData || strData === "N/I") return "N/I";
    const parteData = strData.split("T")[0]; 
    const partes = parteData.split("-");
    if (partes.length === 3) {
        return `${partes[2]}/${partes[1]}/${partes[0]}`;
    }
    return strData;
};

// Modal Especializado com Ordenação e Data Formatada BR
window.abrirModalDetalhes = (campo, valor) => {
    const modal = document.getElementById('modalDetalhes');
    const corpo = document.getElementById('tabelaItensCorpo');
    const cabecalhoTabela = document.getElementById('cabecalhoTabela');
    
    document.getElementById('modalTitulo').innerText = `DIVERGÊNCIAS - ${campo.toUpperCase()}: ${valor}`;

    const filtrados = dadosFiltradosAtuais.filter(d => {
        if (campo === 'equipe') return d.equipe.includes(valor);
        return d[campo] === valor;
    });

    const camposPorViagem = ['equipe', 'conferente', 'placa', 'destino', 'motivo'];

    if (camposPorViagem.includes(campo)) {
        cabecalhoTabela.innerHTML = `
            <tr>
                <th>DATA EXP.</th>
                <th>EXPEDIÇÃO</th>
                <th>DESTINO / CENTRAL</th>
                <th style="text-align:right">AÇÃO</th>
            </tr>
        `;

        const expedicoesUnicas = {};
        filtrados.forEach(i => {
            if (!expedicoesUnicas[i.expedicaoId]) {
                expedicoesUnicas[i.expedicaoId] = {
                    dataExpRaw: i.dataExp, // Mantém o formato original para ordenação
                    dataExpBR: formatarDataBR(i.dataExp), // Data formatada em DD/MM/AAAA
                    numExpedicaoReal: i.numExpedicaoReal,
                    destino: i.destino,
                    itens: []
                };
            }
            expedicoesUnicas[i.expedicaoId].itens.push(i);
        });

        // Ordena as viagens da data mais recente para a mais antiga
        const listaExpedicoesOrdenada = Object.entries(expedicoesUnicas).sort((a, b) => {
            return (b[1].dataExpRaw || "").localeCompare(a[1].dataExpRaw || "");
        });

        corpo.innerHTML = listaExpedicoesOrdenada.map(([expId, expData]) => `
            <tr>
                <td style="font-weight:bold">${expData.dataExpBR}</td>
                <td><span style="color:var(--primary); font-weight:bold">${expData.numExpedicaoReal}</span></td>
                <td>${expData.destino}</td>
                <td style="text-align:right">
                    <button class="btn-exp" onclick="window.toggleExp('${expId}')">Ver Viagem</button>
                </td>
            </tr>
            <tr id="row-${expId}" style="display:none" class="row-expedicao">
                <td colspan="4" style="padding:15px; background:#f9f9f9">
                    <div style="margin-bottom:10px; padding:8px; background:#eef2f5; border-radius:4px; font-size:12px; color:#333;">
                        <b>Equipe Completa de Carregamento:</b> ${expData.itens[0].equipe.length > 0 ? expData.itens[0].equipe.join(', ') : 'N/I'} | 
                        <b>Conferente:</b> ${expData.itens[0].conferente || 'N/I'} | 
                        <b>Placa:</b> ${expData.itens[0].placa || 'N/I'}
                    </div>
                    ${expData.itens.map(item => `
                        <div class="exp-info">
                            <div><b>Código Produto:</b> ${item.codigoProduto || 'N/I'}</div>
                            <div><b>Motivo Divergência:</b> <span style="color:red; font-weight:bold">${item.motivo || 'N/I'}</span></div>
                            <div style="grid-column: span 2;"><b>Descrição + Grade:</b> ${item.nomeProdutoComGrade}</div>
                            <div><b>Qtd Divergente:</b> ${item.quantidade} UN</div>
                            <div><b>Custo Estimado:</b> R$ ${formatarMoeda(item.totalFinanceiro)}</div>
                            <div style="grid-column: span 2; border-top: 1px dashed #ddd; padding-top:4px; margin-top:4px; color:#666;">
                                <b>Obs:</b> ${item.observacao || 'Nenhuma observação'}
                            </div>
                        </div>
                    `).join('')}
                </td>
            </tr>
        `).join('');

    } else {
        // PADRÃO (Agrupado por Produto para os demais gráficos)
        cabecalhoTabela.innerHTML = `
            <tr>
                <th>CÓDIGO</th>
                <th>DESCRIÇÃO + GRADE</th>
                <th>QTD TOTAL</th>
                <th style="text-align:right">DETALHES</th>
            </tr>
        `;

        const agrupado = {};
        filtrados.forEach(i => {
            const key = i.codigoProduto;
            if (!agrupado[key]) agrupado[key] = { nome: i.nomeProdutoComGrade, total: 0, lista: [] };
            agrupado[key].total += parseInt(i.quantidade);
            agrupado[key].lista.push(i);
        });

        corpo.innerHTML = Object.entries(agrupado).map(([cod, info]) => {
            // Ordena as viagens de cada produto pela data mais recente
            info.lista.sort((a, b) => (b.dataExp || "").localeCompare(a.dataExp || ""));

            return `
            <tr>
                <td style="font-weight:bold">${cod}</td>
                <td>${info.nome}</td>
                <td><span style="color:var(--primary); font-weight:bold">${info.total}</span></td>
                <td style="text-align:right"><button class="btn-exp" onclick="window.toggleExp('${cod}')">Ver Viagens</button></td>
            </tr>
            <tr id="row-${cod}" style="display:none" class="row-expedicao">
                <td colspan="4" style="padding:15px; background:#f9f9f9">
                    ${info.lista.map(item => `
                        <div class="exp-info">
                            <div><b>Expedição:</b> ${item.numExpedicaoReal}</div>
                            <div><b>Central / Destino:</b> ${item.destino}</div>
                            <div><b>Data:</b> ${formatarDataBR(item.dataExp)}</div>
                            <div><b>Motivo:</b> ${item.motivo || 'N/I'}</div>
                            <div><b>Qtd:</b> ${item.quantidade}</div>
                            <div style="grid-column: span 2; border-top: 1px dashed #ddd; padding-top:5px; margin-top:5px; color:#222;">
                                <b>Equipe de Carregamento:</b> ${item.equipe && item.equipe.length > 0 ? item.equipe.join(', ') : 'Nenhum integrante'}
                            </div>
                        </div>
                    `).join('')}
                </td>
            </tr>
            `;
        }).join('');
    }

    modal.style.display = 'flex';
};

window.toggleExp = (id) => {
    const el = document.getElementById('row-'+id);
    if (el) el.style.display = el.style.display === 'none' ? 'table-row' : 'none';
};

window.fecharModal = () => document.getElementById('modalDetalhes').style.display = 'none';

window.onclick = (event) => {
    const modal = document.getElementById('modalDetalhes');
    if (event.target == modal) fecharModal();
};
