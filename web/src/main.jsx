import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { applyDemoQuery } from './features/shared/demo-mode';
import './index.css';

// ?demo=1 / ?demo=0 ยังใช้ได้เหมือนเดิม (backward-compat) — sync เป็น flag กลางก่อน render ครั้งแรก
// เพื่อให้ banner และทุกหน้าเห็นสถานะเดียวกันทั้งเว็บ
applyDemoQuery(location.search);

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);
