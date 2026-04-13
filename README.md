# Zaivian E-Commerce Platform 🛒

[![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)](https://developer.mozilla.org/en-US/docs/Web/JavaScript)
[![Firebase](https://img.shields.io/badge/Firebase-FFCA28?style=for-the-badge&logo=firebase&logoColor=black)](https://firebase.google.com/)
[![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white)](https://developer.mozilla.org/en-US/docs/Glossary/HTML5)
[![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white)](https://developer.mozilla.org/en-US/docs/Web/CSS)

A modern, full-featured e-commerce website with real-time inventory management, complete order processing, and a powerful dedicated admin panel.

## 📋 Table of Contents
- [Features](#-features)
- [Tech Stack](#️-tech-stack)
- [Getting Started](#-getting-started)
- [Firebase Setup](#-firebase-setup)
- [Project Architecture](#️-project-architecture)

---

## ✨ Features

### 🛍️ Customer Storefront
* **Dynamic Product Catalog**: Detailed product modals featuring custom sizes (Chest, Length) and dynamic color filters.
* **Smart Cart & Checkout**: Real-time stock validation with seamless WhatsApp Checkout integration.
* **Authentication**: Fully functional sign-up, login, and secure password recovery flows.
* **Beautiful UI**: Modern glassmorphism components with fluid micro-animations.

### 👑 Admin Panel
* **Live Dashboard**: Real-time analytics, recent orders, and revenue tracking metrics.
* **Product Management**: Zero-refresh CRUD operations. Add products with direct Cloudinary drag-and-drop Image Uploads.
* **Order Processing**: Custom audio alerts and browser notifications for new orders. Move orders through verification pipelines.
* **Store Settings**: Dynamically update the global Shipping Fee and active WhatsApp Support number without touching code.
* **Data Exporting**: 1-click export tools to generate CSV reports for Users, Orders, and Products.

---

## 🛠️ Tech Stack
* **Frontend**: HTML5, Vanilla CSS3 (Custom Glassmorphism Tokens), Vanilla ES6 JavaScript
* **Database**: Firebase Firestore (Real-time NoSQL)
* **Auth**: Firebase Authentication
* **Media Delivery**: Cloudinary (Unsigned Upload Presets API)
* **Icons**: FontAwesome 5

---

## 🚀 Getting Started

### Prerequisites
* A [Firebase](https://firebase.google.com/) account (Free tier)
* Standard Web Browser (Chrome, Firefox, Safari)

### Installation
1. Clone the repository
   ```sh
   git clone https://github.com/your_username/zaivian-website.git
   ```
2. Navigate into the directory
   ```sh
   cd zaivian-website
   ```
3. Open `index.html` in your browser. (Alternatively, utilize a live server extension in VSCode for auto-reloading during development).

---

## 🔥 Firebase Setup & Security

This project relies entirely on Client-Side Firebase SDKs. **Your `firebase-config.js` is intended to be public.** Security is guaranteed by your Firestore Rules.

1. Create a Firebase Project and enable **Authentication** (Email/Password) and **Firestore Database**.
2. Open `firebase-config.js` and add your project keys:
   ```javascript
   const firebaseConfig = {
     apiKey: "YOUR_API_KEY",
     authDomain: "YOUR_DOMAIN.firebaseapp.com",
     projectId: "YOUR_PROJECT_ID",
     storageBucket: "YOUR_PROJECT_ID.appspot.com",
     messagingSenderId: "YOUR_SENDER_ID",
     appId: "YOUR_APP_ID"
   };
   // Initialize Firebase
   firebase.initializeApp(firebaseConfig);
   ```

---

## ⚙️ Project Architecture

```
Zaivian Website/
├── index.html              # Customer-facing storefront
├── admin.html              # Admin backend portal
├── script.js               # Frontend UI and cart logic
├── admin.js                # Secure admin dashboard logic
├── database.js             # Firebase interaction layer
├── styles.css              # Main website styling
├── admin.css               # Admin dashboard styling
├── firebase-config.js      # Global Firebase instance 
└── README.md               # You are here
```

---

<div align="center">
  <p>Built with ❤️ for Modern Web Commerce.</p>
</div>
