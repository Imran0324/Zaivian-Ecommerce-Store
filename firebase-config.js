// Firebase Configuration
// Replace these values with your Firebase project configuration
// Get these from: Firebase Console → Project Settings → General → Your apps

const firebaseConfig = {
    apiKey: "AIzaSyBMbUhcbI3bnfLKKYp2xCLeA2MvVPAdmE8",
    authDomain: "zaivian-f1115.firebaseapp.com",
    projectId: "zaivian-f1115",
    storageBucket: "zaivian-f1115.firebasestorage.app",
    messagingSenderId: "905769172960",
    appId: "1:905769172960:web:b452fa32ae87fe13a6b585"
  };


// Initialize Firebase
firebase.initializeApp(firebaseConfig);

// Initialize Firebase services and make them globally available
// Using Firestore instead of Realtime Database
window.db = firebase.firestore();
window.auth = firebase.auth();

// Also create local variables for convenience
const db = window.db;
const auth = window.auth;

