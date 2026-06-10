// src/main.jsx — React entry point
// This file mounts the React app into the HTML div#root
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  // StrictMode runs effects twice in development to help catch bugs
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
