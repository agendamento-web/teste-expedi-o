import { db, auth } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { collection, getDoc, getDocs, doc, query, where, orderBy } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

Chart.register(ChartDataLabels);

let userDados = null;
let chartMotivos = null;
let chartLocais = null;
let chartFornecedores = null;
let todasOcorrencias = [];

onAuthStateChanged(auth, async (user) => {
    if (user) {
        const userDoc = await getDoc(doc(db, "usuarios", user.uid));
        userDados = { id: user.uid, ...userDoc.data() };
        document.getElementById('userName').innerText = userDados.nome.split(' ')[0].toUpperCase();
    } else {
        window.location.href = "index.html";
    }
});

async function buscarDadosFirebase() {
    const inicio = document.getElementById('filtroInicio').value;
    const fim = document.getElementById('filtroFim').value;

    if(!inicio || !fim) return alert("Selecione o período!");

    let q;
    // CORREÇÃO: Transforma a central em array caso seja apenas uma string, para funcionar com o operador 'in'
    const centraisUsuario = Array.isArray(userDados.central) ? userDados.central : [userDados.central];

    if (userDados.nivel === 'admin') {
        q = query(collection(db, "registros_ocorrencias"), orderBy("dataRegistro", "desc"));
    } else {
        // CORREÇÃO: Busca por todas as centrais vinculadas ao array do usuário
        q = query(
            collection(db, "registros_ocorrencias"), 
            where("central", "in", centraisUsuario),
            orderBy("dataRegistro", "desc")
        );
    }

    try {
        const snap = await getDocs(q);
        todasOcorrencias = [];
        
        snap.forEach(d => {
            const data = d.data();
            if(data.dataRegistro >= inicio && data.dataRegistro <= fim) {
                todasOcorrencias.push(data);
            }
        });

        popularFiltrosDinamicos(todasOcorrencias);
        processarEFiltrar();
    } catch (error) {
        console.error("Erro ao buscar:", error);
        alert("Erro ao carregar dados. Verifique sua conexão.");
    }
}

function popularFiltrosDinamicos(dados) {
    const areaCentrais = document.getElementById('listaCentrais');
    const areaMotivos = document.getElementById('listaMotivos');

    // Mapeia o que existe nos dados retornados
    const centraisNoPeriodo = [...new Set(dados.map(reg => reg.central))].sort();
    const motivosNoPeriodo = new Set();
    
    dados.forEach(reg => {
        if(reg.itens) {
            reg.itens.forEach(item => motivosNoPeriodo.add(item.motivo));
        }
    });

    // Renderiza Centrais
    areaCentrais.innerHTML = centraisNoPeriodo.map(c => `
        <label class="checkbox-item">
            <input type="checkbox" class="check-central" value="${c}" checked onchange="processarEFiltrar()"> ${c}
        </label>
    `).join('');

    // CORREÇÃO: Renderiza Motivos bloqueando os que não têm dados no período
    const motivosPadrao = ["AVARIADO", "DEFEITO FUNCIONAL", "TROCA AUTORIZADA ASTEC", "JUDICIAL/PROCON", "TROCA AUTORIZADA PELA FABRICA"];
    
    areaMotivos.innerHTML = motivosPadrao.map(m => {
        const existeNoDado = motivosNoPeriodo.has(m);
        return `
            <label class="checkbox-item" style="${existeNoDado ? '' : 'opacity: 0.4; color: #999; cursor: not-allowed;'}">
                <input type="checkbox" class="check-motivo" value="${m}" 
                    ${existeNoDado ? 'checked' : 'disabled'} 
                    onchange="processarEFiltrar()"> ${m}
            </label>
        `;
    }).join('');
}

window.processarEFiltrar = function() {
    const centraisMarcadas = Array.from(document.querySelectorAll('.check-central:checked')).map(cb => cb.value);
    const motivosMarcados = Array.from(document.querySelectorAll('.check-motivo:checked')).map(cb => cb.value);

    let totalItens = 0;
    let valorTotal = 0;
    const motivosContagem = {};
    const motivosValor = {};
    
    const locaisContagem = {};
    const locaisValor = {};

    const fornecedoresContagem = {};
    const fornecedoresValor = {};

    todasOcorrencias.forEach(reg => {
        if (centraisMarcadas.includes(reg.central)) {
            reg.itens.forEach(item => {
                if (motivosMarcados.includes(item.motivo)) {
                    const qtd = Number(item.quantidade) || 1;
                    const valorItem = (Number(item.custoUnitario) || 0) * qtd;

                    totalItens += qtd;
                    valorTotal += valorItem;

                    // Acumuladores de Motivo
                    motivosContagem[item.motivo] = (motivosContagem[item.motivo] || 0) + qtd;
                    motivosValor[item.motivo] = (motivosValor[item.motivo] || 0) + valorItem;

                    // Acumuladores de Locais de Avaria
                    if (item.motivo === "AVARIADO" && item.localAvaria) {
                        locaisContagem[item.localAvaria] = (locaisContagem[item.localAvaria] || 0) + qtd;
                        locaisValor[item.localAvaria] = (locaisValor[item.localAvaria] || 0) + valorItem;
                    }

                    // Acumuladores de Fornecedores
                    const fornecedorNome = item.fornecedor || reg.fornecedor || 'NÃO INFORMADO';
                    fornecedoresContagem[fornecedorNome] = (fornecedoresContagem[fornecedorNome] || 0) + qtd;
                    fornecedoresValor[fornecedorNome] = (fornecedoresValor[fornecedorNome] || 0) + valorItem;
                }
            });
        }
    });

    atualizarKPIs(totalItens, valorTotal);
    renderizarPizza(motivosContagem, motivosValor);
    renderizarBarrasLocais(locaisContagem, locaisValor);
    renderizarBarrasFornecedores(fornecedoresContagem, fornecedoresValor);
}

function atualizarKPIs(itens, valor) {
    document.getElementById('kpiItens').innerText = itens;
    document.getElementById('kpiValor').innerText = valor.toLocaleString('pt-br', { style: 'currency', currency: 'BRL' });
}

function renderizarPizza(dados, valores) {
    const ctx = document.getElementById('chartMotivos').getContext('2d');
    if (chartMotivos) chartMotivos.destroy();

    const temDados = Object.keys(dados).length > 0;
    const labels = temDados ? Object.keys(dados) : ["Sem dados"];
    const valoresQtd = temDados ? Object.values(dados) : [1];

    // Calcula a soma total dos itens no gráfico de pizza
    const totalItensPizza = valoresQtd.reduce((acc, curr) => acc + curr, 0);

    // Mapeamento fixo de cores por motivo
    const mapaCores = {
        'AVARIADO': '#d32f2f', // Vermelho fixo
        'DEFEITO FUNCIONAL': '#1976d2',
        'TROCA AUTORIZADA ASTEC': '#388e3c',
        'JUDICIAL/PROCON': '#fbc02d',
        'TROCA AUTORIZADA PELA FABRICA': '#7b1fa2'
    };

    const coresFundo = temDados 
        ? labels.map(label => mapaCores[label] || '#455a64') 
        : ['#eeeeee'];

    chartMotivos = new Chart(ctx, {
        type: 'pie',
        data: {
            labels: labels,
            datasets: [{
                data: valoresQtd,
                backgroundColor: coresFundo
            }]
        },
        options: {
            onClick: (evt, item) => {
                if (item.length > 0) {
                    const index = item[0].index;
                    const label = chartMotivos.data.labels[index];
                    if(label !== "Sem dados") abrirDetalhes(label, 'motivo');
                }
            },
            responsive: true,
            maintainAspectRatio: false,
            layout: { padding: 35 },
            plugins: {
                legend: { 
                    position: 'bottom', 
                    labels: { 
                        boxWidth: 12, 
                        font: { size: 10 },
                        // Gera as legendas explicitamente adicionando a %
                        generateLabels: function(chart) {
                            const data = chart.data;
                            if (data.labels.length && data.datasets.length) {
                                return data.labels.map((label, i) => {
                                    const meta = chart.getDatasetMeta(0);
                                    const style = meta.controller.getStyle(i);
                                    const val = data.datasets[0].data[i] || 0;
                                    const pct = (temDados && totalItensPizza > 0) 
                                        ? ((val / totalItensPizza) * 100).toFixed(1) 
                                        : '0.0';

                                    const textDisplay = temDados ? `${label} (${pct}%)` : label;

                                    return {
                                        text: textDisplay,
                                        fillStyle: style.backgroundColor,
                                        strokeStyle: style.borderColor,
                                        lineWidth: style.borderWidth,
                                        hidden: !chart.getDataVisibility(i),
                                        index: i
                                    };
                                });
                            }
                            return [];
                        }
                    } 
                },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            const label = context.label || '';
                            const qtd = context.raw || 0;
                            const valor = valores[label] || 0;
                            const pct = totalItensPizza > 0 ? ((qtd / totalItensPizza) * 100).toFixed(1) : 0;
                            const valorFmt = valor.toLocaleString('pt-br', { style: 'currency', currency: 'BRL' });
                            return `${label}: ${qtd} un (${pct}%) | Total Divergência: ${valorFmt}`;
                        }
                    }
                },
                datalabels: {
                    color: '#fff',
                    font: { weight: 'bold', size: 12 },
                    anchor: 'center',
                    align: 'center',
                    // Oculta o número dentro da fatia se for menor que 3% para não sobrepor fatias finas
                    display: function(context) {
                        if (!temDados) return false;
                        const val = context.dataset.data[context.dataIndex];
                        const pct = (val / totalItensPizza) * 100;
                        return pct >= 3; 
                    },
                    formatter: (value) => value
                }
            }
        }
    });
}

function renderizarBarrasLocais(dados, valores) {
    const ctx = document.getElementById('chartLocais').getContext('2d');
    if (chartLocais) chartLocais.destroy();

    // Ordenação do maior para o menor
    const ordenado = Object.keys(dados)
        .map(key => ({ label: key, qtd: dados[key], valor: valores[key] || 0 }))
        .sort((a, b) => b.qtd - a.qtd);

    const labels = ordenado.map(i => i.label);
    const dataQtd = ordenado.map(i => i.qtd);

    const cores = ['#e53935', '#1e88e5', '#43a047', '#fdd835', '#8e24aa', '#fb8c00', '#3949ab'];

    chartLocais = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                data: dataQtd,
                backgroundColor: labels.map((_, i) => cores[i % cores.length])
            }]
        },
        options: {
            onClick: (evt, item) => {
                if (item.length > 0) {
                    const index = item[0].index;
                    const label = chartLocais.data.labels[index];
                    abrirDetalhes(label, 'local');
                }
            },
            responsive: true,
            maintainAspectRatio: false,
            layout: { padding: { top: 30, bottom: 10 } },
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            const index = context.dataIndex;
                            const item = ordenado[index];
                            const valorFmt = item.valor.toLocaleString('pt-br', { style: 'currency', currency: 'BRL' });
                            return `Qtd: ${item.qtd} un | Total Divergência: ${valorFmt}`;
                        }
                    }
                },
                datalabels: {
                    anchor: 'center',
                    align: 'center',
                    color: '#fff',
                    font: { weight: 'bold', size: 14 }
                }
            },
            scales: { 
                y: { beginAtZero: true, grid: { display: false } },
                x: { ticks: { font: { size: 10 } } }
            }
        }
    });
}

function renderizarBarrasFornecedores(dados, valores) {
    const ctx = document.getElementById('chartFornecedores').getContext('2d');
    const wrapper = document.getElementById('wrapperFornecedores');
    
    // Trava de segurança para só destruir se a instância existir e tiver a função destroy
    if (chartFornecedores && typeof chartFornecedores.destroy === 'function') {
        chartFornecedores.destroy();
    }

    // Ordenação do maior para o menor
    const ordenado = Object.keys(dados)
        .map(key => ({ label: key, qtd: dados[key], valor: valores[key] || 0 }))
        .sort((a, b) => b.qtd - a.qtd);

    const labels = ordenado.map(i => i.label);
    const dataQtd = ordenado.map(i => i.qtd);

    // Ajusta a largura do canvas dinamicamente para permitir rolagem lateral
    // Define ~90px por barra para garantir espaço adequado de leitura das labels e números
    const larguraBarra = 90;
    const larguraMinimaContainer = wrapper.parentElement.clientWidth;
    const larguraCalculada = Math.max(labels.length * larguraBarra, larguraMinimaContainer);
    
    if (wrapper) {
        wrapper.style.width = `${larguraCalculada}px`;
    }

    const cores = ['#3949ab', '#1e88e5', '#00acc1', '#00897b', '#43a047', '#fb8c00', '#d81b60'];

    chartFornecedores = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                data: dataQtd,
                backgroundColor: labels.map((_, i) => cores[i % cores.length])
            }]
        },
        options: {
            onClick: (evt, item) => {
                if (item.length > 0) {
                    const index = item[0].index;
                    const label = chartFornecedores.data.labels[index];
                    abrirDetalhes(label, 'fornecedor');
                }
            },
            responsive: true,
            maintainAspectRatio: false,
            layout: { padding: { top: 30, bottom: 10 } },
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            const index = context.dataIndex;
                            const item = ordenado[index];
                            const valorFmt = item.valor.toLocaleString('pt-br', { style: 'currency', currency: 'BRL' });
                            return `Qtd: ${item.qtd} un | Total Divergência: ${valorFmt}`;
                        }
                    }
                },
                datalabels: {
                    anchor: 'center',
                    align: 'center',
                    color: '#fff',
                    font: { weight: 'bold', size: 14 }
                }
            },
            scales: { 
                y: { beginAtZero: true, grid: { display: false } },
                x: { 
                    ticks: { 
                        font: { size: 11, weight: 'bold' },
                        maxRotation: 45,
                        minRotation: 0
                    } 
                }
            }
        }
    });
}

function abrirDetalhes(label, tipoFiltro) {
    const modal = document.getElementById('modalDetalhes');
    const titulo = document.getElementById('modalTitulo');
    const corpoTabela = document.getElementById('corpoTabelaItens');
    
    titulo.innerText = `ITENS: ${label}`;
    corpoTabela.innerHTML = '';

    const centraisMarcadas = Array.from(document.querySelectorAll('.check-central:checked')).map(cb => cb.value);
    let itensAgrupados = {};

    // Filtra e Agrupa
    todasOcorrencias.forEach(reg => {
        if (centraisMarcadas.includes(reg.central)) {
            reg.itens.forEach(item => {
                const fornecedorNome = item.fornecedor || reg.fornecedor || 'NÃO INFORMADO';

                // Validações por tipo de filtro
                const matchesFiltro = 
                    (tipoFiltro === 'motivo' && item.motivo === label) || 
                    (tipoFiltro === 'local' && item.localAvaria === label) ||
                    (tipoFiltro === 'fornecedor' && fornecedorNome === label);

                if (matchesFiltro) {
                    const chave = `${item.codigo}-${item.descricao}-${item.grade}`;
                    const qtd = Number(item.quantidade) || 0;

                    if (!itensAgrupados[chave]) {
                        itensAgrupados[chave] = { 
                            codigo: item.codigo || 'N/A',
                            desc: item.descricao, 
                            grade: item.grade || '-', 
                            qtd: 0 
                        };
                    }
                    itensAgrupados[chave].qtd += qtd;
                }
            });
        }
    });

    // Ordenação dos produtos do maior para o menor por quantidade (QTD TOTAL)
    const listaOrdenada = Object.values(itensAgrupados).sort((a, b) => b.qtd - a.qtd);

    // Renderiza na tabela
    listaOrdenada.forEach(i => {
        corpoTabela.innerHTML += `
            <tr>
                <td style="padding:10px; border-bottom:1px solid #eee; color: #666; font-weight: bold;">${i.codigo}</td>
                <td style="padding:10px; border-bottom:1px solid #eee;">${i.desc}</td>
                <td style="padding:10px; border-bottom:1px solid #eee;">${i.grade}</td>
                <td style="padding:10px; border-bottom:1px solid #eee; text-align:center; font-weight:bold;">${i.qtd}</td>
            </tr>
        `;
    });

    modal.style.display = 'flex';
}

// Fechar modal ao clicar no X ou fora dele
document.getElementById('fecharModal').onclick = () => document.getElementById('modalDetalhes').style.display = 'none';
window.onclick = (event) => {
    const modal = document.getElementById('modalDetalhes');
    if (event.target == modal) modal.style.display = 'none';
};

document.getElementById('btnAtualizar').onclick = buscarDadosFirebase;
document.getElementById('btnSair').onclick = () => signOut(auth).then(() => window.location.href = "index.html");
