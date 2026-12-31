// Replace with your Firebase project configuration from Firebase Console.
export const firebaseConfig = {
  apiKey: "AIzaSyDxMpgAnRa9tBETYFTmscsBl5fL7If-XW8",
  authDomain: "driveos-c20e9.firebaseapp.com",
  databaseURL: "https://driveos-c20e9-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "driveos-c20e9",
  storageBucket: "driveos-c20e9.firebasestorage.app",
  messagingSenderId: "24052304870",
  appId: "1:24052304870:web:32bf3d0c083ad3cb8aa427"
};

export function isFirebaseConfigured() {
  return (
    firebaseConfig.apiKey &&
    !firebaseConfig.apiKey.startsWith("YOUR_") &&
    firebaseConfig.databaseURL &&
    !firebaseConfig.databaseURL.includes("YOUR_PROJECT_ID")
  );
}
