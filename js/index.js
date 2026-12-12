import { db, auth } from "./firebase-config.js";
import { signInWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { doc, getDoc, collection, query, where, getDocs } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js"; // Importe os novos comandos

const formLogin = document.getElementById('formLogin');
const msgErro = document.getElementById('msgErro');

formLogin.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const loginInput = document.getElementById('email').value.trim(); // Pode ser e-mail ou user
    const senha = document.getElementById('senha').value;
    const btnEntrar = formLogin.querySelector('.btn-login');

    btnEntrar.disabled = true;
    btnEntrar.innerText = "A AUTENTICAR...";
    msgErro.innerText = "";

    try {
        let emailFinal = loginInput;

        // --- PULO DO GATO: BUSCA POR USERNAME ---
        if (!loginInput.includes('@')) {
            const q = query(collection(db, "usuarios"), where("nome", "==", loginInput));
            const querySnapshot = await getDocs(q);

            if (querySnapshot.empty) {
                throw new Error("Usuário não encontrado.");
            }
            // Pega o e-mail real salvo no documento do usuário
            emailFinal = querySnapshot.docs[0].data().email;
        }

        // Faz o login oficial com o e-mail descoberto
        const userCredential = await signInWithEmailAndPassword(auth, emailFinal, senha);
        const user = userCredential.user;

        localStorage.setItem("userUid", user.uid);

        const userDoc = await getDoc(doc(db, "usuarios", user.uid));
        
        if (userDoc.exists()) {
            window.location.href = "menu.html";
        } else {
            window.location.href = "primeiro-acesso.html";
        }

    } catch (error) {
        console.error("Erro:", error);
        msgErro.innerText = "E-mail/Usuário ou senha incorretos.";
        btnEntrar.disabled = false;
        btnEntrar.innerText = "ENTRAR";
    }
});
