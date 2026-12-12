import { db, auth } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

// Funções de Modal
window.openModal = (id) => {
    document.getElementById(id).style.display = 'flex';
    document.body.style.overflow = 'hidden';
};

window.closeModal = (e) => { 
    if(e.target.classList.contains('modal-overlay')) {
        e.target.style.display = 'none';
        document.body.style.overflow = 'auto';
    }
};

window.forceClose = (id) => {
    document.getElementById(id).style.display = 'none';
    document.body.style.overflow = 'auto';
};

onAuthStateChanged(auth, async (user) => {
    if (!user) { window.location.href = "index.html"; return; }
    try {
        const userDoc = await getDoc(doc(db, "usuarios", user.uid));
        if (!userDoc.exists()) { signOut(auth).then(() => window.location.href = "index.html"); return; }

        const userData = userDoc.data();
        const nivel = userData.nivel || 'leitor';
        document.getElementById('userName').innerText = (userData.nome || "Usuário").split(' ')[0].toUpperCase();

        // --- 1. LÓGICA DE EXIBIÇÃO DOS CARDS (MENU PRINCIPAL) ---
        if (nivel === 'admin') {
            document.querySelectorAll('.card-main').forEach(c => c.style.display = 'flex');
        } 
        else if (nivel === 'leitor' || nivel === 'colaborador') {
            document.getElementById('cardExpedicao').style.display = 'flex';
            if (nivel === 'colaborador') document.getElementById('cardFrota').style.display = 'flex';
        } 
        else if (nivel === 'usuario') {
            document.getElementById('cardConferencia').style.display = 'flex';
            document.getElementById('cardRegistro').style.display = 'flex';
            document.getElementById('cardFrota').style.display = 'flex';
        } 
        else if (nivel === 'astec') {
            document.getElementById('cardRegistro').style.display = 'flex';
        }

        // --- 2. FILTRO INTERNO: MODAL EXPEDIÇÃO ---
        const linksExp = document.querySelectorAll('#gridExpedicao .btn-link');
        linksExp.forEach(link => {
            const minAttr = link.getAttribute('data-min');
            if (nivel === 'admin' || nivel === 'colaborador') {
                link.style.display = 'flex';
            } else if (nivel === 'leitor' && minAttr === 'leitor') {
                link.style.display = 'flex';
            } else {
                link.style.display = 'none';
            }
        });

        // --- 3. FILTRO INTERNO: MODAL DIVERGÊNCIA / ASTEC ---
        const linksReg = document.querySelectorAll('#gridRegistro .btn-link');
        linksReg.forEach(link => {
            const permissao = link.getAttribute('data-nivel');
    
            if (nivel === 'admin') {
                link.style.display = 'flex';
                return;
            }

            if (permissao === 'usuario_admin') {
                // "Criar Registro" -> Só para nível usuario
                link.style.display = (nivel === 'usuario') ? 'flex' : 'none';
            }
    
            if (permissao === 'astec_admin') {
                // "Consulta ASTEC" -> Só para nível astec
                link.style.display = (nivel === 'astec') ? 'flex' : 'none';
            }

            // ADICIONE ESTA NOVA LÓGICA ABAIXO:
            if (permissao === 'dashboard_view') {
                // Dashboard aparece para 'usuario' 
                link.style.display = (nivel === 'usuario') ? 'flex' : 'none';
            }
        });

    } catch (e) { 
        console.error("Erro de permissão:", e);
        window.location.href = "index.html"; 
    }
});

document.getElementById('btnSair').onclick = () => {
    if(confirm("Deseja sair?")) signOut(auth).then(() => window.location.href = "index.html");
};

// --- LOGICA DE INSTALAÇÃO (PWA) ---
let deferredPrompt;
const installBanner = document.getElementById('installBanner');
const btnInstall = document.getElementById('btnInstall');

window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    // Mostra o banner apenas quando a instalação for possível
    installBanner.style.display = 'block';
});

btnInstall.addEventListener('click', async () => {
    if (deferredPrompt) {
        deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === 'accepted') {
            console.log('Usuário aceitou a instalação');
        }
        deferredPrompt = null;
        installBanner.style.display = 'none';
    }
});

window.addEventListener('appinstalled', () => {
    // Esconde o botão permanentemente após instalado
    installBanner.style.display = 'none';
    deferredPrompt = null;
});
