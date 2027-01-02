import { initializeApp, getApp, getApps } from 'firebase/app'
import { getAuth } from 'firebase/auth'

const firebaseConfig = {
  apiKey: "AIzaSyCmdDJ7EFuvMnFJ1JEu6BAyBeTAye-4D0M",
  authDomain: "go-hymnal.firebaseapp.com",
  projectId: "go-hymnal",
  storageBucket: "go-hymnal.firebasestorage.app",
  messagingSenderId: "42753814107",
  appId: "1:42753814107:web:633267891e31772521597e"
}

const app = getApps().length ? getApp() : initializeApp(firebaseConfig)

const auth = getAuth(app)

export { app, auth }
