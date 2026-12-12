const firebaseConfig = {
  apiKey: "AIzaSyD_ujMrl3g-IwHeplUUwN7LBMhIGueuALg",
  authDomain: "teste-expedicao-b9c5d.firebaseapp.com",
  projectId: "teste-expedicao-b9c5d",
  storageBucket: "teste-expedicao-b9c5d.firebasestorage.app",
  messagingSenderId: "651458057986",
  appId: "1:651458057986:web:5cb55d34ef49e1e9df141b"
};

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getFirestore, collection, addDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js"; // IMPORTANTE: Adicionar isso

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app); // INICIALIZAR O AUTH

// Exportar tudo para os outros arquivos usarem
export { db, auth, collection, addDoc, serverTimestamp };
