
const firebaseConfig = {
  apiKey: "AIzaSyB8bQaGnQST2-Fk_pLOg0SZZzs3TPjYXoA",
    authDomain: "indets5.firebaseapp.com",
    projectId: "indets5",
    storageBucket: "indets5.firebasestorage.app",
    messagingSenderId: "645260204531",
    appId: "1:645260204531:web:96f6108a0d9cc375c95a86"
};

firebase.initializeApp(firebaseConfig);

const auth = firebase.auth();
const db = firebase.firestore();
